import { createHash, randomBytes } from "node:crypto";
import { sql } from "./db.ts";
import { healTrigger, runAnswer } from "./answer.ts";
import { openHeal, type HealTrigger } from "./heal.ts";
import { notesByIds, type Workspace } from "./knowledge.ts";
import { BudgetExceededError, ModelOutputError, rateLimited } from "./llm/index.ts";
import { DEMO_NAME, HISTORY_ASKER, seedDemo } from "./seed.ts";

export class UserError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

/** Starts a background healing run; supplied by the calling function (it knows the site URL). */
export type Kick = (healId: number) => Promise<void>;

export function kickVia(origin: string): Kick {
  return async (healId) => {
    const res = await fetch(new URL("/api/heal-run", origin), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ heal_id: healId }),
    });
    if (!res.ok) console.error("heal kick failed", healId, res.status);
  };
}

/** Starts background recall rechecks for a heal or a single recall row. */
export function kickRecallVia(origin: string) {
  return async (target: { healId?: number; recallId?: number }) => {
    const res = await fetch(new URL("/api/recall-run", origin), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ heal_id: target.healId, recall_id: target.recallId }),
    });
    if (!res.ok) console.error("recall kick failed", target, res.status);
  };
}

export function hashIp(ip: string | undefined): string {
  return createHash("sha256").update(`understudy:${ip ?? "unknown"}`).digest("hex").slice(0, 32);
}

const ASKS_PER_HOUR = 60;
const WORKSPACES_PER_HOUR = 10;

async function rateLimitAsks(ipHash: string) {
  const rows = (await sql`
    SELECT count(*)::int AS n FROM asks WHERE ip_hash = ${ipHash} AND created_at > now() - interval '1 hour'`) as { n: number }[];
  if (rows[0].n >= ASKS_PER_HOUR) {
    throw new UserError("That's a lot of questions in one hour. Take a breather and try again soon.", 429);
  }
}

export async function createWorkspace(opts: { name?: string; demo: boolean; ipHash: string }) {
  const rows = (await sql`
    SELECT count(*)::int AS n FROM workspaces
    WHERE creator_ip_hash = ${opts.ipHash} AND created_at > now() - interval '1 hour'`) as { n: number }[];
  if (rows[0].n >= WORKSPACES_PER_HOUR) throw new UserError("Too many workspaces created from here. Try again later.", 429);

  const key = randomBytes(18).toString("base64url");
  const name = opts.demo ? DEMO_NAME : (opts.name?.trim().slice(0, 80) || "My team");
  const created = (await sql`
    INSERT INTO workspaces (key, name, is_demo, creator_ip_hash)
    VALUES (${key}, ${name}, ${opts.demo}, ${opts.ipHash})
    RETURNING id, key, name, is_demo`) as Pick<Workspace, "id" | "key" | "name" | "is_demo">[];
  if (opts.demo) await seedDemo(created[0].id);
  return { key: created[0].key, name: created[0].name, is_demo: created[0].is_demo };
}

export interface AskView {
  id: number;
  question: string;
  answer: string | null;
  confidence: string | null;
  verdict: string | null;
  grade: number | null;
  grade_reason: string | null;
  citations: { id: number; title: string; author: string; status: string }[];
  heads_ups: { text: string; note_id: number; note_title?: string }[];
  issues: { type: string; note_ids: number[]; detail: string }[];
  asker: string;
  channel: string;
  model: string | null;
  cost_usd: number | null;
  latency_ms: number | null;
  feedback: string | null;
  heal: { id: number; status: string; diagnosis: string | null } | null;
  recall: {
    id: number;
    heal_id: number;
    status: string;
    change_summary: string | null;
    new_answer: string | null;
    new_grade: number | null;
    new_verdict: string | null;
    acknowledged_at: string | null;
  } | null;
  created_at: string;
}

export async function askViews(ws: Workspace, where: { id?: number; limit?: number }): Promise<AskView[]> {
  const rows = (await sql`
    SELECT a.*, h.status AS heal_status, h.diagnosis AS heal_diagnosis,
           (SELECT sum(cost_usd)::float FROM llm_calls c WHERE c.ask_id = a.id AND c.purpose IN ('answer', 'grade')) AS cost_usd,
           (SELECT to_jsonb(rec) FROM (
              SELECT r.id, r.heal_id, r.status, r.change_summary, r.new_answer, r.new_grade, r.new_verdict, r.acknowledged_at
              FROM recalls r
              WHERE r.ask_id = a.id
              ORDER BY r.created_at DESC LIMIT 1
           ) rec) AS recall
    FROM asks a LEFT JOIN heals h ON h.id = a.heal_id
    WHERE a.workspace_id = ${ws.id} AND (${where.id ?? null}::int IS NULL OR a.id = ${where.id ?? null})
    ORDER BY a.created_at DESC LIMIT ${where.limit ?? 50}`) as Record<string, any>[];

  const noteIds = [...new Set(rows.flatMap((r) => [...r.cited_note_ids, ...r.heads_ups.map((h: { note_id: number }) => h.note_id)]))];
  const notes = new Map((await notesByIds(ws.id, noteIds)).map((n) => [n.id, n]));

  return rows.map((r) => ({
    id: r.id,
    question: r.question,
    answer: r.answer,
    confidence: r.confidence,
    verdict: r.verdict,
    grade: r.grade,
    grade_reason: r.grade_reason,
    citations: r.cited_note_ids
      .map((id: number) => notes.get(id))
      .filter(Boolean)
      .map((n: any) => ({ id: n.id, title: n.title, author: n.author, status: n.status })),
    heads_ups: r.heads_ups.map((h: { text: string; note_id: number }) => ({ ...h, note_title: notes.get(h.note_id)?.title })),
    issues: r.issues,
    asker: r.asker,
    channel: r.channel,
    model: r.model,
    cost_usd: r.cost_usd,
    latency_ms: r.latency_ms,
    feedback: r.feedback,
    heal: r.heal_id ? { id: r.heal_id, status: r.heal_status, diagnosis: r.heal_diagnosis } : null,
    recall: r.recall ?? null,
    created_at: r.created_at,
  }));
}

/** Ask a question: retrieve, answer, grade, and open a healing case if needed. */
export async function askQuestion(
  ws: Workspace,
  question: string,
  opts: { asker: string; channel: "web" | "mcp" | "api"; ipHash: string; kick: Kick },
): Promise<AskView> {
  const q = question.trim();
  if (q.length < 3) throw new UserError("Ask a question first.");
  if (q.length > 2000) throw new UserError("That question is too long (2,000 characters max).");
  await rateLimitAsks(opts.ipHash);

  const asker = opts.asker.trim().slice(0, 60) || opts.channel;
  const inserted = (await sql`
    INSERT INTO asks (workspace_id, question, asker, channel, ip_hash)
    VALUES (${ws.id}, ${q}, ${asker}, ${opts.channel}, ${opts.ipHash}) RETURNING id`) as { id: number }[];
  const askId = inserted[0].id;

  try {
    const run = await runAnswer(ws, q, { asker, askId });
    await sql`
      UPDATE asks SET answer = ${run.output.answer}, confidence = ${run.output.confidence},
        cited_note_ids = ${run.output.cited_note_ids}::int[], retrieved_note_ids = ${run.notes.map((n) => n.id)}::int[],
        heads_ups = ${JSON.stringify(run.output.heads_ups)}::jsonb, issues = ${JSON.stringify(run.output.issues)}::jsonb,
        model = ${run.model}, effort = ${run.effort}, grade = ${run.grade.score}, verdict = ${run.grade.verdict},
        grade_reason = ${run.grade.reason}, latency_ms = ${run.latencyMs}
      WHERE id = ${askId}`;
    const trigger = healTrigger(run);
    if (trigger) {
      const heal = await openHeal(ws, askId, trigger.trigger, trigger.detail);
      if (heal.created) await opts.kick(heal.id);
    }
  } catch (error) {
    console.error("ask failed", askId, error);
    const message =
      rateLimited(error) ? "AI Gateway rate limit reached." : error instanceof BudgetExceededError
        ? `The demo's AI budget for this ${error.window} is used up, so UnderStudy is resting. Please come back ${error.window === "day" ? "tomorrow" : "next month"}.`
        : error instanceof ModelOutputError
          ? "The model couldn't produce an answer for this one."
          : "Something went wrong answering this. Please try again.";
    await sql`UPDATE asks SET answer = NULL, verdict = 'error', grade_reason = ${message} WHERE id = ${askId}`;
  }
  return (await askViews(ws, { id: askId }))[0];
}

async function reopen(ws: Workspace, askId: number, trigger: HealTrigger, detail: string, kick: Kick) {
  const heal = await openHeal(ws, askId, trigger, detail);
  await kick(heal.id);
  return heal.id;
}

/** Thumbs up/down from a person; a thumbs-down (with or without a correction) opens a healing case. */
export async function giveFeedback(
  ws: Workspace,
  askId: number,
  feedback: "up" | "down",
  correction: string | null,
  kick: Kick,
): Promise<number | null> {
  const fixed = correction?.trim().slice(0, 4000) || null;
  const rows = await sql`
    UPDATE asks SET feedback = ${feedback}, correction = COALESCE(${fixed}, correction)
    WHERE id = ${askId} AND workspace_id = ${ws.id} RETURNING id`;
  if (!rows.length) throw new UserError("No such question.", 404);
  if (feedback === "up") return null;
  return reopen(ws, askId, "feedback", fixed ? `A person said the answer was wrong: ${fixed}` : "A person marked the answer as wrong.", kick);
}

/** An AI agent reports that an answer turned out to be wrong. */
export async function reportProblem(
  ws: Workspace,
  askId: number,
  problem: string,
  correctAnswer: string | null,
  reporter: string,
  kick: Kick,
): Promise<number> {
  const correction = [problem.trim(), correctAnswer?.trim() ? `Correct answer: ${correctAnswer.trim()}` : null]
    .filter(Boolean)
    .join("\n")
    .slice(0, 4000);
  const rows = await sql`
    UPDATE asks SET correction = ${correction} WHERE id = ${askId} AND workspace_id = ${ws.id} RETURNING id`;
  if (!rows.length) throw new UserError(`No question with id ${askId} in this workspace.`, 404);
  return reopen(ws, askId, "agent_report", `${reporter.slice(0, 60)} reported: ${problem.slice(0, 500)}`, kick);
}

export async function billSummary(ws: Workspace) {
  const [totals] = (await sql`
    SELECT coalesce(sum(cost_usd), 0)::float AS spend,
           count(*)::int AS calls,
           coalesce(sum(input_tokens), 0)::int AS input_tokens,
           coalesce(sum(output_tokens), 0)::int AS output_tokens,
           coalesce(sum(cost_usd) FILTER (WHERE purpose IN ('diagnose', 'retest', 'retest_grade', 'recall', 'recall_grade')), 0)::float AS healing_spend,
           count(*) FILTER (WHERE cost_usd IS NULL)::int AS unpriced_calls
    FROM llm_calls WHERE workspace_id = ${ws.id}`) as Record<string, number>[];
  const [answers] = (await sql`
    SELECT count(*)::int AS total,
           count(*) FILTER (WHERE verdict = 'grounded')::int AS grounded,
           count(*) FILTER (WHERE heal_id IS NOT NULL)::int AS flagged
    FROM asks WHERE workspace_id = ${ws.id} AND NOT (model IS NULL AND asker = ${HISTORY_ASKER})`) as Record<string, number>[];
  const [heals] = (await sql`
    SELECT count(*) FILTER (WHERE status = 'applied')::int AS applied,
           count(*) FILTER (WHERE status IN ('ready', 'needs_input'))::int AS waiting
    FROM heals WHERE workspace_id = ${ws.id}`) as Record<string, number>[];
  const byPurpose = await sql`
    SELECT purpose, count(*)::int AS calls, coalesce(sum(cost_usd), 0)::float AS spend
    FROM llm_calls WHERE workspace_id = ${ws.id} GROUP BY purpose ORDER BY spend DESC`;
  const byAsker = await sql`
    SELECT coalesce(asker, 'unknown') AS asker, count(*)::int AS calls, coalesce(sum(cost_usd), 0)::float AS spend
    FROM llm_calls WHERE workspace_id = ${ws.id} GROUP BY 1 ORDER BY spend DESC LIMIT 12`;
  const byModel = await sql`
    SELECT model, provider, count(*)::int AS calls, coalesce(sum(input_tokens), 0)::int AS input_tokens,
           coalesce(sum(output_tokens), 0)::int AS output_tokens, sum(cost_usd)::float AS spend
    FROM llm_calls WHERE workspace_id = ${ws.id} GROUP BY model, provider ORDER BY spend DESC NULLS LAST`;
  const items = await sql`
    SELECT c.id, c.purpose, c.asker, c.provider, c.model, c.input_tokens, c.output_tokens, c.cost_usd::float AS cost_usd,
           c.latency_ms, c.ok, c.ask_id, c.heal_id, c.created_at, a.question
    FROM llm_calls c LEFT JOIN asks a ON a.id = c.ask_id
    WHERE c.workspace_id = ${ws.id} ORDER BY c.created_at DESC LIMIT 100`;

  return {
    totals,
    answers,
    heals,
    cost_per_grounded_answer: answers.grounded ? totals.spend / answers.grounded : null,
    by_purpose: byPurpose,
    by_asker: byAsker,
    by_model: byModel,
    items,
    note: "Costs are estimated from token counts and list prices; AI Gateway bills your Netlify credits.",
  };
}

/** What changed recently: new or retired notes and applied fixes. For agents starting a session. */
export async function whatsNew(ws: Workspace, days: number) {
  const span = Math.max(1, Math.min(90, Math.round(days)));
  const notes = await sql`
    SELECT id, title, author, status, origin, replaced_by, to_char(effective_date, 'YYYY-MM-DD') AS effective_date,
           left(body, 400) AS summary, updated_at
    FROM notes WHERE workspace_id = ${ws.id} AND status IN ('active', 'stale')
      AND ((origin <> 'seed' AND updated_at > now() - make_interval(days => ${span}::int))
           OR effective_date > current_date - ${span}::int)
    ORDER BY coalesce(effective_date, updated_at::date) DESC, updated_at DESC LIMIT 25`;
  const fixes = await sql`
    SELECT h.id, h.diagnosis, h.explanation, h.resolved_at, a.question
    FROM heals h LEFT JOIN asks a ON a.id = h.ask_id
    WHERE h.workspace_id = ${ws.id} AND h.status = 'applied' AND h.resolved_at > now() - make_interval(days => ${span}::int)
    ORDER BY h.resolved_at DESC LIMIT 15`;
  const recalls = await sql`
    SELECT r.id, r.heal_id, r.ask_id, r.status, r.change_summary, r.new_answer, r.acknowledged_at, r.updated_at,
           a.question, a.asker, a.channel
    FROM recalls r JOIN asks a ON a.id = r.ask_id
    WHERE r.workspace_id = ${ws.id} AND r.created_at > now() - make_interval(days => ${span}::int)
    ORDER BY CASE r.status WHEN 'changed' THEN 0 ELSE 1 END, r.updated_at DESC LIMIT 15`;
  return { days: span, notes, fixes, recalls };
}

/** Gaps UnderStudy couldn't fill on its own: they need a person (or an agent that knows). */
export async function openQuestions(ws: Workspace) {
  return sql`
    SELECT h.id, h.fix->>'expert_question' AS expert_question, h.explanation, a.question AS original_question, h.created_at
    FROM heals h LEFT JOIN asks a ON a.id = h.ask_id
    WHERE h.workspace_id = ${ws.id} AND h.status = 'needs_input'
    ORDER BY h.created_at DESC LIMIT 20`;
}
