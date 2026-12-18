import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import {
  ExtractedObligationSchema,
  OBLIGATION_TYPES,
  STAGES,
  type Clause,
  type ExtractedObligation,
} from "@/lib/domain/types";
import { backReferences } from "./parse";

/**
 * LLM extractor (Google Gemini). One call per clause, with the clauses it mentions and the
 * clauses that mention it as context, so cross-clause effects ("the ceiling in SCC 12.1
 * shall not apply") are captured. The model only READS: it never calculates amounts or dates.
 * Output is forced into a JSON schema and validated again with zod before it is used.
 */

// gemini-3.5-flash is available on the free tier. Override with GEMINI_MODEL.
export const DEFAULT_MODEL = process.env.GEMINI_MODEL ?? "gemini-3.5-flash";
// Free-tier per-minute limits are low, so calls run 2 at a time by default.
const DEFAULT_CONCURRENCY = Number(process.env.GEMINI_CONCURRENCY ?? 2);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function isRateLimit(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  const status = (e as { status?: number })?.status;
  return status === 429 || status === 503 || /429|RESOURCE_EXHAUSTED|rate limit|UNAVAILABLE|overloaded/i.test(msg);
}

/** Retries rate-limit and overload errors with exponential backoff (2s, 4s, 8s, 16s, 32s). */
export async function withRetry<T>(fn: () => Promise<T>, attempts = 6, baseMs = 2000): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (!isRateLimit(e) || i >= attempts - 1) throw e;
      await sleep(baseMs * 2 ** i);
    }
  }
}

const ResponseSchema = z.object({
  obligations: z.array(ExtractedObligationSchema.omit({ clauseRef: true })),
});

export const SYSTEM_PROMPT = `You extract obligations from EPC (engineering, procurement, construction) contract clauses into structured records for a contracts manager to review.

Rules:
- One record per distinct obligation, right or deadline. A clause can produce several (e.g. a time limit AND a penalty, or a payment term AND a retention).
- "sourceQuote" MUST be copied word for word from the TARGET clause text. Never paraphrase it. Keep it to the shortest span that fully supports the record, including any consequence (e.g. "shall be deemed waived").
- Percentages are plain numbers: 10% -> 10. Do not compute any money amounts or calendar dates.
- Fill "value" only with numbers stated in the clause (percent, per, base, cap_percent, multiplier, threshold_percent, range_percent).
- If the target clause switches off, overrides or adds to another clause (e.g. "notwithstanding", "shall not apply", "in addition to"), say so in "summary", list that clause in "relatedRefs", and if a cap is switched off put that clause in value.uncapped_by.
- Read the context clauses only to understand links. Do not extract obligations that belong to the context clauses.
- "obligatedParty" is who must act or who bears the consequence.
- "ownerStages" are the EPC stages whose people must act on it: ${STAGES.join(", ")}.
- "type" must be one of: ${OBLIGATION_TYPES.join(", ")}.
- "confidence" is your confidence (0-1) that the record is complete and correct. Lower it for ambiguous wording and say why in "summary".
- If the clause creates no obligation, return {"obligations": []}.`;

function clauseBlock(c: Clause): string {
  const amended = c.amendedBy.length ? ` [amended by ${c.amendedBy.join(", ")}]` : "";
  return `${c.ref} ${c.title}${amended}\n${c.effectiveText}`;
}

export function buildPrompt(target: Clause, context: Clause[]): string {
  return [
    `TARGET CLAUSE:\n${clauseBlock(target)}`,
    context.length ? `CONTEXT CLAUSES (for links only):\n${context.map(clauseBlock).join("\n\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n---\n\n");
}

// JSON schema sent to Gemini (structured output). zod re-validates the reply.
const { $schema: _drop, ...RESPONSE_JSON_SCHEMA } = z.toJSONSchema(ResponseSchema, { io: "input" });
void _drop;

export async function extractClauseWithLLM(
  ai: GoogleGenAI,
  target: Clause,
  context: Clause[],
  model = DEFAULT_MODEL,
): Promise<ExtractedObligation[]> {
  const response = await withRetry(() =>
    ai.models.generateContent({
      model,
      contents: buildPrompt(target, context),
      config: {
        systemInstruction: SYSTEM_PROMPT,
        responseMimeType: "application/json",
        responseJsonSchema: RESPONSE_JSON_SCHEMA,
        temperature: 0,
      },
    }),
  );

  const text = response.text;
  if (!text) throw new Error(`${target.ref}: model returned no text`);

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`${target.ref}: model output was not valid JSON`);
  }
  const parsed = ResponseSchema.safeParse(json);
  if (!parsed.success) throw new Error(`${target.ref}: output failed schema check — ${parsed.error.message}`);

  return parsed.data.obligations.map((o) => ({ ...o, clauseRef: target.ref }));
}

export async function extractWithLLM(
  clauses: Clause[],
  opts: { apiKey?: string; model?: string; concurrency?: number } = {},
): Promise<{ obligations: ExtractedObligation[]; errors: string[] }> {
  const apiKey = opts.apiKey ?? process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set");
  const ai = new GoogleGenAI({ apiKey });

  const byRef = new Map(clauses.map((c) => [c.ref, c]));
  const back = backReferences(clauses);
  const obligations: ExtractedObligation[] = [];
  const errors: string[] = [];

  const queue = [...clauses];
  const worker = async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      const ctxRefs = new Set([...c.referencesRefs, ...(back.get(c.ref) ?? [])]);
      const context = [...ctxRefs].map((r) => byRef.get(r)).filter((x): x is Clause => !!x);
      try {
        obligations.push(...(await extractClauseWithLLM(ai, c, context, opts.model)));
      } catch (e) {
        errors.push(e instanceof Error ? e.message : String(e));
      }
    }
  };
  await Promise.all(Array.from({ length: opts.concurrency ?? DEFAULT_CONCURRENCY }, worker));

  const order = new Map(clauses.map((c, i) => [c.ref, i]));
  obligations.sort((a, b) => (order.get(a.clauseRef) ?? 0) - (order.get(b.clauseRef) ?? 0));
  return { obligations, errors };
}
