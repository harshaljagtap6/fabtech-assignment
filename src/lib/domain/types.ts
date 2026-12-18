import { z } from "zod";

export const STAGES = [
  "tender",
  "award",
  "engineering",
  "procurement",
  "fabrication",
  "construction",
  "commissioning",
  "billing",
] as const;
export const StageSchema = z.enum(STAGES);
export type Stage = z.infer<typeof StageSchema>;

export const OBLIGATION_TYPES = [
  "completion_time",
  "milestone",
  "liquidated_damages",
  "bank_guarantee",
  "advance",
  "payment_terms",
  "retention",
  "price_basis",
  "price_variation",
  "owner_supplied_material",
  "notice_of_claim",
  "variation",
  "defect_liability",
  "set_off",
  "liability_cap",
  "site_handover",
  "other",
] as const;
export const ObligationTypeSchema = z.enum(OBLIGATION_TYPES);
export type ObligationType = z.infer<typeof ObligationTypeSchema>;

export const PartySchema = z.enum(["contractor", "owner", "both"]);
export const StatusSchema = z.enum(["proposed", "approved", "rejected", "edited"]);
export type ObligationStatus = z.infer<typeof StatusSchema>;

/** A deadline expressed relative to an anchor event, so dates can be recomputed when the anchor moves. */
export const DeadlineSchema = z.object({
  anchor: z.string().describe("Event the deadline runs from, e.g. 'LOA', 'event', 'certification', 'mechanical_completion'"),
  offset: z
    .object({ days: z.number().optional(), weeks: z.number().optional(), months: z.number().optional() })
    .optional(),
  rule: z.string().optional().describe("Free-text rule when it is not a simple offset, e.g. 'later of A and B'"),
});
export type Deadline = z.infer<typeof DeadlineSchema>;

/** Numeric terms. All percentages are plain numbers (10 means 10%). */
export const ValueSchema = z.object({
  percent: z.number().optional(),
  per: z.string().optional().describe("Rate period, e.g. 'week', 'year'"),
  base: z.string().optional().describe("What the percent is of, e.g. 'contract_price', 'running_bill'"),
  cap_percent: z.number().optional(),
  uncapped_by: z.array(z.string()).optional().describe("Clause refs whose cap explicitly does NOT apply"),
  multiplier: z.number().optional(),
  threshold_percent: z.number().optional(),
  range_percent: z.array(z.number()).min(2).max(2).optional().describe("[start, end] percentages"),
  quantity: z.number().optional(),
  unit: z.string().optional(),
});
export type ObligationValue = z.infer<typeof ValueSchema>;

export interface Clause {
  ref: string; // "SCC 12.1"
  title: string;
  originalText: string;
  effectiveText: string;
  amendedBy: string[];
  referencesRefs: string[];
  position: number;
}

export interface Corrigendum {
  title: string; // "Corrigendum No. 2"
  rawText: string;
  edits: { targetRef: string; find: string; replace: string }[];
}

/** What an extractor proposes. Not trusted until a person approves it. */
export const ExtractedObligationSchema = z.object({
  clauseRef: z.string(),
  type: ObligationTypeSchema,
  summary: z.string(),
  obligatedParty: PartySchema,
  ownerStages: z.array(StageSchema),
  triggerEvent: z.string().nullable().optional(),
  deadline: DeadlineSchema.nullable().optional(),
  value: ValueSchema.nullable().optional(),
  relatedRefs: z.array(z.string()).default([]),
  sourceQuote: z.string(),
  confidence: z.number().min(0).max(1).optional(),
});
export type ExtractedObligation = z.infer<typeof ExtractedObligationSchema>;

export interface Obligation extends ExtractedObligation {
  id: string;
  contractId: string;
  runId: string | null;
  grounded: boolean;
  status: ObligationStatus;
  reviewer?: string | null;
  reviewedAt?: string | null;
  reviewNote?: string | null;
}

export interface Contract {
  id: string;
  name: string;
  ownerName?: string | null;
  contractPrice: number | null;
  currency: string;
  loaDate: string | null; // ISO date
  createdAt: string;
}

export interface ExtractionRun {
  id: string;
  contractId: string;
  extractor: "baseline-rules" | "llm";
  model?: string | null;
  startedAt: string;
  finishedAt?: string | null;
  stats: {
    obligations: number;
    ungrounded: number;
    unclassifiedClauses: string[];
    errors: string[];
  };
}
