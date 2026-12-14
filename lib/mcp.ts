import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { provideExpertInput } from "./heal.ts";
import { insertNote, searchNotes, type Workspace } from "./knowledge.ts";
import { listRecalls } from "./recall.ts";
import { askQuestion, openQuestions, reportProblem, whatsNew, type AskView, type Kick } from "./service.ts";

const text = (value: string) => ({ content: [{ type: "text" as const, text: value }] });

function formatAsk(ask: AskView): string {
  if (!ask.answer) return `UnderStudy couldn't answer (ask_id ${ask.id}): ${ask.grade_reason ?? "unknown error"}`;
  const lines = [ask.answer, ""];
  if (ask.citations.length) {
    lines.push("Sources:", ...ask.citations.map((c) => `- [note ${c.id}] ${c.title} (${c.author})`), "");
  }
  if (ask.heads_ups.length) {
    lines.push("Heads-up (you didn't ask, but you'll want to know):", ...ask.heads_ups.map((h) => `- ${h.text}`), "");
  }
  lines.push(
    `Quality check: ${ask.verdict} (grade ${ask.grade?.toFixed(2) ?? "?"}) by an independent grader. ${ask.grade_reason ?? ""}`.trim(),
  );
  if (ask.heal) {
    lines.push(
      `UnderStudy found a problem in its own knowledge and opened healing case #${ask.heal.id}; a fix will be drafted, tested, and sent to a human for approval.`,
    );
  }
  lines.push(
    `ask_id: ${ask.id}. If this answer turns out to be wrong, call report_problem with this ask_id so the knowledge gets fixed for everyone.`,
  );
  return lines.join("\n");
}

/** A fresh MCP server per request (stateless Streamable HTTP), scoped to one workspace. */
export function buildMcpServer(ws: Workspace, ctx: { ipHash: string; kick: Kick; clientName: string }) {
  const server = new McpServer(
    { name: "understudy", title: "UnderStudy", version: "0.1.0" },
    {
      instructions: `UnderStudy holds the shared knowledge of the team "${ws.name}": policies, processes, owners, recent changes and handoff notes. Ask it before acting on anything team-specific, report answers that turn out to be wrong so it can heal itself, and call check_recalls or whats_new when resuming work to see if an earlier answer changed after a fix.`,
    },
  );

  server.registerTool(
    "ask_understudy",
    {
      title: "Ask the team's knowledge",
      description:
        "Ask a question about the team's policies, processes, owners, recent changes or who is out of office. Call this before acting on anything team-specific instead of guessing. Returns a cited answer, proactive heads-ups you didn't ask for but need, an independent quality grade, and an ask_id for report_problem.",
      inputSchema: {
        question: z.string().describe("The question, in plain language, with any relevant context."),
        asked_by: z.string().optional().describe("Who is asking, e.g. 'support-bot' or 'Claude for Sam'. Shows on the team's bill."),
      },
      annotations: { readOnlyHint: false, openWorldHint: false },
    },
    async ({ question, asked_by }) => {
      const ask = await askQuestion(ws, question, {
        asker: asked_by || ctx.clientName,
        channel: "mcp",
        ipHash: ctx.ipHash,
        kick: ctx.kick,
      });
      return text(formatAsk(ask));
    },
  );

  server.registerTool(
    "search_knowledge",
    {
      title: "Search the notes",
      description: "Full-text search over the team's notes. Use it to browse raw notes; prefer ask_understudy for answers.",
      inputSchema: { query: z.string().describe("Words to search for.") },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ query }) => {
      const notes = await searchNotes(ws.id, query, 8);
      if (!notes.length) return text("No notes matched.");
      return text(
        notes
          .map((n) => `[note ${n.id}] ${n.title} (${n.author}${n.effective_date ? `, effective ${n.effective_date}` : ""}${n.status === "pending" ? ", pending approval" : ""})\n${n.body}`)
          .join("\n\n"),
      );
    },
  );

  server.registerTool(
    "add_knowledge",
    {
      title: "Propose a new note",
      description:
        "Propose a note with something the team should know (a decision, a fix, a policy change). It's held for one-click human approval before other agents rely on it.",
      inputSchema: {
        title: z.string().describe("Short title."),
        body: z.string().describe("The knowledge itself, self-contained, with dates and owners where known."),
        author: z.string().optional().describe("Who it comes from."),
      },
      annotations: { readOnlyHint: false, openWorldHint: false },
    },
    async ({ title, body, author }) => {
      const note = await insertNote(ws.id, {
        title,
        body,
        author: author || ctx.clientName,
        status: "pending",
        origin: "agent",
        effective_date: new Date().toISOString().slice(0, 10),
      });
      return text(`Proposed as note ${note.id}. A teammate will approve it in UnderStudy before it's used in answers.`);
    },
  );

  server.registerTool(
    "report_problem",
    {
      title: "Report a wrong answer",
      description:
        "Tell UnderStudy that one of its answers was wrong or out of date. It diagnoses why, drafts a fix to the knowledge, re-tests it, and asks a human to approve. Include the correct answer if you know it.",
      inputSchema: {
        ask_id: z.number().int().describe("The ask_id from ask_understudy."),
        problem: z.string().describe("What was wrong."),
        correct_answer: z.string().optional().describe("The correct answer, if known."),
      },
      annotations: { readOnlyHint: false, openWorldHint: false },
    },
    async ({ ask_id, problem, correct_answer }) => {
      const healId = await reportProblem(ws, ask_id, problem, correct_answer ?? null, ctx.clientName, ctx.kick);
      return text(`Thanks. Healing case #${healId} is open: UnderStudy will diagnose it and draft a tested fix for a human to approve.`);
    },
  );

  server.registerTool(
    "whats_new",
    {
      title: "What changed recently",
      description: "Recent changes to the team's knowledge: new notes, retired notes, and fixes approved. Good to call at the start of a task.",
      inputSchema: { days: z.number().int().optional().describe("How many days back (default 7).") },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ days }) => {
      const news = await whatsNew(ws, days ?? 7);
      const lines = [`Changes in the last ${news.days} days:`];
      for (const n of news.notes as Record<string, any>[]) {
        const state = n.status === "stale" ? `RETIRED${n.replaced_by ? ` (replaced by note ${n.replaced_by})` : ""}` : "current";
        lines.push(`- [note ${n.id}] ${n.title} — ${state}, ${n.author}${n.effective_date ? `, effective ${n.effective_date}` : ""}: ${n.summary}`);
      }
      for (const f of news.fixes as Record<string, any>[]) {
        lines.push(`- Fix #${f.id} (${f.diagnosis}) approved: ${f.explanation}`);
      }
      for (const r of news.recalls as Record<string, any>[]) {
        if (r.status === "changed") {
          lines.push(
            `- RECALLED (ask_id ${r.ask_id}, told to ${r.asker} via ${r.channel}, Fix #${r.heal_id}): ${r.change_summary ?? "Answer changed after a cited note was retired."}${r.new_answer ? ` Updated answer: ${r.new_answer}` : ""}`,
          );
        } else if (r.status === "unchanged") {
          lines.push(`- Rechecked (ask_id ${r.ask_id}, told to ${r.asker}, Fix #${r.heal_id}): still holds under the updated notes.`);
        }
      }
      return text(lines.length > 1 ? lines.join("\n") : `Nothing changed in the last ${news.days} days.`);
    },
  );

  server.registerTool(
    "check_recalls",
    {
      title: "Check recalled answers",
      description:
        "Check whether any past answers (to you or teammates) cited notes that were later retired by an approved fix. Call this when resuming work or before acting on an earlier answer.",
      inputSchema: {
        asked_by: z.string().optional().describe("Optional caller or agent name filter, e.g. 'claude-code'."),
        changed_only: z.boolean().optional().describe("If true, return only answers that materially changed."),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ asked_by, changed_only }) => {
      const all = await listRecalls(ws, { asker: asked_by, limit: 20 });
      const rows = changed_only ? all.filter((r) => r.status === "changed") : all;
      if (!rows.length) {
        return text(
          asked_by
            ? `No recalled answers found for "${asked_by}".`
            : "No recalled answers right now. UnderStudy remembers who it told whenever an approved fix retires a cited note.",
        );
      }
      const lines = rows.map((r) => {
        const header = `[recall ${r.id} · ${r.status.toUpperCase()}${r.acknowledged_at ? " · acknowledged" : ""}] ask_id ${r.ask_id} · told to ${r.asker} (${r.channel}) · Fix #${r.heal_id}`;
        const parts = [header, `Question: ${r.question}`];
        if (r.change_summary) parts.push(`Summary: ${r.change_summary}`);
        if (r.status === "changed") {
          if (r.previous_answer) parts.push(`Previous answer: ${r.previous_answer}`);
          if (r.new_answer) parts.push(`Updated answer: ${r.new_answer}`);
        } else if (r.status === "queued" || r.status === "running") {
          parts.push("Recheck is currently running in the background.");
        } else if (r.status === "failed" && r.error) {
          parts.push(`Recheck failed: ${r.error}`);
        }
        return parts.join("\n");
      });
      return text(lines.join("\n\n"));
    },
  );

  server.registerTool(
    "open_questions",
    {
      title: "Questions UnderStudy can't answer yet",
      description: "Gaps in the team's knowledge that need someone who knows. If you know an answer from your own context, use answer_open_question.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      const rows = (await openQuestions(ws)) as Record<string, any>[];
      if (!rows.length) return text("No open questions right now.");
      return text(rows.map((r) => `- question_id ${r.id}: ${r.expert_question ?? r.original_question}`).join("\n"));
    },
  );

  server.registerTool(
    "answer_open_question",
    {
      title: "Answer an open question",
      description:
        "Supply facts for one of UnderStudy's open questions. Only answer from information you actually have. The answer is turned into a note, re-tested, and approved by a human before anyone relies on it.",
      inputSchema: {
        question_id: z.number().int().describe("The question_id from open_questions."),
        answer: z.string().describe("The facts, with sources or owners if known."),
        title: z.string().optional().describe("Optional short title for the new note."),
        answered_by: z.string().optional().describe("Who is answering."),
      },
      annotations: { readOnlyHint: false, openWorldHint: false },
    },
    async ({ question_id, answer, title, answered_by }) => {
      const ok = await provideExpertInput(ws, question_id, answer, answered_by || ctx.clientName, title ?? null);
      if (!ok) return text(`Question ${question_id} isn't open any more.`);
      await ctx.kick(question_id);
      return text(`Thanks. UnderStudy is testing a note built from your answer; a human approves it before it goes live.`);
    },
  );

  return server;
}
