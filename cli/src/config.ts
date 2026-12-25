import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { findCatalogModel, modelEffortOption, type CapabilitiesSnapshot, type ProviderModel } from './catalog.js';
import type { HostId } from './hosts.js';
import { orbitPaths, projectRoot, readOptional, withLock, writeFileAtomic } from './paths.js';

export type OnAllFailedPolicy = 'ask' | 'inherit' | 'hold';

export interface SharedAfterEscalation {
  after: number;
  target?: string;
  effort?: string;
  options?: Record<string, string | boolean>;
}

export interface ModelEscalation {
  after: number;
  target?: string;
  options?: Record<string, string | boolean>;
}

export interface EffortEscalation {
  after: number;
  effort: string;
}

export interface CellEscalation {
  model?: ModelEscalation;
  effort?: EffortEscalation;
}

export interface TaskAssignment {
  target?: string;
  effort?: string;
  options?: Record<string, string | boolean>;
  fallbacks?: string[];
  escalate?: CellEscalation;
  onAllFailed?: OnAllFailedPolicy;
  use?: string;
}

export interface ArenaPanelConfig {
  runners?: string[];
  judge?: string;
}

export interface ProfilePanels {
  'other-family'?: string[];
  interrogate?: string[];
  arena?: ArenaPanelConfig;
}

export interface WorkTypeConfig extends TaskAssignment {
  name: string;
}

export interface ProfileConfig {
  tasks: Record<string, TaskAssignment>;
  panels: ProfilePanels;
  workTypes: WorkTypeConfig[];
}

export interface OrbitConfig {
  version: 1;
  hosts?: HostId[];
  activeProfile: string;
  profiles: Record<string, ProfileConfig>;
}

// Role names and defaults mirror plugin/rules.md Workflow Defaults, Models, which the lead reads.
export const CANONICAL_TASKS: Record<string, { use: string; default: string }> = {
  advisor: { use: 'Fork advisor and second opinions (advisor agent)', default: 'inherit' },
  judgment: { use: 'Hardest changes, prose delegates, explainers, Shipping\'s diff review, and first panel seats', default: 'inherit' },
  code: { use: 'Code delegates, swarm workers, and second panel seats', default: 'inherit' },
  verifier: { use: 'Pre-land independent verification (verifier agent)', default: 'inherit' },
  gitops: { use: 'Commits and PR work (gitops agent)', default: 'inherit' },
};

export function takesModelList(task: string): boolean {
  return task === 'judgment';
}

export const ROLE_ALIASES: Record<string, string> = {
  plan: 'advisor',
  hard: 'judgment',
  verify: 'verifier',
  fast: 'gitops',
};

export const PANEL_NAMES = ['other-family', 'interrogate', 'arena'] as const;

const ROLE_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TARGET_PATTERN = /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.:@+/-]+$/;
const LEGACY_ALIASES = ['inherit', 'opus', 'sonnet', 'haiku', 'fable'];
const STANDARD_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const EFFORT_TOKEN = /^[a-z][a-z0-9_-]*$/;
const JUDGE_ENTRY = /^judge\s*=\s*(.*)$/;

/** Split one rule into its Model part and its Effort part, each at the rule's `after`. */
export function splitEscalation(rule: SharedAfterEscalation): CellEscalation | undefined {
  const { after, target, effort, options } = rule;
  const model = target || options ? { after, ...(target ? { target } : {}), ...(options ? { options } : {}) } : undefined;
  if (!model && !effort) return undefined;
  return { ...(model ? { model } : {}), ...(effort ? { effort: { after, effort } } : {}) };
}

function splitList(value: string): string[] {
  return value.split(',').map((entry) => entry.trim()).filter(Boolean);
}

/** Split a panel seat entry `<provider>/<model>@<effort>` into its target and effort. */
export function parseSeatEntry(entry: string): { target: string; effort?: string } {
  const value = entry.trim();
  const slash = value.indexOf('/');
  const at = value.lastIndexOf('@');
  if (slash > 0 && at > slash && EFFORT_TOKEN.test(value.slice(at + 1))) {
    return { target: value.slice(0, at), effort: value.slice(at + 1) };
  }
  return { target: value };
}

function validateSeatEntry(entry: string): boolean {
  const { target, effort } = parseSeatEntry(entry);
  if (effort) return TARGET_PATTERN.test(target);
  return target === 'other-family'
    || Object.hasOwn(CANONICAL_TASKS, normalizeTaskName(target))
    || LEGACY_ALIASES.includes(target)
    || TARGET_PATTERN.test(target);
}

export function parseModelEntry(task: string, entry: string): { target: string; effort?: string } {
  const entriesNameEffort = takesModelList(task) || task === 'interrogate' || task === 'arena';
  return entriesNameEffort ? parseSeatEntry(entry) : { target: entry };
}

export function modelEntries(task: string, target: string): string[] {
  return takesModelList(task) && target.includes(',') && parseRetryCell(target).after === undefined
    ? splitList(target)
    : [target];
}

/** Strip optional backticks and map legacy role aliases to canonical task names. */
export function normalizeTaskName(raw: string): string {
  const unwrapped = raw.trim().replace(/^`([^`]+)`$/, '$1').trim();
  return ROLE_ALIASES[unwrapped] ?? unwrapped;
}

function emptyProfile(): ProfileConfig {
  return { tasks: {}, panels: {}, workTypes: [] };
}

/** Return an empty version-1 OrbitConfig. */
export function defaultConfig(): OrbitConfig {
  return { version: 1, activeProfile: 'default', profiles: { default: emptyProfile() } };
}

function unwrapBackticks(value: string): string {
  return value.trim().replace(/^`([^`]+)`$/, '$1').trim();
}

function tableCells(line: string): string[] {
  const trimmed = line.trim();
  if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) return [];
  return trimmed.slice(1, -1).split(/(?<!\\)\|/).map((cell) => cell.trim());
}

interface ParsedMarkdownRow {
  task: string;
  use: string;
  model: string;
  effort: string;
}

function parseRetryCell(value: string): { base: string; escalated?: string; after?: number } {
  const match = value.match(/^(.+?),\s*(.+?)\s+after\s+([1-9][0-9]*)\s+failed\s+tries$/);
  if (!match) return { base: value.trim() };
  return {
    base: match[1].trim(),
    escalated: match[2].trim(),
    after: Number(match[3]),
  };
}

/** Parse a Markdown Models table, stripping optional backticks on task/model/effort cells. */
export function parseMarkdownModelsTable(text: string, opts: { insideWorkflow?: boolean } = {}): ParsedMarkdownRow[] {
  let lines = text.split(/\r?\n/);
  if (opts.insideWorkflow) {
    const workflow = lines.findIndex((line) => /^## Workflow\s*$/.test(line));
    if (workflow < 0) return [];
    const section = lines.slice(workflow + 1);
    const sectionEnd = section.findIndex((line) => /^#{1,2}\s/.test(line));
    const block = sectionEnd < 0 ? section : section.slice(0, sectionEnd);
    const models = block.findIndex((line) => /^### Models\s*$/.test(line));
    if (models < 0) return [];
    const modelBlock = block.slice(models + 1);
    const modelEnd = modelBlock.findIndex((line) => /^###\s/.test(line));
    lines = modelEnd < 0 ? modelBlock : modelBlock.slice(0, modelEnd);
  }

  const start = lines.findIndex((line, index) => {
    const labels = tableCells(line);
    const divider = tableCells(lines[index + 1] ?? '');
    return labels.join('|') === 'Task|Use for|Model|Effort'
      && divider.length === 4 && divider.every((cell) => /^:?-{3,}:?$/.test(cell));
  });
  if (start < 0) return [];

  const rows: ParsedMarkdownRow[] = [];
  const seen = new Set<string>();
  for (let i = start + 2; i < lines.length; i++) {
    const parts = tableCells(lines[i]);
    if (parts.length !== 4) break;
    const rawTask = unwrapBackticks(parts[0]);
    if (!ROLE_PATTERN.test(rawTask)) break;
    const task = normalizeTaskName(rawTask);
    if (seen.has(task)) throw new Error(`Duplicate Models row: ${rawTask}`);
    seen.add(task);
    rows.push({
      task,
      use: parts[1].trim(),
      model: unwrapBackticks(parts[2]),
      effort: unwrapBackticks(parts[3]),
    });
  }
  return rows;
}

function rowsToProfile(rows: ParsedMarkdownRow[]): ProfileConfig {
  const profile = emptyProfile();
  for (const row of rows) {
    if (row.task === 'interrogate') {
      const entries = splitList(row.model);
      const bad = entries.find((entry) => !validateSeatEntry(entry));
      if (bad) throw new Error(`Invalid interrogate seat "${bad}" in the Models table.`);
      if (entries.length) profile.panels.interrogate = entries.map(normalizeTaskName);
      continue;
    }
    if (row.task === 'arena') {
      const entries = splitList(row.model);
      const judgeEntry = entries.find((entry) => JUDGE_ENTRY.test(entry));
      const judge = judgeEntry?.replace(JUDGE_ENTRY, '$1').trim();
      const runners = entries.filter((entry) => entry !== judgeEntry);
      if (judge !== undefined && !validateSeatEntry(judge)) throw new Error(`Invalid arena judge "${judge}" in the Models table.`);
      const bad = runners.find((entry) => !validateSeatEntry(entry));
      if (bad) throw new Error(`Invalid arena seat "${bad}" in the Models table.`);
      if (runners.length || judge) {
        profile.panels.arena = {
          ...(runners.length ? { runners: runners.map(normalizeTaskName) } : {}),
          ...(judge ? { judge: normalizeTaskName(judge) } : {}),
        };
      }
      continue;
    }
    if (row.task === 'other-family') {
      if (row.model) {
        profile.panels['other-family'] = splitList(row.model);
      }
      if (row.effort) {
        profile.tasks['other-family'] = { effort: row.effort };
      }
      continue;
    }

    const parsedModel = parseRetryCell(row.model);
    const parsedEffort = parseRetryCell(row.effort);
    if (takesModelList(row.task) && [parsedModel.base, parsedModel.escalated].some((value) => value?.includes(','))) {
      const err = validateTarget(row.task, row.model);
      if (err) throw new Error(`Invalid ${row.task} model list "${row.model}" in the Models table. ${err}`);
    }
    const assignment: TaskAssignment = {
      target: parsedModel.base,
      ...(parsedEffort.base ? { effort: parsedEffort.base } : {}),
      use: row.use,
    };
    if (parsedModel.after !== undefined || parsedEffort.after !== undefined) {
      assignment.escalate = {
        ...(parsedModel.after !== undefined ? { model: { after: parsedModel.after, target: parsedModel.escalated } } : {}),
        ...(parsedEffort.after !== undefined && parsedEffort.escalated ? { effort: { after: parsedEffort.after, effort: parsedEffort.escalated } } : {}),
      };
    }

    if (Object.hasOwn(CANONICAL_TASKS, row.task)) {
      profile.tasks[row.task] = assignment;
    } else {
      profile.workTypes.push({ ...assignment, name: row.task });
    }
  }
  return profile;
}

/** Read an `escalate` saved in the older one-rule form as the per-cell form. */
function upgradeEscalation<T extends TaskAssignment>(assignment: T): T {
  const raw = assignment.escalate as CellEscalation | SharedAfterEscalation | undefined;
  if (!raw || !('after' in raw) || typeof raw.after !== 'number') return assignment;
  const { escalate: _old, ...rest } = assignment;
  const escalate = splitEscalation(raw);
  return (escalate ? { ...rest, escalate } : rest) as T;
}

function cloneProfile(profile?: Partial<ProfileConfig>): ProfileConfig {
  const tasks: Record<string, TaskAssignment> = {};
  const workTypes = structuredClone(profile?.workTypes ?? []).map(upgradeEscalation);
  for (const [rawName, raw] of Object.entries(structuredClone(profile?.tasks ?? {}))) {
    const assignment = upgradeEscalation(raw);
    const name = normalizeTaskName(rawName);
    if (Object.hasOwn(CANONICAL_TASKS, name) || name === 'other-family') {
      tasks[name] = assignment;
    } else if (!workTypes.some((w) => w.name === name)) {
      workTypes.push({ ...assignment, name });
    }
  }
  return { tasks, panels: structuredClone(profile?.panels ?? {}), workTypes };
}

function assertProfileShape(raw: unknown, sourcePath: string): Partial<ProfileConfig> {
  const isObject = (value: unknown) => value !== null && typeof value === 'object' && !Array.isArray(value);
  if (!isObject(raw)) throw new Error(`Invalid Orbit project config at ${sourcePath}: root must be a JSON object.`);
  const obj = raw as Record<string, unknown>;
  if (obj.tasks !== undefined && !isObject(obj.tasks)) throw new Error(`Invalid Orbit project config at ${sourcePath}: tasks must be an object.`);
  if (obj.panels !== undefined && !isObject(obj.panels)) throw new Error(`Invalid Orbit project config at ${sourcePath}: panels must be an object.`);
  if (obj.workTypes !== undefined && !Array.isArray(obj.workTypes)) throw new Error(`Invalid Orbit project config at ${sourcePath}: workTypes must be an array.`);
  return obj as Partial<ProfileConfig>;
}

function normalizeLoadedConfig(raw: unknown, sourcePath: string): OrbitConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`Invalid Orbit config at ${sourcePath}: root must be a JSON object.`);
  }
  const obj = raw as Record<string, unknown>;
  if (obj.version !== undefined && obj.version !== 1) {
    throw new Error(`Unsupported Orbit config version at ${sourcePath}: ${String(obj.version)}.`);
  }
  const activeProfile = typeof obj.activeProfile === 'string' && obj.activeProfile.trim() ? obj.activeProfile : 'default';
  const rawProfiles = (obj.profiles && typeof obj.profiles === 'object' ? obj.profiles : {}) as Record<string, Partial<ProfileConfig>>;
  const profiles: Record<string, ProfileConfig> = {};
  for (const [name, p] of Object.entries(rawProfiles)) {
    profiles[name] = cloneProfile(p);
  }
  if (!profiles[activeProfile]) profiles[activeProfile] = emptyProfile();
  return {
    version: 1,
    ...(Array.isArray(obj.hosts) ? { hosts: obj.hosts as HostId[] } : {}),
    activeProfile,
    profiles,
  };
}

export interface LoadedConfig {
  config: OrbitConfig;
  source?: string;
  migratedFrom?: string;
  legacyConfigError?: string;
}

/** Load user config from ~/.config/orbit/config.json, migrating legacy models.md when absent. A malformed legacy file loads as defaults with legacyConfigError set. */
export function loadConfig(home: string): LoadedConfig {
  const paths = orbitPaths(home);
  const jsonRaw = readOptional(paths.configPath);
  if (jsonRaw !== undefined) {
    return {
      config: normalizeLoadedConfig(JSON.parse(jsonRaw), paths.configPath),
      source: paths.configPath,
    };
  }

  for (const legacyPath of [paths.legacyModelsPath, paths.legacyClaudeModelsPath]) {
    const legacyText = readOptional(legacyPath);
    if (legacyText === undefined) continue;
    const config = defaultConfig();
    try {
      config.profiles.default = rowsToProfile(parseMarkdownModelsTable(legacyText));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { config, legacyConfigError: `${legacyPath}: ${message}` };
    }
    return { config, source: legacyPath, migratedFrom: legacyPath };
  }

  return { config: defaultConfig() };
}

/** Atomically write ~/.config/orbit/config.json under a directory lock. */
export function saveConfig(home: string, config: OrbitConfig): void {
  const paths = orbitPaths(home);
  mkdirSync(paths.orbitDir, { recursive: true });
  withLock(`${paths.configPath}.lock`, 'config', () => {
    writeFileAtomic(paths.configPath, `${JSON.stringify(config, null, 2)}\n`, 0o600);
  });
}

export interface ProjectOverrides {
  root: string;
  agentsProfile?: ProfileConfig;
  agentsPath?: string;
  orbitProfile?: ProfileConfig;
  orbitPath?: string;
  projectConfigError?: string;
}

/** Read project overrides from AGENTS.md (### Models) and .orbit/config.json, reporting malformed files in projectConfigError. */
export function loadProjectOverrides(dir?: string): ProjectOverrides {
  const root = projectRoot(dir);
  const errors: string[] = [];
  const agentsPath = join(root, 'AGENTS.md');
  const agentsText = readOptional(agentsPath);
  let agentsProfile: ProfileConfig | undefined;
  if (agentsText !== undefined) {
    try {
      agentsProfile = rowsToProfile(parseMarkdownModelsTable(agentsText, { insideWorkflow: true }));
    } catch (error) {
      errors.push(`${agentsPath}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const orbitPath = join(root, '.orbit', 'config.json');
  const orbitRaw = readOptional(orbitPath);
  let orbitProfile: ProfileConfig | undefined;
  if (orbitRaw !== undefined) {
    try {
      orbitProfile = cloneProfile(assertProfileShape(JSON.parse(orbitRaw), orbitPath));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(message.includes(orbitPath) ? message : `${orbitPath}: ${message}`);
    }
  }

  return {
    root,
    agentsProfile,
    agentsPath: agentsText !== undefined ? agentsPath : undefined,
    orbitProfile,
    orbitPath: orbitRaw !== undefined ? orbitPath : undefined,
    ...(errors.length ? { projectConfigError: errors.join('; ') } : {}),
  };
}

function loadEditableProject(dir: string): ProjectOverrides {
  const project = loadProjectOverrides(dir);
  if (project.orbitPath && !project.orbitProfile) {
    throw new Error(`Fix or reset ${project.orbitPath} before editing it: ${project.projectConfigError}`);
  }
  return project;
}

/** Update <projectRoot>/.orbit/config.json atomically. */
export function saveProjectOverrides(dir: string, profile: ProfileConfig): string {
  const root = projectRoot(dir);
  const orbitPath = join(root, '.orbit', 'config.json');
  writeFileAtomic(orbitPath, `${JSON.stringify(profile, null, 2)}\n`, 0o644);
  return orbitPath;
}

function isSingleModel(value: string): boolean {
  return LEGACY_ALIASES.includes(value) || TARGET_PATTERN.test(value);
}

/** Validate a target expression for a task, panel, or work type. */
export function validateTarget(rawTask: string, rawValue: string): string | undefined {
  const task = normalizeTaskName(rawTask);
  const value = rawValue.trim();
  if (!ROLE_PATTERN.test(task)) return 'Use a kebab-case task or work-type name.';
  if (value === '') return undefined;

  if (task === 'other-family') {
    const entries = value.split(',').map((entry) => entry.trim());
    const providers = entries.filter((entry) => entry !== 'inherit').map((entry) => entry.split('/')[0]);
    const valid = entries.every((entry, index) => entry === 'inherit'
      ? index === entries.length - 1
      : TARGET_PATTERN.test(entry) || /^[a-zA-Z0-9_.-]+$/.test(entry));
    if (valid && new Set(providers).size === providers.length) return undefined;
    return 'Use unique provider or provider/model entries, with optional inherit at the end.';
  }

  if (task === 'interrogate' || task === 'arena') {
    const entries = splitList(value);
    if (entries.length > 0 && entries.every(validateSeatEntry)) return undefined;
    return `Use comma-separated ${task} seats: role names (${Object.keys(CANONICAL_TASKS).join(', ')}), other-family, or <provider>/<model>[@effort].`;
  }

  if (task === 'verifier' && ['other-family', 'other-family, inherit'].includes(value)) return undefined;
  if (isSingleModel(value)) return undefined;

  const retry = parseRetryCell(value);
  if (retry.after !== undefined && isSingleModel(retry.base) && retry.escalated && isSingleModel(retry.escalated)) {
    return undefined;
  }
  if (takesModelList(task)) {
    const targets = value.split(',').map((entry) => parseSeatEntry(entry).target);
    if (!targets.every(isSingleModel)) {
      return `Use one or more comma-separated models for ${task}, each inherit, a supported model value, or <provider>/<model>[@effort]. A list takes no "after <n> failed tries".`;
    }
    const repeated = targets.find((target, index) => targets.indexOf(target) !== index);
    return repeated && `List each ${task} model once. ${repeated} is repeated.`;
  }
  return 'Use provider/model, inherit, or a supported model value.';
}

/**
 * Validate an effort value. A catalog model's effort option is authoritative. A provider target the
 * catalog does not list may name any provider-native token, which resolve then marks unverified.
 */
export function validateEffort(effort: string, model?: ProviderModel, providerTarget = false): string | undefined {
  if (!effort) return undefined;
  const option = modelEffortOption(model);
  if (option?.values?.length) {
    return option.values.map(String).includes(effort)
      ? undefined
      : `Choose effort from ${option.values.join(', ')} for ${model!.id}.`;
  }
  if (STANDARD_EFFORTS.includes(effort)) return undefined;
  if (providerTarget && !model && EFFORT_TOKEN.test(effort)) return undefined;
  return `Choose effort from ${STANDARD_EFFORTS.join(', ')}, or a value the target model's effort option lists.`;
}

export interface EffectiveAssignmentRow {
  task: string;
  kind: 'task' | 'panel' | 'work-type';
  use: string;
  target: string;
  targetSource: string;
  effort: string;
  effortSource: string;
  options: Record<string, string | boolean>;
  fallbacks: string[];
  escalate?: CellEscalation;
  onAllFailed?: OnAllFailedPolicy;
  userTarget: string;
  userEffort: string;
  entries?: string[];
  judge?: string;
}

interface AssignmentHit {
  assignment: TaskAssignment;
  source: string;
}

/** The onAllFailed a verifier Model sets in a layer that names none (rules.md Models, verifier bullet). */
function verifierPolicy(target?: string): OnAllFailedPolicy | undefined {
  if (target === 'other-family') return 'ask';
  if (target === 'other-family, inherit') return 'inherit';
  return undefined;
}

/** Take each cell from the first layer where it is non-blank; an escalation is part of its cell, and onAllFailed travels with the Model cell. */
function mergeCells(hits: AssignmentHit[], defaults: { target: string; use: string; policy?: typeof verifierPolicy }) {
  const find = (has: (assignment: TaskAssignment) => unknown) => hits.find((hit) => has(hit.assignment))?.assignment;
  const targetHit = hits.find(({ assignment: a }) => a.target || a.escalate?.model);
  const effortHit = hits.find(({ assignment: a }) => a.effort || a.escalate?.effort);
  const model = targetHit?.assignment.escalate?.model;
  const effort = effortHit?.assignment.escalate?.effort;
  const onAllFailed = targetHit && (targetHit.assignment.onAllFailed ?? defaults.policy?.(targetHit.assignment.target));
  return {
    use: find((a) => a.use)?.use || defaults.use,
    target: targetHit?.assignment.target || defaults.target,
    targetSource: targetHit?.source ?? 'default',
    effort: effortHit?.assignment.effort || '',
    effortSource: effortHit?.source ?? 'default',
    options: find((a) => a.options && Object.keys(a.options).length > 0)?.options ?? {},
    fallbacks: find((a) => a.fallbacks?.length)?.fallbacks ?? [],
    ...(model || effort ? { escalate: { ...(model ? { model } : {}), ...(effort ? { effort } : {}) } } : {}),
    ...(onAllFailed ? { onAllFailed } : {}),
  };
}

function withoutSingleModelSettings({ options: _options, fallbacks: _fallbacks, escalate: _escalate, ...assignment }: TaskAssignment): TaskAssignment {
  return assignment;
}

function mergeRoleCells(task: string, hits: AssignmentHit[], defaults: Parameters<typeof mergeCells>[1]) {
  const cells = mergeCells(hits, defaults);
  const entries = modelEntries(task, cells.target);
  if (entries.length < 2) return cells;
  const listHits = hits.map(({ assignment, source }) => ({ assignment: withoutSingleModelSettings(assignment), source }));
  return { ...mergeCells(listHits, defaults), entries };
}

/** Merge user profile + project AGENTS.md + project .orbit/config.json into effective assignments. */
export function getEffectiveAssignments(home: string, projectDir?: string): {
  configPath: string;
  source?: string;
  migratedFrom?: string;
  legacyConfigError?: string;
  activeProfile: string;
  hosts: HostId[];
  rows: EffectiveAssignmentRow[];
  config: OrbitConfig;
  project: ProjectOverrides;
} {
  const paths = orbitPaths(home);
  const loaded = loadConfig(home);
  const profile = loaded.config.profiles[loaded.config.activeProfile];
  const project = loadProjectOverrides(projectDir);
  const rows: EffectiveAssignmentRow[] = [];

  const layers = [
    { data: project.orbitProfile, source: project.orbitPath ?? 'project' },
    { data: project.agentsProfile, source: project.agentsPath ?? 'AGENTS.md' },
    { data: profile, source: loaded.source ?? 'default' },
  ];

  const hitsFor = (pick: (data: ProfileConfig) => TaskAssignment | undefined): AssignmentHit[] => layers.flatMap((layer) => {
    const assignment = layer.data && pick(layer.data);
    return assignment ? [{ assignment, source: layer.source }] : [];
  });

  for (const [task, meta] of Object.entries(CANONICAL_TASKS)) {
    const userTask = profile.tasks[task];
    rows.push({
      task,
      kind: 'task',
      ...mergeRoleCells(task, hitsFor((data) => data.tasks[task]), { target: meta.default, use: meta.use, ...(task === 'verifier' ? { policy: verifierPolicy } : {}) }),
      userTarget: userTask?.target ?? '',
      userEffort: userTask?.effort ?? '',
    });
  }

  const firstPanel = <T>(pick: (panels: ProfilePanels) => T | undefined, has: (value: T) => boolean) => {
    for (const layer of layers) {
      const value = layer.data && pick(layer.data.panels);
      if (value !== undefined && has(value)) return { value, source: layer.source };
    }
    return undefined;
  };

  // other-family panel
  const otherFamilyHit = firstPanel((panels) => panels['other-family'], (entries) => entries.length > 0);
  const otherFamilyEffort = layers
    .map((layer) => ({ effort: layer.data?.tasks['other-family']?.effort, source: layer.source }))
    .find((hit) => Boolean(hit.effort));
  rows.push({
    task: 'other-family',
    kind: 'panel',
    use: 'Panel seat on another family under T3 Code',
    target: otherFamilyHit?.value.join(', ') || 'inherit',
    targetSource: otherFamilyHit?.source ?? 'default',
    effort: otherFamilyEffort?.effort || '',
    effortSource: otherFamilyEffort ? otherFamilyEffort.source : 'default',
    options: {},
    fallbacks: [],
    userTarget: profile.panels['other-family']?.join(', ') ?? '',
    userEffort: profile.tasks['other-family']?.effort ?? '',
    entries: otherFamilyHit?.value ?? [],
  });

  // interrogate panel
  const interrogateHit = firstPanel((panels) => panels.interrogate, (entries) => entries.length > 0);
  const interrogateEntries = interrogateHit?.value ?? ['judgment', 'other-family'];
  rows.push({
    task: 'interrogate',
    kind: 'panel',
    use: 'Adversarial review seats',
    target: interrogateEntries.join(', '),
    targetSource: interrogateHit?.source ?? 'default',
    effort: '',
    effortSource: 'default',
    options: {},
    fallbacks: [],
    userTarget: profile.panels.interrogate?.join(', ') ?? '',
    userEffort: '',
    entries: interrogateEntries,
  });

  // arena panel
  const arenaHit = firstPanel((panels) => panels.arena, (arena) => Boolean(arena.runners?.length || arena.judge));
  const arenaRunners = arenaHit?.value.runners?.length ? arenaHit.value.runners : ['judgment', 'code'];
  const arenaJudge = arenaHit?.value.judge || 'other-family';
  rows.push({
    task: 'arena',
    kind: 'panel',
    use: 'Parallel bakeoff runners and judge',
    target: `runners=[${arenaRunners.join(', ')}] judge=${arenaJudge}`,
    targetSource: arenaHit?.source ?? 'default',
    effort: '',
    effortSource: 'default',
    options: {},
    fallbacks: [],
    userTarget: profile.panels.arena?.runners?.join(', ') ?? '',
    userEffort: '',
    entries: arenaRunners,
    judge: arenaJudge,
  });

  // Work types: project first, then user-wide
  const workTypeNames = new Set(layers.flatMap((layer) => (layer.data?.workTypes ?? []).map((w) => w.name)));
  for (const name of workTypeNames) {
    const userWt = profile.workTypes.find((w) => w.name === name);
    rows.push({
      task: name,
      kind: 'work-type',
      ...mergeCells(hitsFor((data) => data.workTypes.find((w) => w.name === name)), { target: 'inherit', use: name }),
      userTarget: userWt?.target ?? '',
      userEffort: userWt?.effort ?? '',
    });
  }

  return {
    configPath: paths.configPath,
    source: loaded.source,
    migratedFrom: loaded.migratedFrom,
    ...(loaded.legacyConfigError ? { legacyConfigError: loaded.legacyConfigError } : {}),
    activeProfile: loaded.config.activeProfile,
    hosts: loaded.config.hosts ?? [],
    rows,
    config: loaded.config,
    project,
  };
}

/** List the target and effort of a task that a project file sets, so a user-profile write does not take effect here. */
export function projectShadows(
  state: ReturnType<typeof getEffectiveAssignments>,
  rawTask: string,
): Array<{ field: 'target' | 'effort'; source: string; value: string }> {
  const row = state.rows.find((entry) => entry.task === normalizeTaskName(rawTask));
  if (!row) return [];
  const projectFiles = [state.project.orbitPath, state.project.agentsPath].filter((path) => path !== undefined);
  const shadows: Array<{ field: 'target' | 'effort'; source: string; value: string }> = [];
  if (projectFiles.includes(row.targetSource)) shadows.push({ field: 'target', source: row.targetSource, value: row.target });
  if (projectFiles.includes(row.effortSource)) shadows.push({ field: 'effort', source: row.effortSource, value: row.effort });
  return shadows;
}

export interface TaskUpdateInput {
  target?: string;
  effort?: string;
  options?: Record<string, string | boolean>;
  fallbacks?: string[];
  escalate?: SharedAfterEscalation;
  onAllFailed?: OnAllFailedPolicy;
  use?: string;
  judge?: string;
}

/** Update or add a task, panel, or work-type assignment in user config or project .orbit/config.json. */
export function setTaskAssignment(
  home: string,
  rawTask: string,
  update: TaskUpdateInput,
  options: { projectDir?: string; catalog?: CapabilitiesSnapshot } = {},
) {
  const task = normalizeTaskName(rawTask);
  if (update.target !== undefined) {
    const err = validateTarget(task, update.target);
    if (err) throw new Error(err);
  }
  if (update.judge !== undefined) {
    if (task !== 'arena') throw new Error('--judge applies only to the arena panel.');
    if (!validateSeatEntry(update.judge)) {
      throw new Error(`Invalid arena judge "${update.judge}". Use a role name (${Object.keys(CANONICAL_TASKS).join(', ')}), other-family, or <provider>/<model>[@effort].`);
    }
  }
  const isSeatPanel = task === 'interrogate' || task === 'arena';
  if (update.effort && isSeatPanel) {
    throw new Error(`--effort does not apply to the ${task} panel. Put the effort on a seat instead, as <provider>/<model>@<effort>.`);
  }
  for (const entry of isSeatPanel ? [] : modelEntries(task, update.target ?? '')) {
    const { target, effort = update.effort } = parseModelEntry(task, entry);
    if (!effort) continue;
    const slash = target.indexOf('/');
    const model = slash < 0 ? undefined : findCatalogModel(options.catalog, target.slice(0, slash), target.slice(slash + 1))?.model;
    const err = validateEffort(effort, model, slash >= 0);
    if (err) throw new Error(err);
  }
  if (update.use !== undefined && (!update.use.trim() || /[|\r\n\\]/.test(update.use))) {
    throw new Error('Use-for must be a nonempty, single-line description.');
  }

  const escalateUpdate = update.escalate ? splitEscalation(update.escalate) : undefined;
  const applyToProfile = (profile: ProfileConfig) => {
    if (task === 'other-family') {
      if (update.target !== undefined) {
        const list = update.target.split(',').map((s) => s.trim()).filter(Boolean);
        if (list.length === 0) delete profile.panels['other-family'];
        else profile.panels['other-family'] = list;
      }
      if (update.effort !== undefined) {
        if (!update.effort) delete profile.tasks['other-family'];
        else profile.tasks['other-family'] = { target: profile.panels['other-family']?.join(', ') ?? 'inherit', effort: update.effort };
      }
      return;
    }

    if (task === 'interrogate') {
      const list = (update.target ?? '').split(',').map((s) => normalizeTaskName(s)).filter(Boolean);
      if (list.length === 0) delete profile.panels.interrogate;
      else profile.panels.interrogate = list;
      return;
    }

    if (task === 'arena') {
      const prev = profile.panels.arena ?? {};
      const runners = update.target !== undefined
        ? update.target.split(',').map((s) => normalizeTaskName(s)).filter(Boolean)
        : prev.runners;
      const judge = update.judge !== undefined ? normalizeTaskName(update.judge) : prev.judge;
      if ((!runners || runners.length === 0) && !judge) delete profile.panels.arena;
      else profile.panels.arena = { ...(runners?.length ? { runners } : {}), ...(judge ? { judge } : {}) };
      return;
    }

    if (Object.hasOwn(CANONICAL_TASKS, task)) {
      const prev = profile.tasks[task] ?? { target: '' };
      const entries = modelEntries(task, update.target ?? prev.target ?? '');
      const isList = entries.length > 1;
      if (isList && (update.options || update.fallbacks?.length || escalateUpdate)) {
        throw new Error(`A ${task} model list takes no --option, --fallback or --escalate, because every listed model runs. Set one model to use them.`);
      }
      const effort = update.effort !== undefined ? (update.effort || undefined) : prev.effort;
      const next: TaskAssignment = {
        target: isList ? entries.join(', ') : update.target ?? prev.target,
        ...(effort ? { effort } : {}),
        ...(isList ? {} : {
          ...(update.options ? { options: update.options } : prev.options ? { options: prev.options } : {}),
          ...(update.fallbacks ? (update.fallbacks.length ? { fallbacks: update.fallbacks } : {}) : prev.fallbacks ? { fallbacks: prev.fallbacks } : {}),
          ...(escalateUpdate ? { escalate: escalateUpdate } : prev.escalate ? { escalate: prev.escalate } : {}),
        }),
        ...(update.onAllFailed ? { onAllFailed: update.onAllFailed } : prev.onAllFailed ? { onAllFailed: prev.onAllFailed } : {}),
        ...(update.use !== undefined ? { use: update.use } : prev.use ? { use: prev.use } : {}),
      };
      if (task === 'verifier' && update.target === 'other-family, inherit' && !update.onAllFailed) {
        next.onAllFailed = 'inherit';
      } else if (task === 'verifier' && update.target === 'other-family' && !update.onAllFailed) {
        next.onAllFailed = 'ask';
      }
      if (!next.target && !next.effort && !next.options && !next.fallbacks?.length && !next.escalate && !next.onAllFailed) {
        delete profile.tasks[task];
      } else {
        profile.tasks[task] = next;
      }
      return;
    }

    const idx = profile.workTypes.findIndex((w) => w.name === task);
    const prev = idx >= 0 ? profile.workTypes[idx] : undefined;
    const next: WorkTypeConfig = {
      name: task,
      use: update.use ?? prev?.use ?? task,
      target: update.target !== undefined ? update.target : (prev?.target ?? 'inherit'),
      ...(update.effort !== undefined ? (update.effort ? { effort: update.effort } : {}) : prev?.effort ? { effort: prev.effort } : {}),
      ...(update.options ? { options: update.options } : prev?.options ? { options: prev.options } : {}),
      ...(update.fallbacks ? (update.fallbacks.length ? { fallbacks: update.fallbacks } : {}) : prev?.fallbacks ? { fallbacks: prev.fallbacks } : {}),
      ...(escalateUpdate ? { escalate: escalateUpdate } : prev?.escalate ? { escalate: prev.escalate } : {}),
    };
    if (idx >= 0) profile.workTypes[idx] = next;
    else profile.workTypes.push(next);
  };

  if (options.projectDir) {
    const project = loadEditableProject(options.projectDir);
    const profile = cloneProfile(project.orbitProfile);
    applyToProfile(profile);
    saveProjectOverrides(project.root, profile);
    return getEffectiveAssignments(home, project.root);
  }

  const { config } = loadConfig(home);
  const profile = config.profiles[config.activeProfile] ?? emptyProfile();
  config.profiles[config.activeProfile] = profile;
  applyToProfile(profile);
  saveConfig(home, config);
  return getEffectiveAssignments(home, options.projectDir);
}

/** Clear a task, panel, or work-type override. */
export function unsetTaskAssignment(home: string, rawTask: string, options: { projectDir?: string } = {}) {
  const task = normalizeTaskName(rawTask);
  const clearFrom = (profile: ProfileConfig) => {
    if (task === 'other-family') {
      delete profile.panels['other-family'];
      delete profile.tasks['other-family'];
    } else if (task === 'interrogate') {
      delete profile.panels.interrogate;
    } else if (task === 'arena') {
      delete profile.panels.arena;
    } else if (Object.hasOwn(CANONICAL_TASKS, task)) {
      delete profile.tasks[task];
    } else {
      profile.workTypes = profile.workTypes.filter((w) => w.name !== task);
    }
  };

  if (options.projectDir) {
    const project = loadEditableProject(options.projectDir);
    const profile = cloneProfile(project.orbitProfile);
    clearFrom(profile);
    saveProjectOverrides(project.root, profile);
    return getEffectiveAssignments(home, project.root);
  }

  const { config } = loadConfig(home);
  const profile = config.profiles[config.activeProfile] ?? emptyProfile();
  config.profiles[config.activeProfile] = profile;
  clearFrom(profile);
  saveConfig(home, config);
  return getEffectiveAssignments(home, options.projectDir);
}

/** Reset the active profile or project overrides back to empty defaults. */
export function resetAssignments(home: string, options: { projectDir?: string } = {}) {
  if (options.projectDir) {
    const project = loadProjectOverrides(options.projectDir);
    saveProjectOverrides(project.root, emptyProfile());
    return getEffectiveAssignments(home, project.root);
  }
  const { config } = loadConfig(home);
  config.profiles[config.activeProfile] = emptyProfile();
  saveConfig(home, config);
  return getEffectiveAssignments(home, options.projectDir);
}

/** Load config for a write that keeps the profiles; refuses while a malformed legacy file would be dropped. */
export function loadConfigForHostWrite(home: string): LoadedConfig {
  const loaded = loadConfig(home);
  if (loaded.legacyConfigError) {
    throw new Error(`Refusing to write ${orbitPaths(home).configPath}, because it would drop the Models rows of a legacy file that does not parse: ${loaded.legacyConfigError}. Fix that file, or run orbit models set <task> <target> or orbit models reset to write config.json, then try again.`);
  }
  return loaded;
}

/** Update the list of enabled hosts persisted in ~/.config/orbit/config.json. */
export function setConfigHosts(home: string, hosts: HostId[]): OrbitConfig {
  const { config } = loadConfigForHostWrite(home);
  config.hosts = [...new Set(hosts)];
  saveConfig(home, config);
  return config;
}

/** List configured profiles and mark which one is active. */
export function listProfiles(home: string) {
  const { config } = loadConfig(home);
  return Object.entries(config.profiles).map(([name, profile]) => ({
    name,
    active: name === config.activeProfile,
    taskCount: Object.keys(profile.tasks).length,
    panelCount: Object.keys(profile.panels).length,
    workTypeCount: profile.workTypes.length,
    profile,
  }));
}

/** Switch activeProfile to an existing profile name. */
export function useProfile(home: string, name: string): OrbitConfig {
  if (!ROLE_PATTERN.test(name)) throw new Error('Profile name must be kebab-case.');
  const { config } = loadConfig(home);
  if (!config.profiles[name]) throw new Error(`Profile "${name}" does not exist.`);
  config.activeProfile = name;
  saveConfig(home, config);
  return config;
}

/** Save or clone a profile and switch to it when created from an existing one. */
export function saveProfile(home: string, name: string, options: { from?: string; activate?: boolean } = {}): OrbitConfig {
  if (!ROLE_PATTERN.test(name)) throw new Error('Profile name must be kebab-case.');
  const { config } = loadConfig(home);
  const sourceName = options.from ?? config.activeProfile;
  const sourceProfile = config.profiles[sourceName];
  if (!sourceProfile) throw new Error(`Source profile "${sourceName}" does not exist.`);
  config.profiles[name] = cloneProfile(sourceProfile);
  if (options.activate !== false) config.activeProfile = name;
  saveConfig(home, config);
  return config;
}

/** Delete a non-active named profile. */
export function deleteProfile(home: string, name: string): OrbitConfig {
  const { config } = loadConfig(home);
  if (!config.profiles[name]) throw new Error(`Profile "${name}" does not exist.`);
  if (name === config.activeProfile) throw new Error(`Cannot delete active profile "${name}". Switch profiles first.`);
  if (Object.keys(config.profiles).length <= 1) throw new Error('Cannot delete the only remaining profile.');
  delete config.profiles[name];
  saveConfig(home, config);
  return config;
}
