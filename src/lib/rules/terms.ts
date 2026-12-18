import type { ExtractedObligation, ObligationType } from "@/lib/domain/types";

/**
 * Turn APPROVED obligations into the numeric terms the calculators need.
 * Structured fields are used first; if a field is missing, we fall back to reading the
 * number from the approved source quote with a fixed pattern. Every term records which
 * clause it came from, so a reviewer can trace any calculated number back to the contract.
 */

export interface ContractTerms {
  completionMonths: number;
  milestoneMonths: number;
  ldRatePctPerWeek: number;
  ldCapPct: number;
  milestoneLdRatePctPerWeek: number;
  milestoneLdUncapped: boolean;
  liabilityCapPct: number;
  pbgPct: number;
  pbgDueDays: number;
  pbgValidityDaysAfterDlp: number;
  dlpMonthsAfterFinalAcceptance: number;
  dlpMonthsAfterMechanicalCompletion: number;
  retentionPct: number;
  advancePct: number;
  advanceInterestPctPerYear: number;
  advanceRecoveryStartPct: number;
  advanceRecoveryEndPct: number;
  claimNoticeDays: number;
  wastageThresholdPct: number;
  wastageMultiplier: number;
  paymentDays: number;
  variationLimitPct: number;
}

export type TermKey = keyof ContractTerms;

export const TERM_LABELS: Record<TermKey, string> = {
  completionMonths: "time for completion",
  milestoneMonths: "milestone period",
  ldRatePctPerWeek: "completion LD rate",
  ldCapPct: "completion LD cap",
  milestoneLdRatePctPerWeek: "milestone LD rate",
  milestoneLdUncapped: "milestone LD cap status",
  liabilityCapPct: "liability cap",
  pbgPct: "performance guarantee %",
  pbgDueDays: "performance guarantee due",
  pbgValidityDaysAfterDlp: "performance guarantee validity",
  dlpMonthsAfterFinalAcceptance: "defect liability (from final acceptance)",
  dlpMonthsAfterMechanicalCompletion: "defect liability (from mechanical completion)",
  retentionPct: "retention",
  advancePct: "mobilisation advance %",
  advanceInterestPctPerYear: "advance interest",
  advanceRecoveryStartPct: "advance recovery start",
  advanceRecoveryEndPct: "advance recovery end",
  claimNoticeDays: "claim notice period",
  wastageThresholdPct: "wastage allowance",
  wastageMultiplier: "wastage recovery rate",
  paymentDays: "payment period",
  variationLimitPct: "variation limit",
};

export interface DerivedTerms {
  terms: Partial<ContractTerms>;
  sources: Partial<Record<TermKey, string>>; // term -> clause ref
  missing: TermKey[];
}

const ALL_KEYS: TermKey[] = [
  "completionMonths",
  "milestoneMonths",
  "ldRatePctPerWeek",
  "ldCapPct",
  "milestoneLdRatePctPerWeek",
  "milestoneLdUncapped",
  "liabilityCapPct",
  "pbgPct",
  "pbgDueDays",
  "pbgValidityDaysAfterDlp",
  "dlpMonthsAfterFinalAcceptance",
  "dlpMonthsAfterMechanicalCompletion",
  "retentionPct",
  "advancePct",
  "advanceInterestPctPerYear",
  "advanceRecoveryStartPct",
  "advanceRecoveryEndPct",
  "claimNoticeDays",
  "wastageThresholdPct",
  "wastageMultiplier",
  "paymentDays",
  "variationLimitPct",
];

const num = (re: RegExp, s: string | undefined | null): number | undefined => {
  const m = s?.match(re);
  return m ? Number(m[1]) : undefined;
};

export function deriveTerms(approved: ExtractedObligation[]): DerivedTerms {
  const terms: Partial<ContractTerms> = {};
  const sources: Partial<Record<TermKey, string>> = {};
  const of = (t: ObligationType) => approved.filter((o) => o.type === t);
  const text = (o: ExtractedObligation) => `${o.sourceQuote} ${o.summary}`;

  const set = <K extends TermKey>(key: K, value: ContractTerms[K] | undefined, ref: string) => {
    if (value === undefined || (typeof value === "number" && Number.isNaN(value))) return;
    if (terms[key] !== undefined) return; // first approved source wins
    terms[key] = value;
    sources[key] = ref;
  };

  for (const o of of("completion_time"))
    set("completionMonths", o.deadline?.offset?.months ?? num(/(\d+)(?:\s*\([a-z]+\))?\s+months/i, o.sourceQuote), o.clauseRef);

  for (const o of of("milestone"))
    set("milestoneMonths", o.deadline?.offset?.months ?? num(/within\s+(\d+)\s+months/i, o.sourceQuote), o.clauseRef);

  // LD: the capped one is the overall-completion LD; the one that switches a cap off is the milestone LD.
  for (const o of of("liquidated_damages")) {
    const uncapped = (o.value?.uncapped_by?.length ?? 0) > 0 || /shall not apply|in addition to/i.test(text(o));
    const rate = o.value?.percent ?? num(/(\d+(?:\.\d+)?)%\s+of the Contract Price (?:for each|per) week/i, o.sourceQuote);
    if (uncapped) {
      set("milestoneLdRatePctPerWeek", rate, o.clauseRef);
      set("milestoneLdUncapped", true, o.clauseRef);
    } else {
      set("ldRatePctPerWeek", rate, o.clauseRef);
      set("ldCapPct", o.value?.cap_percent ?? num(/maximum of\s+(\d+(?:\.\d+)?)%/i, o.sourceQuote), o.clauseRef);
    }
  }

  for (const o of of("liability_cap"))
    set("liabilityCapPct", o.value?.cap_percent ?? o.value?.percent ?? num(/(\d+(?:\.\d+)?)%/, o.sourceQuote), o.clauseRef);

  for (const o of of("bank_guarantee")) {
    if (!/performance/i.test(text(o))) continue;
    set("pbgPct", o.value?.percent ?? num(/(\d+(?:\.\d+)?)%/, o.sourceQuote), o.clauseRef);
    set("pbgDueDays", o.deadline?.offset?.days ?? num(/within\s+(\d+)\s+days/i, o.sourceQuote), o.clauseRef);
    set("pbgValidityDaysAfterDlp", num(/(\d+)\s+days\s+beyond/i, text(o)), o.clauseRef);
  }

  for (const o of of("defect_liability")) {
    set("dlpMonthsAfterFinalAcceptance", num(/(\d+)\s+months from the date of final acceptance/i, o.sourceQuote), o.clauseRef);
    set("dlpMonthsAfterMechanicalCompletion", num(/(\d+)\s+months from mechanical completion/i, o.sourceQuote), o.clauseRef);
  }

  for (const o of of("retention")) set("retentionPct", o.value?.percent ?? num(/(\d+(?:\.\d+)?)%/, o.sourceQuote), o.clauseRef);
  for (const o of of("payment_terms"))
    set("paymentDays", o.deadline?.offset?.days ?? num(/within\s+(\d+)\s+days/i, o.sourceQuote), o.clauseRef);

  for (const o of of("advance")) {
    const t = text(o);
    if (o.value?.range_percent) {
      set("advanceRecoveryStartPct", o.value.range_percent[0], o.clauseRef);
      set("advanceRecoveryEndPct", o.value.range_percent[1], o.clauseRef);
    } else {
      set("advanceRecoveryStartPct", num(/starting when\s+(\d+(?:\.\d+)?)%/i, t), o.clauseRef);
      set("advanceRecoveryEndPct", num(/ending when\s+(\d+(?:\.\d+)?)%/i, t), o.clauseRef);
    }
    set("advancePct", num(/up to\s+(\d+(?:\.\d+)?)%/i, t), o.clauseRef);
    set("advanceInterestPctPerYear", num(/(\d+(?:\.\d+)?)%\s+simple interest/i, t), o.clauseRef);
  }

  for (const o of of("notice_of_claim"))
    set("claimNoticeDays", o.deadline?.offset?.days ?? num(/within\s+(\d+)\s+days/i, o.sourceQuote), o.clauseRef);

  for (const o of of("owner_supplied_material")) {
    set("wastageThresholdPct", o.value?.threshold_percent ?? num(/beyond\s+(\d+(?:\.\d+)?)%/i, text(o)), o.clauseRef);
    set("wastageMultiplier", o.value?.multiplier ?? num(/(\d+(?:\.\d+)?)\s+times the issue rate/i, text(o)), o.clauseRef);
  }

  for (const o of of("variation")) set("variationLimitPct", o.value?.percent ?? num(/up to\s+(\d+(?:\.\d+)?)%/i, o.sourceQuote), o.clauseRef);

  return { terms, sources, missing: ALL_KEYS.filter((k) => terms[k] === undefined) };
}
