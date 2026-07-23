// Assembles a loadable extension folder per browser under build/<target>.
// No bundler: the source is plain JS/CSS/HTML; we only swap in the right
// manifest.json (Chrome uses a service worker, Firefox an event-page script).
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";

const TARGETS = {
  chrome: "manifest.json",
  firefox: "manifest.firefox.json",
};

const requested = process.argv[2];
const targets = requested ? { [requested]: TARGETS[requested] } : TARGETS;

if (requested && !TARGETS[requested]) {
  console.error(`Unknown target "${requested}". Use: chrome | firefox`);
  process.exit(1);
}

for (const [name, manifest] of Object.entries(targets)) {
  const out = `build/${name}`;
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync("src", `${out}/src`, { recursive: true });
  if (existsSync("icons") && readdirSync("icons").length > 0) {
    cpSync("icons", `${out}/icons`, { recursive: true });
  }
  cpSync(manifest, `${out}/manifest.json`);
  console.log(`built ${out} (from ${manifest})`);
}
