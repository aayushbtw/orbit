import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const playbook = readFileSync(join(repo, 'plugin/skills/playbook/SKILL.md'), 'utf8');
const gate = playbook.split('\n').find((line) => line.startsWith('- **Delegate gate**'));

const lookup = 'orbit models resolve code --work-type <name> --json';
const fallback = 'a prose delegate (docs, written explanations) runs on the `judgment` model';

test('#165 the playbook has a Delegate gate bullet', () => {
  assert.ok(gate, 'SKILL.md has a line starting with - **Delegate gate**');
});

test('#165 the Delegate gate lists work types, resolves the unit\'s type and names a skipped lookup', () => {
  for (const f of ['orbit models list --json', lookup, '(no work type: <reason>)', 'behavioral specification, not prose']) {
    assert.ok(gate?.includes(f), `Delegate gate says ${JSON.stringify(f)}`);
  }
});

test('#165 the Delegate gate runs the work type lookup before the role fallback', () => {
  assert.ok(gate?.includes(fallback), `Delegate gate says ${JSON.stringify(fallback)}`);
  assert.ok(gate.includes(lookup), `Delegate gate says ${JSON.stringify(lookup)}`);
  assert.ok(gate.indexOf(lookup) < gate.indexOf(fallback), 'the lookup comes before the role fallback');
});
