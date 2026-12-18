import type { ContractTerms } from "./terms";

/** Deterministic calculators. Same inputs -> same outputs, every time. No AI here. */

type T = Partial<ContractTerms>;

function need<K extends keyof ContractTerms>(t: T, k: K): ContractTerms[K] {
  const v = t[k];
  if (v === undefined) throw new Error(`Missing approved term: ${k}`);
  return v as ContractTerms[K];
}

// ---------- dates ----------

export function addMonths(iso: string, months: number): string {
  const d = new Date(iso + "T00:00:00Z");
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const later = (a: string, b: string) => (a > b ? a : b);

export interface KeyDate {
  name: string;
  date: string;
  rule: string;
  sources: string[];
  basis: "contract" | "planned" | "actual";
}

/**
 * Key dates from LOA. The defect liability period and guarantee validity depend on events
 * that haven't happened yet (final acceptance, mechanical completion); until actual dates are
 * entered, the PLANNED dates are used and marked as such.
 */
export function keyDates(
  t: T,
  loaDate: string,
  actual: { mechanicalCompletion?: string; finalAcceptance?: string } = {},
): KeyDate[] {
  const completion = addMonths(loaDate, need(t, "completionMonths"));
  const milestone = addMonths(loaDate, need(t, "milestoneMonths"));
  const mc = actual.mechanicalCompletion ?? milestone;
  const fa = actual.finalAcceptance ?? completion;
  const dlpFromFa = addMonths(fa, need(t, "dlpMonthsAfterFinalAcceptance"));
  const dlpFromMc = addMonths(mc, need(t, "dlpMonthsAfterMechanicalCompletion"));
  const dlpEnd = later(dlpFromFa, dlpFromMc);
  const basis = actual.mechanicalCompletion && actual.finalAcceptance ? "actual" : "planned";

  return [
    { name: "Performance bank guarantee due", date: addDays(loaDate, need(t, "pbgDueDays")), rule: `LOA + ${t.pbgDueDays} days`, sources: ["SCC 4.1"], basis: "contract" },
    { name: "Mechanical completion of bullets (milestone)", date: milestone, rule: `LOA + ${t.milestoneMonths} months`, sources: ["SCC 12.3"], basis: "contract" },
    { name: "Time for completion", date: completion, rule: `LOA + ${t.completionMonths} months`, sources: ["SCC 1.4"], basis: "contract" },
    {
      name: "End of defect liability period",
      date: dlpEnd,
      rule: `later of final acceptance + ${t.dlpMonthsAfterFinalAcceptance} months (${dlpFromFa}) and mechanical completion + ${t.dlpMonthsAfterMechanicalCompletion} months (${dlpFromMc})`,
      sources: ["SCC 22.1"],
      basis,
    },
    { name: "Retention release (earliest)", date: dlpEnd, rule: "after the defect liability period ends", sources: ["SCC 9.1", "SCC 22.1"], basis },
    {
      name: "Performance guarantee must stay valid until",
      date: addDays(dlpEnd, need(t, "pbgValidityDaysAfterDlp")),
      rule: `end of defect liability period + ${t.pbgValidityDaysAfterDlp} days`,
      sources: ["SCC 4.1", "SCC 22.1"],
      basis,
    },
  ];
}

export function claimNoticeDeadline(t: T, eventDate: string): string {
  return addDays(eventDate, need(t, "claimNoticeDays"));
}

// ---------- liquidated damages ----------

export interface LdExposure {
  completionWeeksCharged: number;
  completionLd: number;
  completionLdCapped: boolean;
  milestoneWeeksCharged: number;
  milestoneLd: number;
  totalBeforeLiabilityCap: number;
  liabilityCap: number;
  total: number;
  notes: string[];
}

/** "each week of delay or part thereof" -> a part week counts as a full week. */
export function ldExposure(t: T, contractPrice: number, weeksLateCompletion: number, weeksLateMilestone: number): LdExposure {
  const notes: string[] = [];
  const wC = Math.ceil(Math.max(0, weeksLateCompletion));
  const wM = Math.ceil(Math.max(0, weeksLateMilestone));

  const rawCompletion = (need(t, "ldRatePctPerWeek") / 100) * contractPrice * wC;
  const capC = (need(t, "ldCapPct") / 100) * contractPrice;
  const completionLd = Math.min(rawCompletion, capC);

  const milestoneLd = (need(t, "milestoneLdRatePctPerWeek") / 100) * contractPrice * wM;
  if (t.milestoneLdUncapped) notes.push("Milestone LD is outside the completion LD cap (the cap clause is switched off for it).");
  notes.push("Milestone LD charged per started week (the clause does not say 'or part thereof'; assumption to confirm).");

  const total0 = completionLd + milestoneLd;
  const liabilityCap = (need(t, "liabilityCapPct") / 100) * contractPrice;
  notes.push("Whether the overall liability cap also limits LD is a legal reading to confirm; it is applied here as an upper bound.");

  return {
    completionWeeksCharged: wC,
    completionLd,
    completionLdCapped: rawCompletion > capC,
    milestoneWeeksCharged: wM,
    milestoneLd,
    totalBeforeLiabilityCap: total0,
    liabilityCap,
    total: Math.min(total0, liabilityCap),
    notes,
  };
}

// ---------- running bills ----------

/**
 * Mobilisation advance recovery for one bill: the advance is recovered in proportion to
 * the part of this bill that falls between the start and end thresholds of cumulative billing.
 */
export function advanceRecovery(t: T, contractPrice: number, cumulativeBilledBefore: number, billGross: number): number {
  const advance = (need(t, "advancePct") / 100) * contractPrice;
  const start = (need(t, "advanceRecoveryStartPct") / 100) * contractPrice;
  const end = (need(t, "advanceRecoveryEndPct") / 100) * contractPrice;
  const from = cumulativeBilledBefore;
  const to = cumulativeBilledBefore + billGross;
  const overlap = Math.max(0, Math.min(to, end) - Math.max(from, start));
  return (advance * overlap) / (end - start);
}

export interface BillCheck {
  gross: number;
  retention: number;
  advanceRecovery: number;
  netExpected: number;
}

export function expectedBill(t: T, contractPrice: number, cumulativeBilledBefore: number, billGross: number): BillCheck {
  const retention = (need(t, "retentionPct") / 100) * billGross;
  const adv = advanceRecovery(t, contractPrice, cumulativeBilledBefore, billGross);
  return { gross: billGross, retention, advanceRecovery: adv, netExpected: billGross - retention - adv };
}

// ---------- owner-supplied material ----------

/**
 * Wastage recovery. ASSUMPTION (contract is silent): the allowance is a % of quantity ISSUED.
 * Change `allowanceBase` if the contracts team reads it as % of quantity used.
 */
export function wastageRecovery(
  t: T,
  q: { issued: number; installed: number; returned: number; issueRate: number },
  allowanceBase: "issued" | "installed" = "issued",
): { wastage: number; allowed: number; excess: number; recovery: number } {
  const wastage = Math.max(0, q.issued - q.installed - q.returned);
  const base = allowanceBase === "issued" ? q.issued : q.installed;
  const allowed = (need(t, "wastageThresholdPct") / 100) * base;
  const excess = Math.max(0, wastage - allowed);
  return { wastage, allowed, excess, recovery: excess * q.issueRate * need(t, "wastageMultiplier") };
}
