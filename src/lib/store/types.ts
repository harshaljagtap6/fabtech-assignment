import type { Clause, Contract, ExtractionRun, Obligation } from "@/lib/domain/types";
import type { PipelineResult, SourceDocument } from "@/lib/pipeline/run";

export interface Register {
  contract: Contract;
  documents: SourceDocument[];
  clauses: Clause[];
  obligations: Obligation[];
  runs: ExtractionRun[];
}

export type ReviewAction = "approve" | "reject" | "reopen";

export interface Store {
  kind: "supabase" | "local";
  listContracts(): Promise<Contract[]>;
  createContract(input: Omit<Contract, "id" | "createdAt">, documents: SourceDocument[]): Promise<string>;
  getRegister(contractId: string): Promise<Register | null>;
  /** Saves clauses and a new set of PROPOSED obligations. Already reviewed rows are kept. */
  saveRun(contractId: string, result: PipelineResult): Promise<string>;
  review(obligationId: string, action: ReviewAction, reviewer: string, note?: string): Promise<void>;
}
