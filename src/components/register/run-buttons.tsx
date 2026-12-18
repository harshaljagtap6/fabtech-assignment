"use client";

import { useState, useTransition } from "react";
import { Loader2, Play, Sparkles } from "lucide-react";
import { runExtractionAction } from "@/app/actions";
import { Button } from "@/components/ui/button";

export function RunButtons({ contractId, llmReady }: { contractId: string; llmReady: boolean }) {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  const run = (kind: "llm" | "baseline-rules") =>
    start(async () => {
      setMessage(null);
      const r = await runExtractionAction(contractId, kind);
      setMessage(
        r.ok
          ? `Done: ${r.stats.obligations} proposed, ${r.stats.ungrounded} with quotes not found, ${r.stats.unclassifiedClauses.length} clauses with nothing extracted.`
          : `Failed: ${r.error}`,
      );
    });

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        <Button variant="outline" disabled={pending} onClick={() => run("baseline-rules")}>
          <Play /> Re-run baseline
        </Button>
        <Button
          disabled={pending || !llmReady}
          onClick={() => run("llm")}
          title={llmReady ? undefined : "Set GEMINI_API_KEY in .env.local"}
        >
          {pending ? <Loader2 className="animate-spin" /> : <Sparkles />} Extract with Gemini
        </Button>
      </div>
      <p className="text-muted-foreground text-xs">
        Re-running replaces proposed rows only. Approved and rejected rows are kept.
      </p>
      {message && <p className="text-xs">{message}</p>}
    </div>
  );
}
