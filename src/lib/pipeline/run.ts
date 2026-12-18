import type { Clause, ExtractedObligation } from "@/lib/domain/types";
import { applyCorrigenda, parseClauses, parseCorrigendum } from "./parse";
import { isGrounded } from "./grounding";
import { extractBaseline } from "./extract-baseline";
import { extractWithLLM, DEFAULT_MODEL } from "./extract-llm";

export type ExtractorKind = "baseline-rules" | "llm";

export interface SourceDocument {
  kind: "conditions" | "corrigendum" | "query_reply" | "other";
  title: string;
  rawText: string;
}

export interface PipelineResult {
  clauses: Clause[];
  obligations: (ExtractedObligation & { grounded: boolean })[];
  extractor: ExtractorKind;
  model: string | null;
  stats: {
    obligations: number;
    ungrounded: number;
    unclassifiedClauses: string[];
    errors: string[];
  };
}

/** Documents -> clauses (corrigenda applied) -> proposed obligations (grounding-checked). */
export async function runPipeline(
  docs: SourceDocument[],
  extractor: ExtractorKind,
  opts: { apiKey?: string; model?: string } = {},
): Promise<PipelineResult> {
  const conditions = docs.filter((d) => d.kind === "conditions").map((d) => d.rawText).join("\n\n");
  const corrigenda = docs.filter((d) => d.kind === "corrigendum").map((d) => parseCorrigendum(d.rawText));

  const parsed = parseClauses(conditions);
  const { clauses, errors, unparsed } = applyCorrigenda(parsed, corrigenda);
  const allErrors = [...errors, ...unparsed];

  let extracted: ExtractedObligation[];
  if (extractor === "llm") {
    const r = await extractWithLLM(clauses, opts);
    extracted = r.obligations;
    allErrors.push(...r.errors);
  } else {
    extracted = extractBaseline(clauses);
  }

  const byRef = new Map(clauses.map((c) => [c.ref, c]));
  const obligations = extracted.map((o) => ({
    ...o,
    grounded: isGrounded(o.sourceQuote, byRef.get(o.clauseRef)?.effectiveText ?? ""),
  }));

  const covered = new Set(obligations.map((o) => o.clauseRef));
  return {
    clauses,
    obligations,
    extractor,
    model: extractor === "llm" ? (opts.model ?? DEFAULT_MODEL) : null,
    stats: {
      obligations: obligations.length,
      ungrounded: obligations.filter((o) => !o.grounded).length,
      unclassifiedClauses: clauses.filter((c) => !covered.has(c.ref)).map((c) => c.ref),
      errors: allErrors,
    },
  };
}
