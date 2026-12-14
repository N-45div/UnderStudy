import { z } from "zod";
import { sql } from "./db.ts";
import { GRADER_MODEL, runAnswer } from "./answer.ts";
import { type Workspace } from "./knowledge.ts";
import { BudgetExceededError, callJson, ModelOutputError, rateLimited } from "./llm/index.ts";

export type RecallStatus = "queued" | "running" | "unchanged" | "changed" | "failed";

export interface RecallView {
  id: number;
  heal_id: number;
  ask_id: number;
  question: string;
  asker: string;
  channel: string;
  ask_created_at: string;
  previous_answer: string | null;
  previous_grade: number | null;
  previous_verdict: string | null;
  retired_note_ids: number[];
  status: RecallStatus;
  new_answer: string | null;
  new_cited_note_ids: number[];
  new_grade: number | null;
  new_verdict: string | null;
  new_grade_reason: string | null;
  change_summary: string | null;
  acknowledged_at: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
}

const RecallCompareSchema = z.object({
  materially_changed: z
    .boolean()
    .describe("True if the conclusion, numbers, owner, eligibility, or actionable guidance changed; false if both answers give the same substantive guidance."),
  summary: z
    .string()
    .describe("One plain sentence stating what changed for the caller, or confirming that the earlier answer still holds."),
});

const COMPARE_SYSTEM = `You compare an earlier answer a team or AI agent received with a fresh answer produced after the team's knowledge base was updated.

Rules:
- Mark materially_changed true ONLY when a person or agent acting on the earlier answer would do something different now (different yes/no conclusion, different number/limit/window, different owner/approver, new exception, or corrected fact).
- Mark materially_changed false if both answers give the same substantive conclusion and only wording or source attribution changed.
- Write summary as one direct, plain sentence (no markdown, no note ids).`;

interface ClaimedRecall {
  id: number;
  workspace_id: string;
  heal_id: number;
  ask_id: number;
  question: string;
  previous_answer: string | null;
}

async function recheckOne(ws: Workspace, row: ClaimedRecall) {
  try {
    const run = await runAnswer(ws, row.question, {
      asker: "understudy-recall",
      askId: row.ask_id,
      healId: row.heal_id,
      purposes: ["recall", "recall_grade"],
    });

    const { data: cmp } = await callJson(
      {
        model: GRADER_MODEL,
        system: COMPARE_SYSTEM,
        effort: "low",
        maxTokens: 1000,
        schema: RecallCompareSchema,
        prompt: [
          `<question>\n${row.question}\n</question>`,
          `<previous_answer>\n${row.previous_answer ?? "(none)"}\n</previous_answer>`,
          `<updated_answer>\n${run.output.answer}\n</updated_answer>`,
        ].join("\n\n"),
      },
      { workspaceId: ws.id, purpose: "recall_grade", askId: row.ask_id, healId: row.heal_id, asker: "understudy-recall" },
    );

    const status: RecallStatus = cmp.materially_changed ? "changed" : "unchanged";
    await sql`
      UPDATE recalls SET
        status = ${status},
        new_answer = ${run.output.answer},
        new_cited_note_ids = ${run.output.cited_note_ids}::int[],
        new_grade = ${run.grade.score},
        new_verdict = ${run.grade.verdict},
        new_grade_reason = ${run.grade.reason},
        change_summary = ${cmp.summary.slice(0, 600)},
        error = NULL,
        updated_at = now()
      WHERE id = ${row.id}`;
  } catch (error) {
    const message =
      rateLimited(error) ? "AI Gateway rate limit reached." : error instanceof ModelOutputError || error instanceof BudgetExceededError
        ? error.message
        : "Something went wrong while rechecking this answer. Try again.";
    console.error("recall recheck failed", row.id, error);
    await sql`UPDATE recalls SET status = 'failed', error = ${message}, updated_at = now() WHERE id = ${row.id}`;
  }
}

/** Claim and recheck queued recalls for a heal (or one specific recall). */
export async function runRecalls(opts: { healId?: number; recallId?: number }): Promise<void> {
  const claimed = opts.recallId
    ? ((await sql`
        UPDATE recalls r SET status = 'running', error = NULL, updated_at = now()
        FROM asks a
        WHERE r.id = ${opts.recallId} AND r.status = 'queued' AND a.id = r.ask_id
        RETURNING r.id, r.workspace_id, r.heal_id, r.ask_id, a.question, a.answer AS previous_answer`) as ClaimedRecall[])
    : opts.healId
      ? ((await sql`
          UPDATE recalls r SET status = 'running', error = NULL, updated_at = now()
          FROM asks a
          WHERE r.heal_id = ${opts.healId} AND r.status = 'queued' AND a.id = r.ask_id
          RETURNING r.id, r.workspace_id, r.heal_id, r.ask_id, a.question, a.answer AS previous_answer`) as ClaimedRecall[])
      : [];
  if (!claimed.length) return;

  const ws = (await sql`SELECT * FROM workspaces WHERE id = ${claimed[0].workspace_id}`)[0] as Workspace | undefined;
  if (!ws) return;

  // Run sequentially to stay gentle on AI Gateway rate limits and stop cleanly if budget runs out.
  for (const row of claimed) {
    await recheckOne(ws, row);
  }
}

/** List recalled answers for a workspace, optionally filtered by heal, ask, or asker. */
export async function listRecalls(
  ws: Workspace,
  filter: { healId?: number; healIds?: number[]; askId?: number; askIds?: number[]; asker?: string; limit?: number } = {},
): Promise<RecallView[]> {
  const rows = (await sql`
    SELECT r.id, r.heal_id, r.ask_id, r.retired_note_ids, r.status,
           r.new_answer, r.new_cited_note_ids, r.new_grade, r.new_verdict, r.new_grade_reason,
           r.change_summary, r.acknowledged_at, r.error, r.created_at, r.updated_at,
           a.question, a.asker, a.channel, a.created_at AS ask_created_at,
           a.answer AS previous_answer, a.grade AS previous_grade, a.verdict AS previous_verdict
    FROM recalls r
    JOIN asks a ON a.id = r.ask_id
    WHERE r.workspace_id = ${ws.id}
      AND (${filter.healId ?? null}::int IS NULL OR r.heal_id = ${filter.healId ?? null})
      AND (${filter.healIds?.length ? filter.healIds : null}::int[] IS NULL OR r.heal_id = ANY(${filter.healIds ?? []}::int[]))
      AND (${filter.askId ?? null}::int IS NULL OR r.ask_id = ${filter.askId ?? null})
      AND (${filter.askIds?.length ? filter.askIds : null}::int[] IS NULL OR r.ask_id = ANY(${filter.askIds ?? []}::int[]))
      AND (${filter.asker ?? null}::text IS NULL OR lower(a.asker) LIKE '%' || lower(${filter.asker ?? ""}) || '%')
    ORDER BY CASE r.status WHEN 'changed' THEN 0 WHEN 'running' THEN 1 WHEN 'queued' THEN 1 WHEN 'failed' THEN 2 ELSE 3 END,
             r.created_at DESC
    LIMIT ${filter.limit ?? 50}`) as RecallView[];
  return rows;
}

export async function acknowledgeRecall(ws: Workspace, recallId: number): Promise<boolean> {
  const rows = await sql`
    UPDATE recalls SET acknowledged_at = now(), updated_at = now()
    WHERE id = ${recallId} AND workspace_id = ${ws.id} AND acknowledged_at IS NULL
    RETURNING id`;
  return rows.length > 0;
}

export async function retryRecall(ws: Workspace, recallId: number): Promise<boolean> {
  const rows = await sql`
    UPDATE recalls SET status = 'queued', error = NULL, updated_at = now()
    WHERE id = ${recallId} AND workspace_id = ${ws.id} AND status = 'failed'
    RETURNING id`;
  return rows.length > 0;
}
