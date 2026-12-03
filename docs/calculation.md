# Data and calculations

How a row of the Google Sheet becomes the numbers in the charts. Covers `src/lib/data/loadData.js`, `src/lib/data/calculateEstimate.js`, and the metadata files `src/lib/utils/spendingComponents.js` and `src/lib/utils/assumptionOptions.js`.

Statements are verified against the code at commit `9982397` and, where they describe data, against the published CSV as fetched on 2026-12-03. **Inferred** marks a conclusion drawn from the code that its authors did not state; **Unknown** marks something neither the code, the history nor the issues establish.

## The source data

### Where it comes from

`DATA_URL` in `loadData.js` is a Google Sheet tab published to the web as CSV (`…/pub?gid=…&single=true&output=csv`). It is public and needs no key. The program team maintains the spreadsheet; the code only reads it. **History (developer-provided):** on 2026-12-01 the original sheet had an ownership/access problem after the Google enterprise migration, so a copy was created, its Sheet 2 was published as CSV, and `DATA_URL` was updated (`b129612`); the underlying data was not intentionally changed. **Unknown:** who owns the copy, and whether its published tab is the working tab or a frozen copy.

`loadData()` fetches it with `d3-fetch`'s `csv()` ([d3-fetch](https://d3js.org/d3-fetch#csv)), passing `normalizeRow` as the row function, and caches the promise in a module variable so every caller in the tab shares one request. If the request fails, the cached promise is cleared so the next call retries. The root layout (`src/routes/+layout.svelte`) starts the load in `onMount` so the data is usually already there when the reader reaches Results or Share.

There is no build-time copy of the data, so a sheet edit needs no deploy: **every environment picks it up on its next successful data load**, i.e. the next page load or refresh. Within one page, `loadData()` returns the cached promise, so navigating between routes does not refetch, and a tab that is already open keeps showing the data it loaded until it is reloaded. Equally, a broken sheet breaks every environment on its next load. **Inferred:** Google may serve a cached copy of a published CSV for a few minutes after an edit.

### Shape

One row per **economy × year × unit**. As of 2026-12-03 the sheet has 168 rows: 8 economies × 7 "years" × 3 units.

| Column             | Values                                                                                                                                                                 |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `country`          | `Brazil`, `China`, `France`, `Germany`, `Japan`, `South Korea`, `Taiwan`, `United States`. The string `China` is significant: `calculateEstimate` compares it exactly. |
| `year`             | `2019`–`2024`, plus the literal `Cumulative`.                                                                                                                          |
| `unit`             | `pct_gdp`, `usd_market`, `usd_ppp`.                                                                                                                                    |
| 16 numeric columns | See the table below.                                                                                                                                                   |

**Units.** `pct_gdp` values are **fractions** (`0.0051` means 0.51% of GDP; `formatChartValue` multiplies by 100). `usd_market` and `usd_ppp` are **millions of US dollars**, at market exchange rates and purchasing-power parity respectively (`formatChartValue` divides by 1,000 and shows billions). The sheet already contains all three units, so the app never converts between them.

**Cumulative rows.** The `Cumulative` rows are precomputed in the sheet; the app does not add up years. For both dollar units every cumulative cell equals the sum of the 2019–2024 cells (verified for all 170 non-blank cells). For `pct_gdp` most cells differ from the sum, as expected for a share of GDP. **Unknown:** how the sheet computes cumulative % of GDP — it is not the sum or the simple mean of the annual percentages.

### Normalization (`normalizeRow` / `normalizeValue`)

Every cell is trimmed. Then:

- an empty cell becomes **`null`**;
- `year` becomes a **number**, except `Cumulative`, which stays a string — so code compares `row.year === 'Cumulative'` for cumulative rows and `CHART_YEARS.includes(row.year)` (numbers) for annual rows;
- columns listed in `NUMERIC_FIELDS` become numbers (`Number('4.47E-05')` handles the scientific notation the sheet emits);
- everything else stays a string.

Not validated: a non-numeric value in a numeric column becomes `NaN`, and a column that disappears or is renamed simply becomes `undefined` on every row. See [Failure modes](#failure-modes).

### Columns and the components they feed

The app works with ten **canonical spending components** (keys in `spendingComponents.js`). `calculateEstimate.js` is the only place that maps spreadsheet columns onto them.

| Component (key)                                  | Column(s) used                                                                                     | Chosen by                             |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Direct Subsidies (`directSubsidies`)             | `direct_subsidies`, or for China with the SOE Advantage approach `direct_subsidies_soe_vs_private` | `chinaEstimationApproach`             |
| Other Tax Incentives (`otherTaxIncentives`)      | `other_tax_incentives`, or China + SOE Advantage: `other_tax_incentives_soe_vs_private`            | `chinaEstimationApproach`             |
| R&D Tax Incentives (`rdTaxIncentives`)           | `r_d_tax_incentives`                                                                               | always included                       |
| R&D Support (`rdSupport`)                        | `govt_support_for_r_d`                                                                             | always included                       |
| Below-Market Credit (`belowMarketCredit`)        | `below_market_credit`, or China + SOE Advantage: `below_market_credit_soe_vs_private`              | `chinaEstimationApproach`             |
| State Investment Funds (`stateInvestmentFunds`)  | `state_investment_funds` (10%) or `total_state_investment_funds` (100%)                            | `stateInvestmentFunds`, all economies |
| Government Procurement (`governmentProcurement`) | `govt_procurement_total` / `_goods` / `_central_goods`, or `0`                                     | `procurementCoverage`, all economies  |
| SOE Net Payables (`soeNetPayables`)              | `soe_net_payables` (China only)                                                                    | `soeNetPayables` include/exclude      |
| Below-Market Land (`land`)                       | `land` (China only)                                                                                | `land` include/exclude                |
| Debt-Equity Swaps (`debtEquitySwaps`)            | `debt_equity_swaps` (China only)                                                                   | `debtEquitySwaps` include/exclude     |

Relationships in the data that the app relies on or that explain the numbers (verified 2026-12-03):

- `state_investment_funds` equals 10% of `total_state_investment_funds` within rounding in every row: all 167 pairs are within 1% relative difference (largest 0.22%, Japan 2019 % of GDP, where the 10% column is rounded to 0.000165), and in 41 pairs both are 0. The app does not multiply anything; the sheet provides both versions.
- Procurement columns are nested in every row: `govt_procurement_total` ≥ `govt_procurement_goods` ≥ `govt_procurement_central_goods`. The app applies no factor to them. **Unknown:** whether these columns already include the "10 percent of reported procurement" factor that the Government Procurement description in `assumptionOptions.js` mentions — the code does not apply it, so either the sheet does or the copy is inaccurate.
- The three `*_soe_vs_private` columns and the three China-only columns are blank (→ `null`) for every non-China row.
- Two other non-China cells are blank: Japan / Cumulative / `usd_market` / `other_tax_incentives`, and United States / Cumulative / `usd_market` / `state_investment_funds`. They count as 0 in totals. **Unknown:** whether these are intentional.

There was once a "below-market credit stock vs flow" choice (column `below_market_credit_flow`); it was removed with the data update in `a2a9582` (2026-10-19). The Receipt still labels the row "Below-Market Credit (Stock)".

## The assumptions

`assumptionOptions.js` defines the six User-Driven assumptions, their allowed values and their reader-facing copy. The values (not the labels) are what is stored in state, written to share links (via codes), and switched on in `calculateEstimate.js`.

| Key                       | Values                                                 | Applies to    |
| ------------------------- | ------------------------------------------------------ | ------------- |
| `chinaEstimationApproach` | `industryBased`, `soeAdvantage`                        | China only    |
| `land`                    | `include`, `exclude`                                   | China only    |
| `debtEquitySwaps`         | `include`, `exclude`                                   | China only    |
| `soeNetPayables`          | `include`, `exclude`                                   | China only    |
| `stateInvestmentFunds`    | `tenPercent`, `oneHundredPercent`                      | all economies |
| `procurementCoverage`     | `allItems`, `totalGoods`, `centralGoods`, `excludeAll` | all economies |

The `chinaOnly` flag on each assumption decides which form section it appears in (`assumptionSections`); the order of keys in `assumptionOptions` is the order of the questions. R&D tax incentives and R&D support have no assumption; `alwaysIncluded` holds their explanatory copy.

Fast-Track has one choice, `fastTrackOptions`: `minimum` or `maximum`.

## How an estimate is calculated

`calculateEstimate(data, state)` is the public entry point. It reads `state.mode` and returns a new array — one **resolved row** per source row — without mutating its inputs:

- `mode === 'fastTrack'` → each row goes through `resolveFastTrackRow(row, state.fastTrackChoice)`, which looks up a preset set of User-Driven choices and calls `resolveUserDrivenRow`. Fast-Track is therefore just two named User-Driven configurations.
- `mode === 'userDriven'` → `resolveUserDrivenRow(row, state.userDrivenChoices)`.
- anything else, or `data` that is not an array → `[]`.

A resolved row keeps `country`, `year` and `unit` and replaces the 16 spreadsheet columns with the ten component keys plus `total`:

```js
{ country: 'China', year: 2022, unit: 'pct_gdp',
  directSubsidies, otherTaxIncentives, rdTaxIncentives, rdSupport, belowMarketCredit,
  stateInvestmentFunds, governmentProcurement, soeNetPayables, land, debtEquitySwaps,
  total }
```

`resolveUserDrivenRow` uses one small helper per configurable component (`getDirectSubsidies`, `getOtherTaxIncentives`, `getBelowMarketCredit`, `getStateInvestmentFunds`, `getGovernmentProcurement`, `getChinaSpecificComponent`), then:

```js
total = components.reduce((sum, value) => sum + (value ?? 0), 0);
```

### `null` versus `0` — an important invariant

The resolved data distinguishes two kinds of "nothing":

- **An excluded component is `0`**: procurement with `excludeAll`, or a China-only component set to `exclude` (on China rows). The reverse doesn't hold: `0` can also be a legitimate source value (e.g. China's `debt_equity_swaps` in 2022, United States state investment funds), so a zero alone doesn't show that something was excluded — the assumptions do.
- **`null` means "not applicable or not available"**: China-only components on non-China rows (always), blank source cells, and — if state is incomplete — some components whose choice is missing (see below).

`0` and `null` both contribute 0 to `total`, and the charts also read both as 0 (`row[key] ?? 0`). **Nothing currently displays the difference:** the "Not included" tooltip label comes from the series' `chinaOnly` flag and the economy, and hiding excluded components comes from the assumptions (`getVisibleSpendingComponents`), not from the values (see [charts](charts-and-receipt.md#which-components-are-shown)). The distinction is still the documented contract of `calculateEstimate.js` (its comments say so), so keep it if you add a component: return `0` for "excluded" and `null` for "does not apply". Anything that needs to know whether a component was excluded must look at the assumptions, as `getVisibleSpendingComponents` does.

### Incomplete choices are not caught here

`resolveUserDrivenRow` does not validate its input. A missing `procurementCoverage` falls into the `default` branch and returns `null`; a missing China-only choice returns `null`; a missing or unknown `chinaEstimationApproach` silently uses the industry-based columns; a missing or unknown `stateInvestmentFunds` silently uses the 10% column. So an incomplete User-Driven estimate produces plausible-looking but wrong totals. In Fast-Track, an unknown `fastTrackChoice` is worse: `presets[choice]` is `undefined` and `resolveUserDrivenRow` throws a `TypeError`. Completeness is enforced _before_ calculation by `calculatorState.isEstimateComplete()`: the forms won't proceed, `/results` redirects, and share links are rejected. Any new entry point that calls `calculateEstimate` must check completeness first. (Rationale, from `architecture-notes.md` §12: "Never invent defaults for missing methodology choices.")

## Fast-Track presets

```
              chinaEstimationApproach  stateInvestmentFunds  procurementCoverage  land     debtEquitySwaps  soeNetPayables
minimum       soeAdvantage             tenPercent            excludeAll           exclude  exclude          exclude
maximum       industryBased            oneHundredPercent     allItems             include  include          include
```

The reader-facing copy says Minimum "produce[s] the smallest possible estimate for China" and Maximum "the largest" (`fastTrackOptions` in `assumptionOptions.js`). **That holds for 2021–2024 and Cumulative, but not for 2019 or 2020** (verified by calculating all 128 User-Driven combinations against the 2026-12-03 data). The reason is the estimation approach: SOE Advantage gives China _more_ than Industry-Based in 2019 (+0.034 percentage points of GDP across direct subsidies, other tax incentives and below-market credit) and 2020 (+0.008 pp), and less in every later year (−0.078 pp in 2021 up to −0.564 pp in 2024). Because the presets fix one approach for all years, in 2019–2020 a User-Driven reader can get a lower total than Minimum and a higher one than Maximum. For non-China economies the presets are the extremes in every row. This is a methodology/copy question for the program, not a code defect. **Unknown:** whether the program intends "smallest/largest" to describe each year or the period as a whole.

### Fast-Track presets are defined in three places

The meaning of Minimum and Maximum is encoded three times, and they must agree:

1. `resolveFastTrackRow()` in `calculateEstimate.js` — the presets above (the numbers).
2. `getVisibleSpendingComponents()` in `src/lib/utils/chartTheme.js` — hard-codes that Minimum excludes procurement, land, debt-equity swaps and SOE net payables, so those series are hidden.
3. the `fastTrack` → `minimum` / `maximum` branches of every row in `src/lib/utils/receiptContent.js` — the words.

Changing a preset in one place but not the others produces charts or a Receipt that misdescribe the numbers, with no error. **Inferred:** the duplication is incidental rather than designed — the code comments and `architecture-notes.md` don't mention it.

Also check, when changing a preset:

- the reader-facing descriptions that summarize the presets in `assumptionOptions.js` — `fastTrackOptions` ("excludes some China-specific tools as well as government procurement") and `assumptionsIntro.descriptions.fastTrack`;
- **existing share links:** a Fast-Track link carries only `ft=min` or `ft=max`, not the assumptions behind it, so changing a preset silently changes what every previously shared Minimum/Maximum link shows ([sharing.md](sharing.md#compatibility-of-existing-links));
- the expected figures in the README's verification steps.

## Worked examples

Data as fetched 2026-12-03 (CSV SHA-256 `acb6f0ae…75d2`). These figures will change whenever the program edits the sheet; the arithmetic will not.

### China, 2022, % of GDP

Source row (fractions of GDP): `direct_subsidies` 0.00482901, `direct_subsidies_soe_vs_private` 0.003845601, `other_tax_incentives` 0.005304244, `other_tax_incentives_soe_vs_private` 0.002611102, `r_d_tax_incentives` 0.002427654, `govt_support_for_r_d` 0.000464433, `below_market_credit` 0.004196659, `below_market_credit_soe_vs_private` 0.00527721, `state_investment_funds` 0.000341, `total_state_investment_funds` 0.003410132, `govt_procurement_total` 0.002837096, `govt_procurement_goods` 0.000731912, `govt_procurement_central_goods` 0.000069, `land` 0.00301152, `soe_net_payables` 0.000488, `debt_equity_swaps` 0.

| Component              | Minimum                | Maximum                   | Custom¹                  |
| ---------------------- | ---------------------- | ------------------------- | ------------------------ |
| Direct Subsidies       | 0.003845601 (SOE col.) | 0.00482901                | 0.00482901               |
| Other Tax Incentives   | 0.002611102 (SOE col.) | 0.005304244               | 0.005304244              |
| R&D Tax Incentives     | 0.002427654            | 0.002427654               | 0.002427654              |
| R&D Support            | 0.000464433            | 0.000464433               | 0.000464433              |
| Below-Market Credit    | 0.00527721 (SOE col.)  | 0.004196659               | 0.004196659              |
| State Investment Funds | 0.000341 (10%)         | 0.003410132 (100%)        | 0.000341                 |
| Government Procurement | 0 (excluded)           | 0.002837096 (all items)   | 0.000069 (central goods) |
| SOE Net Payables       | 0                      | 0.000488                  | 0                        |
| Below-Market Land      | 0                      | 0.00301152                | 0.00301152               |
| Debt-Equity Swaps      | 0                      | 0                         | 0                        |
| **total**              | **0.014967 → "1.50%"** | **0.026968748 → "2.70%"** | **0.02064352 → "2.06%"** |

¹ Custom = industry-based, 10% of state investment funds, central goods only, land included, debt-equity swaps and SOE net payables excluded.

Note that Minimum's below-market credit (0.00528) is _larger_ than Maximum's (0.00420): the SOE Advantage approach lowers subsidies and tax incentives but raises the credit estimate. Minimum is lower overall because of the other choices.

### United States, 2022, US$ market exchange rates

Source (millions of US$): direct subsidies 28,839.67496; other tax incentives 35,924.43435; R&D tax incentives 42,608.6; R&D support 36,740.89; below-market credit 340.9330203; state investment funds 0 (both columns); procurement total 22,713.4264. China-only columns blank.

- **Minimum:** 28,839.67496 + 35,924.43435 + 42,608.6 + 36,740.89 + 340.9330203 + 0 + 0 = 144,454.53233 → `formatChartValue` → **"$144.45B"**. `land`, `soeNetPayables`, `debtEquitySwaps` are `null`.
- **Maximum:** the same plus procurement 22,713.4264 = 167,167.95873 → **"$167.17B"**. The estimation approach makes no difference outside China.

### How the values are displayed

`formatChartValue(value, unit)` (`src/lib/utils/formatters.js`) is used for tooltips and bar totals: `pct_gdp` → value × 100 with two decimals (`0.0123456` → "1.23%"); dollars → value ÷ 1,000 with two decimals and a "B" (`1234.5` → "$1.23B"), exactly 0 → "$0", anything that rounds below $0.01B → "<$0.01B". `formatChartAxisValue` is used for axis ticks and drops unnecessary decimals ("30%", "$2B").

## Adding or changing an assumption

Example: adding a fifth procurement option, or a new include/exclude choice.

**A new option on an existing assumption** (e.g. a fifth procurement coverage):

1. **Sheet / `loadData.js`:** if it reads a new column, the program adds it and you add it to `NUMERIC_FIELDS` (otherwise it stays a string and totals become string concatenations).
2. **`assumptionOptions.js`:** add the option (`value`, `label`, `description`). It appears in the form automatically.
3. **`calculateEstimate.js`:** handle the value in the component's helper (e.g. a new `case` in `getGovernmentProcurement`). An unhandled value returns `null` or falls through to a default column silently.
4. **`chartTheme.js` → `getVisibleSpendingComponents`:** only if the value excludes the component.
5. **`receiptContent.js`:** add text for the value under the `userDriven` branch of **both** the `china` and `otherEconomies` cells (identical strings if you want one merged cell). The `fastTrack` branches are keyed by minimum/maximum and need nothing.
6. **`shareUrlFormat.js` → `USER_DRIVEN_CHOICES`:** add a code for the value, or share links for estimates using it can't be built.
7. If the option could produce a lower total than Minimum's choice or a higher one than Maximum's, review the presets and the "smallest/largest possible estimate" copy with the program.

**A new assumption** — all of the above, plus:

- `assumptionOptions.js`: the whole entry, including `chinaOnly` (which places it in a form section). `isEstimateComplete` iterates over every key here, so it becomes required immediately.
- `calculatorState.js`: add the key to `initialState.userDrivenChoices` with `null`; restoring from `sessionStorage` only keeps keys present there.
- `calculateEstimate.js`: values for the new key in **both** Fast-Track presets (and then the other two preset locations above).
- `receiptContent.js`: text for every value under `userDriven`, and for `minimum`/`maximum` under `fastTrack`. A missing _value_ shows "—".
- `shareUrlFormat.js`: a new parameter name. This makes every older User-Driven share link invalid (they lack the parameter and the parser never fills in defaults) — agree that with the program first.

**A new component** — also add it to `spendingComponents.js` (order = stacking order), `COMPONENT_COLOR_TOKENS` in `chartOptions.js` with matching `--color-spending-*` and `-defocus` tokens in `src/styles/colors.css`, and a row in `receiptContent.js` — **required**: `Receipt.svelte` reads `receiptContent.rows[key].china` for every component and throws if the row is missing.

Then verify with the checklist in the README, and recalculate a worked example by hand.

## Failure modes

| What goes wrong                                                                    | What the reader sees                                                                                              | Why                                                                                     |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| The CSV request fails (network, sheet unpublished)                                 | Results: "Unable to load chart data." Share: "Something went wrong." (draft copy)                                 | `loadData` rejects; the next attempt retries.                                           |
| A column is renamed or removed in the sheet                                        | **No error.** That component silently becomes 0 in totals and in bars                                             | The field is `undefined`, and `?? 0` treats it as zero.                                 |
| Text such as `n/a` in a numeric column                                             | That row's total becomes `NaN`, so its bar, line point or label is missing or wrong (not reproduced in a browser) | `Number('n/a')` is `NaN` and isn't checked.                                             |
| A new column not added to `NUMERIC_FIELDS`                                         | Totals become concatenated strings                                                                                | Values stay strings.                                                                    |
| `country` spelled differently (e.g. `China ` is fine — trimmed — but `PRC` is not) | China-specific logic doesn't apply; the economy has no defined line color                                         | Exact string match on `'China'`; line colors are looked up by name (`getCountryColor`). |
| A year added to the sheet but not to `CHART_YEARS`                                 | The year never appears                                                                                            | Charts filter annual rows by `CHART_YEARS`.                                             |

A useful check after any sheet change is to recompute one worked example above and compare it with the chart.
