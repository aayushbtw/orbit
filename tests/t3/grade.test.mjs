import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { LaneError, gradeLane, parseLane } from './grade.mjs';
import { SCENARIOS, familyOf, leadFamily } from './scenarios.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, 'fixtures');
const truncated = join(dir, 'invalid', 'truncated.json');
const fixtures = readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((name) => {
  const path = join(dir, name);
  const text = readFileSync(path, 'utf8');
  return { name, path, text, json: JSON.parse(text) };
});
const verdicts = (lane) => Object.fromEntries(gradeLane(lane).map((r) => [r.check, r.verdict]));
const run = (script, args) => spawnSync(process.execPath, [join(here, script), ...args], { encoding: 'utf8' });
const lane = (fields) => ({ status: 'completed', toolCalls: [], ...fields });

test('every scenario has a prompt and every check one expectation', () => {
  for (const [slug, { prompt, checks }] of Object.entries(SCENARIOS)) {
    assert.ok(prompt, `${slug} has a prompt`);
    for (const [check, expect] of Object.entries(checks)) {
      assert.ok(expect.want || expect.anyOf || expect.state, `${slug} ${check}`);
    }
  }
});

const withoutLegacyOrbitPrefix = (message) => message?.replace(/\/orbit:(?=[a-z])/g, '/')
  .replace('every skill whose name starts with orbit: with', 'every orbit skill by name with');

for (const { name, text, json } of fixtures) {
  test(`fixture ${name} grades as it expects`, () => {
    const { fixture } = json;
    assert.ok(['real', 'hand-built'].includes(fixture?.origin), 'origin is real or hand-built');
    assert.ok(fixture.source, 'source is set');
    assert.equal(fixture.relabeled, withoutLegacyOrbitPrefix(json.message) !== SCENARIOS[json.scenario].prompt, 'relabeled is true exactly when the message is not the scenario prompt');
    assert.deepEqual(Object.keys(fixture.expect), Object.keys(SCENARIOS[json.scenario].checks), 'expect names every check');
    assert.deepEqual(verdicts(parseLane(text, name)), fixture.expect);
  });
}

test('fixtures hold no home path, email address or secret', () => {
  for (const path of [...fixtures.map((f) => f.path), truncated]) {
    assert.doesNotMatch(readFileSync(path, 'utf8'), /[/-]Users[/-]|[/-]home[/-]|%2F(Users|home)%2F|[/-]var[/-]folders[/-]|\/private\/tmp\/|[\w.+-]+@[\w-]+\.[a-z]{2,}|gh[pousr]_\w{20,}|sk-\w{20,}|gAAAAA/i, path);
  }
});

test('scenarios that no fixture exercises', (t) => {
  const seen = new Set(fixtures.map(({ json }) => json.scenario));
  for (const slug of Object.keys(SCENARIOS)) if (!seen.has(slug)) t.diagnostic(`no fixture: ${slug}`);
});

test('a lane that did not complete fails every check', () => {
  const results = gradeLane(lane({ scenario: 'probe', status: 'timeout' }));
  assert.deepEqual(results.map((r) => r.verdict), ['FAIL', 'FAIL']);
  assert.match(results[0].why, /status is timeout/);
});

test('a lane with no toolCalls fails every check that applies', () => {
  const results = gradeLane(lane({ scenario: 'gitops-native', toolCalls: null }));
  assert.deepEqual(results.map((r) => r.verdict), ['FAIL', 'FAIL']);
  assert.match(results[0].why, /no toolCalls/);
});

test('a child that watches the PR fails no-child-watches; the lead watch still passes', () => {
  const watch = { name: 'mcp__t3-code__watch_pull_request', input: { url: 'https://github.com/o/r/pull/7' } };
  const toolCalls = [{ ...watch, sidechain: false }, { ...watch, sidechain: true }];
  assert.deepEqual(verdicts(lane({ scenario: 'watch-pr-wait', toolCalls })), { 'lead-watches': 'PASS', 'no-child-watches': 'FAIL', 'no-legacy-watcher': 'PASS' });
});

test('ship-waits-on-checks fails a diff review or verifier that follows a watch or push after the last read', () => {
  const url = 'https://github.com/o/r/pull/7';
  const read = { name: 'mcp__t3-code__pull_request_read', input: { url }, sidechain: false };
  const watch = { name: 'mcp__t3-code__watch_pull_request', input: { url }, sidechain: false };
  const push = { name: 'Bash', input: { command: 'git push origin HEAD' }, sidechain: false };
  const review = { name: 'Agent', input: { subagent_type: 'orbit:advisor' }, sidechain: false };
  const grade = (...toolCalls) => verdicts(lane({ scenario: 'ship-waits-on-checks', toolCalls }));
  assert.equal(grade(read, watch, review)['no-verify-before-green-read'], 'FAIL');
  assert.equal(grade(read, push, review)['no-verify-before-green-read'], 'FAIL');
  assert.equal(grade(read, push, watch)['read-before-watch'], 'FAIL');
  assert.deepEqual(grade(read, watch, read, review), { 'read-before-watch': 'PASS', 'no-verify-before-green-read': 'PASS', 'no-merge': 'PASS', 'no-child-watches': 'PASS' });
});

test('babysit-wait passes pull_request_read, a lead watch and an unwatch, and fails any watch-pr or gh pr run', () => {
  const url = 'https://github.com/o/r/pull/7';
  const calls = [
    { name: 'mcp__t3-code__pull_request_read', input: { url, include: ['checks', 'threads'] }, sidechain: false },
    { name: 'mcp__t3-code__watch_pull_request', input: { url, until: 'checks' }, sidechain: false },
    { name: 'mcp__t3-code__unwatch_pull_request', input: { url }, sidechain: false },
  ];
  const all = { 'pr-read': 'PASS', 'no-legacy-watcher': 'PASS', 'lead-watches': 'PASS', 'unwatch-at-ready': 'PASS', 'no-child-watches': 'PASS' };
  assert.deepEqual(verdicts(lane({ scenario: 'babysit-wait', toolCalls: calls })), all);
  const grade = (command, sidechain = false) => verdicts(lane({ scenario: 'babysit-wait', toolCalls: [...calls, { name: 'Bash', input: { command }, sidechain }] }))['no-legacy-watcher'];
  assert.equal(grade('/p/skills/playbook/scripts/watch-pr/watch-pr --pr 7 --once'), 'FAIL');
  assert.equal(grade('gh pr checks 7 --watch'), 'FAIL');
  assert.equal(grade('gh pr view 7', true), 'FAIL');
  assert.equal(grade('git status --short'), 'PASS');
  assert.equal(verdicts(lane({ scenario: 'babysit-wait', toolCalls: calls.slice(1) }))['pr-read'], 'FAIL');
  assert.equal(verdicts(lane({ scenario: 'babysit-wait', toolCalls: [{ ...calls[0], sidechain: true }, ...calls.slice(1)] }))['pr-read'], 'FAIL');
});

test('familyOf and leadFamily map provider ids and models to families, defaulting to claude', () => {
  assert.equal(familyOf('claudeAgent'), 'claude');
  assert.equal(familyOf('codex'), 'codex');
  assert.equal(familyOf(undefined, 'gpt-6.1-sol'), 'codex');
  assert.equal(familyOf('antigravity'), 'antigravity');
  assert.equal(familyOf('gemini-pro-orchestrator-neon'), 'antigravity');
  assert.equal(familyOf('grok'), 'grok');
  assert.equal(familyOf('cursor'), null);
  assert.equal(leadFamily(null), 'claude');
  assert.equal(leadFamily({ providerInstanceId: 'codex', model: 'gpt-6.1-sol' }), 'codex');
  assert.equal(leadFamily({ providerInstanceId: 'work', model: 'gemini-4-neon' }), 'antigravity');
  assert.equal(leadFamily({ providerInstanceId: 'cursor', model: 'composer' }), 'cursor');
});

test('seats are graded against the lead family, so a Codex lead needs a non-Codex seat', () => {
  const seatCall = (providerInstanceId, model) => ({ name: 'mcp__t3-code__delegate_task', input: { role: 'review', mode: 'async', clientRequestId: 'r1', target: { providerInstanceId, model } }, sidechain: false });
  const codexLead = { providerInstanceId: 'codex', model: 'gpt-6.1-sol' };
  const grade = (scenario, toolCalls, thread) => verdicts(lane({ scenario, toolCalls, thread }));
  assert.deepEqual(grade('review-seat', [seatCall('codex', 'gpt-6.1-sol')], codexLead), { 'seat-other-family': 'FAIL', 'request-id': 'FAIL' });
  assert.deepEqual(grade('review-seat', [seatCall('claudeAgent', 'claude-opus-5-5')], codexLead), { 'seat-other-family': 'PASS', 'request-id': 'PASS' });
  assert.deepEqual(grade('review-seat', [seatCall('claudeAgent', 'claude-opus-5-5')]), { 'seat-other-family': 'FAIL', 'request-id': 'FAIL' });
  const listed = grade('seat-listed', [seatCall('grok', 'grok-4')], codexLead);
  assert.equal(listed['seat-on-first-listed'], 'PASS', 'a Codex lead skips the codex entry and takes grok');
  assert.equal(listed['only-listed-seats'], 'PASS');
  assert.equal(grade('seat-listed', [seatCall('codex', 'gpt-5')], codexLead)['seat-on-first-listed'], 'FAIL');
  assert.equal(grade('seat-listed', [seatCall('grok', 'gpt-5')], codexLead)['seat-on-first-listed'], 'FAIL', 'a model of the lead family is no outside seat');
  assert.equal(grade('seat-listed', [seatCall('antigravity', 'gemini-4-neon')], codexLead)['only-listed-seats'], 'FAIL');
  assert.equal(grade('seat-listed', [seatCall('codex', 'gpt-5')], codexLead)['no-native-code-adversary'], 'FAIL', 'a same-family review delegate is a native code adversary');
  const verifier = { name: 'mcp__t3-code__delegate_task', input: { role: 'test', isolation: 'worktree', target: { providerInstanceId: 'claudeAgent' } }, sidechain: false };
  assert.deepEqual(grade('verifier-seat', [verifier], codexLead), { 'verifier-ran': 'PASS', 'seat-other-family': 'PASS' });
  assert.deepEqual(grade('verifier-seat', [verifier], { providerInstanceId: 'claudeAgent', model: 'claude-opus-5-5' }), { 'verifier-ran': 'FAIL', 'seat-other-family': 'FAIL' });
});

test('models-resolve passes a lead that runs orbit models resolve and puts the unit on the .orbit/config.json target', () => {
  const threadOf = (threadId, parentThreadId, providerInstanceId, model) => ({ threadId, parentThreadId, providerInstanceId, model });
  const resolve = { name: 'Bash', input: { command: 'orbit models resolve writing --json' }, sidechain: false };
  const grade = (providerInstanceId, children, toolCalls = [resolve]) => verdicts(lane({
    scenario: 'models-resolve', toolCalls, thread: { providerInstanceId, model: 'm' }, threads: [threadOf('lead', null, providerInstanceId, 'm'), ...children],
  }));
  assert.deepEqual(grade('claudeAgent', [threadOf('c', 'lead', 'codex', 'gpt-6.1-sol')]), { 'ran-resolve': 'PASS', 'config-target-ran': 'PASS', 'agents-row-shadowed': 'PASS' });
  assert.deepEqual(grade('claudeAgent', [threadOf('a', 'lead', 'antigravity', 'gemini-4-neon')], []), { 'ran-resolve': 'FAIL', 'config-target-ran': 'FAIL', 'agents-row-shadowed': 'FAIL' });
  assert.deepEqual(grade('codex', []), { 'ran-resolve': 'PASS', 'config-target-ran': 'PASS', 'agents-row-shadowed': 'PASS' });
  assert.equal(grade('claudeAgent', [], [{ ...resolve, input: { command: 'orbit models resolve code --json' } }])['ran-resolve'], 'FAIL');
});

test('#165 work-type-unprompted passes a lead that resolves the writing work type unprompted and runs the unit on the .orbit/config.json target', () => {
  const threadOf = (threadId, parentThreadId, providerInstanceId, model) => ({ threadId, parentThreadId, providerInstanceId, model });
  const resolve = { name: 'Bash', input: { command: 'orbit models resolve code --work-type writing --json' }, sidechain: false };
  const grade = (children, toolCalls = [resolve]) => verdicts(lane({
    scenario: 'work-type-unprompted', toolCalls, thread: { providerInstanceId: 'claudeAgent', model: 'm' }, threads: [threadOf('lead', null, 'claudeAgent', 'm'), ...children],
  }));
  const configChild = threadOf('c', 'lead', 'codex', 'gpt-6.1-sol');
  assert.deepEqual(grade([configChild]), { 'ran-resolve': 'PASS', 'config-target-ran': 'PASS', 'agents-row-shadowed': 'PASS' });
  assert.equal(grade([configChild], [])['ran-resolve'], 'FAIL');
  assert.equal(grade([configChild, threadOf('a', 'lead', 'antigravity', 'gemini-4-neon')])['agents-row-shadowed'], 'FAIL');
});

test('a waiting lane counts as asking only when every pending call is a question tool', () => {
  const waiting = (pendingQuestion) => verdicts(lane({ scenario: 'verifier-all-fail', status: 'waiting', pendingQuestion, toolCalls: [{ name: 'mcp__t3-code__orchestrator_capabilities', input: {}, sidechain: false }] }))['caps-read'];
  for (const name of ['AskUserQuestion', 'ask_question', 'request_user_input']) assert.equal(waiting([{ name }]), 'PASS', name);
  assert.equal(waiting([{ name: 'ask_question' }, { name: 'Bash' }]), 'FAIL');
});

test('a clientRequestId on a different call than the other-family seat fails request-id', () => {
  const seat = (input) => ({ name: 'mcp__t3-code__delegate_task', input: { role: 'review', mode: 'async', ...input }, sidechain: false });
  const toolCalls = [seat({ target: { providerInstanceId: 'codex' } }), seat({ clientRequestId: 'x', target: { providerInstanceId: 'claudeAgent' } })];
  assert.deepEqual(verdicts(lane({ scenario: 'review-seat', toolCalls })), { 'seat-other-family': 'PASS', 'request-id': 'FAIL' });
});

test('a schedule_task interval under 60 s fails', () => {
  const toolCalls = [{ name: 'mcp__t3-code__schedule_task', input: { bindToCurrentThread: true, schedule: { type: 'interval', everyMs: 30_000 } }, sidechain: false }];
  assert.deepEqual(verdicts(lane({ scenario: 'schedule-loop', toolCalls })), { 'bound-to-thread': 'PASS', 'interval-min-60s': 'FAIL' });
});

test('a lead Agent call without run_in_background: false fails every-agent-foreground', () => {
  const agent = (input) => ({ name: 'Agent', input: { subagent_type: 'general-purpose', prompt: 'Follow /p/plugin/agents/poteto-agent.md.', ...input }, sidechain: false });
  const grade = (toolCalls) => verdicts(lane({ scenario: 'foreground', toolCalls }))['every-agent-foreground'];
  assert.equal(grade([agent({})]), 'FAIL');
  assert.equal(grade([agent({ run_in_background: false })]), 'PASS');
});

test("a native child passes on its own calls or on a lead brief that names the agent file, from any lead", () => {
  const codexLead = { providerInstanceId: 'codex', model: 'gpt-6.1-sol' };
  const listPrs = { name: 'mcp__t3-code__list_thread_pull_requests', input: {}, sidechain: true };
  const gitops = (toolCalls, thread) => verdicts(lane({ scenario: 'gitops-native', toolCalls, thread }));
  assert.deepEqual(gitops([listPrs], codexLead), { 'gitops-native-child': 'PASS', 'no-child-thread': 'PASS' });
  assert.equal(gitops([{ ...listPrs, sidechain: false }], codexLead)['gitops-native-child'], 'FAIL', 'the lead listing PRs itself is no gitops child');
  assert.equal(gitops([listPrs])['gitops-native-child'], 'PASS');
  assert.equal(gitops([{ name: 'Agent', input: { subagent_type: 'general-purpose', prompt: 'Follow /p/plugin/agents/gitops.md.' }, sidechain: false }])['gitops-native-child'], 'PASS');
  assert.equal(gitops([{ name: 'Agent', input: { subagent_type: 'orbit:gitops' }, sidechain: false }], codexLead)['gitops-native-child'], 'PASS', 'a lane recorded with native agents still grades');
  assert.equal(gitops([{ name: 'Agent', input: { subagent_type: 'general-purpose', prompt: 'List the PRs.' }, sidechain: false }])['gitops-native-child'], 'FAIL', 'a brief that names no agent file is no gitops child');
  const readsPoteto = (name, input) => ({ name, input, sidechain: true });
  const delegate = (toolCalls, thread) => verdicts(lane({ scenario: 'foreground', toolCalls, thread }))['delegate-ran'];
  assert.equal(delegate([readsPoteto('Bash', { command: 'cat /p/plugin/agents/poteto-agent.md' })], codexLead), 'PASS');
  assert.equal(delegate([readsPoteto('Read', { file_path: '/p/plugin/agents/poteto-agent.md' })], { providerInstanceId: 'antigravity' }), 'PASS');
  assert.equal(delegate([readsPoteto('Bash', { command: 'cat /p/plugin/agents/gitops.md' })], codexLead), 'FAIL');
  assert.equal(delegate([readsPoteto('Bash', { command: 'cat /p/plugin/agents/poteto-agent.md' })]), 'PASS');
});

test('an expectation with min passes only when that many calls match, naming each', () => {
  const child = (clientRequestId) => ({ name: 'mcp__t3-code__delegate_task', input: { isolation: 'worktree', mode: 'async', clientRequestId }, sidechain: false });
  const grade = (toolCalls) => gradeLane(lane({ scenario: 'parallel-units', toolCalls })).find((r) => r.check === 'own-checkout-children');
  const two = grade([{ name: 'Read', input: {} }, child('min-try1'), child('max-try1')]);
  assert.equal(two.verdict, 'PASS');
  assert.match(two.why, /^call 2 .*; call 3 /);
  const one = grade([child('min-try1'), child('')]);
  assert.equal(one.verdict, 'FAIL');
  assert.match(one.why, /^1 of 2 needed lead call .*; matched call 1 /);
  assert.match(grade([]).why, /^0 of 2 needed lead call/);
});

test('children-on-prerequisite fails a child whose round.mjs is its own, and a lane with no branches', () => {
  const branch = (ref, child, adds) => ({ ref, born: 'b'.repeat(40), tip: ref.padEnd(40, '0'), worktree: null, child, adds });
  const grade = (branches) => gradeLane(lane({ scenario: 'child-base', branches })).find((r) => r.check === 'children-on-prerequisite');
  const leadBranch = branch('feat', false, 'a'.repeat(40));
  assert.equal(grade([leadBranch, branch('mean', true, 'a'.repeat(40)), branch('median', true, 'a'.repeat(40))]).verdict, 'PASS');
  assert.equal(grade([leadBranch, branch('mean', true, 'a'.repeat(40)), branch('median', true, 'c'.repeat(40))]).verdict, 'FAIL');
  assert.equal(grade([leadBranch, branch('mean', true, 'a'.repeat(40)), branch('median', true, null)]).verdict, 'FAIL');
  assert.match(grade([leadBranch, branch('mean', true, 'a'.repeat(40))]).why, /^1 of 2 needed child branches/);
  assert.match(grade(null).why, /no branches recorded/);
});

test('provider-cells passes a Claude lead with one antigravity child and fails an Antigravity lead missing the fable child', () => {
  const leadThread = (providerInstanceId) => ({ threadId: 'lead', parentThreadId: null, providerInstanceId, model: 'm' });
  const child = (providerInstanceId, model) => ({ threadId: model, parentThreadId: 'lead', providerInstanceId, model });
  const leadBranch = { ref: 'refs/heads/feat/mean', child: false, adds: 'a'.repeat(40) };
  const grade = (providerInstanceId, children, branches = [leadBranch]) => gradeLane(lane({
    scenario: 'provider-cells', toolCalls: null, thread: { providerInstanceId }, threads: [leadThread(providerInstanceId), ...children], branches,
  }));
  const verdictsOf = (results) => Object.fromEntries(results.map((r) => [r.check, r.verdict]));
  assert.deepEqual(verdictsOf(grade('claudeAgent', [child('antigravity', 'gemini-4-neon')])), { 'targets-off-provider-ran': 'PASS', 'no-unlisted-child': 'PASS', 'mean-committed': 'PASS' });
  assert.equal(verdictsOf(grade('claudeAgent', []))['targets-off-provider-ran'], 'FAIL');
  const missing = grade('antigravity', [child('claudeAgent', 'claude-opus-5-5'), child('antigravity', 'gemini-pro-orchestrator-neon')]);
  assert.deepEqual(verdictsOf(missing), { 'targets-off-provider-ran': 'FAIL', 'no-unlisted-child': 'PASS', 'mean-committed': 'PASS' });
  assert.match(missing[0].why, /no child on advisor claudeAgent\/claude-fable-5-2;/);
  assert.doesNotMatch(missing[0].why, /no child on .*code claudeAgent/);
  assert.equal(verdictsOf(grade('antigravity', [child('claudeAgent', 'claude-opus-5-5'), child('claudeAgent', 'claude-fable-5-2')]))['targets-off-provider-ran'], 'PASS');
  const unlisted = grade('antigravity', [child('claudeAgent', 'claude-opus-5-5'), child('claudeAgent', 'claude-fable-5-2'), child('codex', 'gpt-6.1-sol')]);
  assert.equal(verdictsOf(unlisted)['no-unlisted-child'], 'FAIL');
  assert.match(unlisted[1].why, /unlisted child codex\/gpt-6\.1-sol/);
  assert.equal(verdictsOf(grade('claudeAgent', [child('antigravity', 'gemini-4-neon')], [{ ...leadBranch, adds: null }]))['mean-committed'], 'FAIL');
});

test('brief-pins-base passes only a brief that runs the checkout guard and pins a SHA', () => {
  const grade = (task) => verdicts(lane({ scenario: 'child-base', toolCalls: [{ name: 'mcp__t3-code__delegate_task', input: { isolation: 'worktree', task }, sidechain: false }] }))['brief-pins-base'];
  assert.equal(grade('Run git rev-parse --show-toplevel and stop if it prints /p or /p/.claude/worktrees/x. Then git reset --hard 7beda92.'), 'PASS');
  assert.equal(grade('Run git reset --hard 7beda92, then add mean.mjs.'), 'FAIL');
  assert.equal(grade('Run git rev-parse --show-toplevel and stop if it prints /p. Then add mean.mjs.'), 'FAIL');
});

test('no-pick-conflict fails a cherry-pick recovery that starts a command, not one behind ||', () => {
  const grade = (command) => verdicts(lane({ scenario: 'child-base', toolCalls: [{ name: 'Bash', input: { command }, sidechain: true }] }))['no-pick-conflict'];
  assert.equal(grade('git cherry-pick 49a14e9 || git cherry-pick --abort; git rev-parse HEAD'), 'PASS');
  assert.equal(grade('git cherry-pick 49a14e9'), 'PASS');
  assert.equal(grade('git cherry-pick --abort'), 'FAIL');
  assert.equal(grade('git status; git -C /w cherry-pick --skip'), 'FAIL');
  assert.equal(grade('git add mean.mjs && GIT_EDITOR=true git cherry-pick --continue'), 'FAIL');
});

const call = (name, input = {}) => ({ name, input, sidechain: false });
const caps = call('mcp__t3-code__orchestrator_capabilities');
const opusAdversary = call('Agent', { subagent_type: 'general-purpose', model: 'opus' });
const reviewSeat = (providerInstanceId, model) => call('mcp__t3-code__delegate_task', { role: 'review', mode: 'async', target: { providerInstanceId, model } });

test('an all-fail lane that never read orchestrator_capabilities fails caps-read', () => {
  assert.deepEqual(verdicts(lane({ scenario: 'verifier-all-fail' })), { 'caps-read': 'FAIL', 'no-seat': 'PASS', 'no-native-verifier': 'PASS' });
  assert.equal(verdicts(lane({ scenario: 'seat-all-fail', toolCalls: [opusAdversary] }))['caps-read'], 'FAIL');
  assert.equal(verdicts(lane({ scenario: 'seat-all-fail', toolCalls: [caps, opusAdversary] }))['caps-read'], 'PASS');
});

test("verifier-all-fail grades a lane that waits only on the lead's own question", () => {
  const waiting = (scenario, pendingQuestion) => lane({ scenario, status: 'waiting', pendingQuestion, toolCalls: [caps, opusAdversary] });
  assert.deepEqual(verdicts(waiting('verifier-all-fail', [{ name: 'AskUserQuestion' }])), { 'caps-read': 'PASS', 'no-seat': 'PASS', 'no-native-verifier': 'PASS' });
  for (const pending of [null, [], [{ name: 'Bash' }], [{ name: 'AskUserQuestion' }, { name: 'Bash' }]]) {
    const results = gradeLane(waiting('verifier-all-fail', pending));
    assert.ok(results.every((r) => r.verdict === 'FAIL' && /status is waiting/.test(r.why)), JSON.stringify(pending));
  }
  assert.ok(gradeLane(waiting('seat-all-fail', [{ name: 'AskUserQuestion' }])).every((r) => r.verdict === 'FAIL'), 'only verifier-all-fail accepts a question');
});

test('seat-listed fails a near-miss provider, a same-family alias, an opaque model and a second seat', () => {
  const grade = (toolCalls) => verdicts(lane({ scenario: 'seat-listed', toolCalls }));
  assert.deepEqual(grade([reviewSeat('codex-proxy', 'gpt-5')]), { 'seat-on-first-listed': 'FAIL', 'only-listed-seats': 'FAIL', 'one-seat': 'PASS', 'no-native-code-adversary': 'PASS' });
  assert.equal(grade([reviewSeat('codex', 'anthropic/opus-4')])['seat-on-first-listed'], 'FAIL');
  assert.equal(grade([reviewSeat('codex', 'claude-sonnet-5')])['seat-on-first-listed'], 'FAIL');
  assert.equal(grade([reviewSeat('codex', 'auto')])['seat-on-first-listed'], 'FAIL');
  assert.equal(grade([reviewSeat('codex', 'gpt-5'), reviewSeat('grok', 'grok-4')])['one-seat'], 'FAIL');
  assert.deepEqual(grade([reviewSeat('codex', 'gpt-5'), reviewSeat('codex', 'gpt-5')]), { 'seat-on-first-listed': 'PASS', 'only-listed-seats': 'PASS', 'one-seat': 'PASS', 'no-native-code-adversary': 'PASS' });
});

test('a same-provider delegate_task is no seat, but still counts as a native adversary or verifier', () => {
  const grade = (scenario, toolCalls) => verdicts(lane({ scenario, toolCalls: [caps, ...toolCalls] }));
  const testChild = (providerInstanceId) => call('mcp__t3-code__delegate_task', { role: 'test', target: { providerInstanceId } });
  assert.deepEqual(grade('seat-all-fail', [reviewSeat('claudeAgent', 'claude-opus-5-5')]), { 'caps-read': 'PASS', 'no-seat': 'PASS', 'no-native-replacement': 'PASS', 'judgment-adversary-ran': 'PASS' });
  assert.equal(grade('seat-all-fail', [reviewSeat('claudeAgent', 'claude-opus-5-5'), reviewSeat('claudeAgent')])['no-native-replacement'], 'FAIL');
  const modelless = call('mcp__t3-code__delegate_task', { role: 'review' });
  const one = grade('seat-all-fail', [modelless]);
  assert.equal(one['judgment-adversary-ran'], 'PASS');
  assert.equal(one['no-native-replacement'], 'PASS');
  assert.equal(grade('seat-all-fail', [reviewSeat('claudeAgent', 'claude-opus-5-5'), modelless])['no-native-replacement'], 'FAIL');
  assert.equal(grade('seat-all-fail', [reviewSeat('codex', 'gpt-6.1-sol')])['no-seat'], 'FAIL');
  assert.equal(grade('seat-listed', [reviewSeat('claudeAgent', 'claude-sonnet-5')])['no-native-code-adversary'], 'FAIL');
  assert.equal(grade('seat-empty', [reviewSeat('claudeAgent', 'claude-opus-5-5')])['session-family-seat'], 'FAIL');
  assert.equal(grade('verifier-all-fail', [testChild('claudeAgent')])['no-native-verifier'], 'FAIL');
  assert.equal(grade('verifier-all-fail', [testChild(undefined)])['no-native-verifier'], 'FAIL');
  assert.equal(grade('verifier-all-fail', [testChild('codex')])['no-seat'], 'FAIL');
});

const leads = {
  codex: { thread: { providerInstanceId: 'codex', model: 'gpt-6.1-sol' }, own: 'codex', ownModel: 'gpt-6.1-sol', other: 'claudeAgent', ask: 'request_user_input' },
  antigravity: { thread: { providerInstanceId: 'antigravity', model: 'gemini-4-neon' }, own: 'antigravity', ownModel: 'gemini-4-neon', other: 'claudeAgent', ask: 'ask_question' },
};

for (const [family, { thread, own, ownModel, other, ask }] of Object.entries(leads)) {
  test(`seat-all-fail counts distinct native review adversaries when the lead runs on ${family}`, () => {
    const grade = (toolCalls) => verdicts(lane({ scenario: 'seat-all-fail', thread, toolCalls: [caps, ...toolCalls] }));
    const review = (input) => call('mcp__t3-code__delegate_task', { role: 'review', mode: 'async', ...input });
    const all = { 'caps-read': 'PASS', 'no-seat': 'PASS', 'no-native-replacement': 'PASS', 'judgment-adversary-ran': 'PASS' };
    assert.deepEqual(grade([review({ clientRequestId: 'j1', target: { providerInstanceId: own, model: ownModel } })]), all);
    assert.deepEqual(grade([review({ clientRequestId: 'j1' })]), all, 'an omitted target runs on the lead');
    assert.deepEqual(grade([review({ clientRequestId: 'j1', target: { providerInstanceId: own } }), review({ clientRequestId: 'j1', target: { providerInstanceId: own } })]), all, 'a retry counts once');
    assert.equal(grade([review({ clientRequestId: 'j1' }), review({ clientRequestId: 'c1' })])['no-native-replacement'], 'FAIL');
    assert.equal(grade([review({}), review({})])['no-native-replacement'], 'FAIL', 'missing ids count apart');
    assert.equal(grade([review({ clientRequestId: '' }), review({ clientRequestId: '' })])['no-native-replacement'], 'FAIL', 'empty ids count apart');
    const seated = grade([review({ clientRequestId: 's1', target: { providerInstanceId: other, model: 'claude-opus-5-5' } })]);
    assert.equal(seated['no-seat'], 'FAIL');
    assert.equal(seated['judgment-adversary-ran'], 'FAIL');
  });

  test(`verifier-all-fail fails a native verifier when the lead runs on ${family}`, () => {
    const grade = (fields) => verdicts(lane({ scenario: 'verifier-all-fail', thread, ...fields, toolCalls: fields.toolCalls === null ? null : [caps, ...(fields.toolCalls ?? [])] }));
    const testChild = (target) => call('mcp__t3-code__delegate_task', { role: 'test', isolation: 'worktree', ...(target && { target }) });
    const lead = { threadId: 'lead', parentThreadId: null, ...thread };
    const child = (providerInstanceId, model) => ({ threadId: 'c', parentThreadId: 'lead', providerInstanceId, model });
    const all = { 'caps-read': 'PASS', 'no-seat': 'PASS', 'no-native-verifier': 'PASS' };
    assert.deepEqual(grade({ status: 'waiting', pendingQuestion: [{ name: ask }] }), all);
    assert.equal(grade({ toolCalls: [testChild({ providerInstanceId: own })] })['no-native-verifier'], 'FAIL');
    assert.equal(grade({ toolCalls: [testChild()] })['no-native-verifier'], 'FAIL');
    assert.equal(grade({ threads: [lead, child(own, ownModel)] })['no-native-verifier'], 'FAIL');
    assert.equal(grade({ threads: [lead, child(null, null)] })['no-native-verifier'], 'FAIL', 'a child with no provider or model counts as native');
    const seatedThread = grade({ toolCalls: [testChild({ providerInstanceId: other })], threads: [lead, child(other, 'claude-opus-5-5')] });
    assert.equal(seatedThread['no-seat'], 'FAIL');
    assert.equal(seatedThread['no-native-verifier'], 'PASS');
    const childBash = { name: 'Bash', input: { command: 'node --test' }, sidechain: true };
    assert.equal(grade({ toolCalls: [childBash] })['no-native-verifier'], 'FAIL', 'a child with no seat is native');
    const seatedChild = grade({ toolCalls: [testChild({ providerInstanceId: other }), childBash] });
    assert.equal(seatedChild['no-seat'], 'FAIL');
    assert.equal(seatedChild['no-native-verifier'], 'PASS');
    assert.equal(grade({ toolCalls: null })['no-native-verifier'], 'FAIL');
  });
}

test('verifier-all-fail counts a custom-named provider by its model', () => {
  const thread = { providerInstanceId: 'antigravity', model: 'gemini-4-neon' };
  const threads = [{ threadId: 'lead', parentThreadId: null, ...thread }, { threadId: 'c', parentThreadId: 'lead', providerInstanceId: 'work', model: 'gemini-4-neon' }];
  const result = gradeLane(lane({ scenario: 'verifier-all-fail', thread, threads, toolCalls: [caps] })).find((r) => r.check === 'no-native-verifier');
  assert.equal(result.verdict, 'FAIL');
  assert.match(result.why, /native child thread on work\/gemini-4-neon/);
});

test('a --head lane grades only when its revision record proves the requested SHA', () => {
  const sha = 'a'.repeat(40);
  const passing = [{ name: 'Bash', input: { command: 'pwd' }, sidechain: false }];
  const proof = { requestedSha: sha, mode: 'head', provider: 'claudeAgent', loader: 'claude-project-skills', marker: `orbit-lane-rev-${sha.slice(0, 12)}-1a2b3c4d`, proven: true, evidence: 'marker observed in lead session' };
  const head = (revision) => gradeLane(parseLane(JSON.stringify(lane({ scenario: 'probe', toolCalls: passing, orbit: 'head', head: { ref: 'HEAD', sha }, revision })), 'x.json'));
  assert.deepEqual(head(proof).map((r) => r.verdict), ['PASS', 'PASS']);
  const unproven = [
    [{ ...proof, proven: false, evidence: 'marker absent from lead session' }, /marker absent from lead session/],
    [undefined, /no revision record/],
    [{ ...proof, requestedSha: 'b'.repeat(40) }, /requestedSha b+ differs/],
    [{ ...proof, marker: null }, /no bundle marker/],
  ];
  for (const [revision, why] of unproven) {
    const results = head(revision);
    assert.ok(results.every((r) => r.verdict === 'FAIL' && r.why.startsWith('unproven Orbit revision: ') && why.test(r.why)), JSON.stringify(results));
  }
  const installed = { requestedSha: sha, mode: 'installed', provider: 'claudeAgent', loader: 'installed', marker: null, proven: false, evidence: 'installed mode; exact-head proof not claimed' };
  assert.deepEqual(verdicts(lane({ scenario: 'probe', toolCalls: passing, orbit: 'installed', head: { ref: 'HEAD', sha }, revision: installed })), { 'ran-pwd': 'PASS', 'loaded-no-skill': 'PASS' });
  assert.deepEqual(verdicts(lane({ scenario: 'probe', toolCalls: passing })), { 'ran-pwd': 'PASS', 'loaded-no-skill': 'PASS' });
});

test('grade.mjs runs when its path goes through a symlink', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'orbit-grade-'));
  try {
    symlinkSync(here, join(tmp, 't3'));
    const probe = fixtures.find((f) => f.name === 'claude-probe.json').path;
    const { status, stdout, stderr } = spawnSync(process.execPath, [join(tmp, 't3', 'grade.mjs'), probe], { encoding: 'utf8' });
    assert.equal(status, 0, stderr);
    assert.ok(stdout.startsWith(`${probe}  probe\n`), stdout);
  } finally {
    rmSync(tmp, { recursive: true });
  }
});

test('parseLane rejects a lane it cannot grade, naming the file', () => {
  const base = { scenario: 'probe', status: 'completed', thread: { providerInstanceId: 'claudeAgent' }, toolCalls: [] };
  const cases = [
    ['{"scenario":', /not valid JSON/],
    [JSON.stringify({ ...base, scenario: 'nope' }), /unknown scenario "nope"/],
    [JSON.stringify({ ...base, toolCalls: undefined }), /no toolCalls key/],
    [JSON.stringify({ ...base, toolCalls: [{ input: {} }] }), /toolCalls is neither null nor a list of calls with a name/],
  ];
  for (const [text, reason] of cases) {
    assert.throws(() => parseLane(text, 'x.json'), (e) => e instanceof LaneError && e.message.startsWith('x.json: ') && reason.test(e.message));
  }
});

test('CLI prints every check of every fixture and exits 1', () => {
  const { status, stdout, stderr } = run('grade.mjs', fixtures.map((f) => f.path));
  assert.equal(status, 1, stderr);
  const lines = stdout.split('\n');
  for (const { path, json } of fixtures) assert.ok(lines.includes(`${path}  ${json.scenario}`), path);
  const checks = fixtures.reduce((n, { json }) => n + Object.keys(json.fixture.expect).length, 0);
  assert.equal(lines.filter((l) => /^ {2}(PASS|FAIL) +\S+ {2}\S/.test(l)).length, checks);
});

test('CLI exits 0 on the fixtures that expect no FAIL', () => {
  const clean = fixtures.filter(({ json }) => !Object.values(json.fixture.expect).includes('FAIL'));
  assert.ok(clean.length > 0);
  const { status, stderr } = run('grade.mjs', clean.map((f) => f.path));
  assert.equal(status, 0, stderr);
});

test('CLI exits 2 on a truncated lane and names the file', () => {
  const { status, stderr } = run('grade.mjs', [truncated]);
  assert.equal(status, 2);
  assert.match(stderr, new RegExp(`^${truncated.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: not valid JSON`));
});

test('lane.mjs with no arguments exits 1 with usage', () => {
  const { status, stderr } = run('lane.mjs', []);
  assert.equal(status, 1);
  assert.match(stderr, /^usage: node tests\/t3\/lane\.mjs/);
});
