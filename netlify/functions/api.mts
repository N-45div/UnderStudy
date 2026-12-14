import type { Config, Context } from "@netlify/functions";
import { sql } from "../../lib/db.ts";
import { applyHeal, provideExpertInput, rejectHeal, retryHeal } from "../../lib/heal.ts";
import { insertNote, listNotes, workspaceByKey, type Workspace } from "../../lib/knowledge.ts";
import { acknowledgeRecall, listRecalls, retryRecall } from "../../lib/recall.ts";
import { DEMO_QUESTIONS } from "../../lib/seed.ts";
import {
  askQuestion,
  askViews,
  billSummary,
  createWorkspace,
  giveFeedback,
  hashIp,
  kickRecallVia,
  kickVia,
  UserError,
  whatsNew,
} from "../../lib/service.ts";
import { healViews, workspaceSummary } from "../../lib/views.ts";

type Handler = (args: { req: Request; ws: Workspace; id: number; body: any; ctx: Context }) => Promise<unknown>;

const str = (value: unknown, field: string, max = 8000): string => {
  if (typeof value !== "string" || !value.trim()) throw new UserError(`"${field}" is required.`);
  return value.trim().slice(0, max);
};

// Routes under /api/w/:key/...
const routes: Record<string, Handler> = {
  "GET ": ({ ws }) => workspaceSummary(ws),
  "GET asks": ({ ws }) => askViews(ws, { limit: 50 }),
  "POST asks": ({ req, ws, body, ctx }) =>
    askQuestion(ws, str(body.question, "question", 2000), {
      asker: typeof body.asker === "string" ? body.asker : "web",
      channel: "web",
      ipHash: hashIp(ctx.ip),
      kick: kickVia(new URL(req.url).origin),
    }),
  "GET asks/:id": async ({ ws, id }) => (await askViews(ws, { id }))[0] ?? null,
  "POST asks/:id/feedback": async ({ req, ws, id, body }) => {
    if (body.feedback !== "up" && body.feedback !== "down") throw new UserError('"feedback" must be "up" or "down".');
    const healId = await giveFeedback(ws, id, body.feedback, typeof body.correction === "string" ? body.correction : null, kickVia(new URL(req.url).origin));
    return { heal_id: healId };
  },
  "GET notes": ({ ws }) => listNotes(ws.id),
  "POST notes": ({ ws, body }) =>
    insertNote(ws.id, {
      title: str(body.title, "title", 200),
      body: str(body.body, "body"),
      author: typeof body.author === "string" && body.author.trim() ? body.author : "web",
      tags: Array.isArray(body.tags) ? body.tags.filter((t: unknown) => typeof t === "string").slice(0, 10) : [],
      effective_date: new Date().toISOString().slice(0, 10),
    }),
  "POST notes/:id/status": async ({ ws, id, body }) => {
    if (!["active", "stale", "rejected"].includes(body.status)) throw new UserError('"status" must be active, stale or rejected.');
    const rows = await sql`
      UPDATE notes SET status = ${body.status}, updated_at = now()
      WHERE id = ${id} AND workspace_id = ${ws.id} RETURNING id, status`;
    if (!rows.length) throw new UserError("No such note.", 404);
    return rows[0];
  },
  "GET heals": ({ ws }) => healViews(ws, { limit: 50 }),
  "GET heals/:id": async ({ ws, id }) => (await healViews(ws, { id }))[0] ?? null,
  "POST heals/:id/approve": async ({ req, ws, id, body }) => {
    const approver = typeof body.approver === "string" && body.approver.trim() ? body.approver.trim().slice(0, 60) : "a teammate";
    const applied = await applyHeal(ws, id, approver);
    if (!applied.ok) throw new UserError("This fix isn't waiting for approval.", 409);
    if (applied.recallCount > 0) await kickRecallVia(new URL(req.url).origin)({ healId: id });
    return (await healViews(ws, { id }))[0];
  },
  "POST heals/:id/reject": async ({ ws, id }) => {
    if (!(await rejectHeal(ws, id))) throw new UserError("This case can't be rejected now.", 409);
    return (await healViews(ws, { id }))[0];
  },
  "POST heals/:id/input": async ({ req, ws, id, body }) => {
    const name = typeof body.name === "string" && body.name.trim() ? body.name : "an expert";
    const title = typeof body.title === "string" && body.title.trim() ? body.title : null;
    if (!(await provideExpertInput(ws, id, str(body.text, "text", 4000), name, title))) {
      throw new UserError("This case isn't waiting for input.", 409);
    }
    await kickVia(new URL(req.url).origin)(id);
    return (await healViews(ws, { id }))[0];
  },
  "POST heals/:id/retry": async ({ req, ws, id }) => {
    if (!(await retryHeal(ws, id))) throw new UserError("Only failed cases can be retried.", 409);
    await kickVia(new URL(req.url).origin)(id);
    return (await healViews(ws, { id }))[0];
  },
  "GET recalls": ({ req, ws }) => {
    const asker = new URL(req.url).searchParams.get("asker") || undefined;
    return listRecalls(ws, { asker, limit: 50 });
  },
  "POST recalls/:id/ack": async ({ ws, id }) => {
    if (!(await acknowledgeRecall(ws, id))) throw new UserError("This recall is already acknowledged or missing.", 409);
    return (await listRecalls(ws, { limit: 50 })).find((r) => r.id === id) ?? { id, acknowledged: true };
  },
  "POST recalls/:id/retry": async ({ req, ws, id }) => {
    if (!(await retryRecall(ws, id))) throw new UserError("Only failed recalls can be retried.", 409);
    await kickRecallVia(new URL(req.url).origin)({ recallId: id });
    return (await listRecalls(ws, { limit: 50 })).find((r) => r.id === id) ?? { id, status: "queued" };
  },
  "GET bill": ({ ws }) => billSummary(ws),
  "GET whats-new": ({ req, ws }) => whatsNew(ws, Number(new URL(req.url).searchParams.get("days") ?? 7)),
};

async function route(req: Request, ctx: Context): Promise<unknown> {
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};

  if (parts[0] === "meta" && req.method === "GET") {
    return { demo_questions: DEMO_QUESTIONS };
  }
  if (parts[0] === "workspaces" && req.method === "POST") {
    return createWorkspace({ name: body.name, demo: body.demo === true, ipHash: hashIp(ctx.ip) });
  }
  if (parts[0] !== "w" || !parts[1]) throw new UserError("Not found.", 404);

  const ws = await workspaceByKey(parts[1]);
  if (!ws) throw new UserError("Unknown workspace.", 404);
  const rest = parts.slice(2);
  const id = rest[1] && /^\d+$/.test(rest[1]) ? Number(rest[1]) : NaN;
  const pattern = rest.map((p, i) => (i === 1 && !Number.isNaN(id) ? ":id" : p)).join("/");
  const handler = routes[`${req.method} ${pattern}`];
  if (!handler) throw new UserError("Not found.", 404);
  return handler({ req, ws, id, body, ctx });
}

export default async (req: Request, ctx: Context) => {
  try {
    const result = await route(req, ctx);
    return Response.json(result, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof UserError) return Response.json({ error: error.message }, { status: error.status });
    console.error("api error", error);
    return Response.json({ error: "Something went wrong on our side." }, { status: 500 });
  }
};

export const config: Config = {
  path: ["/api/meta", "/api/workspaces", "/api/w/*"],
};
