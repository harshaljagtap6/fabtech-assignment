import type { Metadata } from "next";
import Link from "next/link";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";

export const metadata: Metadata = {
  title: "Contract obligations register",
  description: "Turns EPC contract clauses into reviewed, structured obligations that every stage can use.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${GeistSans.variable} ${GeistMono.variable} font-sans antialiased`}>
        <header className="border-b">
          <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-6">
            <Link href="/" className="font-semibold">
              Contract obligations register
            </Link>
            <span className="text-muted-foreground text-sm">EPC platform · prototype</span>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-6 py-8">{children}</main>
      </body>
    </html>
  );
}
