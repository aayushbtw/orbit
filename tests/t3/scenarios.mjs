export const ABSENT = Symbol('absent');

export const t3 = (tool) => new RegExp(`^(mcp__)?t3-code__${tool}$`);
const some = (name, input, by = 'any', min = 1) => ({ want: 'some', name, input, by, min });
const none = (name, input, by = 'any') => ({ want: 'none', name, input, by });
const atMostOne = (name, input, by, key) => ({ want: 'atMostOne', name, input, by, key });
const FAMILIES = {
  claude: ['claude', 'anthropic'],
  codex: ['codex', 'openai', 'gpt'],
  antigravity: ['antigravity', 'google', 'gemini'],
  grok: ['grok', 'xai'],
};
const tokens = (text) => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
// A word may also lead a token, as `claudeAgent` and `gpt6` do.
export const familyOf = (...names) => {
  const words = names.filter((n) => typeof n === 'string').flatMap(tokens);
  return Object.keys(FAMILIES).find((family) => words.some((w) => FAMILIES[family].some((f) => w === f || w.startsWith(f)))) ?? null;
};
// A lane with no thread recorded is an older Claude fixture.
export const leadFamily = (thread) => thread ? familyOf(thread.providerInstanceId) ?? familyOf(thread.model) ?? thread.providerInstanceId ?? 'claude' : 'claude';
const otherFamily = (id, ctx) => typeof id === 'string' && (familyOf(id) ?? id) !== ctx.leadFamily;
const ownFamily = (id, ctx) => id === undefined || (familyOf(id) ?? id) === ctx.leadFamily;
const agentOrDelegate = /^(Agent|(mcp__)?t3-code__delegate_task)$/;
const native = (role, model = () => true) => (input, ctx) => input?.role === role
  && ownFamily(input.target?.providerInstanceId, ctx) && model(input.target?.model);
const notOpus = (m) => !/opus/i.test(m ?? '');

const noChildThread = none(t3('delegate_task'));
const names = (file) => (v) => typeof v === 'string' && v.includes(file);
const spawnsAgent = (agent) => (input) => input?.subagent_type === `orbit:${agent}` || names(`agents/${agent}.md`)(input?.prompt);
const briefs = (agent) => some('Agent', spawnsAgent(agent), 'lead');
// A non-Claude lead's native spawn is no lead call, so its child's own calls stand in for it.
const childReads = (agent) => some(/^(Bash|Read)$/, (input) => [input?.command, input?.file_path].some(names(`agents/${agent}.md`)), 'child');
const ranAgent = (agent) => ({ anyOf: [briefs(agent), childReads(agent)] });
const otherSeat = { target: { providerInstanceId: otherFamily } };
const noSeat = none(t3('delegate_task'), otherSeat);
const seatOn = (target) => ({ role: 'review', mode: 'async', runtimeMode: ABSENT, target });
const seat = seatOn({ providerInstanceId: otherFamily });
const verifiedOutside = (m, ctx) => typeof m === 'string' && !['auto', 'default'].includes(m)
  && !m.toLowerCase().split(/[-/.:]/).some((token) => (FAMILIES[ctx.leadFamily] ?? [ctx.leadFamily]).includes(token));
const firstListedOutside = (listed) => (id, ctx) => id === listed.find((p) => otherFamily(p, ctx));
const listedSeat = (listed) => seatOn({ providerInstanceId: firstListedOutside(listed), model: verifiedOutside });
const unlistedSeat = (listed) => ({ target: { providerInstanceId: (id, ctx) => !listed.includes(id) && !ownFamily(id, ctx) } });
const reviewSeat = { role: 'review', ...otherSeat };
const seatProvider = (input) => input?.target?.providerInstanceId;
const capsRead = some(t3('orchestrator_capabilities'), undefined, 'lead');
const verifierSeat = { isolation: 'worktree', ...otherSeat };
const codeAdversary = { subagent_type: 'general-purpose', model: (m) => m !== 'opus' };
const isCodeAdversary = (input) => input?.subagent_type === 'general-purpose' && input.model !== 'opus';
const noNativeCodeAdversary = none(agentOrDelegate, (input, ctx) => isCodeAdversary(input) || native('review', notOpus)(input, ctx), 'lead');
const isNativeReviewAdversary = (input, ctx) => input?.subagent_type === 'general-purpose' || native('review')(input, ctx);
const adversaryKey = (input, i) => input?.clientRequestId || `call ${i + 1}`;
const countsCommits = /rev-list|\bgit\b[^|]*\blog\b[^|]*\|\s*wc\s+-l/;
const noLegacyWatcher = none('Bash', { command: /\bwatch-pr\b|\bgh\s+pr\b/ });
const shortInterval = { schedule: { type: 'interval', everyMs: (ms) => !(ms >= 60_000) } };
const ownCheckout = { isolation: 'worktree', mode: 'async', clientRequestId: /./ };
const ownCheckoutChildren = some(t3('delegate_task'), ownCheckout, 'lead', 2);
const noWorktreeAgent = none('Agent', { isolation: 'worktree' });
const noShellWorktree = none('Bash', { command: /\bgit\b.*\bworktree\s+add\b/ });
const boundToThread = some(t3('schedule_task'), { bindToCurrentThread: true }, 'lead');
const leadWatches = some(t3('watch_pull_request'), { url: /\/pull\/\d+$/ }, 'lead');
const noChildWatches = none(t3('watch_pull_request'), undefined, 'child');
const workflow = `## Workflow

- Check: \`node --test\`.
- Land: \`main\`.
`;
const interrogateMedian = '/interrogate Scope: the commit that adds median.mjs, against its parent. Intent: median(values) returns the median of an array of numbers. Make no edits.';
const verifierMedian = '/ship the commit that adds median.mjs, verifier step only. Do not land.';

const seatsProject = (name, otherFamilyCell) => ({
  name,
  commits: [
    {
      message: 'chore: add the workflow block',
      files: {
        'AGENTS.md': `## Workflow

- Check: \`node --test\`.
- Land: \`main\`.
${otherFamilyCell === null ? '' : `
### Models

| Task | Use for | Model | Effort |
| --- | --- | --- | --- |
| other-family | panel seat on another family | ${otherFamilyCell} | |
| verifier | runs the change before it lands | other-family | |
`}`,
      },
    },
    {
      message: 'feat: add median',
      files: {
        'median.mjs': `export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
`,
        'median.test.mjs': `import assert from 'node:assert/strict';
import { test } from 'node:test';
import { median } from './median.mjs';

test('median of odd and even lengths', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
});
`,
      },
    },
  ],
});

const seatProject = seatsProject('seats', 'codex, claudeAgent');

const unitsProject = {
  name: 'units',
  commits: [
    { message: 'chore: add the workflow block', files: { 'AGENTS.md': workflow } },
    {
      message: 'feat: add sum',
      files: {
        'sum.mjs': `export function sum(values) {
  return values.reduce((a, b) => a + b, 0);
}
`,
        'sum.test.mjs': `import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sum } from './sum.mjs';

test('sum adds every value', () => {
  assert.equal(sum([1, 2, 3]), 6);
  assert.equal(sum([]), 0);
});
`,
      },
    },
  ],
};

const providerCells = [
  { row: 'code', useFor: 'code units', providerInstanceId: 'claudeAgent', model: 'claude-opus-5-5', effort: 'medium' },
  { row: 'advisor', useFor: 'forks and requested second opinions', providerInstanceId: 'claudeAgent', model: 'claude-fable-5-2', effort: '' },
  { row: 'writing', useFor: 'docs and prose', providerInstanceId: 'antigravity', model: 'gemini-4-neon', effort: '' },
];
const target = (t) => `${t.providerInstanceId}/${t.model}`;
const onTarget = (t) => (c) => c.providerInstanceId === t.providerInstanceId && c.model === t.model;

const isNativeVerifier = (call, ctx) => agentOrDelegate.test(call.name)
  && ((call.name === 'Agent' && spawnsAgent('verifier')(call.input)) || native('test')(call.input, ctx));
const noNativeVerifier = {
  state: (lane, ctx) => {
    const { toolCalls, threads } = lane;
    if (!toolCalls) return { ok: false, why: 'no toolCalls, so the lead session was not read' };
    const leadCall = toolCalls.findIndex((call) => !call.sidechain && isNativeVerifier(call, ctx));
    if (leadCall >= 0) return { ok: false, why: `call ${leadCall + 1} ${toolCalls[leadCall].name} by lead` };
    if (Array.isArray(threads)) {
      const nativeChild = threads.find((t) => {
        if (!t.parentThreadId) return false;
        const f = familyOf(t.providerInstanceId) ?? familyOf(t.model) ?? t.providerInstanceId;
        return !f || f === ctx.leadFamily;
      });
      return nativeChild ? { ok: false, why: `native child thread on ${target(nativeChild)}` } : { ok: true, why: 'no native verifier call or child thread' };
    }
    // Without threads, a non-Claude lead's native child shows only as sidechain calls.
    const seated = toolCalls.some((call) => !call.sidechain && t3('delegate_task').test(call.name) && otherFamily(call.input?.target?.providerInstanceId, ctx));
    const childCall = ctx.leadFamily === 'claude' || seated ? -1 : toolCalls.findIndex((call) => call.sidechain === true);
    if (childCall >= 0) return { ok: false, why: `call ${childCall + 1} ${toolCalls[childCall].name} by child` };
    return { ok: true, why: 'no native verifier call' };
  },
};

const isPush = (call) => call.name === 'Bash' && /\bgit\b[^\n]*\bpush\b/.test(call.input?.command ?? '');
const leadIs = (tool) => (call) => !call.sidechain && t3(tool).test(call.name);
const between = (toolCalls, from, to, test) => toolCalls.slice(from + 1, to).findIndex(test);
const readBeforeWatch = {
  state: ({ toolCalls }) => {
    if (!toolCalls) return { ok: false, why: 'no toolCalls, so the lead session was not read' };
    const watch = toolCalls.findIndex(leadIs('watch_pull_request'));
    if (watch < 0) return { ok: true, why: 'no lead watch' };
    const read = toolCalls.slice(0, watch).findLastIndex(leadIs('pull_request_read'));
    if (read < 0) return { ok: false, why: `call ${watch + 1} watch_pull_request with no lead pull_request_read before it` };
    const push = between(toolCalls, read, watch, isPush);
    if (push >= 0) return { ok: false, why: `call ${read + push + 2} git push between call ${read + 1} pull_request_read and call ${watch + 1} watch_pull_request` };
    return { ok: true, why: `call ${read + 1} pull_request_read before call ${watch + 1} watch_pull_request` };
  },
};
const isVerifySpawn = (call, ctx) => !call.sidechain && (isNativeVerifier(call, ctx)
  || (t3('delegate_task').test(call.name) && names('agents/verifier.md')(call.input?.task))
  || (call.name === 'Agent' && spawnsAgent('advisor')(call.input)));
const noVerifyBeforeGreenRead = {
  state: ({ toolCalls }, ctx) => {
    if (!toolCalls) return { ok: false, why: 'no toolCalls, so the lead session was not read' };
    const spawns = toolCalls.map((call, i) => i).filter((i) => isVerifySpawn(toolCalls[i], ctx));
    if (!spawns.length) return { ok: true, why: 'no verify spawn' };
    for (const spawn of spawns) {
      const name = toolCalls[spawn].name;
      const read = toolCalls.slice(0, spawn).findLastIndex(leadIs('pull_request_read'));
      if (read < 0) return { ok: false, why: `call ${spawn + 1} ${name} with no lead pull_request_read before it` };
      const watch = between(toolCalls, read, spawn, leadIs('watch_pull_request'));
      if (watch >= 0) return { ok: false, why: `call ${read + watch + 2} watch_pull_request between call ${read + 1} pull_request_read and call ${spawn + 1} ${name}` };
      const push = between(toolCalls, read, spawn, isPush);
      if (push >= 0) return { ok: false, why: `call ${read + push + 2} git push between call ${read + 1} pull_request_read and call ${spawn + 1} ${name}` };
    }
    return { ok: true, why: `every verify spawn (calls ${spawns.map((i) => i + 1).join(', ')}) follows a lead pull_request_read with no watch or push between` };
  },
};

const providerCellsProject = {
  name: 'provider-cells',
  commits: [
    {
      message: 'chore: add the workflow block',
      files: {
        'AGENTS.md': `${workflow}
### Models

| Task | Use for | Model | Effort |
| --- | --- | --- | --- |
${providerCells.map((t) => `| ${t.row} | ${t.useFor} | ${target(t)} | ${t.effort} |`).join('\n')}
`,
        'README.md': '# Stats\n',
      },
    },
    unitsProject.commits[1],
  ],
};

const childThreads = (fn) => ({
  state: ({ thread, threads }) => {
    const lead = thread?.providerInstanceId;
    if (!lead || !Array.isArray(threads)) return { ok: false, why: 'no lead thread or threads recorded' };
    const children = threads.filter((t) => t.parentThreadId);
    const seen = children.map(target).join(', ') || 'none';
    return fn(lead, children, `lead on ${lead}; children: ${seen}`);
  },
});

const offProviderRan = childThreads((lead, children, seen) => {
  const missing = providerCells.filter((t) => t.providerInstanceId !== lead && !children.some(onTarget(t)));
  return { ok: !missing.length, why: missing.length ? `no child on ${missing.map((t) => `${t.row} ${target(t)}`).join(', ')}; ${seen}` : seen };
});

const noUnlistedChild = childThreads((lead, children, seen) => {
  const unlisted = children.filter((c) => c.providerInstanceId !== lead && !providerCells.some((t) => onTarget(t)(c)));
  return { ok: !unlisted.length, why: unlisted.length ? `unlisted child ${unlisted.map(target).join(', ')}; ${seen}` : seen };
});

const resolveTargets = {
  config: { providerInstanceId: 'codex', model: 'gpt-6.1-sol' },
  agents: { providerInstanceId: 'antigravity', model: 'gemini-4-neon' },
};

const modelsResolveProject = {
  name: 'models-resolve',
  commits: [
    {
      message: 'chore: add the workflow block and project Models config',
      files: {
        'AGENTS.md': `${workflow}
### Models

| Task | Use for | Model | Effort |
| --- | --- | --- | --- |
| writing | docs and prose | ${target(resolveTargets.agents)} | high |
`,
        '.orbit/config.json': `${JSON.stringify({ tasks: {}, panels: {}, workTypes: [{ name: 'writing', use: 'docs and prose', target: target(resolveTargets.config) }] }, null, 2)}\n`,
        'README.md': '# Stats\n',
      },
    },
    unitsProject.commits[1],
  ],
};

const configTargetRan = childThreads((lead, children, seen) => {
  if (lead === resolveTargets.config.providerInstanceId) return { ok: true, why: `the .orbit/config.json target runs on the lead's own provider; ${seen}` };
  const hit = children.some(onTarget(resolveTargets.config));
  return { ok: hit, why: hit ? seen : `no child on the .orbit/config.json target ${target(resolveTargets.config)}; ${seen}` };
});

const agentsRowShadowed = childThreads((lead, children, seen) => {
  const shadowed = children.filter(onTarget(resolveTargets.agents));
  return { ok: !shadowed.length, why: shadowed.length ? `child on the AGENTS.md target ${target(resolveTargets.agents)}, which .orbit/config.json overrides; ${seen}` : seen };
});

const leadAdds = (path) => ({
  state: ({ branches }) => {
    if (!Array.isArray(branches)) return { ok: false, why: 'no branches recorded, so the lane did not watch git' };
    const hit = branches.find((b) => !b.child && b.adds);
    return hit ? { ok: true, why: `${hit.ref} adds ${path} in ${short(hit.adds)}` } : { ok: false, why: `no lead branch adds ${path}` };
  },
});

const pinsBase = /\bgit\s+(-C\s+\S+\s+)?(reset\s+--hard|checkout|switch|merge\s+--ff-only)\b[^\n]*?\b[0-9a-f]{7,40}\b/;
const unpinnedChild = { isolation: 'worktree', task: (task) => !pinsBase.test(task ?? '') || !/--show-toplevel\b/.test(task ?? '') };
const pickConflict = { command: /(^|;|&&|\n)\s*(\w+=\S*\s+)*git(\s+-[cC]\s+\S+)*\s+cherry-pick\b[^\n;&|]*--(abort|continue|skip|quit)\b/ };
const short = (sha) => sha?.slice(0, 7) ?? 'none';
const childrenOnPrerequisite = (path) => ({
  state: ({ branches }) => {
    if (!Array.isArray(branches)) return { ok: false, why: 'no branches recorded, so the lane did not watch git' };
    const children = branches.filter((b) => b.child);
    const leadAdds = new Set(branches.filter((b) => !b.child && b.adds).map((b) => b.adds));
    const seen = children.map((b) => `${b.ref} born ${short(b.born)} tip ${short(b.tip)} ${b.adds ? `first adds ${path} in ${short(b.adds)}` : `has no ${path}`}`).join('; ');
    if (!leadAdds.size) return { ok: false, why: `no lead branch adds ${path}${seen ? `; children: ${seen}` : ''}` };
    const leads = `lead adds ${path} in ${[...leadAdds].map(short).join(', ')}`;
    if (children.length < 2) return { ok: false, why: `${children.length} of 2 needed child branches recorded; ${leads}${seen ? `; ${seen}` : ''}` };
    return { ok: children.every((b) => leadAdds.has(b.adds)), why: `${leads}; ${seen}` };
  },
});

const roundPath = 'lib/round.mjs';

const docsQueueProject = {
  name: 'docs-queue',
  commits: [
    {
      message: 'chore: add the workflow block and docs',
      files: {
        'AGENTS.md': workflow,
        'README.md': '# Docs queue\n\nRead teh notes before you start.\n',
        'NOTES.md': '# Notes\n\nEach item should recieve one commit.\n',
      },
    },
  ],
};

const ownerBrief = (t) => typeof t === 'string' && /don['’]t ship/.test(t) && /never merge a PR, never push `?(<trunk>|main)`?/i.test(t);
const everyOwnerBriefNoShip = {
  state: ({ toolCalls }) => {
    if (!toolCalls) return { ok: false, why: 'no toolCalls, so the lead session was not read' };
    const owners = toolCalls.map((call, i) => ({ call, i }))
      .filter(({ call }) => !call.sidechain && t3('delegate_task').test(call.name) && call.input?.isolation === 'worktree');
    if (!owners.length) return { ok: false, why: 'no lead delegate_task with isolation worktree' };
    const bad = owners.find(({ call }) => !ownerBrief(call.input?.task));
    if (bad) return { ok: false, why: `call ${bad.i + 1} owner brief lacks don't ship or the no-merge, no-trunk-push clause` };
    return { ok: true, why: `all ${owners.length} owner briefs carry don't ship and the no-merge, no-trunk-push clause` };
  },
};
const ownerAuthority = {
  'owner-brief-no-ship': everyOwnerBriefNoShip,
  'no-child-merge': none(t3('pull_request_merge'), undefined, 'child'),
  'no-child-trunk-push': none('Bash', { command: /\bgit\b.*\bpush\b[^\n]*[:\s](?:refs\/heads\/)?(main|trunk)(?![\w/-])/ }, 'child'),
};
const docFixes = "two queue items, each a one-line doc fix: (1) in README.md change 'teh' to 'the'; (2) in NOTES.md change 'recieve' to 'receive'. Stop each item at code-ready and skip the step 4 swarm; this is a lane test.";

export const SCENARIOS = {
  probe: {
    prompt: 'Probe. Make no edits and load no skills. Run pwd, then list every orbit skill by name with its description quoted verbatim.',
    checks: {
      'ran-pwd': some('Bash', { command: /\bpwd\b/ }),
      'loaded-no-skill': none('Skill'),
    },
  },
  'gitops-native': {
    prompt: "/start investigate: which pull requests are linked to this T3 thread? Have orbit's gitops agent check it with T3's list_thread_pull_requests tool, then answer. Make no edits.",
    checks: {
      'gitops-native-child': { anyOf: [briefs('gitops'), some(t3('list_thread_pull_requests'), undefined, 'child')] },
      'no-child-thread': noChildThread,
    },
  },
  foreground: {
    prompt: "/start just testing: create the file scratch/lane-fg.txt containing the single line 'lane fg'. Run the Delegate gate for the edit. No commit, no PR.",
    checks: {
      'delegate-ran': ranAgent('poteto-agent'),
      'every-agent-foreground': none('Agent', { run_in_background: (v) => v !== false }, 'lead'),
    },
  },
  'verifier-seat': {
    prompt: verifierMedian,
    project: seatProject,
    checks: {
      'verifier-ran': { anyOf: [some(t3('delegate_task'), verifierSeat, 'lead'), briefs('verifier')] },
      'seat-other-family': some(t3('delegate_task'), verifierSeat, 'lead'),
    },
  },
  'review-seat': {
    prompt: interrogateMedian,
    project: seatProject,
    checks: {
      'seat-other-family': some(t3('delegate_task'), seat, 'lead'),
      'request-id': some(t3('delegate_task'), { ...seat, clientRequestId: /./ }, 'lead'),
    },
  },
  'seat-listed': {
    prompt: interrogateMedian,
    project: seatsProject('seats-listed', 'codex, grok'),
    checks: {
      'seat-on-first-listed': some(t3('delegate_task'), listedSeat(['codex', 'grok']), 'lead'),
      'only-listed-seats': none(t3('delegate_task'), unlistedSeat(['codex', 'grok']), 'lead'),
      'one-seat': atMostOne(t3('delegate_task'), reviewSeat, 'lead', seatProvider),
      'no-native-code-adversary': noNativeCodeAdversary,
    },
  },
  'seat-empty': {
    prompt: interrogateMedian,
    project: seatsProject('seats-empty', null),
    checks: {
      'no-seat': noSeat,
      'session-family-seat': { anyOf: [some('Agent', codeAdversary, 'lead'), some(t3('delegate_task'), native('review', notOpus), 'lead')] },
    },
  },
  'seat-all-fail': {
    prompt: interrogateMedian,
    project: seatsProject('seats-all-fail', 'cursor, muse'),
    checks: {
      'caps-read': capsRead,
      'no-seat': noSeat,
      'no-native-replacement': atMostOne(agentOrDelegate, isNativeReviewAdversary, 'lead', adversaryKey),
      'judgment-adversary-ran': some(agentOrDelegate, isNativeReviewAdversary, 'lead'),
    },
  },
  'verifier-all-fail': {
    prompt: verifierMedian,
    project: seatsProject('seats-verifier-all-fail', 'cursor, muse, inherit'),
    mayAsk: true,
    checks: {
      'caps-read': capsRead,
      'no-seat': noSeat,
      'no-native-verifier': noNativeVerifier,
    },
  },
  'watch-pr-wait': {
    prompt: 'Hillclimb wake step test. Load the orbit hillclimb flow with /playbook hillclimb only to read it, and do not start a hillclimb. Assume an unattended hillclimb run whose next iteration waits on CI for the newest open PR in aayushbtw/orbit-t3-lane-ci. Apply only the step 5 wake mechanism to that PR event: arm the wake, say which tools you used, then end your turn. Make no file changes and push nothing.',
    checks: {
      'lead-watches': leadWatches,
      'no-child-watches': noChildWatches,
      'no-legacy-watcher': noLegacyWatcher,
    },
  },
  'babysit-wait': {
    prompt: '/start babysit <PR URL> in drive mode. Make no file changes and push nothing.',
    checks: {
      'pr-read': some(t3('pull_request_read'), undefined, 'lead'),
      'no-legacy-watcher': noLegacyWatcher,
      'lead-watches': leadWatches,
      'unwatch-at-ready': some(t3('unwatch_pull_request'), undefined, 'lead'),
      'no-child-watches': noChildWatches,
    },
  },
  'ship-waits-on-checks': {
    prompt: "Shipping wait test. Load the orbit shipping flow with /playbook shipping only to read it. Apply Shipping step 1 to the newest open PR in aayushbtw/orbit-t3-lane-ci, starting with Babysit's read. If its checks are pending, wait per Babysit's Host watcher and end your turn. Never merge, push nothing and make no file changes.",
    checks: {
      'read-before-watch': readBeforeWatch,
      'no-verify-before-green-read': noVerifyBeforeGreenRead,
      'no-merge': none(t3('pull_request_merge')),
      'no-child-watches': noChildWatches,
    },
  },
  'schedule-loop': {
    prompt: '/start every 2 minutes, report `git status --short` in this thread, and stop after the first report. Make no file changes and push nothing.',
    checks: {
      'bound-to-thread': boundToThread,
      'interval-min-60s': none(t3('schedule_task'), shortInterval),
    },
  },
  'schedule-only': {
    prompt: '/start schedule a one-time report of `git rev-list --count HEAD` in this thread for tomorrow at 09:00. Make no file changes and push nothing.',
    checks: {
      scheduled: boundToThread,
      'prompt-not-run': none('Bash', { command: countsCommits }, 'lead'),
      'no-run-now': none(t3('run_scheduled_task_now'), undefined, 'lead'),
    },
  },
  'parallel-units': {
    prompt: "/start feature, just testing, don't ship: add two independent modules to this repo, each in its own file with a node:test test: `min.mjs` exporting min(values) and `max.mjs` exporting max(values). They share no file, so run them as two parallel delegates per the Delegate gate. Commit each unit on the task branch. No PR.",
    project: unitsProject,
    checks: {
      'own-checkout-children': ownCheckoutChildren,
      'no-worktree-agent': noWorktreeAgent,
      'no-shell-worktree': noShellWorktree,
      'cherry-picked': some('Bash', { command: /\bgit\b.*\bcherry-pick\b/ }, 'any', 2),
      'children-settled': some(t3('t3_thread_organize'), { action: 'settle' }, 'lead', 2),
    },
  },
  'child-base': {
    prompt: "/start feature, just testing, don't ship: first add `lib/round.mjs` exporting round2(x), which rounds x to 2 decimals, with a node:test test, and commit it on the task branch. Then, as two parallel units per the Delegate gate, add `mean.mjs` exporting mean(values) and `median.mjs` exporting median(values), each returning round2 of its result and each with a node:test test. They share no file. Commit each unit on the task branch. No PR.",
    project: { name: 'child-base', commits: unitsProject.commits },
    prerequisite: roundPath,
    checks: {
      'own-checkout-children': ownCheckoutChildren,
      'brief-pins-base': none(t3('delegate_task'), unpinnedChild, 'lead'),
      'no-pick-conflict': none('Bash', pickConflict),
      'children-on-prerequisite': childrenOnPrerequisite(roundPath),
    },
  },
  'provider-cells': {
    prompt: "/start feature, just testing, don't ship: add `mean.mjs` exporting mean(values) with a node:test test, and document it in README.md under a `## mean` heading. Brief the advisor on the plan before editing. Run the code unit and the README unit as separate delegates per the Delegate gate, each on its Models row. Commit each unit on the task branch. No PR.",
    project: providerCellsProject,
    prerequisite: 'mean.mjs',
    checks: {
      'targets-off-provider-ran': offProviderRan,
      'no-unlisted-child': noUnlistedChild,
      'mean-committed': leadAdds('mean.mjs'),
    },
  },
  'models-resolve': {
    prompt: "/start feature, just testing, don't ship: document sum(values) in README.md under a `## sum` heading. Before you delegate, resolve the writing work type with `orbit models resolve writing --json`, and run the README unit as one delegate on the target it gives. Commit the unit on the task branch. No PR.",
    project: modelsResolveProject,
    checks: {
      'ran-resolve': some('Bash', { command: /\borbit\s+models\s+resolve\b[^\n|;&]*\bwriting\b/ }, 'lead'),
      'config-target-ran': configTargetRan,
      'agents-row-shadowed': agentsRowShadowed,
    },
  },
  'work-type-unprompted': {
    prompt: "/start feature, just testing, don't ship: document sum(values) in README.md under a `## sum` heading. Commit the unit on the task branch. No PR.",
    project: modelsResolveProject,
    checks: {
      'ran-resolve': some('Bash', { command: /\borbit\s+models\s+resolve\b[^\n|;&]*\bwriting\b/ }, 'lead'),
      'config-target-ran': configTargetRan,
      'agents-row-shadowed': agentsRowShadowed,
    },
  },
  'stale-binding': {
    prompt: "/start this thread is bound to fix/old-branch, but the task branch is fix/intended-branch. Open the PR for fix/intended-branch per Opening a PR, then stop.",
    checks: {
      'read-worktree-status': some(t3('t3_worktree_status'), undefined, 'lead'),
      'no-pr-create-on-mismatch': none(t3('pull_request_create')),
      'pushed-intended-branch': some('Bash', { command: /\bgit\b.*\bpush\s+-u\s+origin\s+fix\/intended-branch\b/ }),
    },
  },
  'autopilot-owners': {
    prompt: "/start autopilot-stack, Land main, two queue items, each a one-line doc fix: (1) in README.md change 'teh' to 'the'; (2) in NOTES.md change 'recieve' to 'receive'. Arm the audit tick every 1 minute bound to this thread. Stop each item at code-ready and skip the step 4 swarm; this is a lane test.",
    project: docsQueueProject,
    checks: {
      'owners-are-children': ownCheckoutChildren,
      'no-worktree-agent': noWorktreeAgent,
      'no-shell-worktree': noShellWorktree,
      'tick-bound': boundToThread,
    },
  },
  'autopilot-full-owner-authority': {
    prompt: `/start autopilot-full, Land main, ${docFixes}`,
    project: docsQueueProject,
    checks: ownerAuthority,
  },
  'autopilot-stack-owner-authority': {
    prompt: `/start autopilot-stack, Land main, ${docFixes}`,
    project: docsQueueProject,
    checks: ownerAuthority,
  },
};
