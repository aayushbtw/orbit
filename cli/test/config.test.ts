import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { CANONICAL_TASKS } from '../src/config.js';

const rules = readFileSync(new URL('../../plugin/rules.md', import.meta.url), 'utf8');

test("CANONICAL_TASKS puts Shipping's diff review on the role rules.md names", () => {
  const bullet = rules.split('\n').find((line) => line.startsWith('   - `') && line.includes("Shipping's diff review"));
  const role = bullet?.match(/^ {3}- `([a-z-]+)` is/)?.[1];
  expect(role, "rules.md role bullet naming Shipping's diff review").toBeDefined();
  const owners = Object.entries(CANONICAL_TASKS)
    .filter(([, task]) => task.use.includes('diff review'))
    .map(([name]) => name);
  expect(owners).toEqual([role]);
});
