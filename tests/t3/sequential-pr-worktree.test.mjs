import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { openPrStep } from './open-pr-step.mjs';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (path) => readFileSync(join(repo, path), 'utf8');
const docs = {
  playbook: read('plugin/skills/playbook/SKILL.md'),
  t3: read('plugin/docs/harness/t3-code.md'),
  shipping: read('plugin/skills/playbook/playbooks/shipping.md'),
};
const has = (doc, ...fragments) => {
  for (const f of fragments) assert.ok(docs[doc].includes(f), `${doc} says ${JSON.stringify(f)}`);
};

function worktreeGateStep(status, intended, trunk = 'main') {
  if (!status?.attached) return { tool: 't3_worktree_handoff' };
  if (status.branch === intended && !status.dirty && !status.snarled) return { reuse: status.worktreePath };
  return {
    tool: null,
    add: `git worktree add <path> -b ${intended} origin/${trunk}`,
    switchInPlace: false,
    bound: status.branch,
  };
}

const prOneStatus = { attached: true, worktreePath: '/tmp/wt/fix-pr-one', branch: 'fix/pr-one' };

test('#161 the Worktree gate hands off, reuses or adds a fresh worktree', () => {
  assert.deepEqual(worktreeGateStep({ attached: false }, 'fix/pr-one'), { tool: 't3_worktree_handoff' });
  assert.deepEqual(worktreeGateStep(undefined, 'fix/pr-one'), { tool: 't3_worktree_handoff' });
  assert.deepEqual(worktreeGateStep(prOneStatus, 'fix/pr-one'), { reuse: '/tmp/wt/fix-pr-one' }, 'clean worktree on the task branch is reused');
  for (const status of [{ ...prOneStatus, dirty: true }, { ...prOneStatus, snarled: true }]) {
    const step = worktreeGateStep(status, 'fix/pr-one');
    assert.equal(step.reuse, undefined, 'dirty or snarled worktree is never reused');
    assert.equal(step.add, 'git worktree add <path> -b fix/pr-one origin/main');
  }
});

test('#161 a sequential PR never reuses or switches the bound worktree in place, and Open a PR passes head', () => {
  const step = worktreeGateStep(prOneStatus, 'fix/pr-two', 'trunk');
  assert.deepEqual(step, {
    tool: null,
    add: 'git worktree add <path> -b fix/pr-two origin/trunk',
    switchInPlace: false,
    bound: 'fix/pr-one',
  });
  assert.deepEqual(openPrStep(prOneStatus, 'fix/pr-two'), { tool: 'pull_request_create', head: 'fix/pr-two' }, 'Open a PR passes head set to the task branch');
});

const gitEnv = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 'orbit', GIT_AUTHOR_EMAIL: 'orbit@example.invalid', GIT_COMMITTER_NAME: 'orbit', GIT_COMMITTER_EMAIL: 'orbit@example.invalid' };
const git = (cwd, ...args) => spawnSync('git', ['-c', 'init.defaultBranch=main', '-c', 'commit.gpgsign=false', ...args], { cwd, env: gitEnv, encoding: 'utf8' });
const ok = (cwd, ...args) => {
  const r = git(cwd, ...args);
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
};
const worktrees = (clone) => ok(clone, 'worktree', 'list', '--porcelain').split('\n').filter((l) => l.startsWith('worktree ')).map((l) => l.slice('worktree '.length));

// realpath because macOS tmpdir is a symlink and git prints resolved worktree paths.
function boundClone() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'orbit-seq-pr-')));
  ok(dir, 'init', '--bare', '--initial-branch=main', 'remote.git');
  ok(dir, 'init', 'seed');
  const seed = join(dir, 'seed');
  writeFileSync(join(seed, 'README'), 'base\n');
  ok(seed, 'add', 'README');
  ok(seed, 'commit', '-m', 'base');
  ok(seed, 'push', join(dir, 'remote.git'), 'HEAD:main');
  ok(dir, 'clone', join(dir, 'remote.git'), 'clone');
  const clone = join(dir, 'clone');
  const bound = join(dir, 'bound');
  ok(clone, 'worktree', 'add', bound, '-b', 'fix/pr-one', 'origin/main');
  writeFileSync(join(bound, 'one'), 'pr one\n');
  ok(bound, 'add', 'one');
  ok(bound, 'commit', '-m', 'pr one');
  return { dir, clone, bound };
}

test('#161 a sequential worktree leaves the bound worktree on PR 1 and step 7 removes only the sequential one', () => {
  const { dir, clone, bound } = boundClone();
  try {
    const prTwo = join(dir, 'pr-two');
    ok(clone, 'fetch', 'origin');
    ok(clone, 'worktree', 'add', prTwo, '-b', 'fix/pr-two', 'origin/main');
    assert.equal(ok(bound, 'branch', '--show-current'), 'fix/pr-one', 'bound worktree keeps PR 1 branch');
    assert.equal(ok(prTwo, 'branch', '--show-current'), 'fix/pr-two');
    assert.equal(ok(prTwo, 'rev-parse', 'HEAD'), ok(clone, 'rev-parse', 'origin/main'), 'sequential worktree starts at origin/main');
    assert.ok(worktrees(clone).includes(bound) && worktrees(clone).includes(prTwo), 'worktree list has both');

    writeFileSync(join(prTwo, 'two'), 'pr two\n');
    ok(prTwo, 'add', 'two');
    ok(prTwo, 'commit', '-m', 'pr two');
    ok(prTwo, 'push', '-u', 'origin', 'fix/pr-two');
    const headSha = ok(prTwo, 'rev-parse', 'HEAD');

    assert.equal(ok(clone, 'rev-parse', 'fix/pr-two'), headSha, 'local tip equals the landed headSha');
    ok(clone, 'worktree', 'remove', prTwo);
    ok(clone, 'branch', '-D', 'fix/pr-two');
    assert.ok(!existsSync(prTwo), 'sequential worktree is gone');
    assert.ok(!worktrees(clone).includes(prTwo));
    assert.notEqual(git(clone, 'rev-parse', '--verify', 'refs/heads/fix/pr-two').status, 0, 'fix/pr-two is deleted');
    assert.ok(worktrees(clone).includes(bound), 'bound worktree remains');
    assert.equal(ok(bound, 'branch', '--show-current'), 'fix/pr-one');
    ok(clone, 'rev-parse', '--verify', 'refs/heads/fix/pr-one');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('#161 git worktree remove without --force refuses a sequential worktree with an uncommitted change', () => {
  const { dir, clone } = boundClone();
  try {
    const prThree = join(dir, 'pr-three');
    ok(clone, 'worktree', 'add', prThree, '-b', 'fix/pr-three', 'origin/main');
    writeFileSync(join(prThree, 'README'), 'edited\n');
    assert.notEqual(git(clone, 'worktree', 'remove', prThree).status, 0, 'remove refuses a dirty worktree');
    assert.ok(existsSync(join(prThree, 'README')), 'dirty worktree stays on disk');
    assert.ok(worktrees(clone).includes(prThree), 'dirty worktree stays registered');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('#161 playbook Worktree gate adds a fresh worktree for another task\'s branch', () => {
  has('playbook', 'on another task\'s branch', 'Never switch branches in place in a bound worktree', '`git worktree add <path> -b <type>/<new-slug> origin/<trunk>`');
});

test('#161 t3-code Worktree gate row forbids switching the bound worktree in place', () => {
  has('t3', 'on another task\'s branch', 'Never switch branches in place in the bound worktree', 'reports the new branch for the thread\'s settled children', 'A sequential PR\'s worktree is such a fallback');
});

const t3LineHas = (start, ...fragments) => {
  const lines = docs.t3.split('\n').filter((l) => l.startsWith(start));
  assert.equal(lines.length, 1, `t3 has one line that starts ${JSON.stringify(start)}`);
  for (const f of fragments) assert.ok(lines[0].includes(f), `${start} line says ${JSON.stringify(f)}`);
};

test('t3-code Worktree gate row sends a refused handoff to the absent-tool fallback without a retry', () => {
  t3LineHas('| The Worktree gate', '`Unable to re-point the thread at the worktree`', 'Do not retry it', '`t3_worktree_handoff` line of **When a tool is absent** with the same slug', 'the Open a PR row\'s `head` applies');
});

test('t3-code Worktree gate row keeps later turns in the fallback worktree', () => {
  t3LineHas('| The Worktree gate', 'Later turns of the task reuse the fallback worktree by absolute path and never hand off again');
});

test('t3-code handoff fallback fetches and puts the worktree under ~/.t3/worktrees', () => {
  t3LineHas('- `t3_worktree_handoff`:', '`git fetch origin`', '`git worktree add ~/.t3/worktrees/<repo>/<type>-<slug> -b <type>/<slug> origin/<trunk>`', 'Never put it beside the project\'s checkout');
});

test('#161 shipping step 7 removes each sequential or fallback worktree', () => {
  has('shipping', 'each sequential or fallback worktree the thread made with `git worktree add`');
});
