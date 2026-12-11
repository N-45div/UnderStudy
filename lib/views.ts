import { sql } from "./db.ts";
import { notesByIds, type Workspace } from "./knowledge.ts";

export async function workspaceSummary(ws: Workspace) {
  const [counts] = (await sql`
    SELECT (SELECT count(*) FROM notes WHERE workspace_id = ${ws.id} AND status = 'active')::int AS notes,
           (SELECT count(*) FROM notes WHERE workspace_id = ${ws.id} AND status = 'pending')::int AS pending_notes,
           (SELECT count(*) FROM asks WHERE workspace_id = ${ws.id})::int AS asks,
           (SELECT count(*) FROM heals WHERE workspace_id = ${ws.id} AND status IN ('ready', 'needs_input'))::int AS heals_waiting,
           (SELECT count(*) FROM heals WHERE workspace_id = ${ws.id} AND status IN ('queued', 'running'))::int AS heals_running,
           (SELECT count(*) FROM heals WHERE workspace_id = ${ws.id} AND status = 'applied')::int AS heals_applied`) as Record<string, number>[];
  return {
    name: ws.name,
    is_demo: ws.is_demo,
    answer_model: ws.answer_model,
    answer_effort: ws.answer_effort,
    created_at: ws.created_at,
    counts,
  };
}

/** Healing cases with everything the UI needs: the question, the fix, the notes it touches, the test. */
export async function healViews(ws: Workspace, where: { id?: number; limit?: number }) {
  const rows = (await sql`
    SELECT h.*, a.question, a.answer AS original_answer, a.asker,
           (SELECT coalesce(sum(cost_usd), 0)::float FROM llm_calls c WHERE c.heal_id = h.id) AS cost_usd
    FROM heals h LEFT JOIN asks a ON a.id = h.ask_id
    WHERE h.workspace_id = ${ws.id} AND (${where.id ?? null}::int IS NULL OR h.id = ${where.id ?? null})
    ORDER BY CASE h.status WHEN 'needs_input' THEN 0 WHEN 'ready' THEN 1 WHEN 'running' THEN 2 WHEN 'queued' THEN 2 ELSE 3 END,
             h.created_at DESC
    LIMIT ${where.limit ?? 50}`) as Record<string, any>[];

  const ids = [...new Set(rows.flatMap((r) => (r.fix?.target_note_ids ?? []) as number[]))];
  const notes = new Map((await notesByIds(ws.id, ids)).map((n) => [n.id, n]));
  return rows.map((r) => ({
    id: r.id,
    ask_id: r.ask_id,
    question: r.question,
    original_answer: r.original_answer,
    asker: r.asker,
    trigger: r.trigger,
    trigger_detail: r.trigger_detail,
    status: r.status,
    diagnosis: r.diagnosis,
    explanation: r.explanation,
    fix: r.fix,
    target_notes: ((r.fix?.target_note_ids ?? []) as number[])
      .map((id) => notes.get(id))
      .filter(Boolean)
      .map((n) => ({ id: n!.id, title: n!.title, body: n!.body, author: n!.author, status: n!.status, effective_date: n!.effective_date })),
    expert_input: r.expert_input,
    expert_name: r.expert_name,
    test: r.test,
    error: r.error,
    cost_usd: r.cost_usd,
    created_at: r.created_at,
    updated_at: r.updated_at,
    resolved_at: r.resolved_at,
  }));
}
