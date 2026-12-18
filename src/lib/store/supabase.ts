import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Clause, Contract, ExtractionRun, Obligation } from "@/lib/domain/types";
import type { Store } from "./types";

/**
 * Supabase store. Server-side only: uses the service-role key, which bypasses RLS.
 * Never import this from a client component.
 */

let client: SupabaseClient | null = null;
function db(): SupabaseClient {
  if (!client) {
    client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false },
    });
  }
  return client;
}

type Res<T> = { data: T | null; error: { message: string } | null };

/** Thrown when Supabase is reachable but the migration has not been applied yet. */
export class DatabaseNotSetUpError extends Error {
  constructor(detail: string) {
    super(
      `Supabase is connected but the tables do not exist yet. Apply supabase/migrations/20261218000000_obligations_register.sql (see README). (${detail})`,
    );
    this.name = "DatabaseNotSetUpError";
  }
}

function fail(message: string): never {
  if (/could not find the table|relation .* does not exist|schema cache/i.test(message)) throw new DatabaseNotSetUpError(message);
  if (/permission denied for table/i.test(message)) {
    throw new Error(
      `${message}. Check that SUPABASE_SERVICE_ROLE_KEY is the secret / service_role key (not the publishable / anon key), and run supabase/migrations/20261218000100_grant_service_role.sql in the SQL Editor.`,
    );
  }
  throw new Error(message);
}

/** For selects that must return rows. */
function check<T>(res: Res<T>): T {
  if (res.error) fail(res.error.message);
  if (res.data === null) throw new Error("Supabase returned no data");
  return res.data;
}

/** For selects where no row is a valid answer. */
function checkMaybe<T>(res: Res<T>): T | null {
  if (res.error) fail(res.error.message);
  return res.data;
}

/** For writes that return nothing. */
function checkOk(res: { error: { message: string } | null }): void {
  if (res.error) fail(res.error.message);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const toContract = (r: any): Contract => ({
  id: r.id,
  name: r.name,
  ownerName: r.owner_name,
  contractPrice: r.contract_price === null ? null : Number(r.contract_price),
  currency: r.currency,
  loaDate: r.loa_date,
  createdAt: r.created_at,
});

const toClause = (r: any): Clause & { id: string } => ({
  id: r.id,
  ref: r.ref,
  title: r.title,
  originalText: r.original_text,
  effectiveText: r.effective_text,
  amendedBy: r.amended_by ?? [],
  referencesRefs: r.references_refs ?? [],
  position: r.position,
});

const toObligation = (r: any, refById: Map<string, string>): Obligation => ({
  id: r.id,
  contractId: r.contract_id,
  runId: r.run_id,
  clauseRef: refById.get(r.clause_id) ?? "?",
  type: r.type,
  summary: r.summary,
  obligatedParty: r.obligated_party,
  ownerStages: r.owner_stages ?? [],
  triggerEvent: r.trigger_event,
  deadline: r.deadline,
  value: r.value,
  relatedRefs: r.related_refs ?? [],
  sourceQuote: r.source_quote,
  grounded: r.grounded,
  confidence: r.confidence === null ? undefined : Number(r.confidence),
  status: r.status,
  reviewer: r.reviewer,
  reviewedAt: r.reviewed_at,
  reviewNote: r.review_note,
});

const toRun = (r: any): ExtractionRun => ({
  id: r.id,
  contractId: r.contract_id,
  extractor: r.extractor,
  model: r.model,
  startedAt: r.started_at,
  finishedAt: r.finished_at,
  stats: r.stats,
});
/* eslint-enable @typescript-eslint/no-explicit-any */

export const supabaseStore: Store = {
  kind: "supabase",

  async listContracts() {
    return check(await db().from("contracts").select("*").order("created_at", { ascending: false })).map(toContract);
  },

  async createContract(input, documents) {
    const row = check(
      await db()
        .from("contracts")
        .insert({
          name: input.name,
          owner_name: input.ownerName,
          contract_price: input.contractPrice,
          currency: input.currency,
          loa_date: input.loaDate,
        })
        .select("id")
        .single(),
    ) as { id: string };
    if (documents.length) {
      checkOk(
        await db()
          .from("contract_documents")
          .insert(documents.map((d) => ({ contract_id: row.id, kind: d.kind, title: d.title, raw_text: d.rawText }))),
      );
    }
    return row.id;
  },

  async getRegister(contractId) {
    const c = checkMaybe(await db().from("contracts").select("*").eq("id", contractId).maybeSingle());
    if (!c) return null;
    const [docs, clauses, obligations, runs] = await Promise.all([
      db().from("contract_documents").select("*").eq("contract_id", contractId).order("created_at"),
      db().from("clauses").select("*").eq("contract_id", contractId).order("position"),
      db().from("obligations").select("*").eq("contract_id", contractId).order("created_at"),
      db().from("extraction_runs").select("*").eq("contract_id", contractId).order("started_at", { ascending: false }),
    ]);
    const clauseRows = check(clauses).map(toClause);
    const refById = new Map(clauseRows.map((x) => [x.id, x.ref]));
    const order = new Map(clauseRows.map((x) => [x.ref, x.position]));
    return {
      contract: toContract(c),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      documents: check(docs).map((d: any) => ({ kind: d.kind, title: d.title, rawText: d.raw_text })),
      clauses: clauseRows,
      obligations: check(obligations)
        .map((o) => toObligation(o, refById))
        .sort((a, b) => (order.get(a.clauseRef) ?? 0) - (order.get(b.clauseRef) ?? 0)),
      runs: check(runs).map(toRun),
    };
  },

  async saveRun(contractId, result) {
    const run = check(
      await db()
        .from("extraction_runs")
        .insert({
          contract_id: contractId,
          extractor: result.extractor,
          model: result.model,
          finished_at: new Date().toISOString(),
          stats: result.stats,
        })
        .select("id")
        .single(),
    ) as { id: string };

    const clauseRows = check(
      await db()
        .from("clauses")
        .upsert(
          result.clauses.map((c) => ({
            contract_id: contractId,
            ref: c.ref,
            title: c.title,
            original_text: c.originalText,
            effective_text: c.effectiveText,
            amended_by: c.amendedBy,
            references_refs: c.referencesRefs,
            position: c.position,
          })),
          { onConflict: "contract_id,ref" },
        )
        .select("id, ref"),
    ) as { id: string; ref: string }[];
    const idByRef = new Map(clauseRows.map((r) => [r.ref, r.id]));

    checkOk(await db().from("obligations").delete().eq("contract_id", contractId).eq("status", "proposed"));
    const rows = result.obligations
      .filter((o) => idByRef.has(o.clauseRef))
      .map((o) => ({
        contract_id: contractId,
        clause_id: idByRef.get(o.clauseRef),
        run_id: run.id,
        type: o.type,
        summary: o.summary,
        obligated_party: o.obligatedParty,
        owner_stages: o.ownerStages,
        trigger_event: o.triggerEvent ?? null,
        deadline: o.deadline ?? null,
        value: o.value ?? null,
        related_refs: o.relatedRefs,
        source_quote: o.sourceQuote,
        grounded: o.grounded,
        confidence: o.confidence ?? null,
      }));
    if (rows.length) checkOk(await db().from("obligations").insert(rows));
    return run.id;
  },

  async review(obligationId, action, reviewer, note) {
    const before = check(await db().from("obligations").select("status").eq("id", obligationId).single());
    const status = action === "approve" ? "approved" : action === "reject" ? "rejected" : "proposed";
    checkOk(
      await db()
        .from("obligations")
        .update({
          status,
          reviewer: action === "reopen" ? null : reviewer,
          reviewed_at: action === "reopen" ? null : new Date().toISOString(),
          review_note: note ?? null,
        })
        .eq("id", obligationId),
    );
    checkOk(
      await db()
        .from("review_events")
        .insert({ obligation_id: obligationId, action, before, after: { status }, actor: reviewer }),
    );
  },
};
