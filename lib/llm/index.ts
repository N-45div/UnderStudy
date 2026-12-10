import type { z } from "zod";
import { sql } from "../db.ts";
import { claudeJson } from "./anthropic.ts";
import { geminiJson } from "./gemini.ts";
import { openaiJson } from "./openai.ts";
import { describeSchema } from "./json.ts";
import { estimateCost } from "./prices.ts";
import { ModelOutputError, type CallUsage, type JsonRequest, type JsonResult } from "./types.ts";

export { ModelOutputError } from "./types.ts";
export type { Effort } from "./types.ts";

export type Purpose =
  | "answer"
  | "grade"
  | "diagnose"
  | "retest"
  | "retest_grade"
  | "extract"
  | "audition"
  | "audition_grade";

export interface Ledger {
  workspaceId: string;
  purpose: Purpose;
  askId?: number | null;
  healId?: number | null;
  asker?: string | null;
}

function providerFor(model: string): CallUsage["provider"] {
  if (model.startsWith("claude-")) return "anthropic";
  if (model.startsWith("gemini-")) return "gemini";
  return "openai";
}

async function record(ledger: Ledger, usage: CallUsage, ok: boolean) {
  await sql`
    INSERT INTO llm_calls (workspace_id, ask_id, heal_id, purpose, asker, provider, model,
                           input_tokens, output_tokens, cost_usd, latency_ms, ok)
    VALUES (${ledger.workspaceId}, ${ledger.askId ?? null}, ${ledger.healId ?? null}, ${ledger.purpose},
            ${ledger.asker ?? null}, ${usage.provider}, ${usage.model}, ${usage.inputTokens},
            ${usage.outputTokens}, ${estimateCost(usage.model, usage.inputTokens, usage.outputTokens)},
            ${usage.latencyMs}, ${ok})`;
}

/**
 * One structured call through Netlify AI Gateway, written to the Bill.
 * Claude models use the Anthropic SDK; other providers exist for Audition.
 */
export async function callJson<T extends z.ZodType>(
  req: JsonRequest<T>,
  ledger: Ledger,
): Promise<JsonResult<z.infer<T>>> {
  const provider = providerFor(req.model);
  try {
    let result: JsonResult<z.infer<T>>;
    if (provider === "anthropic") {
      result = await claudeJson(req);
    } else {
      const withSchema = {
        ...req,
        system: `${req.system}\n\nRespond with one JSON object only, matching this JSON schema:\n${describeSchema(req.schema)}`,
      };
      result = provider === "gemini" ? await geminiJson(withSchema) : await openaiJson(withSchema);
    }
    await record(ledger, result.usage, true);
    return result;
  } catch (error) {
    if (error instanceof ModelOutputError && error.usage) await record(ledger, error.usage, false);
    throw error;
  }
}
