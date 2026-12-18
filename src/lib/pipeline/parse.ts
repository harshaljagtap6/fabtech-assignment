import type { Clause, Corrigendum } from "@/lib/domain/types";

/**
 * Step 1 of the pipeline: deterministic, no AI.
 * Split conditions text into clauses and apply corrigenda by exact text replacement.
 * If a corrigendum's "find" text is not in the clause, we fail loudly instead of guessing.
 */

const CLAUSE_HEADER = /^(SCC|GCC)\s+(\d+(?:\.\d+)*)\s+([^.]+)\.\s*(.*)$/;
const REF_MENTION = /\b(SCC|GCC)\s+(\d+(?:\.\d+)*)/g;

export function normalise(text: string): string {
  return text
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseClauses(conditionsText: string): Clause[] {
  const clauses: Clause[] = [];
  const paragraphs = conditionsText.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

  for (const para of paragraphs) {
    const line = normalise(para);
    const m = line.match(CLAUSE_HEADER);
    if (m) {
      const ref = `${m[1]} ${m[2]}`;
      clauses.push({
        ref,
        title: m[3].trim(),
        originalText: m[4].trim(),
        effectiveText: m[4].trim(),
        amendedBy: [],
        referencesRefs: [],
        position: clauses.length,
      });
    } else if (clauses.length > 0 && !/^(Special Conditions|\(Fictional)/i.test(line)) {
      // continuation paragraph of the previous clause
      const last = clauses[clauses.length - 1];
      last.originalText += " " + line;
      last.effectiveText = last.originalText;
    }
  }

  for (const c of clauses) c.referencesRefs = findReferences(c.effectiveText, c.ref);
  return clauses;
}

export function findReferences(text: string, selfRef?: string): string[] {
  const refs = new Set<string>();
  for (const m of text.matchAll(REF_MENTION)) {
    const ref = `${m[1]} ${m[2]}`;
    if (ref !== selfRef) refs.add(ref);
  }
  return [...refs];
}

const EDIT_PATTERN =
  /In\s+(SCC|GCC)\s+(\d+(?:\.\d+)*),\s+the words\s+"([^"]+)"\s+(?:are|is)\s+replaced by\s+"([^"]+)"/gi;

export function parseCorrigendum(rawText: string): Corrigendum {
  const text = normalise(rawText);
  const title = text.match(/^(Corrigendum(?: No\.)?\s*\d+)/i)?.[1] ?? "Corrigendum";
  const edits = [...text.matchAll(EDIT_PATTERN)].map((m) => ({
    targetRef: `${m[1].toUpperCase()} ${m[2]}`,
    find: m[3],
    replace: m[4],
  }));
  return { title, rawText: text, edits };
}

export interface ApplyResult {
  clauses: Clause[];
  errors: string[];
  /** Corrigendum text we could not turn into an edit (e.g. a clause deleted or added). Needs a person. */
  unparsed: string[];
}

export function applyCorrigenda(clauses: Clause[], corrigenda: Corrigendum[]): ApplyResult {
  const byRef = new Map(clauses.map((c) => [c.ref, { ...c, amendedBy: [...c.amendedBy] }]));
  const errors: string[] = [];
  const unparsed: string[] = [];

  for (const cor of corrigenda) {
    if (cor.edits.length === 0) unparsed.push(`${cor.title}: no "words X are replaced by Y" edit found — review by hand`);
    for (const edit of cor.edits) {
      const clause = byRef.get(edit.targetRef);
      if (!clause) {
        errors.push(`${cor.title}: target ${edit.targetRef} not found in the conditions`);
        continue;
      }
      if (!clause.effectiveText.includes(edit.find)) {
        errors.push(`${cor.title}: text "${edit.find}" not found in ${edit.targetRef}`);
        continue;
      }
      clause.effectiveText = clause.effectiveText.replace(edit.find, edit.replace);
      clause.amendedBy.push(cor.title);
      clause.referencesRefs = findReferences(clause.effectiveText, clause.ref);
    }
  }
  return { clauses: [...byRef.values()].sort((a, b) => a.position - b.position), errors, unparsed };
}

/** Clauses that mention this clause (reverse links), so "SCC 12.1" shows that SCC 12.3 overrides its cap. */
export function backReferences(clauses: Clause[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const c of clauses) {
    for (const r of c.referencesRefs) {
      map.set(r, [...(map.get(r) ?? []), c.ref]);
    }
  }
  return map;
}
