import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { AlertTriangle, Database, FileText, Sparkles } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { getStore } from "@/lib/store";
import { loadSampleAction } from "./actions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatINR } from "@/lib/utils";

export default function Home() {
  return (
    <Suspense fallback={<p className="text-muted-foreground text-sm">Loading…</p>}>
      <ContractsList />
    </Suspense>
  );
}

async function ContractsList() {
  await connection();
  const store = getStore();
  let contracts: Awaited<ReturnType<typeof store.listContracts>> = [];
  let setupError: string | null = null;
  try {
    contracts = await store.listContracts();
  } catch (e) {
    if (e instanceof Error && e.name === "DatabaseNotSetUpError") setupError = e.message;
    else throw e;
  }
  const llmReady = !!process.env.GEMINI_API_KEY;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold">Contracts</h1>
          <p className="text-muted-foreground max-w-2xl text-sm">
            Load a tender or contract, extract its obligations, and approve each one against the clause it came from.
            Only approved obligations feed key dates and penalty calculations.
          </p>
          <div className="flex gap-2">
            <Badge variant="outline">
              <Database /> Storage: {store.kind === "supabase" ? "Supabase" : "local file (.data/store.json)"}
            </Badge>
            <Badge variant={llmReady ? "success" : "warning"}>
              <Sparkles /> Gemini extraction: {llmReady ? "ready" : "no API key"}
            </Badge>
          </div>
        </div>
        <form action={loadSampleAction}>
          <Button type="submit">
            <FileText /> Load sample: LPG mounded bullets
          </Button>
        </form>
      </div>

      {setupError && (
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertTitle>Database not set up yet</AlertTitle>
          <AlertDescription>
            <p>
              Supabase is connected, but its tables don&apos;t exist. Open your Supabase project, go to SQL Editor,
              paste the contents of <code>supabase/migrations/20261218000000_obligations_register.sql</code>, click Run,
              then reload this page.
            </p>
            <p>Or remove the SUPABASE_ variables from .env.local to use the local file store for now.</p>
          </AlertDescription>
        </Alert>
      )}

      {setupError ? null : contracts.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>No contracts yet</CardTitle>
            <CardDescription>
              Load the sample contract (Appendix B special conditions plus Corrigendum No. 2) to see the register.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {contracts.map((c) => (
            <Link key={c.id} href={`/contracts/${c.id}`}>
              <Card className="hover:bg-muted/40 transition-colors">
                <CardHeader>
                  <CardTitle>{c.name}</CardTitle>
                  <CardDescription>{c.ownerName}</CardDescription>
                </CardHeader>
                <CardContent className="text-muted-foreground flex gap-4 text-sm">
                  {c.contractPrice !== null && <span>{formatINR(c.contractPrice)}</span>}
                  {c.loaDate && <span>LOA {c.loaDate}</span>}
                  <span>Added {c.createdAt.slice(0, 10)}</span>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
