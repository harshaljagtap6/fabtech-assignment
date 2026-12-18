/**
 * Score an extractor against the hand-labelled answer key.
 *   npm run eval                 -> baseline (no API key needed)
 *   npm run eval -- --llm        -> Gemini (needs GEMINI_API_KEY in .env.local)
 * Writes a JSON report to eval/results/.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { loadSampleContract } from "@/lib/sample";
import { loadGold } from "@/lib/eval/gold";
import { score } from "@/lib/eval/score";
import { runPipeline } from "@/lib/pipeline/run";

async function main() {
  const useLLM = process.argv.includes("--llm");
  const sample = await loadSampleContract();
  const gold = await loadGold();
  const result = await runPipeline(sample.documents, useLLM ? "llm" : "baseline-rules");
  const s = score(gold, result.obligations);

  const pct = (x: number) => `${Math.round(x * 100)}%`;
  console.log(`\nExtractor: ${result.extractor}${result.model ? ` (${result.model})` : ""}`);
  console.log(`Clauses: ${result.clauses.length}   Obligations proposed: ${result.stats.obligations}   Ungrounded quotes: ${result.stats.ungrounded}`);
  if (result.stats.errors.length) console.log(`Errors:\n  - ${result.stats.errors.join("\n  - ")}`);
  console.log(`\nRecall (found): ${pct(s.recall)}   Fully correct: ${pct(s.accuracy)}   Traps passed: ${s.trapsPassed}/${s.trapsTotal}\n`);

  for (const e of s.entries) {
    const mark = e.correct ? "PASS" : e.found ? "PART" : "MISS";
    const trap = e.trap ? "  [trap]" : "";
    console.log(`${mark}  ${e.clauseRef.padEnd(9)} ${e.type.padEnd(24)}${trap}`);
    if (!e.correct) console.log(`        -> ${e.failedChecks.join("; ")}`);
  }
  if (s.extras.length) console.log(`\nExtra rows not in the answer key (check by hand): ${s.extras.map((x) => `${x.clauseRef}/${x.type}`).join(", ")}`);

  const dir = path.join(process.cwd(), "eval", "results");
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${result.extractor}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  await writeFile(file, JSON.stringify({ result, score: s }, null, 2));
  console.log(`\nReport: ${path.relative(process.cwd(), file)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
