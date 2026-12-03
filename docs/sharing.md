# Share links

A share link encodes one chart's assumptions, chart type and display settings. Opening it recalculates that chart, with the Receipt for those assumptions, **using the data and code current when it is opened** — so it reproduces the sender's view only as long as the data, presets and format are unchanged ([compatibility](#compatibility-of-existing-links)). The URL itself carries everything; there is no server, database or share-ID service (`architecture-notes.md` §17, a deliberate decision). Covers `src/lib/sharing/` and `src/routes/share/+page.svelte`.

Verified against commit `9982397` by running the real modules (round trips and rejection cases) and by loading share pages in headless Chromium.

## The pieces

| File                | Job                                                                                                                                                                                                                                                                                                                           |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shareUrlFormat.js` | The **only** place that knows the short parameter names and codes. Each field is `{ param, encode(value), decode(code) }`. `decode` returns `undefined` for anything it doesn't recognize — it never guesses. Only `buildShareUrl.js` and `parseShareUrl.js` import it, so compact codes never leak into the rest of the app. |
| `sharePayload.js`   | Which settings each chart needs (`SHARE_CHART_SETTINGS`), and `getSharePayloadError()`, which validates a payload. Also `getEstimateState()`, which turns a payload into the `{ mode, fastTrackChoice / userDrivenChoices }` shape that `calculateEstimate` and `isEstimateComplete` expect.                                  |
| `buildShareUrl.js`  | Payload → `/share?…`. Never reads the store; the caller passes the payload.                                                                                                                                                                                                                                                   |
| `parseShareUrl.js`  | `URLSearchParams` → `{ payload, error }`.                                                                                                                                                                                                                                                                                     |

A **payload** is:

```js
{ mode: 'fastTrack' | 'userDriven',
  assumptions: 'minimum' | 'maximum'          // Fast-Track
             | { ...all six User-Driven choices },
  chartType: 'historical' | 'cumulative' | 'yearSpecific' | 'economySpecific',
  displaySettings: { ...only the settings that chart uses } }
```

## The URL format

| Param            | Meaning                                   | Codes                                                                                |
| ---------------- | ----------------------------------------- | ------------------------------------------------------------------------------------ |
| `m`              | mode                                      | `f` fastTrack, `u` userDriven                                                        |
| `ft`             | Fast-Track choice                         | `min`, `max`                                                                         |
| `ce`             | China estimation approach                 | `ind` industryBased, `soe` soeAdvantage                                              |
| `la`, `de`, `np` | land, debt-equity swaps, SOE net payables | `in` include, `x` exclude                                                            |
| `sf`             | state investment funds                    | `10`, `100`                                                                          |
| `gp`             | procurement coverage                      | `all`, `tg` totalGoods, `cg` centralGoods, `x` excludeAll                            |
| `c`              | chart                                     | `h` historical, `c` cumulative, `y` yearSpecific, `e` economySpecific                |
| `u`              | unit                                      | `gdp` pct_gdp, `mkt` usd_market, `ppp` usd_ppp                                       |
| `y`              | year                                      | four digits; must be in `CHART_YEARS`                                                |
| `ec`             | economy                                   | the economy name as text (`South+Korea`); checked against the data by the Share page |
| `sc`, `s100`     | show components, scale to 100%            | `1`, `0`                                                                             |

Which display parameters appear depends on the chart (`SHARE_CHART_SETTINGS`): historical → `u`; cumulative → `u sc s100`; year-specific → `y u sc s100`; economy-specific → `ec u sc s100`.

Examples produced by `buildShareUrl` (verified round trips):

```
/share?m=f&ft=min&c=h&u=ppp
/share?m=f&ft=max&c=c&u=gdp&sc=1&s100=1
/share?m=u&ce=soe&la=in&de=x&np=in&sf=10&gp=tg&c=y&y=2022&u=mkt&sc=0&s100=0
/share?m=u&ce=soe&la=in&de=x&np=in&sf=10&gp=tg&c=e&ec=South+Korea&u=gdp&sc=1&s100=0
```

The example in the header comment of `shareUrlFormat.js` is out of date: it includes `bc=s`, a below-market-credit parameter that no longer exists. (The parser happens to accept it, because it ignores parameters that aren't part of the format.) The example in `architecture-notes.md` §17 uses an earlier set of names entirely.

### Compatibility of existing links

The format is **not versioned** (`architecture-notes.md` §17: "No URL versioning is planned"), and the parser never fills in defaults. Once links are shared, the format is a public contract:

- **Renaming** a parameter or code breaks every link that uses it.
- **Adding a required parameter** — a new User-Driven assumption, or a new setting in `SHARE_CHART_SETTINGS` — makes every existing link of that kind invalid (they lack the parameter). Agree such changes with the program first.
- **Fast-Track links carry only `ft=min|max`**, not the assumptions behind them. Changing a Fast-Track preset silently changes what every existing Minimum/Maximum link displays.
- **Data changes** likewise change what every existing link shows: a link stores choices, never numbers.

## Building a link (Results page)

Each chart's "Share chart" button is a plain link to `shareUrl(chartType)`, computed from the current store state, opening in a new tab (`ChartContainer.svelte`). Because it is recomputed reactively, the link always reflects the chart's current settings. Clicking it fires `estimate_shared`.

`buildShareUrl` writes the mode, the assumptions for that mode, the chart, and only that chart's settings. A value that can't be encoded is left out rather than replaced, so a broken payload produces a link the Share page rejects, instead of a link to a different chart.

## Reading a link (Share page)

`parseShareUrl` rejects the whole link — it never fills in a default — when:

1. any share parameter appears more than once;
2. the mode is missing or unknown;
3. the assumptions are incomplete or contain an unknown code (`isEstimateComplete` on the decoded values);
4. the chart is missing or unknown;
5. a setting the chart needs is missing or invalid (unit code, year not in `CHART_YEARS`, empty economy, boolean not `0`/`1`);
6. year-specific only: `s100=1` with `sc=0`;
7. a share parameter belongs to a different mode or chart (e.g. `y` on a historical link, `ce` on a Fast-Track link).

Parameters that aren't part of the format at all — `utm_source`, `fbclid` and the like added by social sites — are ignored. (Rationale: the header of `parseShareUrl.js` says "Never fill in defaults"; `architecture-notes.md` §20 gives the reason — defaults "could display a legitimate-looking result that is not what the sender shared".)

Then `/share/+page.svelte`, on mount:

1. parses the URL; on error, logs the reason with `console.warn` (useful when debugging a reader's broken link) and shows the error state;
2. loads the data; for economy-specific links, checks that the economy exists in the data;
3. calculates the estimate from the **URL's** assumptions — it never reads or writes `calculatorState`, so opening someone else's link doesn't disturb the reader's own estimate in that tab _(browser-checked)_;
4. renders the one chart with `frozen` (no controls, no Share button; `shareChartOptions` switches to the share layout) plus the Receipt with the share-page introduction.

Errors show either the approved broken-link state ("Page not found. The link may be incorrect or incomplete.", header "Invalid URL") or, if the data couldn't load, a draft "Something went wrong" message (marked TODO in the code).

**Copy link** rebuilds the URL from the parsed payload with `buildShareUrl`, so tracking parameters are dropped, writes it with the Clipboard API, and fires `estimate_shared` again. If the clipboard is unavailable it asks the reader to copy from the address bar.

## Known gap: impossible chart states on two charts

The rule "Scale to 100% only with components shown" (`architecture-notes.md` §15, §20) is enforced in the store and the UI for all three bar charts, but in share links **only for the year-specific chart**. For cumulative and economy-specific links, `sc=0&s100=1` is accepted, and the page renders total bars on a 0–100% axis with the subtitle "Share of total industrial policy spending" — the bars are fractions of a percent, so the chart looks empty and the subtitle is wrong. _(browser-checked with `/share?m=f&ft=max&c=c&u=gdp&sc=0&s100=1` and the economy-specific equivalent.)_ The app never generates such links, so only hand-edited URLs hit it. The fix belongs in `getSharePayloadError()` (apply the check to every chart that has `scaleTo100`). **Unknown:** whether limiting the check to the year-specific chart was intended; the check was written (`9e91b5a`, 2026-10-05) when only the year-specific chart had that option, and scale-to-100 was added to the cumulative and economy-specific charts eleven days later (`c194697`), so **inferred:** the validation was simply not extended.

## Common tasks

- **Add a User-Driven assumption or option:** add its parameter and codes to `USER_DRIVEN_CHOICES` in `shareUrlFormat.js`. A new _required_ assumption invalidates every existing User-Driven link (they lack the parameter), and there is no versioning to soften that. See [calculation.md](calculation.md#adding-or-changing-an-assumption).
- **Add a shareable chart setting:**
  1. `calculatorState.js`: a default in `initialState.<chart>` — **required**. Without it Results encodes `undefined`, the parameter is dropped, and every share link for that chart is rejected. Restore and `resetChartSettings` pick up the default automatically.
  2. The chart component: the prop, its control, and its use inside the chart's `$effect`.
  3. `results/+page.svelte`: pass the setting and an `updateChartSettings` callback.
  4. `shareUrlFormat.js` → `DISPLAY_SETTINGS` (parameter and codes); `sharePayload.js` → `SHARE_CHART_SETTINGS` and `SETTING_VALIDATORS`.
  5. `share/+page.svelte`: pass the setting to the frozen chart.
  6. Any cross-setting rule (like scale-to-100 needs components) goes in **both** `updateChartSettings` and `getSharePayloadError`.
  7. This invalidates all existing links for that chart ([compatibility](#compatibility-of-existing-links)).
- **Add a year:** nothing in sharing — the year validator reads `CHART_YEARS`.
- **Test:** for each chart, change settings, Share, compare; then edit the URL (remove a parameter, duplicate one, add `y=2022` to a historical link) and confirm the error state.
