import type { z } from "zod";

export type Effort = "low" | "medium" | "high";

export interface JsonRequest<T extends z.ZodType> {
  model: string;
  system: string;
  prompt: string;
  schema: T;
  effort?: Effort;
  maxTokens?: number;
}

export interface CallUsage {
  provider: "anthropic" | "openai" | "gemini";
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
}

export interface JsonResult<T> {
  data: T;
  usage: CallUsage;
}

/** The model declined to answer (safety refusal) or returned nothing usable. */
export class ModelOutputError extends Error {
  constructor(
    message: string,
    readonly usage?: CallUsage,
  ) {
    super(message);
    this.name = "ModelOutputError";
  }
}

/** The site's own AI spending cap was reached (protects the team's credits). */
export class BudgetExceededError extends Error {
  constructor(readonly window: "day" | "month") {
    super(`UnderStudy's AI budget for this ${window} is used up.`);
    this.name = "BudgetExceededError";
  }
}
