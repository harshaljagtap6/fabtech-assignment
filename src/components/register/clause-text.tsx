import { normalise } from "@/lib/pipeline/parse";

/** Shows the clause with the extracted quote highlighted, so a reviewer checks it in seconds. */
export function ClauseText({ text, quote }: { text: string; quote?: string }) {
  if (!quote) return <p className="text-sm leading-relaxed">{text}</p>;
  const hay = normalise(text);
  const needle = normalise(quote).replace(/[.;,]+$/, "");
  const i = hay.toLowerCase().indexOf(needle.toLowerCase());
  if (i < 0) return <p className="text-sm leading-relaxed">{hay}</p>;
  return (
    <p className="text-sm leading-relaxed">
      {hay.slice(0, i)}
      <mark className="bg-warning/30 rounded px-0.5 text-inherit">{hay.slice(i, i + needle.length)}</mark>
      {hay.slice(i + needle.length)}
    </p>
  );
}
