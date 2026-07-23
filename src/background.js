import { getConfig } from "./lib/config.js";
import { fetchIssueByIdentifier, fetchIssuesLite } from "./lib/linear.js";
import { analyzeIssue, analyzeIssueLite } from "./lib/compute.js";

async function handleAnalyze(identifier) {
  const cfg = await getConfig();
  if (!cfg.apiKey) {
    return { error: "no-key", message: "No Linear API key set. Open the extension options." };
  }
  const issue = await fetchIssueByIdentifier(cfg.apiKey, identifier);
  const now = Date.now();
  return { result: analyzeIssue(issue, cfg, now) };
}

function teamKeyAndNumber(identifier) {
  const idx = identifier.lastIndexOf("-");
  const teamKey = identifier.slice(0, idx);
  const number = parseInt(identifier.slice(idx + 1), 10);
  return idx < 0 || !teamKey || Number.isNaN(number) ? null : { teamKey, number };
}

// One bulk query per team key present in the batch; returns a map of
// identifier -> lite result. Missing/failed issues are simply absent.
async function handleAnalyzeBoard(identifiers) {
  const cfg = await getConfig();
  if (!cfg.apiKey) return { error: "no-key" };

  const byTeam = new Map();
  for (const id of identifiers) {
    const parsed = teamKeyAndNumber(id);
    if (!parsed) continue;
    if (!byTeam.has(parsed.teamKey)) byTeam.set(parsed.teamKey, []);
    byTeam.get(parsed.teamKey).push(parsed.number);
  }

  const now = Date.now();
  const results = {};
  await Promise.all(
    [...byTeam.entries()].map(async ([teamKey, numbers]) => {
      const issues = await fetchIssuesLite(cfg.apiKey, teamKey, numbers);
      for (const issue of issues) {
        results[issue.identifier] = analyzeIssueLite(issue, cfg, now);
      }
    })
  );
  return { results };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "analyze") {
    handleAnalyze(msg.identifier)
      .then(sendResponse)
      .catch((e) => sendResponse({ error: "failed", message: String(e?.message || e) }));
    return true; // keep the channel open for the async response
  }
  if (msg?.type === "analyzeBoard") {
    handleAnalyzeBoard(msg.identifiers || [])
      .then(sendResponse)
      .catch((e) => sendResponse({ error: "failed", message: String(e?.message || e) }));
    return true;
  }
  if (msg?.type === "openOptions") {
    chrome.runtime.openOptionsPage();
  }
});
