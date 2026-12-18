# Contract obligations register (fabtech-assignment, Part 3)

[![Watch the 90-second demo video](demo/demo-video.jpg)](demo/demo-video.mp4)

**[▶ Watch the 90-second demo video](demo/demo-video.mp4)**: what each tab, field and action does, using the sample LPG contract.

A working prototype of **Pick 1** from Part 2: it reads an EPC contract, turns every clause into structured obligations, links each one to the exact words it came from, and lets a contracts manager approve or reject each row. Only **approved** rows feed the calculators (key dates, LD exposure, claim notice deadlines, bill and wastage recoveries).

The example is the fictional LPG storage contract with three mounded bullets (Appendix B), plus **Corrigendum No. 2**. All rupee figures assume a contract price of ₹250 crore and an LOA date of 15 Jan 2027, the same assumptions used in Parts 1 and 2.

## How it works

```
Contract text + corrigenda
        │  1. parse (code)          split into clauses, apply corrigenda by exact text replacement,
        ▼                           link clauses that mention each other
Clauses as in force
        │  2. extract (Gemini)      one call per clause, with linked clauses as context,
        ▼                           forced into a JSON schema, validated again with zod
Proposed obligations
        │  3. check (code)          is the quote found word for word in the clause?
        ▼                           which clauses produced nothing?
Review screen
        │  4. approve (person)      clause shown with the quote highlighted; approve / reject
        ▼
Approved register ──► 5. calculate (code)   key dates, LD exposure, claim deadlines, recoveries
```

The rule throughout: **AI reads, code calculates, people approve.** Gemini never does arithmetic or sets a date.

## Run it

Requires Node.js 20.9 or later.

```bash
npm install
cp .env.example .env.local      # Windows: copy .env.example .env.local
npm run dev                     # http://localhost:3000
```

Click **Load sample: LPG mounded bullets**. A baseline (no AI) pass fills the register at once. Add `GEMINI_API_KEY` to `.env.local` and click **Extract with Gemini** for the real extraction.

**Gemini free tier:** works. The default model, `gemini-3.5-flash`, is free. Calls run 2 at a time and retry automatically on rate-limit errors, so one extraction (14 clauses = 14 calls) may take a minute. Note that on the free tier Google may use what you send to improve its products. That is fine for this fictional sample, but use a paid key for real client contracts.

Without Supabase settings, data is saved to `.data/store.json`, so the app works before the database exists.

### Connect Supabase

1. Create a Supabase project.
2. Run both files in `supabase/migrations/`, in order, using the Supabase MCP (`apply_migration`) or by pasting them into the SQL Editor. The second one grants the server role access to the tables (newer Supabase projects don't do this automatically).
3. Put `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `.env.local` and restart. Use the **secret** (`sb_secret_…`) or legacy **service_role** key, not the publishable / anon key. The badge on the home page switches to "Supabase".

RLS is enabled with no policies, so only the server (using the service-role key) can read or write. Per-user policies come with login.

## Tests and evaluation

```bash
npm test            # 32 tests: parser, corrigenda, grounding, Gemini path (stubbed), rules engine, baseline failure modes
npm run eval        # score the baseline against the hand-labelled answer key
npm run eval:llm    # score Gemini against the same key (needs GEMINI_API_KEY)
```

The answer key (`data/contracts/lpg-mounded-bullets/gold.json`) has 17 obligations. Eight of them are **traps** a careless reading gets wrong:

| Trap | Clause |
| --- | --- |
| LD rate changed from 0.5% to 1% per week by Corrigendum No. 2 | SCC 12.1 |
| Milestone LD is added on top and is **outside** the 10% cap | SCC 12.3 |
| Retention is a second obligation inside the payment clause | SCC 9.1 |
| Progressive site handover is a second obligation inside the completion clause | SCC 1.4 |
| Plate price variation overrides SCC 14.1, and only for delays caused solely by the Owner | SCC 14.2 |
| Scope can change by ±25% with **no** extension of time | SCC 19.1 |
| Defect liability period ends at "whichever ends later" of two future events | SCC 22.1 |
| Owner can deduct money owed under **other** contracts | SCC 25.1 |

### Results so far

| Extractor | Found | Fully correct | Traps passed | Quotes not found in clause |
| --- | --- | --- | --- | --- |
| Baseline (keywords + regex) | 82% | 53% | 3 / 8 | 0 |
| Gemini | run `npm run eval:llm` | | | |

**Where the baseline fails:** it makes one row per clause, so it misses retention, milestone LD and site handover. It keeps only the first sentence containing a number, so it drops "deemed waived" from the claim notice and the 80% end of advance recovery. It reads only the first percentage, so it misses the LD cap. Corrigenda are applied *before* any extraction, so even the baseline gets the 1% rate right. That is deliberate: amendments are handled by code, not left to a model.

### Known limits (what I would change next)

- **Corrigenda that aren't word replacements** ("SCC 19.1 is deleted") are not applied. They are flagged as "review by hand" instead of being ignored.
- **The grounding check proves the quote exists, not that it was read correctly.** A correct quote with a wrong number in `value` still needs a person. That is why every row needs approval.
- **Ambiguous contract wording** is surfaced, not resolved. For example: does the 2.5% wastage allowance apply to quantity issued or quantity used? Does the 100% liability cap also limit LD? The calculators state the assumption they make.
- **Clause splitting** expects headings like `SCC 12.1 Title.` Real tenders (scanned PDFs, numbered sub-clauses, tables) need a proper PDF and OCR step.
- **No login yet.** The reviewer name comes from `REVIEWER_NAME`. Every approve, reject and reopen is still stored in `review_events` in Supabase.

## How a person checks the output

1. Each row shows **"quote found"** or **"quote not in clause"**. A missing quote means the model paraphrased or invented it, so treat the row as suspect.
2. Expanding a row shows the clause **as in force**, with the quote highlighted, plus the original text if a corrigendum changed it.
3. Clauses that produced **nothing** are listed at the top, so nothing is silently skipped.
4. Nothing reaches the calculators until a named person approves it. The Key dates tab lists which terms are still missing.
5. Before trusting a new model or prompt, run `npm run eval:llm` against labelled contracts and compare.

## Project layout

```
data/contracts/lpg-mounded-bullets/   sample contract, corrigendum, answer key
supabase/migrations/                  database schema
src/lib/pipeline/                     parse, corrigenda, extractors (Gemini + baseline), grounding
src/lib/rules/                        approved obligations -> terms -> calculators
src/lib/store/                        Supabase store and local-file fallback
src/lib/eval/                         scoring against the answer key
src/app/, src/components/             Next.js app with shadcn/ui
tests/                                vitest
scripts/eval.ts                       evaluation CLI
```

## Tools used

Next.js 16, React 19, Tailwind CSS 4, shadcn/ui (components added by hand from the shadcn source, so `components.json` is set up for `npx shadcn add`), Supabase, Google Gemini via `@google/genai`, zod, vitest. Built with help from Claude (Anthropic) as a coding assistant.
