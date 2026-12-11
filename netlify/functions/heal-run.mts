import type { Config } from "@netlify/functions";
import { runHeal } from "../../lib/heal.ts";

// Background function: answers 202 at once and runs for up to 15 minutes.
// Safe to call repeatedly: runHeal only claims cases that are still queued.
export default async (req: Request) => {
  const body = (await req.json().catch(() => null)) as { heal_id?: unknown } | null;
  const healId = Number(body?.heal_id);
  if (!Number.isInteger(healId) || healId <= 0) return;
  await runHeal(healId);
};

export const config: Config = {
  path: "/api/heal-run",
  method: "POST",
  background: true,
};
