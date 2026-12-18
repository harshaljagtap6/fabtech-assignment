import { readFile } from "node:fs/promises";
import path from "node:path";
import type { SourceDocument } from "@/lib/pipeline/run";

export const SAMPLE_DIR = path.join(process.cwd(), "data", "contracts", "lpg-mounded-bullets");

export interface SampleContract {
  name: string;
  ownerName: string;
  contractPrice: number;
  currency: string;
  loaDate: string;
  assumptions: string[];
  documents: SourceDocument[];
}

export async function loadSampleContract(dir = SAMPLE_DIR): Promise<SampleContract> {
  const meta = JSON.parse(await readFile(path.join(/*turbopackIgnore: true*/ dir, "contract.json"), "utf8"));
  const documents: SourceDocument[] = await Promise.all(
    meta.documents.map(async (d: { kind: SourceDocument["kind"]; title: string; file: string }) => ({
      kind: d.kind,
      title: d.title,
      rawText: await readFile(path.join(/*turbopackIgnore: true*/ dir, d.file), "utf8"),
    })),
  );
  return { ...meta, documents };
}
