import type { Clause, ExtractedObligation, ObligationType } from "@/lib/domain/types";
import { DEFAULT_STAGES } from "./stages";

/**
 * Baseline extractor: keyword + regex rules, no AI.
 * It exists to (a) run with no API key and (b) show what a naive approach misses:
 * one row per clause, no cross-clause reasoning, first number wins.
 */

const TITLE_RULES: [RegExp, ObligationType][] = [
  [/milestone/i, "milestone"],
  [/liquidated damages/i, "liquidated_damages"],
  [/time for completion/i, "completion_time"],
  [/bank guarantee/i, "bank_guarantee"],
  [/advance/i, "advance"],
  [/terms of payment/i, "payment_terms"],
  [/price variation/i, "price_variation"],
  [/price basis/i, "price_basis"],
  [/owner-supplied/i, "owner_supplied_material"],
  [/notice of claims?/i, "notice_of_claim"],
  [/variations?/i, "variation"],
  [/defect liability/i, "defect_liability"],
  [/recovery of dues/i, "set_off"],
  [/limitation of liability/i, "liability_cap"],
];

export function extractBaseline(clauses: Clause[]): ExtractedObligation[] {
  const out: ExtractedObligation[] = [];
  for (const c of clauses) {
    const type = TITLE_RULES.find(([re]) => re.test(c.title))?.[1];
    if (!type) continue;

    const text = c.effectiveText;
    const sentence = text.split(/(?<=\.)\s+/).find((s) => /\d/.test(s)) ?? text.split(/(?<=\.)\s+/)[0];
    const pct = text.match(/(\d+(?:\.\d+)?)%/);
    const days = text.match(/(\d+)\s+days/);
    const months = text.match(/(\d+)(?:\s*\([a-z]+\))?\s+months/);

    out.push({
      clauseRef: c.ref,
      type,
      summary: `${c.title}: ${sentence}`,
      obligatedParty: "contractor",
      ownerStages: DEFAULT_STAGES[type],
      triggerEvent: /LOA/.test(text) ? "LOA" : null,
      deadline: days
        ? { anchor: /LOA/.test(text) ? "LOA" : "event", offset: { days: Number(days[1]) } }
        : months
          ? { anchor: /LOA/.test(text) ? "LOA" : "event", offset: { months: Number(months[1]) } }
          : null,
      value: pct ? { percent: Number(pct[1]) } : null,
      relatedRefs: c.referencesRefs,
      sourceQuote: sentence,
      confidence: 0.5,
    });
  }
  return out;
}
