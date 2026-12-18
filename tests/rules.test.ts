import { describe, expect, it } from "vitest";
import { loadGold } from "@/lib/eval/gold";
import { deriveTerms } from "@/lib/rules/terms";
import {
  addMonths,
  advanceRecovery,
  claimNoticeDeadline,
  expectedBill,
  keyDates,
  ldExposure,
  wastageRecovery,
} from "@/lib/rules/calculators";

const PRICE = 250 * 1e7; // ₹250 crore
const CRORE = 1e7;

describe("rules engine on the approved answer key", async () => {
  const gold = await loadGold();
  const { terms, missing, sources } = deriveTerms(gold.map((g) => g.obligation));

  it("derives every term the calculators need, each traced to a clause", () => {
    expect(missing).toEqual([]);
    expect(terms.ldRatePctPerWeek).toBe(1); // amended rate, not 0.5
    expect(sources.ldRatePctPerWeek).toBe("SCC 12.1");
    expect(terms.milestoneLdRatePctPerWeek).toBe(0.5);
    expect(terms.milestoneLdUncapped).toBe(true);
    expect(terms.advanceRecoveryStartPct).toBe(10);
    expect(terms.advanceRecoveryEndPct).toBe(80);
    expect(terms.advanceInterestPctPerYear).toBe(10);
    expect(terms.pbgValidityDaysAfterDlp).toBe(90);
  });

  it("computes key dates from the LOA", () => {
    const d = Object.fromEntries(keyDates(terms, "2027-01-15").map((k) => [k.name, k.date]));
    expect(d["Performance bank guarantee due"]).toBe("2027-02-05");
    expect(d["Mechanical completion of bullets (milestone)"]).toBe("2028-03-15");
    expect(d["Time for completion"]).toBe("2028-07-15");
    // planned: FA 2028-07-15 + 12m = 2029-07-15; MC 2028-03-15 + 18m = 2029-09-15 -> later wins
    expect(d["End of defect liability period"]).toBe("2029-09-15");
    expect(d["Performance guarantee must stay valid until"]).toBe("2029-12-14");
  });

  it("moves the defect liability end when actual dates are entered (trap: 'whichever ends later')", () => {
    const d = keyDates(terms, "2027-01-15", { mechanicalCompletion: "2028-03-01", finalAcceptance: "2029-01-31" });
    const dlp = d.find((k) => k.name === "End of defect liability period")!;
    expect(dlp.date).toBe("2030-01-31"); // FA + 12m now ends later than MC + 18m
    expect(dlp.basis).toBe("actual");
  });

  it("claim notice deadline is 14 days after the event", () => {
    expect(claimNoticeDeadline(terms, "2027-06-10")).toBe("2027-06-24");
  });

  it("LD: part weeks count, completion LD is capped, milestone LD is NOT (trap)", () => {
    const r = ldExposure(terms, PRICE, 12.2, 4);
    expect(r.completionWeeksCharged).toBe(13);
    expect(r.completionLd).toBe(25 * CRORE); // 13% capped at 10%
    expect(r.completionLdCapped).toBe(true);
    expect(r.milestoneLd).toBe(5 * CRORE); // 4 weeks x 0.5% = 2%
    expect(r.total).toBe(30 * CRORE); // 12% of price: above the 10% many would assume
  });

  it("LD: a naive reading at the pre-corrigendum rate understates exposure by half", () => {
    const naive = ldExposure({ ...terms, ldRatePctPerWeek: 0.5 }, PRICE, 4, 0);
    const correct = ldExposure(terms, PRICE, 4, 0);
    expect(correct.completionLd).toBe(2 * naive.completionLd);
  });

  it("mobilisation advance is recovered only between 10% and 80% billed", () => {
    expect(advanceRecovery(terms, PRICE, 0, 25 * CRORE)).toBe(0); // first 10% billed: nothing
    expect(advanceRecovery(terms, PRICE, 25 * CRORE, 175 * CRORE)).toBeCloseTo(25 * CRORE); // whole band: all of it
    expect(advanceRecovery(terms, PRICE, 200 * CRORE, 20 * CRORE)).toBe(0); // after 80%: nothing
    expect(advanceRecovery(terms, PRICE, 20 * CRORE, 14 * CRORE)).toBeCloseTo((25 * CRORE * 9 * CRORE) / (175 * CRORE));
  });

  it("expected net on a running bill = gross - 5% retention - advance recovery", () => {
    const b = expectedBill(terms, PRICE, 50 * CRORE, 14 * CRORE);
    expect(b.retention).toBeCloseTo(0.7 * CRORE);
    expect(b.advanceRecovery).toBeCloseTo(2 * CRORE);
    expect(b.netExpected).toBeCloseTo(11.3 * CRORE);
  });

  it("wastage recovery on owner-supplied pipe at 1.5x issue rate beyond 2.5%", () => {
    const r = wastageRecovery(terms, { issued: 1000, installed: 960, returned: 5, issueRate: 4000 });
    expect(r.wastage).toBe(35);
    expect(r.allowed).toBe(25);
    expect(r.recovery).toBe(10 * 4000 * 1.5);
  });

  it("refuses to calculate when an approved term is missing", () => {
    expect(() => ldExposure({}, PRICE, 1, 0)).toThrow(/Missing approved term/);
  });

  it("month arithmetic clamps to month end", () => {
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
  });
});
