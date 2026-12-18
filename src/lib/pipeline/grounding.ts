import { normalise } from "./parse";

/**
 * Grounding check: an extracted obligation must quote its clause word for word.
 * If the quote is not in the (corrigendum-applied) clause text, the model may have
 * paraphrased or invented it, so the row is flagged for a person to check.
 */
export function isGrounded(sourceQuote: string, clauseText: string): boolean {
  const q = normalise(sourceQuote).toLowerCase().replace(/[.;,]+$/, "");
  if (q.length < 8) return false;
  return normalise(clauseText).toLowerCase().includes(q);
}
