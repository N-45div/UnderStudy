import { getDatabase } from "@netlify/database";

let instance: ReturnType<typeof getDatabase> | null = null;

/** Netlify Database client; picks the right branch (production, deploy preview, local). */
export function db() {
  instance ??= getDatabase();
  return instance;
}

export const sql = (strings: TemplateStringsArray, ...values: unknown[]) =>
  db().sql(strings, ...(values as never[]));

/** A trusted SQL fragment (column lists etc.). Never pass user input here. */
export const raw = (fragment: string) => db().sql.raw(fragment);
