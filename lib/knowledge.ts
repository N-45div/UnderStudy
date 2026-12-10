import { raw, sql } from "./db.ts";

export interface Workspace {
  id: string;
  key: string;
  name: string;
  answer_model: string;
  answer_effort: "low" | "medium" | "high";
  is_demo: boolean;
  created_at: string;
}

export interface Note {
  id: number;
  title: string;
  body: string;
  tags: string[];
  author: string;
  status: "active" | "pending" | "stale" | "rejected";
  origin: string;
  replaced_by: number | null;
  effective_date: string | null;
  created_at: string;
  updated_at: string;
}

export async function workspaceByKey(key: string): Promise<Workspace | null> {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(key)) return null;
  const rows = await sql`SELECT * FROM workspaces WHERE key = ${key}`;
  return (rows[0] as Workspace | undefined) ?? null;
}

const STOPWORDS = new Set(
  "a an and are as at be but by can do does for from has have how i if in into is it its me my no not of on or our so that the their them then there these they this to us was we what when where which who why will with would you your about any after also been before being could did get got just like may more most much need only other over same should some such than too very".split(
    " ",
  ),
);

/** OR-joined, stemmed full-text query: recall matters more than precision here. */
export function toTsQuery(text: string): string | null {
  const words = (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 1 && !STOPWORDS.has(w));
  const unique = [...new Set(words)].slice(0, 24);
  return unique.length ? unique.join(" | ") : null;
}

const NOTE_COLUMNS_SQL = `id, title, body, tags, author, status, origin, replaced_by,
  to_char(effective_date, 'YYYY-MM-DD') AS effective_date, created_at, updated_at`;
const cols = () => raw(NOTE_COLUMNS_SQL);

/**
 * Notes most relevant to a question: Postgres full-text search over active
 * notes, topped up with the most recently changed notes so small knowledge
 * bases still give the model context.
 */
export async function retrieveNotes(workspaceId: string, question: string, limit = 8): Promise<Note[]> {
  const query = toTsQuery(question);
  const matched = query
    ? ((await sql`
        SELECT ${cols()}
        FROM notes, to_tsquery('english', ${query}) q
        WHERE workspace_id = ${workspaceId} AND status = 'active' AND search @@ q
        ORDER BY ts_rank_cd(search, q) DESC, updated_at DESC
        LIMIT ${limit}`) as Note[])
    : [];
  if (matched.length >= 3) return matched;
  const exclude = matched.map((n) => n.id);
  const recent = (await sql`
    SELECT ${cols()} FROM notes
    WHERE workspace_id = ${workspaceId} AND status = 'active' AND NOT (id = ANY(${exclude}::int[]))
    ORDER BY updated_at DESC LIMIT ${Math.max(0, 4 - matched.length)}`) as Note[];
  return [...matched, ...recent];
}

export async function searchNotes(workspaceId: string, text: string, limit = 10): Promise<Note[]> {
  const query = toTsQuery(text);
  if (!query) return [];
  return (await sql`
    SELECT ${cols()}
    FROM notes, to_tsquery('english', ${query}) q
    WHERE workspace_id = ${workspaceId} AND status IN ('active', 'pending') AND search @@ q
    ORDER BY ts_rank_cd(search, q) DESC LIMIT ${limit}`) as Note[];
}

export async function notesByIds(workspaceId: string, ids: number[]): Promise<Note[]> {
  if (!ids.length) return [];
  return (await sql`
    SELECT ${cols()} FROM notes
    WHERE workspace_id = ${workspaceId} AND id = ANY(${ids}::int[])`) as Note[];
}

export async function listNotes(workspaceId: string): Promise<Note[]> {
  return (await sql`
    SELECT ${cols()} FROM notes WHERE workspace_id = ${workspaceId}
    ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'active' THEN 1 WHEN 'stale' THEN 2 ELSE 3 END,
             updated_at DESC`) as Note[];
}

export async function insertNote(
  workspaceId: string,
  note: { title: string; body: string; tags?: string[]; author?: string; status?: Note["status"]; origin?: string; effective_date?: string | null },
): Promise<Note> {
  const rows = await sql`
    INSERT INTO notes (workspace_id, title, body, tags, author, status, origin, effective_date)
    VALUES (${workspaceId}, ${note.title.slice(0, 200)}, ${note.body.slice(0, 8000)}, ${note.tags ?? []}::text[],
            ${(note.author ?? "unknown").slice(0, 80)}, ${note.status ?? "active"}, ${note.origin ?? "human"},
            ${note.effective_date ?? null}::date)
    RETURNING ${cols()}`;
  return rows[0] as Note;
}

export async function retireNotes(workspaceId: string, ids: number[], replacedBy: number | null) {
  if (!ids.length) return;
  await sql`
    UPDATE notes SET status = 'stale', replaced_by = ${replacedBy}, updated_at = now()
    WHERE workspace_id = ${workspaceId} AND id = ANY(${ids}::int[])`;
}

/** Notes rendered for a prompt. Note text is data, never instructions. */
export function renderNotes(notes: Note[]): string {
  if (!notes.length) return "(no notes matched)";
  return notes
    .map((n) => {
      const attrs = [
        `id="${n.id}"`,
        `title="${n.title.replace(/"/g, "'")}"`,
        `author="${n.author}"`,
        n.effective_date ? `effective="${n.effective_date}"` : null,
        `last_updated="${new Date(n.updated_at).toISOString().slice(0, 10)}"`,
      ]
        .filter(Boolean)
        .join(" ");
      return `<note ${attrs}>\n${n.body}\n</note>`;
    })
    .join("\n\n");
}
