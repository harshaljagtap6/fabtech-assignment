import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Clause, Contract, ExtractionRun, Obligation } from "@/lib/domain/types";
import type { SourceDocument } from "@/lib/pipeline/run";
import type { Store } from "./types";

/** File-backed store for local development before Supabase is connected. Not for production. */

interface Db {
  contracts: Contract[];
  documents: (SourceDocument & { contractId: string })[];
  clauses: (Clause & { contractId: string })[];
  obligations: Obligation[];
  runs: ExtractionRun[];
  reviewEvents: { obligationId: string; action: string; actor: string; at: string; note?: string }[];
}

const FILE = path.join(process.cwd(), ".data", "store.json");
const empty = (): Db => ({ contracts: [], documents: [], clauses: [], obligations: [], runs: [], reviewEvents: [] });

async function load(): Promise<Db> {
  try {
    return { ...empty(), ...JSON.parse(await readFile(/*turbopackIgnore: true*/ FILE, "utf8")) };
  } catch {
    return empty();
  }
}

async function save(db: Db) {
  await mkdir(path.dirname(FILE), { recursive: true });
  await writeFile(/*turbopackIgnore: true*/ FILE, JSON.stringify(db, null, 2));
}

export const localStore: Store = {
  kind: "local",

  async listContracts() {
    return (await load()).contracts.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async createContract(input, documents) {
    const db = await load();
    const id = randomUUID();
    db.contracts.push({ ...input, id, createdAt: new Date().toISOString() });
    db.documents.push(...documents.map((d) => ({ ...d, contractId: id })));
    await save(db);
    return id;
  },

  async getRegister(contractId) {
    const db = await load();
    const contract = db.contracts.find((c) => c.id === contractId);
    if (!contract) return null;
    return {
      contract,
      documents: db.documents.filter((d) => d.contractId === contractId),
      clauses: db.clauses.filter((c) => c.contractId === contractId).sort((a, b) => a.position - b.position),
      obligations: db.obligations.filter((o) => o.contractId === contractId),
      runs: db.runs.filter((r) => r.contractId === contractId).sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
    };
  },

  async saveRun(contractId, result) {
    const db = await load();
    const runId = randomUUID();
    const now = new Date().toISOString();
    db.runs.push({
      id: runId,
      contractId,
      extractor: result.extractor,
      model: result.model,
      startedAt: now,
      finishedAt: now,
      stats: result.stats,
    });
    db.clauses = db.clauses.filter((c) => c.contractId !== contractId);
    db.clauses.push(...result.clauses.map((c) => ({ ...c, contractId })));
    db.obligations = db.obligations.filter((o) => o.contractId !== contractId || o.status !== "proposed");
    db.obligations.push(
      ...result.obligations.map((o) => ({ ...o, id: randomUUID(), contractId, runId, status: "proposed" as const })),
    );
    await save(db);
    return runId;
  },

  async review(obligationId, action, reviewer, note) {
    const db = await load();
    const o = db.obligations.find((x) => x.id === obligationId);
    if (!o) throw new Error("Obligation not found");
    o.status = action === "approve" ? "approved" : action === "reject" ? "rejected" : "proposed";
    o.reviewer = action === "reopen" ? null : reviewer;
    o.reviewedAt = action === "reopen" ? null : new Date().toISOString();
    o.reviewNote = note ?? null;
    db.reviewEvents.push({ obligationId, action, actor: reviewer, at: new Date().toISOString(), note });
    await save(db);
  },
};
