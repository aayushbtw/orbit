import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (path) => readFileSync(join(repo, path), 'utf8');
const docs = {
  playbook: read('plugin/skills/playbook/SKILL.md'),
  openingPr: read('plugin/skills/playbook/playbooks/opening-a-pr.md'),
  gitops: read('plugin/agents/gitops.md'),
};
const has = (doc, ...fragments) => {
  for (const f of fragments) assert.ok(docs[doc].includes(f), `${doc} says ${JSON.stringify(f)}`);
};

const GATE = '(ran|waived: \\S.*)';
const GITOPS_PR_CLEANUP = new RegExp(`^Cleanup: reviewed diff; /deslop ${GATE}; /no-comments ${GATE}$`, 'm');
const gitopsOpenPr = (brief) => GITOPS_PR_CLEANUP.test(brief)
  ? { tool: 'pull_request_create' }
  : { tool: null, push: false, report: 'refused: cleanup unconfirmed' };

test('#164 opening-a-pr runs the cleanup gates for a lead without a native task tool', () => {
  has('openingPr', '**Cleanup gates.**', 'whether or not the session offers a native task tool', 'review the diff and run `/deslop`', 'run `/no-comments`');
  has('openingPr', '`Cleanup: reviewed diff; /deslop ran`', '`Cleanup: reviewed diff; /deslop ran; /no-comments ran`', '`waived: <reason>`', 'The diff review has no waiver.');
  has('openingPr', 'gitops opens no PR without that line');
});

test('#164 the Delegate gate commits a unit only after review and /deslop, with the Cleanup line', () => {
  has('playbook', 'run `/deslop` over its diff, then have gitops commit that unit by path with the `Cleanup:` line');
  has('playbook', 'Its **Cleanup gates** run even when you track the list silently.');
});

test('#164 gitops refuses to open a PR when the brief lacks the Cleanup line', () => {
  has('gitops', 'Open a PR only when the brief carries a `Cleanup:` line', 'never call `pull_request_create` and push nothing', 'refused: cleanup unconfirmed (<missing>)');
  assert.deepEqual(gitopsOpenPr('Bound: fix/a\nTask: fix/a\nCleanup: reviewed diff; /deslop ran; /no-comments ran'), { tool: 'pull_request_create' });
  assert.deepEqual(gitopsOpenPr('Cleanup: reviewed diff; /deslop ran; /no-comments waived: user said skip comments'), { tool: 'pull_request_create' }, 'a waiver with a reason counts');
  for (const brief of [
    'Bound: fix/a\nTask: fix/a',
    'Cleanup: reviewed diff; /deslop ran',
    'Cleanup: /deslop ran; /no-comments ran',
    'Cleanup: reviewed diff; /deslop waived: ; /no-comments ran',
    'Cleanup: reviewed diff; /deslop skipped; /no-comments ran',
  ]) {
    assert.equal(gitopsOpenPr(brief).tool, null, `refuses ${JSON.stringify(brief)}`);
  }
});
