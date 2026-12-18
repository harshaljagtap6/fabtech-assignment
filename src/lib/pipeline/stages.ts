import type { ObligationType, Stage } from "@/lib/domain/types";

/** Default owning stages per obligation type. Used by the baseline and as a hint to the LLM. */
export const DEFAULT_STAGES: Record<ObligationType, Stage[]> = {
  completion_time: ["award", "construction", "commissioning"],
  milestone: ["award", "engineering", "procurement", "fabrication", "construction"],
  liquidated_damages: ["tender", "award", "construction", "billing"],
  bank_guarantee: ["award", "billing"],
  advance: ["award", "billing"],
  payment_terms: ["billing"],
  retention: ["billing"],
  price_basis: ["tender", "procurement"],
  price_variation: ["procurement", "construction", "billing"],
  owner_supplied_material: ["procurement", "construction", "billing"],
  notice_of_claim: ["construction", "billing"],
  variation: ["engineering", "construction", "billing"],
  defect_liability: ["commissioning", "billing"],
  set_off: ["tender", "billing"],
  liability_cap: ["tender", "award"],
  site_handover: ["award", "construction"],
  other: [],
};

export const STAGE_LABELS: Record<Stage, string> = {
  tender: "Tender",
  award: "Award",
  engineering: "Engineering",
  procurement: "Procurement",
  fabrication: "Fabrication",
  construction: "Site",
  commissioning: "Commissioning",
  billing: "Billing",
};

export const TYPE_LABELS: Record<ObligationType, string> = {
  completion_time: "Completion time",
  milestone: "Milestone",
  liquidated_damages: "Liquidated damages",
  bank_guarantee: "Bank guarantee",
  advance: "Advance",
  payment_terms: "Payment terms",
  retention: "Retention",
  price_basis: "Price basis",
  price_variation: "Price variation",
  owner_supplied_material: "Owner-supplied material",
  notice_of_claim: "Notice of claim",
  variation: "Variation",
  defect_liability: "Defect liability",
  set_off: "Set-off",
  liability_cap: "Liability cap",
  site_handover: "Site handover",
  other: "Other",
};
