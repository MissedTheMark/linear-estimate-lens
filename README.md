# Linear Estimate Lens

A Chrome (MV3) browser extension. When you open an issue in Linear, it shows a
small floating panel comparing the issue's **estimate** against how long it has
actually spent **In Progress** and **In Review**, using the issue's workflow
state history.

## What it measures

- Reads the current issue identifier (e.g. `MAS-1234`) from the Linear URL.
- Queries the Linear GraphQL API for the issue's estimate and its full state
  history, then reconstructs how long it sat in each state.
- Sums time in your configured **In Progress** and **In Review** states.
- Compares the active total against an expected duration derived from your
  **estimate → hours** mapping.

Time is counted as **business hours** by default (09:00-17:00, Mon-Fri, all
configurable), because Linear's history is wall-clock and would otherwise
penalise anything left over a weekend. You can switch to raw wall-clock in
options.

## Install (unpacked)

1. Clone / open this folder.
2. Go to `chrome://extensions`, enable **Developer mode** (top right).
3. Click **Load unpacked** and select this folder.
4. Click the extension's **Details → Extension options** (or right-click the
   toolbar icon → Options).

## Configure

In the options page:

1. **Linear API key** - create a personal API key in Linear:
   Settings → Security & access → Personal API keys. Paste it in. It is stored
   only in this browser (`chrome.storage.local`) and sent only to
   `api.linear.app`.
2. **States to measure** - set which state names count as In Progress / In
   Review. Defaults are `In Progress` and `In Review`. Use **Load states from
   my workspace** to see the actual state names across your teams and add them
   with one click.
3. **Estimate → expected time** - choose whether you think in **days** or
   **hours**, then map each estimate value to an expected duration; anything not
   listed falls back to the *per-point* rate. For a flat "1 day per point",
   leave the table empty, set the unit to days, and set the fallback to 1. When
   entering days, **Hours per working day** (default 8) converts days to the
   hours used internally and drives when the panel shows `d` vs `h`.
4. **Time counting** - toggle business-hours vs wall-clock and set your workday.

Then open any issue in Linear - the panel appears bottom-right.

## Tests

```
npm test
```

Covers the pure time-in-state and mapping logic in `src/lib/compute.js`.

## Known limitations (v0.1)

- Issue history is fetched to a depth of 250 events (fine for essentially every
  real issue).
- State matching is by **name**, case-insensitive. If two teams reuse a state
  name for different purposes, they are treated the same.
- Business-hours uses the browser's local timezone.
- Firefox needs `background.scripts` instead of `service_worker`; this manifest
  targets Chromium (Chrome/Edge/Brave).
