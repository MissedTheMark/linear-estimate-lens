const ENDPOINT = "https://api.linear.app/graphql";

export async function linearQuery(apiKey, query, variables) {
  if (!apiKey) throw new Error("No Linear API key configured");
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: apiKey,
    },
    body: JSON.stringify({ query, variables }),
  });
  if (res.status === 401 || res.status === 403) {
    throw new Error("Linear rejected the API key (401/403). Check it in options.");
  }
  const json = await res.json();
  if (json.errors) {
    throw new Error(json.errors.map((e) => e.message).join("; "));
  }
  return json.data;
}

const ISSUE_QUERY = `
  query IssueByNumber($teamKey: String!, $number: Float!) {
    issues(
      filter: { team: { key: { eq: $teamKey } }, number: { eq: $number } }
      first: 1
    ) {
      nodes {
        id
        identifier
        title
        url
        estimate
        createdAt
        startedAt
        completedAt
        state { id name type }
        history(first: 250) {
          nodes {
            createdAt
            fromState { id name type }
            toState { id name type }
          }
        }
      }
    }
  }
`;

// identifier looks like "MAS-1234"
export async function fetchIssueByIdentifier(apiKey, identifier) {
  const idx = identifier.lastIndexOf("-");
  if (idx < 0) throw new Error(`Unrecognised issue identifier: ${identifier}`);
  const teamKey = identifier.slice(0, idx);
  const number = parseInt(identifier.slice(idx + 1), 10);
  if (!teamKey || Number.isNaN(number)) {
    throw new Error(`Unrecognised issue identifier: ${identifier}`);
  }
  const data = await linearQuery(apiKey, ISSUE_QUERY, { teamKey, number });
  const issue = data?.issues?.nodes?.[0];
  if (!issue) throw new Error(`Issue ${identifier} not found (or not visible to this key)`);
  return issue;
}

const STATES_QUERY = `
  query WorkflowStates {
    workflowStates(first: 250) {
      nodes {
        id
        name
        type
        team { key name }
      }
    }
  }
`;

export async function fetchWorkflowStates(apiKey) {
  const data = await linearQuery(apiKey, STATES_QUERY, {});
  return data?.workflowStates?.nodes || [];
}

// Bulk fetch for board cards: one query per team key, no history. `numbers` is
// the list of issue numbers (the digits after the team key in an identifier).
const ISSUES_LITE_QUERY = `
  query BoardIssues($teamKey: String!, $numbers: [Float!]!) {
    issues(
      filter: { team: { key: { eq: $teamKey } }, number: { in: $numbers } }
      first: 250
    ) {
      nodes {
        identifier
        estimate
        startedAt
        completedAt
        updatedAt
        state { name type }
      }
    }
  }
`;

export async function fetchIssuesLite(apiKey, teamKey, numbers) {
  const data = await linearQuery(apiKey, ISSUES_LITE_QUERY, { teamKey, numbers });
  return data?.issues?.nodes || [];
}
