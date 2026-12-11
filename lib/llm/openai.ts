// OpenAI models through Netlify AI Gateway, used only by Audition (the
// cross-provider model comparison). OPENAI_API_KEY / OPENAI_BASE_URL are
// injected by the Gateway.
import OpenAI from "openai";
import type { z } from "zod";
import { ModelOutputError, type JsonRequest, type JsonResult } from "./types.ts";
import { parseJsonText } from "./json.ts";

// Created on first use, so a missing provider key only fails calls to that provider.
let instance: OpenAI | null = null;
const client = () => (instance ??= new OpenAI());

export async function openaiJson<T extends z.ZodType>(req: JsonRequest<T>): Promise<JsonResult<z.infer<T>>> {
  const started = Date.now();
  const completion = await client().chat.completions.create({
    model: req.model,
    max_completion_tokens: req.maxTokens ?? 4000,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: req.system },
      { role: "user", content: req.prompt },
    ],
  });
  const usage = {
    provider: "openai" as const,
    model: req.model,
    inputTokens: completion.usage?.prompt_tokens ?? 0,
    outputTokens: completion.usage?.completion_tokens ?? 0,
    latencyMs: Date.now() - started,
  };
  const text = completion.choices[0]?.message?.content;
  if (!text) throw new ModelOutputError("Empty response.", usage);
  return { data: parseJsonText(text, req.schema, usage), usage };
}
