import { describe, expect, it } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import { buildPrompt, extractClauseWithLLM } from "@/lib/pipeline/extract-llm";
import { applyCorrigenda, parseClauses, parseCorrigendum } from "@/lib/pipeline/parse";
import { isGrounded } from "@/lib/pipeline/grounding";
import { loadSampleContract } from "@/lib/sample";

/** Offline tests of the Gemini path: a stub stands in for the API, so no key or network is needed. */
function stub(reply: string) {
  const calls: unknown[] = [];
  const ai = {
    models: {
      generateContent: async (req: unknown) => {
        calls.push(req);
        return { text: reply };
      },
    },
  } as unknown as GoogleGenAI;
  return { ai, calls };
}

describe("Gemini extractor (stubbed)", async () => {
  const sample = await loadSampleContract();
  const { clauses } = applyCorrigenda(
    parseClauses(sample.documents.find((d) => d.kind === "conditions")!.rawText),
    sample.documents.filter((d) => d.kind === "corrigendum").map((d) => parseCorrigendum(d.rawText)),
  );
  const c123 = clauses.find((c) => c.ref === "SCC 12.3")!;
  const c121 = clauses.find((c) => c.ref === "SCC 12.1")!;

  it("sends the amended text of linked clauses as context", () => {
    const prompt = buildPrompt(c123, [c121]);
    expect(prompt).toContain("TARGET CLAUSE:\nSCC 12.3");
    expect(prompt).toContain("SCC 12.1 Liquidated Damages [amended by Corrigendum No. 2]");
    expect(prompt).toContain("1% of the Contract Price for each week");
  });

  it("requests JSON constrained by a schema, at temperature 0", async () => {
    const { ai, calls } = stub('{"obligations":[]}');
    await extractClauseWithLLM(ai, c123, [c121], "test-model");
    const req = calls[0] as { model: string; config: Record<string, unknown> };
    expect(req.model).toBe("test-model");
    expect(req.config.responseMimeType).toBe("application/json");
    expect(req.config.temperature).toBe(0);
    expect(JSON.stringify(req.config.responseJsonSchema)).toContain('"obligations"');
    expect(JSON.stringify(req.config.responseJsonSchema)).not.toContain("$schema");
  });

  it("accepts a valid reply and tags it with the clause", async () => {
    const reply = {
      obligations: [
        {
          type: "liquidated_damages",
          summary: "Milestone LD 0.5%/week, in addition to SCC 12.1; SCC 12.1 cap does not apply.",
          obligatedParty: "contractor",
          ownerStages: ["construction", "billing"],
          value: { percent: 0.5, per: "week", uncapped_by: ["SCC 12.1"] },
          relatedRefs: ["SCC 12.1"],
          sourceQuote: "The ceiling in SCC 12.1 shall not apply to this clause.",
          confidence: 0.9,
        },
      ],
    };
    const { ai } = stub(JSON.stringify(reply));
    const out = await extractClauseWithLLM(ai, c123, [c121]);
    expect(out).toHaveLength(1);
    expect(out[0].clauseRef).toBe("SCC 12.3");
    expect(isGrounded(out[0].sourceQuote, c123.effectiveText)).toBe(true);
  });

  it("rejects replies that break the schema (e.g. an unknown obligation type)", async () => {
    const { ai } = stub('{"obligations":[{"type":"penalty","summary":"x","obligatedParty":"contractor","ownerStages":[],"sourceQuote":"x"}]}');
    await expect(extractClauseWithLLM(ai, c123, [])).rejects.toThrow(/schema check/);
  });

  it("rejects non-JSON replies", async () => {
    const { ai } = stub("Sure! Here are the obligations: ...");
    await expect(extractClauseWithLLM(ai, c123, [])).rejects.toThrow(/not valid JSON/);
  });

  it("a paraphrased quote passes the schema but is caught by the grounding check", () => {
    expect(isGrounded("The 10% cap in 12.1 does not apply here.", c123.effectiveText)).toBe(false);
  });
});

describe("retry on rate limits", async () => {
  const { withRetry } = await import("@/lib/pipeline/extract-llm");

  it("retries a 429 and then succeeds", async () => {
    let n = 0;
    const r = await withRetry(async () => {
      n++;
      if (n < 3) throw Object.assign(new Error("429 RESOURCE_EXHAUSTED"), { status: 429 });
      return "ok";
    }, 6, 1);
    expect(r).toBe("ok");
    expect(n).toBe(3);
  });

  it("does not retry other errors", async () => {
    let n = 0;
    await expect(
      withRetry(async () => {
        n++;
        throw new Error("400 invalid argument");
      }, 6, 1),
    ).rejects.toThrow(/400/);
    expect(n).toBe(1);
  });
});
