// The Open a PR row. `status` is the lead's t3_worktree_status read, `intended` the task branch.
export function openPrStep(status, intended) {
  if (status?.branch === undefined || !intended) return { tool: null, ask: 'bound and intended branch' };
  if (status.branch === intended) return { tool: 'pull_request_create' };
  return { tool: 'pull_request_create', head: intended };
}
