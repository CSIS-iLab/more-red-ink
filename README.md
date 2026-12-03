# More Red Ink — Industrial Policy Spending Calculator

## What is this

An interactive calculator for exploring estimates of industrial policy spending by China and seven other economies (Brazil, France, Germany, Japan, South Korea, Taiwan, the United States) for 2019–2024. It accompanies the CSIS Trustee Chair in Chinese Business & Economics report _More Red Ink: The Emerging Industrial Policy Spending Arms Race by China and Others_.

Spending is built up as a "stack" of ten **spending components** (direct subsidies, tax incentives, below-market credit, state investment funds, government procurement, and so on). For several components there are reasonable alternative ways to estimate the value, so the reader chooses **assumptions** and the calculator shows the resulting estimates in four charts.

Readers use it in one of two **modes**:

- **Fast-Track** — pick _Minimum_ or _Maximum_, two predefined sets of assumptions.
- **User-Driven** — answer six assumption questions individually.

Then they view **The Results** (`/results`): four Highcharts charts plus a **Receipt** table that explains, in words, what each component's numbers are based on. Any chart can be shared as a link (`/share?...`) that encodes the assumptions, the chart and its display settings; opening it recalculates that chart from the encoded choices using the data and code current at the time it is opened.

The application is a static SvelteKit site. All calculation happens in the browser from a published Google Sheet CSV; there is no server, database or API of our own.

## Where does this live

|                        |                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repository             | `CSIS-iLab/more-red-ink`, default branch `main`                                                                                                                                                                                                                                                                                                                                                                                                      |
| Hosting                | Netlify project **`more-red-ink`**. `main` is deployed to Netlify (per the original README); each pull request gets a deploy preview at `https://deploy-preview-<PR#>--more-red-ink.netlify.app` (posted by `netlify[bot]` on the PR).                                                                                                                                                                                                               |
| Production host        | `https://more-red-ink.netlify.app/` — password protection was intentionally enabled ahead of publication (developer-provided, 2026-12); it returned HTTP 401 on 2026-12-03. Don't change or work around it.                                                                                                                                                                                                                                          |
| Custom domain          | `https://calculator.csis.org/` is the calculator's configured custom domain (developer-provided, 2026-12).                                                                                                                                                                                                                                                                                                                                           |
| Reader-facing URL      | Not documented beyond the custom domain. `REPORT_URL` in `src/lib/utils/links.js` (the report link) is still a placeholder (`https://www.csis.org/`).                                                                                                                                                                                                                                                                                                |
| Netlify build settings | Not in the repository (there is no `netlify.toml`), so they live in the Netlify UI. The build must run `npm run build` and publish `build/`. **Unknown:** the configured Node version and who administers the Netlify project.                                                                                                                                                                                                                       |
| Data                   | A Google Sheet published to the web as CSV (see [docs/calculation.md](docs/calculation.md#the-source-data)). On 2026-12-01 the original sheet had an ownership/access problem after the Google enterprise migration; a copy was made, its Sheet 2 published as CSV, and `DATA_URL` updated (`b129612`). The underlying data was not intentionally changed (developer-provided). **Unknown:** who owns the copy and who on the program side edits it. |

## How to work on development

Requirements: Node.js 20 (20.19 or later — Vite 8 requires it; 20.19.1 was used to verify these docs) and npm. There is no `.nvmrc`, and `.npmrc` sets `engine-strict=true` but `package.json` declares no `engines`, so nothing enforces the Node version.

```bash
npm ci          # install exactly what package-lock.json specifies
npm run dev     # local dev server (Vite)
```

No `.env` or secrets are needed. The app fetches the live published CSV from Google at runtime, so local development needs network access. There is no data build step: **after a sheet edit, every environment shows the new data on its next successful data load** (a new page load or refresh). A tab that is already open keeps the data it loaded until it is reloaded, because `loadData()` caches the request for the life of the page ([details](docs/calculation.md#where-it-comes-from)).

### Checks before opening a pull request

```bash
npm run check   # svelte-check (types/a11y diagnostics) — passes at 9982397
npm run lint    # prettier --check . && eslint .
npm run build   # static build into build/ — passes at 9982397
```

**Known baseline:** at `9982397` (2026-12-02) `npm run lint` **fails** because Prettier reports formatting differences in 21 files; `eslint .` on its own passes. Treat Prettier failures in files you did not touch as pre-existing.

There is no automated test suite. See [How to verify changes](#how-to-verify-changes) for the manual checks that cover the logic most likely to break.

### Branch workflow

Development happens on feature branches, not directly on `main`. Start from an up-to-date `main`, keep the branch scoped to one work package (usually one GitHub issue), push it and open a PR into `main`. Netlify builds a deploy preview for the PR; merging to `main` deploys. When work depends on another feature, merge the prerequisite into `main` first rather than branching from the other feature branch.

### Rollback

**Inferred** (standard Netlify behavior, not verified for this project): roll back by publishing an earlier deploy from the Netlify project's _Deploys_ page, or by reverting the merge commit on `main` so Netlify rebuilds. A data problem is rolled back in the Google Sheet itself (its version history), not in Netlify — the app always reads the live sheet.

## How the application is organized

The central rule (from `architecture-notes.md`, and still true in the code) is that three kinds of data stay separate:

```
Google Sheet CSV ──► loadData()  ──► source rows (one per economy × year × unit)
                                          │
calculatorState (user choices) ───────────┤
        │                                 ▼
        │                       calculateEstimate(data, state)
        │                                 │
        │                                 ▼
        │                       resolved rows (10 canonical components + total)
        │                                 │
        │                                 ▼
        │                          the four charts
        ├──► Receipt (assumptions as text; never sees numbers)
        └──► buildShareUrl() ──► /share?… ──► parseShareUrl() ──► charts + Receipt
```

1. **Source data** — loaded and normalized by `src/lib/data/loadData.js`. Knows the spreadsheet's columns; knows nothing about the user's choices.
2. **Calculator state** — the user's choices and each chart's display settings, in `src/lib/stores/calculatorState.js`, persisted to `sessionStorage`. Never holds data or results.
3. **Calculated data** — produced on demand by `calculateEstimate()` in `src/lib/data/calculateEstimate.js`, the only module that knows which spreadsheet column a choice maps to. It is never stored.

| Area                                              | Files                                                                          | Read more                                                    |
| ------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| Data loading, methodology, calculations, units    | `src/lib/data/`, `src/lib/utils/spendingComponents.js`, `assumptionOptions.js` | [docs/calculation.md](docs/calculation.md)                   |
| Modes, routes, persistence, "start over" behavior | `src/lib/stores/calculatorState.js`, `src/routes/**`, `AppHeader.svelte`       | [docs/state-and-navigation.md](docs/state-and-navigation.md) |
| Charts, hover behavior, axis ticks, Receipt       | `src/lib/components/charts/**`, `src/lib/utils/chart*.js`, `receiptContent.js` | [docs/charts-and-receipt.md](docs/charts-and-receipt.md)     |
| Share links                                       | `src/lib/sharing/**`, `src/routes/share/+page.svelte`                          | [docs/sharing.md](docs/sharing.md)                           |

`architecture-notes.md` is the design record written before implementation. It explains the reasoning behind these boundaries and is worth reading, but parts of it no longer match the code (for example, `/visualizer` became `/results`, below-market credit "stock vs flow" was removed, and User-Driven now has six choices, not five). The current behavior is described in `docs/`; each divergence is listed in [docs/state-and-navigation.md](docs/state-and-navigation.md#where-the-code-differs-from-architecture-notesmd).

The application uses Svelte 5 runes (forced on for all project files in `svelte.config.js`). New Svelte code should use Svelte 5 patterns rather than legacy APIs. Components consume calculator state and resolved estimate rows; they must not interpret raw spreadsheet columns.

## External services

| Service                                           | Used for                    | Where configured                                                                              | Notes                                                                                                                                                          |
| ------------------------------------------------- | --------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google Sheets ("Publish to web" CSV)              | All numbers                 | `DATA_URL` in `src/lib/data/loadData.js`                                                      | Public, unauthenticated. Changing the sheet's columns can break the app silently (see calculation docs).                                                       |
| Netlify                                           | Hosting, PR deploy previews | Netlify UI (project `more-red-ink`)                                                           | Access-protected as of 2026-12-03.                                                                                                                             |
| Highcharts 13                                     | All charts                  | `package.json`; theme in `src/lib/utils/chartTheme.js`                                        | Commercial license required for non-personal use. **Unknown:** which CSIS license covers this project. [API reference](https://api.highcharts.com/highcharts/) |
| Google Tag Manager / Google Analytics 4           | Usage events                | Two tag snippets in `src/app.html`; events via `trackEvent()` in `src/lib/utils/analytics.js` | See the caveat below.                                                                                                                                          |
| Adobe Fonts (Typekit) and Google Fonts (IBM Plex) | Typography                  | `<svelte:head>` in `src/routes/+layout.svelte`                                                | If a font kit is removed, text falls back to system fonts; nothing breaks functionally.                                                                        |

### Analytics events

`trackEvent()` calls `window.gtag('event', …)`, which pushes onto `dataLayer`. It returns early if `gtag` is missing, but `src/app.html` always defines `gtag` (twice, inline), so in practice every event is pushed even if the tag scripts are blocked; nothing in the app depends on analytics.

**Unverified setup:** `app.html` loads the Google Tag Manager loader (`googletagmanager.com/gtm.js`) once with the GA4 measurement ID and once with the GTM container ID, and never calls `gtag('config', …)`. Whether these events reach GA4 therefore depends on the GTM container forwarding `dataLayer` events, which is configured in GTM, not in this repository. **Unknown:** who administers the GTM container and GA4 property. Check a deploy preview in GA4's realtime view after changing analytics.

| Event                   | Fired when                                                                                      | Parameters                                                                                                                            |
| ----------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `calculator_started`    | A mode is entered that differs from the current one (`startMode`)                               | `calculator_mode`                                                                                                                     |
| `assumption_selected`   | A choice changes to a non-null value                                                            | `calculator_mode`, `assumption`, `selection`                                                                                          |
| `estimate_completed`    | "Next: The Results" with a complete estimate                                                    | `calculator_mode`                                                                                                                     |
| `estimate_assumption`   | Same moment, once per final choice                                                              | `calculator_mode`, `assumption`, `selection`                                                                                          |
| `chart_control_changed` | A chart setting changes                                                                         | `calculator_mode`, `chart`, `control`, `selection`                                                                                    |
| `estimate_shared`       | **Both** the "Share chart" button on Results **and** a successful "Copy link" on the Share page | `calculator_mode`, `chart` (Results does not pass `mode` to the historical chart, so its Share event has `calculator_mode` undefined) |
| `estimate_restarted`    | "Create a new estimate" on Results or Share                                                     | `calculator_mode`                                                                                                                     |

## Common maintenance tasks

Each task links to the detailed explanation.

- **The program updated the numbers in the sheet.** Nothing to deploy — the live app reads the sheet directly. Re-run the [verification checks](#how-to-verify-changes). If they added a year or economy, see the next items.
- **Add a year (e.g. 2025).** Add rows to the sheet; add the year to `CHART_YEARS` in `src/lib/utils/chartOptions.js`; update the hard-coded "2019–2024" strings in the chart titles (`HistoricalSpendingChart`, `CumulativeSpendingChart`, `EconomySpecificChart` — each has its card title and one or two chart titles) and "2019 to 2024" in the Home and About copy; bump About's hand-maintained "Most recent update" date; decide with the program whether the sheet's `Cumulative` rows now include 2025. Old share links remain valid. [Details](docs/charts-and-receipt.md#years-and-economies)
- **Add an economy.** Add rows to the sheet, and add `--color-country-<slug>`, `-defocus` and `-glow` tokens to `src/styles/colors.css` (otherwise the economy has no defined line color). Update the copy that says "seven other economies" (Home, About, and `assumptionOptions.js`). [Details](docs/charts-and-receipt.md#years-and-economies)
- **Change what Minimum or Maximum means.** Three code places must change together: the presets in `resolveFastTrackRow()` (`calculateEstimate.js`), the Minimum exclusions in `getVisibleSpendingComponents()` (`chartTheme.js`), and the `fastTrack` branches in `receiptContent.js`; plus the Fast-Track descriptions in `assumptionOptions.js`. **Existing Minimum/Maximum share links will show the new numbers**, because they store only `ft=min|max`. [Details](docs/calculation.md#fast-track-presets-are-defined-in-three-places)
- **Add or change a User-Driven assumption or option.** [Step-by-step](docs/calculation.md#adding-or-changing-an-assumption) — touches `assumptionOptions.js`, `calculateEstimate.js`, `receiptContent.js` and `shareUrlFormat.js`, and depending on the change the sheet, `loadData.js`, `calculatorState.js` and `chartTheme.js`. A new assumption invalidates existing User-Driven share links.
- **Add a shareable chart setting.** Store default, chart component, Results wiring, share format and validation, Share page — [step-by-step](docs/sharing.md#common-tasks). Invalidates existing share links for that chart.
- **Change Receipt wording.** Edit `src/lib/utils/receiptContent.js` only. Cells whose China and Other Economies text are _exactly_ equal are merged into one cell. [Details](docs/charts-and-receipt.md#the-receipt)
- **Change assumption-form wording.** `src/lib/utils/assumptionOptions.js` (labels, descriptions, section intros). Several entries are marked `TODO: Replace with final program copy`.
- **Set the report link (at launch).** Replace the placeholder `REPORT_URL` in `src/lib/utils/links.js` (used by the Share page's attribution and "Read the report" button). Separately: the header's "More Red Ink" nav item (desktop and mobile, `AppHeader.svelte`) links to the Trustee Chair program page, not `REPORT_URL`; and the About page names the report without a link, with a different title ("…The Industrial Policy Spending Arms Race…" without "Emerging"). Decide whether these should all point to the report.
- **Change the data URL.** `DATA_URL` in `src/lib/data/loadData.js` (it was last changed in `b129612`, 2026-12-01). Check that the new sheet has every column in [the column table](docs/calculation.md#the-source-data).
- **Change chart colors or fonts.** CSS tokens in `src/styles/colors.css` / `typography.css`; charts read them at render time through `readToken()`. [Details](docs/charts-and-receipt.md#order-colors-and-design-tokens)

## How to verify changes

There are no automated tests. After a change, run `npm run check`, `npm run build`, and `npx eslint .`, then in `npm run dev` (or the PR's deploy preview):

1. **Fast-Track Minimum and Maximum:** Home → Fast-Track → Minimum → _Next: The Results_: four charts render, no console errors, and the legends omit Government Procurement and the three China-only components (Below-Market Land, Debt-Equity Swaps, SOE Net Payables). Repeat with **Maximum**: all ten components appear in the bar-chart legends. With the data as of 2026-12-03, Chart 2 (Cumulative, % of GDP) shows China as the tallest bar, at **1.45%** for Minimum and **2.69%** for Maximum.
2. **Worked example (% of GDP, 2022, China):** Chart 3, year 2022 — Minimum total **1.50%**, Maximum **2.70%** (see [docs/calculation.md](docs/calculation.md#worked-examples) for the component-by-component arithmetic; these figures change if the sheet changes).
3. **User-Driven:** answer all six questions; "Next" is blocked with a message until all six are answered. Change one answer via _Back_, return, and confirm the charts and Receipt change.
4. **Persistence:** reload `/results` — the estimate survives. Click the calculator name or _Home_ in the header — the estimate is cleared and you land Home.
5. **Sharing:** on each chart change a setting, click _Share chart_; the new tab shows the same chart and settings with the Receipt; _Copy link_ copies a clean URL. Then edit the URL: removing a **required** parameter (e.g. `u`, `ft`, or one User-Driven assumption) or adding a share parameter that belongs to another chart (e.g. `y=2022` on a `c=h` link) shows the "Page not found" state; adding an unrelated parameter such as `utm_source=x` is ignored and the chart still shows.
6. **Guards:** open `/results` in a fresh tab → redirected Home. Open `/user-driven`, then `/results` → redirected to `/user-driven?incomplete=true` with a message.

_This README and `docs/` were verified against commit `9982397` (2026-12-02) and the published data as of 2026-12-03, by running the real calculation, sharing and state modules against a saved copy of the CSV and by a headless-browser walk-through of a local build._

## Credits

Developed by the CSIS Andreas C. Dracopoulos iDeas Lab with the Trustee Chair in Chinese Business and Economics.
