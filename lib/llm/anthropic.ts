import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { ModelOutputError, type JsonRequest, type JsonResult } from "./types.ts";

// Netlify AI Gateway injects ANTHROPIC_API_KEY and ANTHROPIC_BASE_URL into
// every function, so the zero-argument client routes through the Gateway.
// Created on first use, so a missing provider key only fails calls to that provider.
let instance: Anthropic | null = null;
const client = () => (instance ??= new Anthropic());

// Models that accept the server-side refusal fallback (Claude Haiku 5.5 has none).
const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-sonnet-5-5"]);
let fallbacksAccepted = true;

export async function claudeJson<T extends z.ZodType>(req: JsonRequest<T>): Promise<JsonResult<z.infer<T>>> {
  const started = Date.now();
  const common = {
    model: req.model,
    max_tokens: req.maxTokens ?? 16000,
    system: req.system,
    messages: [{ role: "user" as const, content: req.prompt }],
  };

  let message;
  if (FALLBACK_MODELS.has(req.model) && fallbacksAccepted) {
    try {
      message = await client().beta.messages.parse({
        ...common,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: req.effort ?? "medium", format: betaZodOutputFormat(req.schema) },
      });
    } catch (error) {
      // If the request is rejected outright (for example the beta isn't passed
      // through), stop asking for fallbacks and send the plain request.
      if (!(error instanceof Anthropic.BadRequestError)) throw error;
      fallbacksAccepted = false;
    }
  }
  message ??= await client().messages.parse({
    ...common,
    output_config: { effort: req.effort ?? "medium", format: zodOutputFormat(req.schema) },
  });

  const usage = {
    provider: "anthropic" as const,
    model: req.model,
    inputTokens: message.usage.input_tokens ?? 0,
    outputTokens: message.usage.output_tokens ?? 0,
    latencyMs: Date.now() - started,
  };
  if (message.stop_reason === "refusal") {
    throw new ModelOutputError("The model declined this request.", usage);
  }
  if (message.parsed_output == null) {
    throw new ModelOutputError(`No structured output (stop_reason: ${message.stop_reason}).`, usage);
  }
  return { data: message.parsed_output as z.infer<T>, usage };
}
