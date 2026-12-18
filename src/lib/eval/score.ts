import type { ExtractedObligation } from "@/lib/domain/types";

export type Check =
  | { path: string; equals: number }
  | { path: string; contains: string }
  | { includes: string[] }
  | { relatedIncludes: string }
  | { anyOf: Check[] };

export interface GoldEntry {
  id: string;
  trap?: string;
  obligation: ExtractedObligation;
  checks: Check[];
}

export interface EntryResult {
  id: string;
  clauseRef: string;
  type: string;
  trap?: string;
  found: boolean;
  correct: boolean;
  grounded: boolean | null;
  failedChecks: string[];
}

export interface Score {
  entries: EntryResult[];
  recall: number; // gold obligations found (right clause + type)
  accuracy: number; // found AND all checks pass
  trapsPassed: number;
  trapsTotal: number;
  extras: { clauseRef: string; type: string }[]; // extracted rows with no gold match (review: may be fine)
}

function get(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), obj);
}

const near = (a: unknown, b: number) => typeof a === "number" && Math.abs(a - b) < 1e-9;

export function describe(c: Check): string {
  if ("anyOf" in c) return `any of (${c.anyOf.map(describe).join(" | ")})`;
  if ("includes" in c) return `text includes "${c.includes.join('", "')}"`;
  if ("relatedIncludes" in c) return `links to ${c.relatedIncludes}`;
  if ("equals" in c) return `${c.path} = ${c.equals}`;
  return `${c.path} contains ${c.contains}`;
}

export function passes(o: ExtractedObligation, c: Check): boolean {
  if ("anyOf" in c) return c.anyOf.some((x) => passes(o, x));
  if ("includes" in c) {
    const text = `${o.sourceQuote} ${o.summary}`.toLowerCase();
    return c.includes.every((s) => text.includes(s.toLowerCase()));
  }
  if ("relatedIncludes" in c) return (o.relatedRefs ?? []).includes(c.relatedIncludes);
  if ("equals" in c) return near(get(o, c.path), c.equals);
  const v = get(o, c.path);
  return Array.isArray(v) && v.includes(c.contains);
}

export function score(gold: GoldEntry[], extracted: (ExtractedObligation & { grounded?: boolean })[]): Score {
  const used = new Set<number>();
  const entries: EntryResult[] = gold.map((g) => {
    const candidates = extracted
      .map((o, i) => ({ o, i }))
      .filter(({ o, i }) => !used.has(i) && o.clauseRef === g.obligation.clauseRef && o.type === g.obligation.type);
    if (candidates.length === 0) {
      return {
        id: g.id,
        clauseRef: g.obligation.clauseRef,
        type: g.obligation.type,
        trap: g.trap,
        found: false,
        correct: false,
        grounded: null,
        failedChecks: ["not extracted"],
      };
    }
    const best = candidates
      .map(({ o, i }) => ({ o, i, failed: g.checks.filter((c) => !passes(o, c)) }))
      .sort((a, b) => a.failed.length - b.failed.length)[0];
    used.add(best.i);
    return {
      id: g.id,
      clauseRef: g.obligation.clauseRef,
      type: g.obligation.type,
      trap: g.trap,
      found: true,
      correct: best.failed.length === 0,
      grounded: best.o.grounded ?? null,
      failedChecks: best.failed.map(describe),
    };
  });

  const traps = entries.filter((e) => e.trap);
  return {
    entries,
    recall: entries.filter((e) => e.found).length / entries.length,
    accuracy: entries.filter((e) => e.correct).length / entries.length,
    trapsPassed: traps.filter((e) => e.correct).length,
    trapsTotal: traps.length,
    extras: extracted.filter((_, i) => !used.has(i)).map((o) => ({ clauseRef: o.clauseRef, type: o.type })),
  };
}
