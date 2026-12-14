import type { Config } from "@netlify/functions";
import { runRecalls } from "../../lib/recall.ts";

// Background function: answers 202 at once and rechecks past answers whose
// cited notes were retired by an approved fix.
export default async (req: Request) => {
  const body = (await req.json().catch(() => null)) as { heal_id?: unknown; recall_id?: unknown } | null;
  const healId = Number(body?.heal_id);
  const recallId = Number(body?.recall_id);
  if (Number.isInteger(recallId) && recallId > 0) {
    await runRecalls({ recallId });
  } else if (Number.isInteger(healId) && healId > 0) {
    await runRecalls({ healId });
  }
};

export const config: Config = {
  path: "/api/recall-run",
  method: "POST",
  background: true,
};
