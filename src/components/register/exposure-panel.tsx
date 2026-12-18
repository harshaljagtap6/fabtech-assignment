"use client";

import { useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import type { ExtractedObligation } from "@/lib/domain/types";
import { deriveTerms, TERM_LABELS } from "@/lib/rules/terms";
import { claimNoticeDeadline, keyDates, ldExposure } from "@/lib/rules/calculators";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatINR } from "@/lib/utils";

/** Everything on this tab is computed by code from APPROVED obligations only. */
export function ExposurePanel({
  approved,
  contractPrice,
  loaDate,
}: {
  approved: ExtractedObligation[];
  contractPrice: number | null;
  loaDate: string | null;
}) {
  const { terms, sources, missing } = useMemo(() => deriveTerms(approved), [approved]);
  const [weeksC, setWeeksC] = useState(6);
  const [weeksM, setWeeksM] = useState(4);
  const [eventDate, setEventDate] = useState(loaDate ?? "2027-06-10");

  const safe = <T,>(f: () => T): T | null => {
    try {
      return f();
    } catch {
      return null;
    }
  };

  const dates = loaDate ? safe(() => keyDates(terms, loaDate)) : null;
  const ld = contractPrice ? safe(() => ldExposure(terms, contractPrice, weeksC, weeksM)) : null;
  const notice = safe(() => claimNoticeDeadline(terms, eventDate));

  return (
    <div className="space-y-6">
      {approved.length === 0 ? (
        <Alert variant="warning">
          <AlertTriangle />
          <AlertTitle>Nothing approved yet</AlertTitle>
          <AlertDescription>Approve obligations in the Register tab. Calculations use approved rows only.</AlertDescription>
        </Alert>
      ) : missing.length > 0 ? (
        <Alert variant="warning">
          <AlertTriangle />
          <AlertTitle>{missing.length} terms not yet available from approved obligations</AlertTitle>
          <AlertDescription>
            <p>Some calculations below are blank until these are approved: {missing.map((k) => TERM_LABELS[k]).join(", ")}.</p>
          </AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Key dates</CardTitle>
          <CardDescription>From the LOA date ({loaDate ?? "not set"}). Dates that depend on future events use planned dates until actual dates are entered.</CardDescription>
        </CardHeader>
        <CardContent>
          {dates ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>What</TableHead>
                  <TableHead>Rule</TableHead>
                  <TableHead>Clauses</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dates.map((d) => (
                  <TableRow key={d.name}>
                    <TableCell className="font-mono text-xs whitespace-nowrap">{d.date}</TableCell>
                    <TableCell>
                      {d.name} {d.basis === "planned" && <Badge variant="warning">planned</Badge>}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">{d.rule}</TableCell>
                    <TableCell className="font-mono text-xs">{d.sources.join(", ")}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="text-muted-foreground text-sm">Needs approved completion, milestone, guarantee and defect liability terms.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Liquidated damages exposure</CardTitle>
          <CardDescription>What a delay would cost under the approved terms.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid max-w-xl grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="wc">Weeks late on completion</Label>
              <Input id="wc" type="number" min={0} step={0.5} value={weeksC} onChange={(e) => setWeeksC(Number(e.target.value))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wm">Weeks late on bullets milestone</Label>
              <Input id="wm" type="number" min={0} step={0.5} value={weeksM} onChange={(e) => setWeeksM(Number(e.target.value))} />
            </div>
          </div>
          {ld && contractPrice ? (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <Stat label={`Completion LD (${ld.completionWeeksCharged} wks)${ld.completionLdCapped ? " — at cap" : ""}`} value={formatINR(ld.completionLd)} source={sources.ldRatePctPerWeek} />
                <Stat label={`Milestone LD (${ld.milestoneWeeksCharged} wks)`} value={formatINR(ld.milestoneLd)} source={sources.milestoneLdRatePctPerWeek} />
                <Stat
                  label={`Total (${((ld.total / contractPrice) * 100).toFixed(1)}% of price)`}
                  value={formatINR(ld.total)}
                  source={sources.liabilityCapPct}
                  strong
                />
              </div>
              <ul className="text-muted-foreground list-disc space-y-1 pl-5 text-xs">
                {ld.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">Needs approved LD, cap and liability terms.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Claim notice deadline</CardTitle>
          <CardDescription>For a delay event on site: the last day to notify the Engineer-in-Charge in writing.</CardDescription>
        </CardHeader>
        <CardContent className="flex items-end gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="ev">Event date</Label>
            <Input id="ev" type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
          </div>
          <div className="pb-2 text-sm">
            {notice ? (
              <>
                Notify by <span className="font-semibold">{notice}</span>{" "}
                <span className="text-muted-foreground">({sources.claimNoticeDays}; after that the claim is waived)</span>
              </>
            ) : (
              <span className="text-muted-foreground">Needs the approved notice-of-claim obligation.</span>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function Stat({ label, value, source, strong }: { label: string; value: string; source?: string; strong?: boolean }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="text-muted-foreground text-xs">{label}</div>
      <div className={strong ? "text-xl font-semibold" : "text-lg"}>{value}</div>
      {source && <div className="text-muted-foreground font-mono text-xs">{source}</div>}
    </div>
  );
}
