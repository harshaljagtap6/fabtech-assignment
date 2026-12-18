"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getStore, type ReviewAction } from "@/lib/store";
import { loadSampleContract } from "@/lib/sample";
import { runPipeline, type ExtractorKind } from "@/lib/pipeline/run";

const reviewer = () => process.env.REVIEWER_NAME ?? "Contracts manager";

export async function loadSampleAction() {
  const store = getStore();
  const sample = await loadSampleContract();
  const id = await store.createContract(
    {
      name: sample.name,
      ownerName: sample.ownerName,
      contractPrice: sample.contractPrice,
      currency: sample.currency,
      loaDate: sample.loaDate,
    },
    sample.documents,
  );
  // First pass with the baseline so the register is never empty; run Gemini from the register page.
  await store.saveRun(id, await runPipeline(sample.documents, "baseline-rules"));
  redirect(`/contracts/${id}`);
}

export async function runExtractionAction(contractId: string, extractor: ExtractorKind) {
  const store = getStore();
  const reg = await store.getRegister(contractId);
  if (!reg) throw new Error("Contract not found");
  if (extractor === "llm" && !process.env.GEMINI_API_KEY) {
    return { ok: false as const, error: "GEMINI_API_KEY is not set in .env.local" };
  }
  try {
    const result = await runPipeline(reg.documents, extractor);
    await store.saveRun(contractId, result);
    revalidatePath(`/contracts/${contractId}`);
    return { ok: true as const, stats: result.stats };
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function reviewAction(contractId: string, obligationId: string, action: ReviewAction, note?: string) {
  await getStore().review(obligationId, action, reviewer(), note);
  revalidatePath(`/contracts/${contractId}`);
}
