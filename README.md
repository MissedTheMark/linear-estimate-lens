# Don't be _that guy_ and use this for anything other than evaluating rough correlations between estimates and time taken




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

The source is plain JS/CSS/HTML with no bundler. A tiny build step assembles a
loadable folder per browser under `build/`, differing only in `manifest.json`
(Chrome uses a service worker; Firefox uses an event-page background script).

```
npm run build            # builds build/chrome and build/firefox
npm run build:chrome
npm run build:firefox
```

### Chrome / Edge / Brave

You can load the **repo root** directly (its `manifest.json` is the Chrome one),
or `build/chrome` after a build.

1. Go to `chrome://extensions`, enable **Developer mode** (top right).
2. Click **Load unpacked** and select the folder.
3. Open the extension's **Details → Extension options**.

### Firefox

1. `npm run build:firefox`.
2. Go to `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on** and select `build/firefox/manifest.json`.
4. Open the extension's options via the puzzle-piece / add-on manager.

Temporary add-ons are removed when Firefox restarts; reload it the same way, or
package/sign it via `web-ext` for a persistent install. Requires Firefox 115+.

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
4. **Time counting** - toggle business-hours vs wall-clock, set your workday,
   and choose whether the panel shows durations as days, hours, or auto (days
   once a duration is a working day or more, hours below that).

Then open any issue in Linear - the panel appears bottom-right. **Drag it by its
header** to reposition; the position is remembered across issues and reloads.

## Releasing

Releases are built by a GitHub Actions workflow ([.github/workflows/release.yml](.github/workflows/release.yml)).
Push a version tag and it tests, builds both browser packages, and publishes a
GitHub Release with them attached:

```
npm version patch          # bumps package.json and creates a v0.1.1 tag
git push && git push --tags
```

The release contains two zips - `…-chrome-vX.Y.Z.zip` and
`…-firefox-vX.Y.Z.zip` - each with `manifest.json` at the archive root. The
workflow stamps the tag's version into each manifest before zipping, so the
package version always matches the release tag. Running the workflow manually
(**Actions → Release → Run workflow**) skips the release and just uploads the
zips as workflow artifacts, handy for testing the pipeline.

Publishing to the Chrome Web Store / Firefox Add-ons is a separate step (needs
store developer accounts and API secrets) and is not automated here.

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
