import type { AskView, billSummary, createWorkspace } from "../lib/service"
import type { Stage, workspaceSummary } from "../lib/views"
import type { Note } from "../lib/knowledge"
import type { Fix, HealStatus, HealTest, HealTrigger } from "../lib/heal"

export type { AskView as Ask, Note, HealStatus }
export type Summary = Awaited<ReturnType<typeof workspaceSummary>>
export type Suggestion = { question: string; expect: string }

export interface Heal {
  id: number
  ask_id: number | null
  question: string | null
  original_answer: string | null
  asker: string | null
  trigger: HealTrigger
  trigger_detail: string | null
  status: HealStatus
  diagnosis: string | null
  explanation: string | null
  fix: Fix | null
  target_notes: Pick<Note, "id" | "title" | "body" | "author" | "status" | "effective_date">[]
  expert_input: string | null
  expert_name: string | null
  test: HealTest | null
  error: string | null
  cost_usd: number
  stages: Stage[]
  retrieval: string | null
  created_at: string
  updated_at: string
  resolved_at: string | null
}

type Charges = { calls: number; spend: number }
type Tokens = { input_tokens: number; output_tokens: number }
type Model = { model: string; provider: string }
export type Bill = Pick<Awaited<ReturnType<typeof billSummary>>,
  "totals" | "answers" | "heals" | "cost_per_grounded_answer" | "note"> & {
  by_purpose: (Charges & { purpose: string })[]
  by_asker: (Charges & { asker: string })[]
  by_model: (Model & Tokens & { calls: number; spend: number | null })[]
  items: (Model & Tokens & {
    id: number; purpose: string; asker: string | null; cost_usd: number | null
    latency_ms: number | null; ok: boolean; ask_id: number | null; heal_id: number | null
    created_at: string; question: string | null
  })[]
}
export interface News {
  days: number
  notes: (Pick<Note, "id" | "title" | "author" | "status" | "origin" | "replaced_by" | "effective_date" | "updated_at"> & { summary: string })[]
  fixes: Pick<Heal, "id" | "diagnosis" | "explanation" | "resolved_at" | "question">[]
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

export const limited = (message?: string | null) => /budget|rate limit|too many requests/i.test(message ?? "")
export const showFallback = () => location.replace("/?replay=limit")

async function request<T>(path: string, body?: object): Promise<T> {
  const res = await fetch("/api/" + path, body && {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }).catch(() => { throw new ApiError("Can’t reach UnderStudy. Check your connection and try again.", 0) })
  const data: unknown = await res.json().catch(() => undefined)
  if (!res.ok) {
    if (res.status === 429 && (body || path.endsWith("/heals"))) showFallback()
    const reason = data !== null && typeof data === "object" && "error" in data && typeof data.error === "string" && data.error
    throw new ApiError(reason || (res.status === 429 ? "Too many requests. Try again later." : "Couldn’t complete the request. Try again."), res.status)
  }
  if (data === undefined) throw new ApiError("The API isn’t available. Try again shortly.", res.status)
  return data as T
}

export const create = (demo: boolean, name?: string) =>
  request<Awaited<ReturnType<typeof createWorkspace>>>("workspaces", { demo, name })

export type Decision = "approve" | "reject" | "retry" | "input"
export function client(key: string) {
  const base = "w/" + encodeURIComponent(key) + "/"
  return {
    summary: () => request<Summary>(base),
    meta: () => request<{ demo_questions: Suggestion[] }>("meta"),
    asks: () => request<AskView[]>(base + "asks"),
    answer: (id: number) => request<AskView | null>(base + "asks/" + id),
    ask: (question: string) => request<AskView>(base + "asks", { question }),
    feedback: (id: number, feedback: "up" | "down", correction?: string) =>
      request<{ heal_id: number | null }>(base + `asks/${id}/feedback`, { feedback, correction }),
    heals: () => request<Heal[]>(base + "heals"),
    heal: (id: number) => request<Heal | null>(base + "heals/" + id),
    decide: (id: number, action: Decision, text?: string, name?: string) =>
      request<Heal>(base + `heals/${id}/${action}`, { text, name }),
    notes: () => request<Note[]>(base + "notes"),
    add: (note: Pick<Note, "title" | "body" | "tags" | "author">) => request<Note>(base + "notes", note),
    status: (id: number, status: "active" | "rejected" | "stale") =>
      request<Pick<Note, "id" | "status">>(base + `notes/${id}/status`, { status }),
    news: () => request<News>(base + "whats-new"),
    bill: () => request<Bill>(base + "bill"),
  }
}
export type Client = ReturnType<typeof client>
