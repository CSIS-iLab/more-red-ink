# Charts and the Receipt

How resolved rows become the four Highcharts charts and the Receipt table. Covers `src/lib/components/charts/**`, `src/lib/utils/chartTheme.js`, `chartHover.js`, `chartOptions.js`, `formatters.js`, `designTokens.js`, `spendingComponents.js` and `receiptContent.js`.

The division of labor, from `architecture-notes.md` §4 and still true: charts own _visualization_ math (filtering by unit/year/economy, stacking, percentages for "Scale to 100%", formatting); they never decide which spreadsheet column to use. That is `calculateEstimate`'s job ([calculation.md](calculation.md)).

Verified against `9982397`; _(browser-checked)_ items were also observed in headless Chromium.

Highcharts references: [API](https://api.highcharts.com/highcharts/), [stacking](https://api.highcharts.com/highcharts/plotOptions.column.stacking), [`yAxis.tickPositioner`](https://api.highcharts.com/highcharts/yAxis.tickPositioner), [`chart.events.render`](https://api.highcharts.com/highcharts/chart.events.render), [tooltip formatter](https://api.highcharts.com/highcharts/tooltip.formatter).

## The four charts

All four receive the same `data` (the resolved rows for every economy, year and unit) and pick what they need.

|           | Chart 1: Historical                     | Chart 2: Cumulative                     | Chart 3: Year-Specific                | Chart 4: Economy-Specific                           |
| --------- | --------------------------------------- | --------------------------------------- | ------------------------------------- | --------------------------------------------------- |
| Component | `HistoricalSpendingChart`               | `CumulativeSpendingChart`               | `YearSpecificChart`                   | `EconomySpecificChart`                              |
| Type      | line, one line per economy              | columns, one per economy                | columns, one per economy              | columns, one per year                               |
| Rows used | `unit` matches, `year` in `CHART_YEARS` | `unit` matches, `year === 'Cumulative'` | `unit` and `year` match               | `unit` and `economy` match, `year` in `CHART_YEARS` |
| Plots     | `total` only                            | components or total                     | components or total                   | components or total                                 |
| Order     | legend A–Z                              | ascending total (tallest on the right)  | ascending total                       | 2019 → 2024                                         |
| Controls  | Unit                                    | Unit, components, scale to 100%         | Year, Unit, components, scale to 100% | Economy, Unit, components, scale to 100%            |

Each chart builds its series in `$derived` values and creates the Highcharts chart inside one `$effect`, which **destroys and recreates the whole chart** whenever anything it reads changes (the effect's cleanup calls `chart.destroy()`). Data and setting changes never go through `chart.update()`; `update` is only used by the post-render layout helpers below. Because the store keeps unrelated charts' settings objects unchanged, only the edited chart is rebuilt (issue #121; see [state-and-navigation.md](state-and-navigation.md#invariant-unchanged-charts-keep-the-same-settings-object)).

On Results the charts get callbacks (`onUnitChange` etc.) that write to `calculatorState`; the chart itself never writes state. On the Share page they get `frozen`, which hides the controls and Share button (in `ChartContainer`) and merges `shareChartOptions` (`custom.share`) to switch to the share-page layout.

`ChartContainer.svelte` wraps every chart: the card title ("Chart 2: …"), the controls snippet, the chart's own title and subtitle (which change with the settings — "Composition" when components are shown; "Share of total industrial policy spending" when scaled), the source line, and the Share button.

## Display states

`showComponents` and `scaleTo100` give three valid states (`architecture-notes.md` §15):

| `showComponents` | `scaleTo100` | Shows                                                                                        |
| ---------------- | ------------ | -------------------------------------------------------------------------------------------- |
| off              | off          | One "Total spending" series, labels on each bar; **no tooltip or hover** ("approved design") |
| on               | off          | Stacked components with a total above each stack and a hover tooltip                         |
| on               | on           | Each component as a percentage of its bar's total; axis 0–100%; no totals                    |

Off + on is invalid. The checkbox for scaling is only rendered when components are shown; unticking components also unticks scaling (both in the component's handler and in the store). While scaling, the Unit select is disabled with helper text, but the stored unit still decides which rows are used. A share link can still request the invalid state for two charts — see [sharing.md](sharing.md#known-gap-impossible-chart-states-on-two-charts).

**Scale to 100% arithmetic:** for each bar, `value / row.total × 100`, with `null` values counted as 0 and a 0 total giving 0. When the total is nonzero, the shares of the _visible_ series sum to 100%, because the only components hidden from the chart are ones the estimate set to exactly 0 (next section). Tooltips show scaled values to one decimal.

## Which components are shown

`getVisibleSpendingComponents(spendingComponents, mode, assumptions)` in `chartTheme.js` removes components the estimate excludes, so they don't appear in series, legends or tooltips:

- Fast-Track **Minimum**: procurement, land, debt-equity swaps, SOE net payables. (Maximum hides nothing.)
- User-Driven: procurement when `excludeAll`; each China-only component set to `exclude`.

This list duplicates the Fast-Track presets in `calculateEstimate.js`; keep them in step ([calculation.md](calculation.md#fast-track-presets-are-defined-in-three-places)). The resolved data and the Receipt are unaffected.

China-only components that _are_ included still appear for other economies with a value of `null`. `componentRows()` (`chartHover.js`) labels them **"Not included"** in muted text when the hovered economy isn't China, using the series' `custom.chinaOnly` flag (copied from `spendingComponents.js`). On the economy-specific chart the check uses the selected economy.

## Order, colors and design tokens

**Order.** The key order in `spendingComponents.js` is the stacking order from the bottom up, the Receipt's row order and the order of under-chart legends. Legends beside the chart and tooltips read top-down, i.e. reversed (`legend.reversed: true`, `componentRows` reverses the points). The three China-only components are deliberately placed at the top of the stack in _reverse_ assumption order so that top-down lists read in assumption order — see the comment in that file.

**Colors.** Colors live only in CSS (`src/styles/colors.css`). Highcharts needs literal colors, so `readToken()` (`designTokens.js`) reads the computed custom property at render time. Naming conventions the code relies on:

- components: the token named in `COMPONENT_COLOR_TOKENS` (`chartOptions.js`), plus the same name with `-defocus` (the pale color used when another bar or legend item is hovered);
- economies (line chart): `--color-country-<slug>`, `-defocus` and `-glow`, where the slug is the economy name lower-cased with spaces as hyphens (`south-korea`, `united-states`);
- bars when components are hidden: `--color-data-cumulative`.

A missing token reads as an empty string and no error is raised; **inferred** (not reproduced): the series then gets Highcharts' default or no color. Fonts are read the same way (`readFontSize` converts rem tokens to pixels at render time so the smaller mobile type scale applies).

## Axis ticks

`axisTicks(unit)` returns the `tickPositioner` for every non-scaled chart (approved design): ticks from 0 to the first tick at or above the tallest value, on the smallest 1/2/5 step that gives at most six intervals. For % of GDP, if the maximum is above 1%, the step is at least one whole percent. (`niceStep()` does the search.)

Worked examples:

- Cumulative chart, Fast-Track Maximum, % of GDP, tallest bar China 0.0269: whole percents apply (> 0.01). Steps from 0.001 are too small (below the 0.01 minimum); 0.01 gives 2.69 intervals ≤ 6 → step 0.01, ceil(2.69) = 3 intervals → ticks 0, 0.01, 0.02, 0.03, labeled **0% 1% 2% 3%**. _(browser-checked: these exact labels.)_
- A dollar chart whose tallest bar is 167,168 (millions): 167,168 / 6 ≈ 27,861 → start at 10,000; 10,000 gives 16.7 intervals, 20,000 gives 8.4, 50,000 gives 3.3 ≤ 6 → step 50,000, 4 intervals → **$0B $50B $100B $150B $200B**.

Ticks never go below 0 (the maximum is clamped at 0 and the first tick is always 0), so negative values would fall below the axis; the 2026-12-03 data has none.

## Layout after each render

Highcharts can't express the approved layout through options alone, so each chart's `chart.events.render` handler runs helpers from `chartTheme.js` after Highcharts draws:

- `finishLayout()` — binds legend hover, spaces under-chart legend rows, lines a side legend up with the x-axis, resizes the chart so the **plot area** keeps the approved ratio (1:1 below 640px, 3:4 up to 1440px, 16:9 above and on the Share page beside the Receipt), and keeps bar-total labels inside the surrounding padding;
- `alignYAxisLabels()` — left-aligns y labels 2px above their gridlines;
- `setColumnSpacing()` — fixed pixel gaps between columns (24px/16px, or 14px/10px below 640px);
- `fitEconomyLabels()` — switches x labels to "U.S." / "S. Korea" when full names would tilt;
- Historical only: `extendGridLines()` and `fitLineEnds()`, local functions in `HistoricalSpendingChart.svelte` (gridlines run to the edge of the 2024 label; right margin for the last hover dots when the legend is underneath).

The legend moves under the chart below 1670px wide and always on the Share page.

**Invariant:** each helper changes something only if it differs from the target and then redraws, which fires `render` again; the next pass must find nothing to change. A helper that always changes something (e.g. rounding that never settles) would loop forever. Keep new layout adjustments idempotent and compare before updating.

## Hover behavior

`chartHover.js` implements the approved "chart on hover" design by changing SVG attributes directly, without re-rendering:

- **Stacked bars** (`stackedBarHover`, merged only when components are shown): hovering a bar keeps its colors, fades the other bars to their `-defocus` colors, greys their totals and darkens the hovered axis label; `resetFocus()` restores everything.
- **Legends** (`bindLegendFocus`, from `finishLayout`): hovering a legend item focuses that series the same way; a `data-focus-bound` attribute prevents duplicate listeners across renders.
- **Tooltips:** `hoverPanel()` builds the HTML; text is escaped with `escapeHtml`. The historical chart's tooltip lists economies by value, highest first.

`liveSeries()` skips series that are mid-destruction, because Highcharts fires mouse-out events while a chart is being destroyed under the cursor.

## Years and economies

- **Years** come from `CHART_YEARS` in `chartOptions.js` (2019–2024): the year dropdown, the historical and economy-specific x-axes, and share-link validation all use it. The default year in `calculatorState.js` is 2019. Titles containing "2019–2024" are hard-coded in three chart components (`chartTitle` and the `ChartContainer` `title`), and the range also appears in Home and About copy. The cumulative chart's values come from the sheet's `Cumulative` rows, so what "cumulative" covers is decided in the sheet.
- **Economies** come from the data: the economy dropdown lists every `country` in the data A–Z, and the Share page checks shared economies against the data. Adding one needs: sheet rows; the three `--color-country-<slug>` tokens (`-defocus`, `-glow` variants) in `colors.css`; an entry in `ECONOMY_ABBREVIATIONS` (`chartTheme.js`) if the name is long; and the reader-facing copy that names or counts the economies ("China and seven other economies…" on Home and About, and the descriptions in `assumptionOptions.js`). The default economy is `China`.

## The Receipt

`Receipt.svelte` answers "what did you choose?" — it describes the assumptions in words and never sees the calculated numbers (`architecture-notes.md` §6). It is shown beside the charts on Results (above them below 1200px) and beside the chart on the Share page (below it under 1200px), receiving `mode` and the assumptions (Fast-Track choice or User-Driven choices).

All copy is in `receiptContent.js`. Each of the ten rows (in `spendingComponents.js` order) has a `china` and an `otherEconomies` cell and an optional `label`. A cell is either fixed text or `{ by, text }`, where `by` names a choice and `text` maps each value of that choice to more content — nested as deep as needed. Most rows branch on `mode` first, then on the relevant User-Driven choice or on `fastTrackChoice`. `getReceiptText()` walks the structure; if the needed choice is missing or has an unexpected value it returns `null`, and the Receipt shows "—" instead of guessing. A component with **no row at all** in `receiptContent.rows` is different: `Receipt.svelte` reads `content.china` on `undefined` and throws, so every key in `spendingComponents.js` must have a row.

**Merged cells:** when a row's China and Other Economies text are **exactly** the same string, they are shown as one cell spanning both columns. Small wording differences therefore change the layout. At `9982397` several pairs differ only in punctuation or "10 percent" vs "10%" (state investment funds and procurement in User-Driven mode), so the same assumption renders as one merged cell in Fast-Track but two cells in User-Driven; one procurement string is also missing a closing parenthesis. **Unknown:** whether these differences are intended (an open question for the program).

On phones the same rows render as cards instead of a table.

To **change Receipt wording**, edit `receiptContent.js` only, and check both modes. To **add an option**, add text under the `userDriven` branch of both the `china` and `otherEconomies` cells; to **add an assumption or component**, see [calculation.md](calculation.md#adding-or-changing-an-assumption).
