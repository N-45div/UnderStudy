import { sql } from "./db.ts";
import { DEMO_QUESTIONS } from "./seed.ts";
import { notesByIds, toTsQuery, type Workspace } from "./knowledge.ts";
import { listRecalls, type RecallView } from "./recall.ts";

export type Stage = { purpose: string; model: string; calls: number; spend: number | null };

export async function workspaceSummary(ws: Workspace) {
  const [counts] = (await sql`
    SELECT (SELECT count(*) FROM notes WHERE workspace_id = ${ws.id} AND status = 'active')::int AS notes,
           (SELECT count(*) FROM notes WHERE workspace_id = ${ws.id} AND status = 'pending')::int AS pending_notes,
           (SELECT count(*) FROM asks WHERE workspace_id = ${ws.id})::int AS asks,
           (SELECT count(*) FROM heals WHERE workspace_id = ${ws.id} AND status IN ('ready', 'needs_input'))::int AS heals_waiting,
           (SELECT count(*) FROM heals WHERE workspace_id = ${ws.id} AND status IN ('queued', 'running'))::int AS heals_running,
           (SELECT count(*) FROM heals WHERE workspace_id = ${ws.id} AND status = 'applied')::int AS heals_applied,
           (SELECT count(*) FROM recalls WHERE workspace_id = ${ws.id} AND status IN ('queued', 'running'))::int AS recalls_running,
           (SELECT count(*) FROM recalls WHERE workspace_id = ${ws.id} AND status = 'changed' AND acknowledged_at IS NULL)::int AS recalls_changed,
           (SELECT h.id FROM heals h JOIN asks a ON h.ask_id = a.id
            WHERE h.workspace_id = ${ws.id} AND a.question = ${DEMO_QUESTIONS[0].question}
              AND h.status NOT IN ('failed', 'rejected', 'dismissed')
            ORDER BY h.created_at DESC LIMIT 1) AS refund_case_id`) as Record<string, number>[];
  const { refund_case_id, ...totals } = counts;
  return {
    name: ws.name,
    is_demo: ws.is_demo,
    answer_model: ws.answer_model,
    answer_effort: ws.answer_effort,
    created_at: ws.created_at,
    counts: totals,
    refund_case_id: refund_case_id ?? null,
  };
}

/** Healing cases with everything the UI needs: the question, the fix, the notes it touches, the test. */
export async function healViews(ws: Workspace, where: { id?: number; limit?: number }) {
  const rows = (await sql`
    SELECT h.*, a.question, a.answer AS original_answer, a.asker, a.model AS answer_model,
           (SELECT jsonb_agg(to_jsonb(s) - 'first_call' ORDER BY s.first_call) FROM (
              SELECT c.purpose, c.model, count(*)::int AS calls, sum(c.cost_usd)::float AS spend, min(c.id) AS first_call
              FROM llm_calls c
              WHERE c.workspace_id = h.workspace_id AND
                (c.heal_id = h.id OR (c.ask_id = h.ask_id AND c.purpose IN ('answer', 'grade')))
              GROUP BY c.purpose, c.model
           ) s) AS stages,
           (SELECT coalesce(sum(cost_usd), 0)::float FROM llm_calls c WHERE c.heal_id = h.id) AS cost_usd
    FROM heals h LEFT JOIN asks a ON a.id = h.ask_id
    WHERE h.workspace_id = ${ws.id} AND (${where.id ?? null}::int IS NULL OR h.id = ${where.id ?? null})
    ORDER BY CASE h.status WHEN 'needs_input' THEN 0 WHEN 'ready' THEN 1 WHEN 'running' THEN 2 WHEN 'queued' THEN 2 ELSE 3 END,
             h.created_at DESC
    LIMIT ${where.limit ?? 50}`) as Record<string, any>[];

  const ids = [...new Set(rows.flatMap((r) => (r.fix?.target_note_ids ?? []) as number[]))];
  const healIds = rows.map((r) => r.id as number);
  const [notesList, recallsList] = await Promise.all([
    notesByIds(ws.id, ids),
    healIds.length ? listRecalls(ws, { healIds, limit: 100 }) : Promise.resolve([] as RecallView[]),
  ]);
  const notes = new Map(notesList.map((n) => [n.id, n]));
  const recallsByHeal = new Map<number, RecallView[]>();
  for (const rec of recallsList) {
    const list = recallsByHeal.get(rec.heal_id);
    if (list) list.push(rec);
    else recallsByHeal.set(rec.heal_id, [rec]);
  }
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
    stages: (r.stages ?? []) as Stage[],
    retrieval: r.answer_model ? (toTsQuery(r.question) ? "Full-text search" : "Recent notes") : null,
    recalls: recallsByHeal.get(r.id) ?? [],
    created_at: r.created_at,
    updated_at: r.updated_at,
    resolved_at: r.resolved_at,
  }));
}
