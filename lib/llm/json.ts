import { z } from "zod";
import { ModelOutputError, type CallUsage } from "./types.ts";

/** Parse JSON text from providers without native schema enforcement. */
export function parseJsonText<T extends z.ZodType>(text: string, schema: T, usage: CallUsage): z.infer<T> {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) throw new ModelOutputError("Response was not JSON.", usage);
  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new ModelOutputError("Response was not valid JSON.", usage);
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new ModelOutputError(`Response didn't match the schema: ${parsed.error.message}`, usage);
  return parsed.data;
}

/** A JSON-schema rendering of a zod schema, for prompts to providers without schema enforcement. */
export function describeSchema(schema: z.ZodType): string {
  return JSON.stringify(z.toJSONSchema(schema));
}
