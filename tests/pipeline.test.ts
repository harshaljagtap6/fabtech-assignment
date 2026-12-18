import { describe, expect, it } from "vitest";
import { loadSampleContract } from "@/lib/sample";
import { applyCorrigenda, parseClauses, parseCorrigendum, backReferences } from "@/lib/pipeline/parse";
import { isGrounded } from "@/lib/pipeline/grounding";
import { runPipeline } from "@/lib/pipeline/run";
import { loadGold } from "@/lib/eval/gold";
import { score } from "@/lib/eval/score";

describe("parsing and corrigenda", async () => {
  const sample = await loadSampleContract();
  const conditions = sample.documents.find((d) => d.kind === "conditions")!.rawText;
  const corrigendum = sample.documents.find((d) => d.kind === "corrigendum")!.rawText;

  it("splits the sample into its 14 clauses", () => {
    const clauses = parseClauses(conditions);
    expect(clauses.map((c) => c.ref)).toEqual([
      "SCC 1.4", "SCC 4.1", "SCC 7.2", "SCC 9.1", "SCC 12.1", "SCC 12.3", "SCC 14.1", "SCC 14.2",
      "SCC 16.2", "SCC 18.1", "SCC 19.1", "SCC 22.1", "SCC 25.1", "SCC 26.1",
    ]);
  });

  it("applies Corrigendum No. 2 to SCC 12.1 (trap: LD rate 0.5% -> 1%)", () => {
    const cor = parseCorrigendum(corrigendum);
    expect(cor.edits).toEqual([
      { targetRef: "SCC 12.1", find: "0.5% of the Contract Price for each week", replace: "1% of the Contract Price for each week" },
    ]);
    const { clauses, errors } = applyCorrigenda(parseClauses(conditions), [cor]);
    const c121 = clauses.find((c) => c.ref === "SCC 12.1")!;
    expect(errors).toEqual([]);
    expect(c121.effectiveText).toContain("1% of the Contract Price for each week");
    expect(c121.originalText).toContain("0.5% of the Contract Price for each week");
    expect(c121.amendedBy).toEqual(["Corrigendum No. 2"]);
    // SCC 12.3 has a similar phrase ("per week", not "for each week") and must NOT be changed
    expect(clauses.find((c) => c.ref === "SCC 12.3")!.effectiveText).toContain("0.5% of the Contract Price per week");
  });

  it("fails loudly when a corrigendum's text is not in the clause", () => {
    const bad = parseCorrigendum('Corrigendum No. 9. In SCC 12.1, the words "2% per day" are replaced by "3% per day".');
    const { errors } = applyCorrigenda(parseClauses(conditions), [bad]);
    expect(errors[0]).toMatch(/not found in SCC 12.1/);
  });

  it("flags corrigenda it cannot parse instead of ignoring them", () => {
    const odd = parseCorrigendum("Corrigendum No. 3. SCC 19.1 is deleted in its entirety.");
    const { unparsed } = applyCorrigenda(parseClauses(conditions), [odd]);
    expect(unparsed).toHaveLength(1);
  });

  it("links clauses both ways (SCC 12.3 and SCC 14.2 point back at 12.1 and 14.1)", () => {
    const back = backReferences(parseClauses(conditions));
    expect(back.get("SCC 12.1")).toEqual(["SCC 12.3"]);
    expect(back.get("SCC 14.1")).toEqual(["SCC 14.2"]);
  });
});

describe("grounding check", () => {
  const text = "Within 21 days of the LOA, the Contractor shall furnish a Performance Bank Guarantee for 10% of the Contract Price.";
  it("accepts a verbatim quote, ignoring case and spacing", () => {
    expect(isGrounded("within 21 days of the  LOA, the Contractor shall furnish", text)).toBe(true);
  });
  it("rejects a paraphrase or a changed number", () => {
    expect(isGrounded("Within 30 days of the LOA, the Contractor shall furnish", text)).toBe(false);
    expect(isGrounded("Contractor must give a 10% PBG within 3 weeks", text)).toBe(false);
  });
});

describe("baseline extractor vs answer key (documents what a naive approach misses)", async () => {
  const sample = await loadSampleContract();
  const gold = await loadGold();
  const result = await runPipeline(sample.documents, "baseline-rules");
  const s = score(gold, result.obligations);
  const entry = (id: string) => s.entries.find((e) => e.id === id)!;

  it("gets simple single-number clauses right", () => {
    expect(entry("completion").correct).toBe(true);
    expect(entry("payment").correct).toBe(true);
  });

  it("keeps only one sentence, so it drops the consequence 'deemed waived' from the claim notice", () => {
    expect(entry("claim-notice").found).toBe(true);
    expect(entry("claim-notice").failedChecks).toEqual(['text includes "waived"']);
  });

  it("picks up the corrigendum rate because corrigenda are applied before extraction", () => {
    expect(entry("completion-ld").failedChecks).not.toContain("value.percent = 1");
  });

  it("misses second obligations in the same clause (retention, milestone LD, site handover)", () => {
    expect(entry("retention").found).toBe(false);
    expect(entry("milestone-ld").found).toBe(false);
    expect(entry("site-handover").found).toBe(false);
  });

  it("all of its quotes are grounded (it copies sentences)", () => {
    expect(result.stats.ungrounded).toBe(0);
  });

  it("passes well under half of the traps", () => {
    expect(s.trapsPassed / s.trapsTotal).toBeLessThan(0.5);
  });
});
