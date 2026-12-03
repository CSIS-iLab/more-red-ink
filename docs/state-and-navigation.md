# State, persistence and navigation

How the reader's choices are stored, when they are kept or thrown away, and what each route does with them. Covers `src/lib/stores/calculatorState.js`, the route files under `src/routes/`, and the start-over links in `AppHeader.svelte` and `src/lib/utils/links.js`.

Verified against commit `9982397`; behavior marked _(browser-checked)_ was also exercised in headless Chromium on a local build. **Inferred** and **Unknown** are marked where the reason is not on record.

## What is stored

`calculatorState` is a Svelte writable store with extra methods. It holds **choices, never results** — no source data, resolved rows, chart series or display strings. Results are recalculated from the current choices and the data loaded in that page each time Results or Share renders, so a restored estimate never carries numbers from an earlier calculation. This does not guard against the sheet changing while a tab is open: that tab shows the data it loaded until it is reloaded.

```js
{
  mode: null,                       // 'fastTrack' | 'userDriven' | null (no estimate)
  fastTrackChoice: null,            // 'minimum' | 'maximum'
  userDrivenChoices: {              // values from assumptionOptions.js
    chinaEstimationApproach: null, land: null, debtEquitySwaps: null,
    soeNetPayables: null, stateInvestmentFunds: null, procurementCoverage: null
  },
  historical:      { unit: 'pct_gdp' },
  cumulative:      { unit: 'pct_gdp', showComponents: true, scaleTo100: false },
  yearSpecific:    { year: 2019, unit: 'pct_gdp', showComponents: true, scaleTo100: false },
  economySpecific: { economy: 'China', unit: 'pct_gdp', showComponents: true, scaleTo100: false }
}
```

The four chart-settings keys are the same names as the chart types used in share links (`historical`, `cumulative`, `yearSpecific`, `economySpecific`), so `state[chartType]` is a chart's settings everywhere. Fast-Track and User-Driven answers are kept in separate fields; only the one matching `mode` is used.

### Methods

| Method                                                    | What it does                                                                                                                                                                                                                              |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `initialize()`                                            | Restores from `sessionStorage` once per page load, then turns on persistence. Called by the Fast-Track and User-Driven pages (synchronously, in their `<script>`) and by Results (in `onMount`). **Home, About and Share never call it.** |
| `startMode(mode)`                                         | Same mode as now: no change, answers kept. Different mode (or none): sets `mode`, clears **both** sets of answers, keeps chart settings, fires `calculator_started`.                                                                      |
| `updateValue(key, value)`                                 | Sets a top-level field; used for `fastTrackChoice`.                                                                                                                                                                                       |
| `updateUserDrivenChoices(choices)`                        | Merges one or more User-Driven answers.                                                                                                                                                                                                   |
| `updateChartSettings(chart, settings)`                    | Merges settings into one chart. If the result has `showComponents === false`, also forces `scaleTo100 = false` (for the three bar charts). Only that chart's settings object is replaced.                                                 |
| `resetChartSettings()`                                    | Restores all four charts' defaults; keeps mode and answers.                                                                                                                                                                               |
| `reset()`                                                 | Back to the initial state and removes the `sessionStorage` entry. Does not change `initialized`.                                                                                                                                          |
| `isChoiceValid(key, value)` / `isEstimateComplete(state)` | The single definition of a complete estimate: Fast-Track needs a valid `fastTrackChoice`; User-Driven needs a valid value for **every key in `assumptionOptions`**. Used by both forms, the Results guard and share-link validation.      |
| `initialized` (getter)                                    | Whether `initialize()` has run in this page load.                                                                                                                                                                                         |

`startMode` (on a mode change), `updateValue` (for `fastTrackChoice` only), `updateUserDrivenChoices` and `updateChartSettings` fire a Google Analytics event when a value actually changes; `reset` and `resetChartSettings` fire nothing (see the README's event table).

### Invariant: unchanged charts keep the same settings object

`updateChartSettings` creates a new object only for the chart being edited; the other three settings objects, and `userDrivenChoices`, keep their identity. Results derives each chart's settings (`$derived($calculatorState.<chart>)`) and passes their fields, plus `mode` and `assumptions` (the `userDrivenChoices` object or the Fast-Track choice), as props. Because none of those change for the other charts, Svelte doesn't re-run their effects, and only the edited chart is destroyed and redrawn. This was the fix for issue #121 ("only reload the chart that the user edits directly", `230e347`). If you restructure the store — for example by deep-cloning state on every update — all four charts will flash on every control change again.

## Persistence

- **Where:** `sessionStorage`, key `more-red-ink-calculator-state`, JSON. `sessionStorage` is per tab and is cleared when the tab closes; refreshing keeps it. (Rationale, `architecture-notes.md` §8: "Refreshing should not wipe the user's work", without the longer life of cookies or `localStorage`.)
- **When:** the store writes on every change, but only after `initialize()` has run in this page load. Before that, changes stay in memory. This prevents a page that never initialized from overwriting a saved estimate with defaults.
- **Restore rules** (`initialize`): saved values are merged over the current defaults. For the four chart-settings objects a saved `null` does not replace a default. For `userDrivenChoices`, only keys that exist in today's defaults are restored, so a removed assumption disappears cleanly. Unparseable JSON is deleted.
- **Not validated on restore:** values are restored as saved. A value that is no longer valid (say, a unit code from an older version) is kept; an invalid _assumption_ is caught by `isEstimateComplete` on Results, but an invalid _chart setting_ is not. Unknown top-level keys from older versions are also kept (harmless). This matters only across deploys while a tab stays open.

## Routes

The site is prerendered as static HTML shells (`prerender = true`, `ssr = false` in `src/routes/+layout.js`); every route renders in the browser. The comment at the top of `+layout.js` says it loads source data — it does not; data loading starts in `+layout.svelte`.

| Route          | On entry                                                                                                                                                                                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/` Home       | Neutral: does not read or change state. If the URL has `?new-estimate`, its `+page.js` `load` calls `reset()` and redirects (307) to `/#using-the-calculator`, dropping the flag so Back can't trigger it again.                                                                           |
| `/fast-track`  | `initialize()`, then `startMode('fastTrack')`. Shows a "Complete your assumptions" message if `?incomplete=true`.                                                                                                                                                                          |
| `/user-driven` | Same, with `startMode('userDriven')`.                                                                                                                                                                                                                                                      |
| `/results`     | On mount: `initialize()`; no mode → `goto('/')`; incomplete → `/fast-track?incomplete=true` for Fast-Track, otherwise `/user-driven?incomplete=true`; otherwise `loadData()` then `calculateEstimate()` **once** and passes the same resolved rows to all four charts. _(browser-checked)_ |
| `/share?…`     | Never reads or writes calculator state; reconstructs everything from the URL. See [sharing.md](sharing.md). _(browser-checked)_                                                                                                                                                            |
| `/about`       | Static content. Its `+page.js` contains the same `?new-estimate` handler as Home's (copied when the page was created in `6e9a73d`). **Inferred:** a harmless leftover; nothing links to `/about?new-estimate`.                                                                             |

Because entering a form route declares the mode, following a link to `/user-driven` while working in Fast-Track starts a new User-Driven estimate and discards the Fast-Track answer; returning to the _same_ form keeps the answers (`architecture-notes.md` §9).

### Forms

`FastTrackForm.svelte` and `UserDrivenForm.svelte` write each click straight into the store (there is no local form state), so answers survive Back, refresh and mode re-entry. "Next: The Results" uses `aria-disabled` rather than `disabled` so it stays clickable and can explain what's missing: clicking it with an incomplete estimate sets `attemptedNext`, which marks the unanswered questions as invalid and shows the message. On success it fires `estimate_completed` and one `estimate_assumption` per answer, then `goto('/results')`.

## Leaving Results: chart settings are reset

`/results` registers `beforeNavigate`: when the destination route is `/fast-track` or `/user-driven` — via the page's Back link **or the browser's Back button** — it calls `resetChartSettings()`. So revising assumptions keeps the answers but returns all four charts to their defaults. _(browser-checked: year changed to 2023, browser Back, stored year back to 2019, Fast-Track choice kept.)_ Refreshing Results does not reset anything.

This deliberately reverses `architecture-notes.md` §13 ("Changing assumptions does not reset chart display settings"). Commit `0ef4daa` (2026-10-19) records the decision: "update behavior so chart settings always reset, regardless of naviation [sic]; keep persistence on page refresh". **Unknown:** why — no linked issue explains it.

## Starting over

There are two kinds of start-over, and they intentionally behave differently (commit `e5702ec`, issue #122):

1. **Calculator name or "Home" in the header** (`handleHomeClick` in `AppHeader.svelte`): starts over **in this tab**. It navigates to Home first and then calls `reset()` — "so the page being left doesn't redraw without an estimate". If already on Home, it resets and reloads the page (issue #164: clicking the current page's nav item reloads it). Ctrl/Cmd/Shift/Alt-clicks and middle clicks are left to the browser.
2. **"Create a new estimate"** on Results and Share: a link that opens `/?new-estimate#using-the-calculator` (from `getNewEstimateHref()`) **in a new tab**, with `rel="noopener"`. The new tab clears its own session through the Home loader; the original tab keeps its estimate. It fires `estimate_restarted`. **Inferred:** the explicit `?new-estimate` reset is there because some browsers can copy `sessionStorage` into a tab opened from a link, so the new tab can't be assumed empty.

This also differs from `architecture-notes.md` §10, which said every "Create a new estimate" would reset and navigate in place.

## Page names in the header

`+layout.svelte` computes the header title from the path (`pageNames`), with a mode-specific title for `/results` ("The Results (Minimum)", etc.). Results computes the same title again for its mobile heading (`resultsPageName` is duplicated in both files — keep them in sync). The Share page overrides the header through a context object, `pageNameOverride`, to show "Invalid URL" for broken links and clears it when it unmounts. `pageNames` has no entries for `/about` or `/share`, so the header shows no page name there (apart from "Invalid URL"); add an entry when you add a route that should have one.

## Where the code differs from `architecture-notes.md`

`architecture-notes.md` was written before implementation and is still the best statement of _why_ the boundaries exist. These parts no longer describe the code:

| Note                   | Says                                                  | Code at `9982397`                                                                                                                                                                                                   |
| ---------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| File tree, §5, §9, §12 | `/visualizer` route                                   | Renamed to `/results` (`f439f76`, 2026-11-10). Several files exist that the tree omits (`sharePayload.js`, `shareUrlFormat.js`, `chartTheme.js`, `chartHover.js`, `receiptContent.js`, `ChartContainer.svelte`, …). |
| §2, §7, §13            | Below-market credit Stock/Flow choice                 | Removed (`a2a9582`).                                                                                                                                                                                                |
| §7, §11, §16           | Five User-Driven choices; `chinaOther`                | Six: `chinaEstimationApproach`, `land`, `debtEquitySwaps`, `soeNetPayables`, `stateInvestmentFunds`, `procurementCoverage`.                                                                                         |
| §7                     | Chart settings under `charts.*`                       | Top-level `historical`, `cumulative`, `yearSpecific`, `economySpecific`.                                                                                                                                            |
| §4                     | Charts "aggregate years for cumulative spending"      | Cumulative values come precomputed from the sheet's `Cumulative` rows.                                                                                                                                              |
| §9                     | "Home is neutral and does not reset anything"         | Home is neutral, but the header's calculator name and _Home_ links reset the estimate.                                                                                                                              |
| §10                    | "Create a new estimate" resets and navigates to `/`   | Opens a fresh estimate in a new tab; this tab keeps its estimate.                                                                                                                                                   |
| §13                    | Changing assumptions keeps chart settings             | Chart settings reset when leaving Results for a form (`0ef4daa`).                                                                                                                                                   |
| §15                    | "The Unit control remains active in all chart states" | Unit is disabled while Scale to 100% is on (`3ac8289`, issue #48).                                                                                                                                                  |
| §17                    | Example `/share?m=u&ca=s&bc=f…&co=1&s=0`              | Different parameter names; see [sharing.md](sharing.md).                                                                                                                                                            |
| §20                    | Error copy "This shared estimate can't be displayed…" | "Page not found. The link may be incorrect or incomplete." with "Back to home".                                                                                                                                     |

`architecture-notes.md` is kept as the design record, with a short note at its top pointing here for current behavior.
