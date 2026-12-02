import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const check = (tree) => spawnSync(process.execPath, [join(here, 'refs.mjs'), join(here, 'fixtures', 'refs', tree)], { encoding: 'utf8' });

test('a tree whose references all resolve passes, skipping paths, URLs and non-skill slash tokens', () => {
  const { status, stdout, stderr } = check('clean');
  assert.equal(status, 0, stderr);
  assert.equal(stdout, '10 references checked, 0 broken\n');
});

test('each broken reference kind fails with its file and line', () => {
  const { status, stdout, stderr } = check('broken');
  assert.equal(status, 1, stderr);
  assert.equal(stdout, [
    'FAIL: plugin/agents/helper.md:2 -> ${CLAUDE_SKILL_DIR}/SKILL.md (path)',
    'FAIL: plugin/skills/alpha/SKILL.md:4 -> /nonexistent (command)',
    'FAIL: plugin/skills/alpha/SKILL.md:5 -> missing (agent)',
    'FAIL: plugin/skills/alpha/SKILL.md:6 -> ../missing/SKILL.md (path)',
    'FAIL: plugin/skills/alpha/SKILL.md:7 -> ../../../OUTSIDE.md (path)',
    'FAIL: plugin/skills/alpha/SKILL.md:8 -> /orbit:alpha (orbit: prefix)',
    '5 references checked, 6 broken',
    '',
  ].join('\n'));
});
