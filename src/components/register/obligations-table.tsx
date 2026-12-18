"use client";

import { Fragment, useMemo, useState, useTransition } from "react";
import { AlertTriangle, Check, ChevronDown, ChevronRight, RotateCcw, ShieldCheck, X } from "lucide-react";
import type { Clause, Obligation, ObligationStatus, Stage } from "@/lib/domain/types";
import { STAGE_LABELS, TYPE_LABELS } from "@/lib/pipeline/stages";
import { reviewAction } from "@/app/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ClauseText } from "./clause-text";
import { describeDeadline, describeValue } from "./format";
import { cn } from "@/lib/utils";

const STATUS_VARIANT: Record<ObligationStatus, "secondary" | "success" | "destructive" | "outline"> = {
  proposed: "secondary",
  approved: "success",
  rejected: "destructive",
  edited: "outline",
};

export function ObligationsTable({
  contractId,
  obligations,
  clauses,
}: {
  contractId: string;
  obligations: Obligation[];
  clauses: Clause[];
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage | "all">("all");
  const [status, setStatus] = useState<ObligationStatus | "all">("all");
  const [pending, start] = useTransition();
  const clauseByRef = useMemo(() => new Map(clauses.map((c) => [c.ref, c])), [clauses]);

  const rows = obligations.filter(
    (o) => (stage === "all" || o.ownerStages.includes(stage)) && (status === "all" || o.status === status),
  );

  const act = (id: string, action: "approve" | "reject" | "reopen") =>
    start(() => reviewAction(contractId, id, action));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">Stage</span>
        {(["all", ...Object.keys(STAGE_LABELS)] as (Stage | "all")[]).map((s) => (
          <Button key={s} size="sm" variant={stage === s ? "default" : "outline"} onClick={() => setStage(s)}>
            {s === "all" ? "All" : STAGE_LABELS[s]}
          </Button>
        ))}
        <span className="text-muted-foreground ml-4">Status</span>
        {(["all", "proposed", "approved", "rejected"] as const).map((s) => (
          <Button key={s} size="sm" variant={status === s ? "default" : "outline"} onClick={() => setStatus(s)}>
            {s[0].toUpperCase() + s.slice(1)}
          </Button>
        ))}
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-6" />
            <TableHead>Clause</TableHead>
            <TableHead>Type</TableHead>
            <TableHead className="w-[38%]">Obligation</TableHead>
            <TableHead>Terms</TableHead>
            <TableHead>Stages</TableHead>
            <TableHead>Checks</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Review</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((o) => {
            const clause = clauseByRef.get(o.clauseRef);
            const isOpen = open === o.id;
            const terms = [describeValue(o.value), describeDeadline(o.deadline)].filter(Boolean);
            return (
              <Fragment key={o.id}>
                <TableRow className={cn(isOpen && "bg-muted/40")}>
                  <TableCell>
                    <button aria-label="Show source" onClick={() => setOpen(isOpen ? null : o.id)}>
                      {isOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                    </button>
                  </TableCell>
                  <TableCell className="font-mono text-xs whitespace-nowrap">
                    {o.clauseRef}
                    {clause?.amendedBy.length ? (
                      <Badge variant="warning" className="ml-1">
                        amended
                      </Badge>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{TYPE_LABELS[o.type]}</Badge>
                  </TableCell>
                  <TableCell className="text-sm">
                    {o.summary}
                    {o.relatedRefs.length > 0 && (
                      <div className="text-muted-foreground mt-1 text-xs">Linked: {o.relatedRefs.join(", ")}</div>
                    )}
                  </TableCell>
                  <TableCell className="text-xs">{terms.length ? terms.join(" · ") : "—"}</TableCell>
                  <TableCell>
                    <div className="flex max-w-40 flex-wrap gap-1">
                      {o.ownerStages.map((s) => (
                        <Badge key={s} variant="secondary">
                          {STAGE_LABELS[s]}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs whitespace-nowrap">
                    {o.grounded ? (
                      <span className="text-success inline-flex items-center gap-1">
                        <ShieldCheck className="size-3.5" /> quote found
                      </span>
                    ) : (
                      <span className="text-destructive inline-flex items-center gap-1">
                        <AlertTriangle className="size-3.5" /> quote not in clause
                      </span>
                    )}
                    {o.confidence !== undefined && (
                      <div className="text-muted-foreground">confidence {Math.round(o.confidence * 100)}%</div>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={STATUS_VARIANT[o.status]}>{o.status}</Badge>
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    {o.status === "proposed" ? (
                      <div className="inline-flex gap-1">
                        <Button size="sm" variant="outline" disabled={pending} onClick={() => act(o.id, "approve")}>
                          <Check /> Approve
                        </Button>
                        <Button size="sm" variant="ghost" disabled={pending} onClick={() => act(o.id, "reject")}>
                          <X /> Reject
                        </Button>
                      </div>
                    ) : (
                      <Button size="sm" variant="ghost" disabled={pending} onClick={() => act(o.id, "reopen")}>
                        <RotateCcw /> Reopen
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
                {isOpen && clause && (
                  <TableRow className="bg-muted/20 hover:bg-muted/20">
                    <TableCell />
                    <TableCell colSpan={8} className="space-y-3 py-4">
                      <div>
                        <div className="text-muted-foreground mb-1 text-xs font-medium uppercase">
                          {clause.ref} {clause.title} — clause as in force (quote highlighted)
                        </div>
                        <ClauseText text={clause.effectiveText} quote={o.sourceQuote} />
                      </div>
                      {clause.amendedBy.length > 0 && (
                        <div>
                          <div className="text-muted-foreground mb-1 text-xs font-medium uppercase">
                            Original text, before {clause.amendedBy.join(", ")}
                          </div>
                          <p className="text-muted-foreground text-sm line-through decoration-1">{clause.originalText}</p>
                        </div>
                      )}
                      {o.reviewer && (
                        <div className="text-muted-foreground text-xs">
                          {o.status} by {o.reviewer} on {o.reviewedAt?.slice(0, 10)}
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            );
          })}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={9} className="text-muted-foreground py-8 text-center">
                No obligations match these filters.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
