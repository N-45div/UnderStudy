// Gemini models through Netlify AI Gateway, used only by Audition (the
// cross-provider model comparison). GEMINI_API_KEY / GOOGLE_GEMINI_BASE_URL
// are injected by the Gateway.
import { GoogleGenAI } from "@google/genai";
import type { z } from "zod";
import { ModelOutputError, type JsonRequest, type JsonResult } from "./types.ts";
import { parseJsonText } from "./json.ts";

// Created on first use, so a missing provider key only fails calls to that provider.
let instance: GoogleGenAI | null = null;
const client = () => (instance ??= new GoogleGenAI({}));

export async function geminiJson<T extends z.ZodType>(req: JsonRequest<T>): Promise<JsonResult<z.infer<T>>> {
  const started = Date.now();
  const response = await client().models.generateContent({
    model: req.model,
    contents: req.prompt,
    config: {
      systemInstruction: req.system,
      responseMimeType: "application/json",
      maxOutputTokens: req.maxTokens ?? 4000,
    },
  });
  const usage = {
    provider: "gemini" as const,
    model: req.model,
    inputTokens: response.usageMetadata?.promptTokenCount ?? 0,
    outputTokens:
      (response.usageMetadata?.candidatesTokenCount ?? 0) + (response.usageMetadata?.thoughtsTokenCount ?? 0),
    latencyMs: Date.now() - started,
  };
  const text = response.text;
  if (!text) throw new ModelOutputError("Empty response.", usage);
  return { data: parseJsonText(text, req.schema, usage), usage };
}
