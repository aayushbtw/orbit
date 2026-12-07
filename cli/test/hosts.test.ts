import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { CapabilitiesSnapshot, ProviderInfo } from '../src/catalog.js';
import { hostSuggestions, resolveTargetHosts, type HostContext } from '../src/hosts.js';

let ctx: HostContext;

beforeEach(() => {
  const home = mkdtempSync(join(tmpdir(), 'orbit-hosts-test-'));
  ctx = { home, env: { PATH: '' }, skillsDir: join(home, 'skills') };
});

afterEach(() => rmSync(ctx.home, { recursive: true, force: true }));

const disabled = ['Provider instance is disabled.'];

function snapshot(providers: unknown[]): CapabilitiesSnapshot {
  return { syncedAt: '2026-12-07T00:00:00.000Z', source: 'test', providers: providers as ProviderInfo[] };
}

test('hostSuggestions groups instances by driver, splits disabled ones, and skips unsupported or malformed entries', () => {
  expect(hostSuggestions(undefined)).toEqual([]);
  expect(hostSuggestions(snapshot([
    { providerInstanceId: 'grok' },
    { providerInstanceId: 'codex-work', driverKind: 'codex' },
    { providerInstanceId: 'cursor', driverKind: 'cursor' },
    { providerInstanceId: 42, driverKind: 'codex' },
    null,
    { providerInstanceId: 'codex', driverKind: 'codex', constraints: disabled },
    { providerInstanceId: 'agents' },
    { providerInstanceId: 'antigravity', driverKind: 'antigravity' },
  ]))).toEqual([
    { host: 'antigravity', enabled: ['antigravity'], disabled: [] },
    { host: 'codex', enabled: ['codex-work'], disabled: ['codex'] },
    { host: 'grok', enabled: ['grok'], disabled: [] },
  ]);
});

test('resolveTargetHosts lets a live T3 suggestion replace the disk signal for hosts it covers', () => {
  mkdirSync(join(ctx.home, '.codex'));
  mkdirSync(join(ctx.home, '.agents'));
  const suggestions = hostSuggestions(snapshot([
    { providerInstanceId: 'codex', driverKind: 'codex', constraints: disabled },
    { providerInstanceId: 'grok', driverKind: 'grok' },
  ]));

  expect(resolveTargetHosts(undefined, undefined, ctx)).toEqual(['codex', 'agents']);
  expect(resolveTargetHosts(undefined, undefined, ctx, { suggestions: undefined })).toEqual(['codex', 'agents']);
  expect(resolveTargetHosts(undefined, undefined, ctx, { suggestions })).toEqual(['agents', 'grok']);
  expect(resolveTargetHosts(undefined, ['codex'], ctx, { suggestions })).toEqual(['codex', 'agents', 'grok']);
  expect(resolveTargetHosts(['claude'], undefined, ctx, { suggestions })).toEqual(['claude']);
  expect(resolveTargetHosts(undefined, undefined, ctx, { all: true, suggestions })).toEqual(['antigravity', 'codex', 'agents', 'claude', 'grok']);
});
