import { getConfig } from "./lib/config.js";
import { fetchIssueByIdentifier } from "./lib/linear.js";
import { analyzeIssue } from "./lib/compute.js";

async function handleAnalyze(identifier) {
  const cfg = await getConfig();
  if (!cfg.apiKey) {
    return { error: "no-key", message: "No Linear API key set. Open the extension options." };
  }
  const issue = await fetchIssueByIdentifier(cfg.apiKey, identifier);
  const now = Date.now();
  return { result: analyzeIssue(issue, cfg, now) };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "analyze") {
    handleAnalyze(msg.identifier)
      .then(sendResponse)
      .catch((e) => sendResponse({ error: "failed", message: String(e?.message || e) }));
    return true; // keep the channel open for the async response
  }
  if (msg?.type === "openOptions") {
    chrome.runtime.openOptionsPage();
  }
});
