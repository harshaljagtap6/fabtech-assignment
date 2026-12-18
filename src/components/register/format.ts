import type { Deadline, ObligationValue } from "@/lib/domain/types";

export function describeValue(v?: ObligationValue | null): string | null {
  if (!v) return null;
  const parts: string[] = [];
  if (v.percent !== undefined) parts.push(`${v.percent}%${v.per ? ` per ${v.per}` : ""}${v.base ? ` of ${v.base.replace(/_/g, " ")}` : ""}`);
  if (v.cap_percent !== undefined) parts.push(`cap ${v.cap_percent}%`);
  if (v.range_percent) parts.push(`between ${v.range_percent[0]}% and ${v.range_percent[1]}%`);
  if (v.threshold_percent !== undefined) parts.push(`beyond ${v.threshold_percent}%`);
  if (v.multiplier !== undefined) parts.push(`× ${v.multiplier}`);
  if (v.uncapped_by?.length) parts.push(`not capped by ${v.uncapped_by.join(", ")}`);
  if (v.quantity !== undefined) parts.push(`${v.quantity}${v.unit ? ` ${v.unit}` : ""}`);
  return parts.length ? parts.join(" · ") : null;
}

export function describeDeadline(d?: Deadline | null): string | null {
  if (!d) return null;
  const o = d.offset;
  const off = o
    ? [o.months && `${o.months} months`, o.weeks && `${o.weeks} weeks`, o.days && `${o.days} days`].filter(Boolean).join(" ")
    : "";
  if (off) return `${off} from ${d.anchor}`;
  return d.rule ?? d.anchor;
}
