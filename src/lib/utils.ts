import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatINR(value: number): string {
  const crore = value / 1e7;
  if (Math.abs(crore) >= 1) return `₹${crore.toLocaleString("en-IN", { maximumFractionDigits: 2 })} crore`;
  const lakh = value / 1e5;
  return `₹${lakh.toLocaleString("en-IN", { maximumFractionDigits: 2 })} lakh`;
}
