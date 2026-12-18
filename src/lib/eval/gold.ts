import { readFile } from "node:fs/promises";
import path from "node:path";
import { SAMPLE_DIR } from "@/lib/sample";
import type { GoldEntry } from "./score";

export async function loadGold(dir = SAMPLE_DIR): Promise<GoldEntry[]> {
  const raw = JSON.parse(await readFile(path.join(/*turbopackIgnore: true*/ dir, "gold.json"), "utf8"));
  return raw.entries as GoldEntry[];
}
