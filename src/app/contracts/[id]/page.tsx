import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { AlertTriangle } from "lucide-react";
import { getStore } from "@/lib/store";
import { formatINR } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ObligationsTable } from "@/components/register/obligations-table";
import { RunButtons } from "@/components/register/run-buttons";
import { ExposurePanel } from "@/components/register/exposure-panel";

export default function ContractPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="text-muted-foreground text-sm">Loading register…</p>}>
      <ContractRegister params={params} />
    </Suspense>
  );
}

async function ContractRegister({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const reg = await getStore().getRegister(id);
  if (!reg) notFound();

  const { contract, clauses, obligations, runs } = reg;
  const latest = runs[0];
  const count = (s: string) => obligations.filter((o) => o.status === s).length;
  const ungrounded = obligations.filter((o) => !o.grounded && o.status === "proposed").length;
  const approved = obligations.filter((o) => o.status === "approved");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">{contract.name}</h1>
          <p className="text-muted-foreground text-sm">
            {contract.ownerName} · {contract.contractPrice !== null && formatINR(contract.contractPrice)} · LOA {contract.loaDate ?? "not set"}
          </p>
          {latest && (
            <p className="text-muted-foreground text-xs">
              Last extraction: {latest.extractor}
              {latest.model ? ` (${latest.model})` : ""} on {latest.startedAt.slice(0, 16).replace("T", " ")}
            </p>
          )}
        </div>
        <RunButtons contractId={contract.id} llmReady={!!process.env.GEMINI_API_KEY} />
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <Metric label="Proposed (to review)" value={count("proposed")} />
        <Metric label="Approved" value={count("approved")} />
        <Metric label="Rejected" value={count("rejected")} />
        <Metric label="Quotes not found in clause" value={ungrounded} warn={ungrounded > 0} />
      </div>

      {latest && (latest.stats.errors.length > 0 || latest.stats.unclassifiedClauses.length > 0) && (
        <Alert variant="warning">
          <AlertTriangle />
          <AlertTitle>Needs a person&apos;s attention</AlertTitle>
          <AlertDescription>
            {latest.stats.unclassifiedClauses.length > 0 && (
              <p>Clauses with nothing extracted (read these by hand): {latest.stats.unclassifiedClauses.join(", ")}</p>
            )}
            {latest.stats.errors.map((e) => (
              <p key={e}>{e}</p>
            ))}
          </AlertDescription>
        </Alert>
      )}

      <Tabs defaultValue="register">
        <TabsList>
          <TabsTrigger value="register">Register</TabsTrigger>
          <TabsTrigger value="dates">Key dates and exposure</TabsTrigger>
          <TabsTrigger value="clauses">Clauses</TabsTrigger>
          <TabsTrigger value="runs">Extraction runs</TabsTrigger>
        </TabsList>

        <TabsContent value="register" className="pt-2">
          <ObligationsTable contractId={contract.id} obligations={obligations} clauses={clauses} />
        </TabsContent>

        <TabsContent value="dates" className="pt-2">
          <ExposurePanel approved={approved} contractPrice={contract.contractPrice} loaDate={contract.loaDate} />
        </TabsContent>

        <TabsContent value="clauses" className="space-y-3 pt-2">
          {clauses.map((c) => (
            <Card key={c.ref} className="gap-3 py-4">
              <CardHeader className="px-4">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <span className="font-mono">{c.ref}</span> {c.title}
                  {c.amendedBy.map((a) => (
                    <Badge key={a} variant="warning">
                      amended by {a}
                    </Badge>
                  ))}
                  {c.referencesRefs.length > 0 && <Badge variant="outline">refers to {c.referencesRefs.join(", ")}</Badge>}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 px-4 text-sm">
                <p>{c.effectiveText}</p>
                {c.amendedBy.length > 0 && <p className="text-muted-foreground line-through">{c.originalText}</p>}
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="runs" className="pt-2">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Extractor</TableHead>
                <TableHead>Proposed</TableHead>
                <TableHead>Quotes not found</TableHead>
                <TableHead>Clauses with nothing</TableHead>
                <TableHead>Errors</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {runs.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-mono text-xs">{r.startedAt.slice(0, 19).replace("T", " ")}</TableCell>
                  <TableCell>
                    {r.extractor}
                    {r.model ? ` · ${r.model}` : ""}
                  </TableCell>
                  <TableCell>{r.stats.obligations}</TableCell>
                  <TableCell>{r.stats.ungrounded}</TableCell>
                  <TableCell className="text-xs">{r.stats.unclassifiedClauses.join(", ") || "—"}</TableCell>
                  <TableCell className="text-xs">{r.stats.errors.join("; ") || "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Metric({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <Card className="gap-1 py-4">
      <CardHeader className="px-4">
        <div className="text-muted-foreground text-xs">{label}</div>
      </CardHeader>
      <CardContent className={`px-4 text-2xl font-semibold ${warn ? "text-destructive" : ""}`}>{value}</CardContent>
    </Card>
  );
}
