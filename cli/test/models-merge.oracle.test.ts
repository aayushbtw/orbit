/**
 * This oracle owns the promise that `orbit models` merges its three config
 * layers cell by cell, checked on what `getEffectiveAssignments(home,
 * projectDir)` returns and on what `resolveTask` picks at a try count. It owns
 * `src/config.ts#getEffectiveAssignments` and `src/config.ts#rowsToProfile`.
 *
 * ```ts
 * getEffectiveAssignments(home, proj).rows
 * // → each cell from .orbit/config.json, else AGENTS.md, else the user profile, else the default
 * // → targetSource / effortSource name the layer that supplied that cell, else 'default'
 * // → 5 roles, 3 panels, project work types, then user-only work types
 * // → userTarget / userEffort are the user's own cells; options, fallbacks from the first layer that sets them
 * // → onAllFailed from the layer whose Model cell won
 * // → returns for every set of valid files
 * getEffectiveAssignments(home, proj) // → configPath, source, activeProfile, hosts, config and project name what was loaded
 * resolveTask({ task: 'code', tries: 3, home, projectDir: proj }) // → each chosen cell's own "after 3 failed tries" value
 * ```
 *
 * The user profile runs `writing` on `user/a`, and AGENTS.md says
 * `| writing | | | high |`. What does `writing` run on? `user/a` at `high`: the
 * blank Model cell falls through to the user profile. A merge that takes the
 * row as its unit, or fills a blank cell with its default while it parses a
 * layer, runs `writing` on `inherit` and names AGENTS.md as the source.
 *
 * The layers are `.orbit/config.json`, the `## Workflow` > `### Models` table
 * of AGENTS.md, the user's active profile (`~/.config/orbit/config.json`, else
 * the legacy `models.md`), then the built-in defaults. The cell is a row's
 * Model, Use for or Effort, merged on its own: a blank cell, a missing row, a
 * missing table and a missing file all fall through. The escalation is a
 * cell's `, <value> after <n> failed tries`; a JSON `escalate` is one rule
 * `{after, target, effort, options}` or the cell form `{model, effort}`, whose
 * model part belongs to that layer's Model cell and effort part to its Effort cell.
 * The escalation is part of the cell's value, so a JSON cell that holds only
 * an escalation (`{target: 'x/y', escalate: {effort: {after: 2, effort:
 * 'high'}}}`, as `orbit models set code x/y --escalate 2:effort=high` saves)
 * is non-blank: its Effort is blank until try 2, then `high`.
 *
 * Per-cell precedence: for every row and cell, the value is the first
 * non-blank one in layer order, else the default (rules.md:89, :95); a Model
 * or Effort cell with a blank base and an escalation wins with its base blank
 * (Model `inherit`, Effort none). Source:
 * `targetSource` and `effortSource` name the chosen cell's layer. Escalation
 * travels with its cell: a chosen cell steps up, with its options, once its own
 * n tries have failed, and a rule on a cell that lost never applies. Row set
 * and order: roles, panels, project work types, then user-only work types in
 * user order (rules.md:95); the order between the two project sources is free.
 * No throw: valid files never make the merge throw. Row extras: `userTarget`
 * and `userEffort` are the user profile's own cells (setup reads them);
 * `options` and `fallbacks` come from the first layer that sets each;
 * `onAllFailed` travels with the Model cell, from the layer that won it (its
 * own onAllFailed, else `ask` for a verifier Model of `other-family` and
 * `inherit` for `other-family, inherit`), so a later layer's
 * `other-family, inherit` never makes a project's provider verifier fall back
 * to native; panel `entries` and arena's `judge` follow the chosen Model
 * cell. Loaded files: configPath, source, activeProfile, hosts, config and
 * project name what was read. A panel's Use for is its built-in text,
 * `interrogate` and `arena` take no Effort, and arena's Model is one cell, so a
 * judge alone keeps the default runners. A seat spelled by a legacy role
 * alias (`hard`) names that role (docs/cli.md:54), so it may show as written
 * or as the role. A break shows as a spawn on the wrong model, effort or
 * fallback policy, or `orbit models list` / `orbit status` naming the wrong file.
 *
 * The model reads only the history: per layer, the cells of each row it
 * parses (a table outside `### Models`, under a wrong header or after a line
 * that ends it is no layer), and picks the first non-blank cell. Constructed
 * histories reach each boundary: every AGENTS.md shape that hides a table,
 * a legacy user file, JSON task keys and aliases, bare files, each
 * activeProfile form, every escalation form, options in two layers, the
 * verifier's other-family Model, seat aliases, and the default project root.
 * The driver writes a temp HOME and project, records each row and what was
 * loaded (paths mapped to layer names), and calls `resolveTask` around every
 * n. It never reads `row.escalate`, whose shape is not promised.
 *
 * Limits: malformed files (bad JSON or shapes, a wrong version, duplicate
 * rows, invalid seats, an escalation with no value) are not generated, so
 * projectConfigError and legacyConfigError are judged only absent. Values come
 * from small per-layer pools; each law's `limits` lists the rest.
 */
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fc from 'fast-check';
import { vi } from 'vitest';
import { differs, oracleProperty, pass, violation, type Observation } from '@tanstack/oracles';
import { getEffectiveAssignments, type ProfileConfig } from '../src/config.js';
import { resolveTask } from '../src/resolve.js';

const AUTHOR = 'Decision by Aayush (GitHub aayushbtw), 2026-12-07';
const ADVISOR = 'Decision under rules.md by the advisor, 2026-12-07';
const LEAD = 'Decision by the lead under Aayush\'s (GitHub aayushbtw) full-autonomy grant, 2026-12-07';

// Domain terms. The role, panel and default texts are the built-in values of
// plugin/rules.md (Workflow Defaults, Models) that `orbit models list` shows.

const LAYERS = ['orbit', 'agents', 'user'] as const;
type Layer = (typeof LAYERS)[number];
type Source = Layer | 'default';

const ROLES = ['advisor', 'judgment', 'code', 'verifier', 'gitops'] as const;
type Role = (typeof ROLES)[number];
const ROLE_USE: Record<Role, string> = {
  advisor: 'Fork advisor and second opinions (advisor agent)',
  judgment: 'Hardest changes, prose delegates, explainers, Shipping\'s diff review, and first panel seats',
  code: 'Code delegates, swarm workers, and second panel seats',
  verifier: 'Pre-land independent verification (verifier agent)',
  gitops: 'Commits and PR work (gitops agent)',
};
/** Legacy role aliases (docs/cli.md:54, "Legacy aliases plan, hard, verify, and fast also resolve"). */
const ALIASES: Partial<Record<Role, string>> = { advisor: 'plan', judgment: 'hard', verifier: 'verify', gitops: 'fast' };
const ALIAS_ROLE = new Map(Object.entries(ALIASES).map(([role, alias]) => [alias, role]));

type Policy = 'ask' | 'inherit' | 'hold';
type Opts = Record<string, string | boolean>;
const VERIFIER_FAMILY = ['other-family', 'other-family, inherit'];
/** The onAllFailed a verifier Model cell sets in its layer (rules.md:89 verifier bullet, plugin/docs/harness/t3-seats.md). */
const familyPolicy = (model: string): Policy | null => (model === 'other-family' ? 'ask' : model === 'other-family, inherit' ? 'inherit' : null);

const DEFAULT_RUNNERS = ['judgment', 'code'];
const DEFAULT_JUDGE = 'other-family';
const DEFAULT_SEATS = ['judgment', 'other-family'];
interface RowSpec { task: string; kind: 'task' | 'panel' | 'work-type'; use: string; model: string; takesUse: boolean; takesEffort: boolean }
const PANEL_SPECS: RowSpec[] = [
  { task: 'other-family', kind: 'panel', use: 'Panel seat on another family under T3 Code', model: 'inherit', takesUse: false, takesEffort: true },
  { task: 'interrogate', kind: 'panel', use: 'Adversarial review seats', model: listText(DEFAULT_SEATS), takesUse: false, takesEffort: false },
  { task: 'arena', kind: 'panel', use: 'Parallel bakeoff runners and judge', model: arenaText(DEFAULT_RUNNERS, DEFAULT_JUDGE), takesUse: false, takesEffort: false },
];
const WORK_TYPES = ['writing', 'shader-math', 'data-tuning', 'docs-site'] as const;
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const MAX_AFTER = 4;

function listText(entries: readonly string[]): string {
  return entries.join(', ');
}
/** The arena row's Model cell as `orbit models list` prints it. */
function arenaText(runners: readonly string[], judge: string): string {
  return `runners=[${runners.join(', ')}] judge=${judge}`;
}

// History. A history is three optional layers and whether the project is found
// from the working directory. Each value carries its layer's name (`orbit/a`,
// `agents use`, `userx`), so a cell taken from the wrong layer shows. Blank is
// ''. Legality lives in the shapes: an AGENTS.md escalation sits only on a
// non-blank cell (the parser needs a base before the comma), a JSON one may sit
// on a blank base, a layer spells a role once (canonical or alias),
// and work-type names are unique per list. So the nearest invalid history, a
// table with both `plan` and `advisor` (a duplicate the parser rejects), is out
// of reach. Options and fallbacks are kinds, not objects, so every constructed
// history goes back through the arbitrary.

interface Esc { value: string; after: number; options?: Opts }
interface MdCell { base: string; esc: { value: string; after: number } | null }
interface MdRow { use: string; model: MdCell; effort: MdCell; alias: boolean }
type EscOptsKind = 'mode' | 'boost';
type OptsKind = 'empty' | 'mode' | 'mode-flag';
interface JsonModelCell { base: string; esc: string | null; escOptions: EscOptsKind | null }
interface JsonEffortCell { base: string; esc: string | null }
interface JsonRow {
  use: string; model: JsonModelCell; effort: JsonEffortCell;
  form: 'rule' | 'cell'; after: number; cellEffortAfter: number; emptyRule: boolean;
  options: OptsKind | null; fallbacks: string[] | null; onAllFailed: Policy | null; alias: boolean;
}
type NamedJsonRow = JsonRow & { name: string };
interface OtherFamilyCell { entries: string[]; inherit: boolean; effort: string }
interface ArenaCell { runners: string[]; judge: string | null }
interface JsonLayer {
  roles: Record<Role, JsonRow | null>;
  otherFamily: OtherFamilyCell | null;
  interrogate: string[] | null;
  arena: ArenaCell | null;
  workTypes: NamedJsonRow[];
  workTypesAsTaskKeys: NamedJsonRow[];
  omitEmpty: boolean;
}
type ActiveMode = 'named' | 'absent' | 'blank' | 'missing';
interface JsonUser extends JsonLayer { form: 'json'; active: ActiveMode; inactiveProfile: boolean; hosts: string[] | null; legacyDecoy: boolean }
type Header = 'ok' | 'aligned' | 'decoy-first' | 'wrong-header' | 'short-divider' | 'bad-divider' | 'no-header';
type Ending = 'blank' | 'eof' | 'subsection' | 'heading' | 'short-row' | 'non-kebab' | 'no-lead-pipe' | 'no-trail-pipe';
interface MdLayer {
  roles: Record<Role, MdRow | null>;
  otherFamily: (OtherFamilyCell & { use: string }) | null;
  interrogate: { use: string; seats: string[]; effort: string } | null;
  arena: (ArenaCell & { use: string; spaced: boolean; effort: string }) | null;
  workTypes: Array<MdRow & { name: string }>;
  backticks: boolean; wtFirst: boolean; title: boolean; prose: boolean; crlf: boolean;
  header: Header; ending: Ending;
}
interface MdUser { form: 'models-md' | 'claude-md'; md: MdLayer; claudeDecoy: boolean }
type UserLayer = JsonUser | MdUser;
type Placement = 'models' | 'no-workflow' | 'no-models' | 'after-section-end' | 'models-empty-then-sub';
interface AgentsLayer extends MdLayer { placement: Placement; tight: boolean; decoyBefore: boolean; decoyAfter: boolean }
interface History { orbit: JsonLayer | null; agents: AgentsLayer | null; user: UserLayer | null; viaCwd: boolean }

const optional = <T>(arb: fc.Arbitrary<T>, freq: number): fc.Arbitrary<T | null> => fc.option(arb, { nil: null, freq });
const rare = <T>(arb: fc.Arbitrary<T>): fc.Arbitrary<T | null> => fc.oneof({ arbitrary: fc.constant(null), weight: 3 }, { arbitrary: arb, weight: 1 });
const weighted = <T extends string | boolean>(entries: Array<[T, number]>): fc.Arbitrary<T> => fc.oneof(...entries.map(([value, weight]) => ({ arbitrary: fc.constant(value), weight })));
const afterArb = fc.integer({ min: 1, max: MAX_AFTER });

const targets = (t: Layer) => [`${t}/a`, `${t}/b`];
const modelBases = (t: Layer, role?: Role) => ['inherit', ...targets(t), ...(role === 'verifier' ? VERIFIER_FAMILY : [])];
const useArb = (t: Layer) => fc.constantFrom('', `${t} use`);
const effortOrBlank = fc.constantFrom('', ...EFFORTS);
const seatsArb = (t: Layer) => fc.uniqueArray(fc.constantFrom('judgment', 'code', 'other-family', `${t}/s@high`, `${t}/s`, 'hard', 'opus', 'inherit'), { maxLength: 3 });
const runnersArb = (t: Layer) => fc.uniqueArray(fc.constantFrom('judgment', 'code', `${t}/r`, `${t}/r@low`, 'hard', 'sonnet'), { maxLength: 2 });
const judgeArb = (t: Layer) => fc.option(fc.constantFrom('other-family', 'judgment', `${t}/j@high`, 'hard', 'sonnet'), { nil: null });
const otherFamilyFields = (t: Layer) => ({ entries: fc.uniqueArray(fc.constantFrom(`${t}x`, `${t}y/m`), { maxLength: 2 }), inherit: fc.boolean(), effort: effortOrBlank });
const aliasArb = (role?: Role) => (role && ALIASES[role] ? fc.boolean() : fc.constant(false));

function mdCellArb(bases: string[], escBases: string[], escs: string[]): fc.Arbitrary<MdCell> {
  return fc.oneof(
    { arbitrary: fc.record({ base: fc.constant(''), esc: fc.constant(null) }), weight: 3 },
    { arbitrary: fc.record({ base: fc.constantFrom(...bases), esc: fc.constant(null) }), weight: 3 },
    { arbitrary: fc.record({ base: fc.constantFrom(...escBases), esc: fc.record({ value: fc.constantFrom(...escs), after: afterArb }) }), weight: 1 },
  );
}
const mdRowFields = (t: Layer, role?: Role) => ({
  use: useArb(t), model: mdCellArb(modelBases(t, role), targets(t), [`${t}/big`]), effort: mdCellArb(EFFORTS, EFFORTS, EFFORTS), alias: aliasArb(role),
});

function jsonModelCellArb(t: Layer, role?: Role): fc.Arbitrary<JsonModelCell> {
  return fc.oneof(
    { arbitrary: fc.record({ base: fc.constant(''), esc: fc.constant(null), escOptions: fc.constant(null) }), weight: 3 },
    { arbitrary: fc.record({ base: fc.constantFrom(...modelBases(t, role)), esc: fc.constant(null), escOptions: fc.constant(null) }), weight: 3 },
    {
      arbitrary: fc.record({ base: fc.constantFrom('', ...targets(t)), esc: optional(fc.constant(`${t}/big`), 4), escOptions: optional(fc.constantFrom<EscOptsKind>('mode', 'boost'), 2) }),
      weight: 2,
    },
  );
}
const jsonEffortCellArb: fc.Arbitrary<JsonEffortCell> = fc.oneof(
  { arbitrary: fc.record({ base: fc.constant(''), esc: fc.constant(null) }), weight: 3 },
  { arbitrary: fc.record({ base: fc.constantFrom(...EFFORTS), esc: fc.constant(null) }), weight: 3 },
  { arbitrary: fc.record({ base: fc.constantFrom('', ...EFFORTS), esc: fc.constantFrom(...EFFORTS) }), weight: 1 },
);
const jsonRowFields = (t: Layer, role?: Role) => ({
  use: useArb(t), model: jsonModelCellArb(t, role), effort: jsonEffortCellArb,
  form: fc.constantFrom<'rule' | 'cell'>('rule', 'cell'), after: afterArb, cellEffortAfter: afterArb, emptyRule: weighted([[false, 4], [true, 1]]),
  options: rare(fc.constantFrom<OptsKind>('empty', 'mode', 'mode-flag')),
  fallbacks: rare(fc.uniqueArray(fc.constantFrom(`${t}/f`, `${t}/g`), { maxLength: 2 })),
  onAllFailed: rare(fc.constantFrom<Policy>('ask', 'inherit', 'hold')),
  alias: aliasArb(role),
});
const namedJsonRows = (t: Layer, maxLength: number) => fc.uniqueArray(fc.record({ name: fc.constantFrom(...WORK_TYPES), ...jsonRowFields(t) }), { selector: (w) => w.name, maxLength });

function jsonLayerFields(t: Layer) {
  const role = (r: Role) => optional(fc.record(jsonRowFields(t, r)), 2);
  return {
    roles: fc.record({ advisor: role('advisor'), judgment: role('judgment'), code: role('code'), verifier: role('verifier'), gitops: role('gitops') }),
    otherFamily: optional(fc.record(otherFamilyFields(t)), 2),
    interrogate: optional(seatsArb(t), 2),
    arena: optional(fc.record({ runners: runnersArb(t), judge: judgeArb(t) }), 2),
    workTypes: namedJsonRows(t, 3),
    workTypesAsTaskKeys: namedJsonRows(t, 2),
    omitEmpty: weighted([[false, 3], [true, 1]]),
  };
}
function mdLayerFields(t: Layer) {
  const role = (r: Role) => optional(fc.record(mdRowFields(t, r)), 2);
  return {
    roles: fc.record({ advisor: role('advisor'), judgment: role('judgment'), code: role('code'), verifier: role('verifier'), gitops: role('gitops') }),
    otherFamily: optional(fc.record({ use: useArb(t), ...otherFamilyFields(t) }), 2),
    interrogate: optional(fc.record({ use: useArb(t), seats: seatsArb(t), effort: effortOrBlank }), 2),
    arena: optional(fc.record({ use: useArb(t), runners: runnersArb(t), judge: judgeArb(t), spaced: fc.boolean(), effort: effortOrBlank }), 2),
    workTypes: fc.uniqueArray(fc.record({ name: fc.constantFrom(...WORK_TYPES), ...mdRowFields(t) }), { selector: (w) => w.name, maxLength: 3 }),
    backticks: fc.boolean(),
    wtFirst: fc.boolean(),
    title: weighted([[true, 3], [false, 1]]),
    prose: weighted([[false, 3], [true, 1]]),
    crlf: weighted([[false, 3], [true, 1]]),
    header: weighted<Header>([['ok', 8], ['aligned', 1], ['decoy-first', 1], ['wrong-header', 1], ['short-divider', 1], ['bad-divider', 1], ['no-header', 1]]),
    ending: weighted<Ending>([['blank', 6], ['eof', 1], ['subsection', 1], ['heading', 1], ['short-row', 1], ['non-kebab', 1], ['no-lead-pipe', 1], ['no-trail-pipe', 1]]),
  };
}
const agentsArb: fc.Arbitrary<AgentsLayer> = fc.record({
  ...mdLayerFields('agents'),
  placement: weighted<Placement>([['models', 8], ['no-workflow', 1], ['no-models', 1], ['after-section-end', 1], ['models-empty-then-sub', 1]]),
  tight: weighted([[false, 3], [true, 1]]),
  decoyBefore: weighted([[false, 3], [true, 1]]),
  decoyAfter: fc.boolean(),
});
const userArb: fc.Arbitrary<UserLayer> = fc.oneof(
  {
    arbitrary: fc.record({
      form: fc.constant<'json'>('json'),
      ...jsonLayerFields('user'),
      active: weighted<ActiveMode>([['named', 6], ['absent', 1], ['blank', 1], ['missing', 1]]),
      inactiveProfile: fc.boolean(),
      hosts: rare(fc.uniqueArray(fc.constantFrom('claude', 'codex'), { maxLength: 2 })),
      legacyDecoy: weighted([[false, 3], [true, 1]]),
    }),
    weight: 4,
  },
  { arbitrary: fc.record({ form: fc.constantFrom<'models-md' | 'claude-md'>('models-md', 'claude-md'), md: fc.record(mdLayerFields('user')), claudeDecoy: fc.boolean() }), weight: 1 },
);
const historyArb: fc.Arbitrary<History> = fc.record({
  orbit: optional(fc.record(jsonLayerFields('orbit')), 4),
  agents: optional(agentsArb, 4),
  user: optional(userArb, 4),
  viaCwd: weighted([[false, 5], [true, 1]]),
});

// Model. Each layer becomes a view: a map from row name to the cells it
// supplies, and its work types in source order. A table the parser never reads
// is an empty view (rules.md:89, "a missing table falls through"). The expected
// row takes each cell from the first layer where it is non-blank.

const READ_HEADERS: Header[] = ['ok', 'aligned', 'decoy-first'];
const TERMINATORS: Ending[] = ['short-row', 'non-kebab', 'no-lead-pipe', 'no-trail-pipe'];
const tableRead = (m: MdLayer) => READ_HEADERS.includes(m.header);
const agentsRead = (a: AgentsLayer) => a.placement === 'models' && tableRead(a);

const rowOptionsOf = (t: Layer, kind: OptsKind): Opts => (kind === 'empty' ? {} : kind === 'mode' ? { mode: t } : { mode: t, [`${t}-flag`]: true });
const escOptionsOf = (t: Layer, kind: EscOptsKind): Opts => (kind === 'mode' ? { mode: `${t}-esc` } : { [`${t}-boost`]: true });
const otherFamilyList = (o: OtherFamilyCell) => [...o.entries, ...(o.inherit ? ['inherit'] : [])];
const arenaCellText = (a: ArenaCell) => (a.runners.length || a.judge !== null
  ? arenaText(a.runners.length ? a.runners : DEFAULT_RUNNERS, a.judge ?? DEFAULT_JUDGE)
  : '');

interface Cells {
  use: string; model: string; modelEsc: Esc | null; effort: string; effortEsc: Esc | null;
  options: Opts | null; fallbacks: string[] | null; onAllFailed: Policy | null;
  panelEntries: string[]; judge: string | null;
}
interface LayerView { cells: Map<string, Cells>; workTypes: string[] }
type Views = Record<Layer, LayerView>;

const NO_EXTRAS = { options: null, fallbacks: null, onAllFailed: null, panelEntries: [], judge: null };
const panelCells = (use: string, model: string, effort: string, list: string[], judge: string | null = null): Cells => (
  { ...NO_EXTRAS, use, model, modelEsc: null, effort, effortEsc: null, panelEntries: list, judge });

function jsonRowCells(t: Layer, row: JsonRow, verifier: boolean): Cells {
  const m = row.model;
  const modelEsc = m.esc !== null || m.escOptions !== null
    ? { value: m.esc ?? '', after: row.after, ...(m.escOptions ? { options: escOptionsOf(t, m.escOptions) } : {}) }
    : null;
  const effortEsc = row.effort.esc !== null ? { value: row.effort.esc, after: row.form === 'cell' ? row.cellEffortAfter : row.after } : null;
  return {
    ...NO_EXTRAS, use: row.use, model: m.base, modelEsc, effort: row.effort.base, effortEsc,
    options: row.options ? rowOptionsOf(t, row.options) : null,
    fallbacks: row.fallbacks,
    onAllFailed: row.onAllFailed ?? (verifier ? familyPolicy(m.base) : null),
  };
}
function mdRowCells(row: MdRow, verifier: boolean): Cells {
  return { ...NO_EXTRAS, use: row.use, model: row.model.base, modelEsc: row.model.esc, effort: row.effort.base, effortEsc: row.effort.esc, onAllFailed: verifier ? familyPolicy(row.model.base) : null };
}

const emptyView = (): LayerView => ({ cells: new Map(), workTypes: [] });
function jsonView(t: Layer, layer: JsonLayer): LayerView {
  const cells = new Map<string, Cells>();
  for (const role of ROLES) { const row = layer.roles[role]; if (row) cells.set(role, jsonRowCells(t, row, role === 'verifier')); }
  if (layer.otherFamily) { const list = otherFamilyList(layer.otherFamily); cells.set('other-family', panelCells('', listText(list), layer.otherFamily.effort, list)); }
  if (layer.interrogate) cells.set('interrogate', panelCells('', listText(layer.interrogate), '', layer.interrogate));
  if (layer.arena) cells.set('arena', panelCells('', arenaCellText(layer.arena), '', layer.arena.runners, layer.arena.judge));
  const named = layer.workTypes.map((w) => w.name);
  const keyed = layer.workTypesAsTaskKeys.filter((k) => !named.includes(k.name));
  for (const w of [...layer.workTypes, ...keyed]) cells.set(w.name, jsonRowCells(t, w, false));
  return { cells, workTypes: [...named, ...keyed.map((k) => k.name)] };
}
function mdView(m: MdLayer): LayerView {
  const cells = new Map<string, Cells>();
  for (const role of ROLES) { const row = m.roles[role]; if (row) cells.set(role, mdRowCells(row, role === 'verifier')); }
  if (m.otherFamily) { const list = otherFamilyList(m.otherFamily); cells.set('other-family', panelCells(m.otherFamily.use, listText(list), m.otherFamily.effort, list)); }
  if (m.interrogate) cells.set('interrogate', panelCells(m.interrogate.use, listText(m.interrogate.seats), m.interrogate.effort, m.interrogate.seats));
  if (m.arena) cells.set('arena', panelCells(m.arena.use, arenaCellText(m.arena), m.arena.effort, m.arena.runners, m.arena.judge));
  for (const w of m.workTypes) cells.set(w.name, mdRowCells(w, false));
  return { cells, workTypes: m.workTypes.map((w) => w.name) };
}
function userView(u: UserLayer | null): LayerView {
  if (!u) return emptyView();
  if (u.form === 'json') return u.active === 'missing' ? emptyView() : jsonView('user', u);
  return tableRead(u.md) ? mdView(u.md) : emptyView();
}
function views(h: History): Views {
  return {
    orbit: h.orbit ? jsonView('orbit', h.orbit) : emptyView(),
    agents: h.agents && agentsRead(h.agents) ? mdView(h.agents) : emptyView(),
    user: userView(h.user),
  };
}

const workTypeNames = (v: Views): string[] => [...new Set(LAYERS.flatMap((l) => v[l].workTypes))];

function rowSpecs(v: Views): RowSpec[] {
  return [
    ...ROLES.map((role): RowSpec => ({ task: role, kind: 'task', use: ROLE_USE[role], model: 'inherit', takesUse: true, takesEffort: true })),
    ...PANEL_SPECS,
    ...workTypeNames(v).map((name): RowSpec => ({ task: name, kind: 'work-type', use: name, model: 'inherit', takesUse: true, takesEffort: true })),
  ];
}

type CellName = 'use' | 'model' | 'effort';
/** A cell is non-blank when it has a base value or, for Model and Effort, an escalation (rules.md:89: the escalation is part of the cell). */
function filled(c: Cells | undefined, cell: CellName): boolean {
  if (!c) return false;
  return c[cell] !== '' || (cell === 'model' && c.modelEsc !== null) || (cell === 'effort' && c.effortEsc !== null);
}
function chosen(v: Views, task: string, cell: CellName): Layer | null {
  return LAYERS.find((layer) => filled(v[layer].cells.get(task), cell)) ?? null;
}
/** The first layer's value that `sets` accepts (rules.md:89 cell rule for options and fallbacks). */
function firstSet<T>(v: Views, task: string, get: (c: Cells) => T | null, sets: (value: T) => boolean): T | null {
  for (const layer of LAYERS) {
    const cell = v[layer].cells.get(task);
    const value = cell ? get(cell) : null;
    if (value !== null && sets(value)) return value;
  }
  return null;
}

interface ExpectedRow {
  task: string; kind: RowSpec['kind']; use: string; target: string; targetSource: Source;
  effort: string; effortSource: Source; modelEsc: Esc | null; effortEsc: Esc | null;
  options: Opts; fallbacks: string[]; onAllFailed: Policy | null; userTarget: string; userEffort: string;
  entries?: string[]; judge?: string;
}
interface ProbeResult { task: string; tries: number; target: string; effort: string; options: Opts | null }
interface ProfileView {
  roles: Record<string, { use: string; model: string; effort: string }>;
  otherFamily: { entries: string[]; effort: string };
  interrogate: string[];
  arena: { runners: string[]; judge: string };
  workTypes: Array<{ name: string; use: string; model: string; effort: string }>;
}
interface Loaded {
  configPath: string; source: string | null; migratedFrom: string | null; legacyError: boolean;
  activeProfile: string; hosts: string[] | null;
  config: { version: number | null; activeProfile: string | null; hosts: string[] | null; profiles: string[]; active: ProfileView | null };
  project: { root: string; agentsPath: string | null; orbitPath: string | null; error: string | null };
}
interface Expected {
  rows: ExpectedRow[];
  order: { orbit: string[]; agents: string[]; userOnly: string[] };
  probes: ProbeResult[];
  loaded: Loaded;
}
interface Probe { task: string; tries: number }
interface Plan { history: History; probes: Probe[] }

function expectedRows(v: Views): ExpectedRow[] {
  const user = v.user.cells;
  return rowSpecs(v).map((spec) => {
    const { task } = spec;
    const m = chosen(v, task, 'model');
    const e = spec.takesEffort ? chosen(v, task, 'effort') : null;
    const u = spec.takesUse ? chosen(v, task, 'use') : null;
    const mc = m ? v[m].cells.get(task)! : null;
    const ec = e ? v[e].cells.get(task)! : null;
    const uc = user.get(task);
    return {
      task,
      kind: spec.kind,
      use: u ? v[u].cells.get(task)!.use : spec.use,
      target: mc?.model || spec.model,
      targetSource: m ?? 'default',
      effort: ec ? ec.effort : '',
      effortSource: e ?? 'default',
      modelEsc: mc?.modelEsc ?? null,
      effortEsc: ec?.effortEsc ?? null,
      options: firstSet(v, task, (c) => c.options, (o) => Object.keys(o).length > 0) ?? {},
      fallbacks: firstSet(v, task, (c) => c.fallbacks, (f) => f.length > 0) ?? [],
      onAllFailed: mc?.onAllFailed ?? null,
      // The user's own cells (plugin/skills/setup/SKILL.md:62, :88); arena's is its runners.
      userTarget: uc ? (task === 'arena' ? listText(uc.panelEntries) : uc.model) : '',
      userEffort: spec.takesEffort ? uc?.effort ?? '' : '',
      ...(task === 'other-family' ? { entries: mc?.panelEntries ?? [] } : {}),
      ...(task === 'interrogate' ? { entries: mc?.panelEntries ?? DEFAULT_SEATS } : {}),
      ...(task === 'arena' ? { entries: mc?.panelEntries.length ? mc.panelEntries : DEFAULT_RUNNERS, judge: mc?.judge ?? DEFAULT_JUDGE } : {}),
    };
  });
}

function probesOf(h: History): Probe[] {
  const v = views(h);
  return [...ROLES, ...workTypeNames(v)].flatMap((task) => {
    const cells = LAYERS.flatMap((layer) => v[layer].cells.get(task) ?? []);
    if (cells.some((c) => VERIFIER_FAMILY.includes(c.model))) return [];
    const ns = cells.flatMap((c) => [c.modelEsc?.after, c.effortEsc?.after]).filter((n): n is number => n !== undefined);
    if (!ns.length) return [];
    const tries = [...new Set([...ns.flatMap((n) => [n - 1, n]), Math.max(...ns) + 1])].sort((x, y) => x - y);
    return tries.map((t) => ({ task, tries: t }));
  });
}

const HOME_CONFIG = '<home>/.config/orbit/config.json';
const HOME_MODELS_MD = '<home>/.config/orbit/models.md';
const HOME_CLAUDE_MD = '<home>/.claude/rules/orbit-models.md';
const PROJ_AGENTS = '<proj>/AGENTS.md';
const PROJ_ORBIT = '<proj>/.orbit/config.json';

function profileViewOf(v: LayerView): ProfileView {
  const cell = (c?: Cells) => ({ use: c?.use ?? '', model: c?.model ?? '', effort: c?.effort ?? '' });
  const of = v.cells.get('other-family');
  const arena = v.cells.get('arena');
  return {
    roles: Object.fromEntries(ROLES.map((role) => [role, cell(v.cells.get(role))])),
    otherFamily: { entries: of?.panelEntries ?? [], effort: of?.effort ?? '' },
    interrogate: v.cells.get('interrogate')?.panelEntries ?? [],
    arena: { runners: arena?.panelEntries ?? [], judge: arena?.judge ?? '' },
    workTypes: v.workTypes.map((name) => ({ name, ...cell(v.cells.get(name)) })),
  };
}

function expectedLoaded(h: History, v: Views): Loaded {
  const u = h.user;
  const json = u?.form === 'json' ? u : null;
  const legacy = u && u.form !== 'json' ? (u.form === 'models-md' ? HOME_MODELS_MD : HOME_CLAUDE_MD) : null;
  const active = !json || json.active === 'absent' || json.active === 'blank' ? 'default' : json.active === 'missing' ? 'gone' : 'work';
  const own = json && (json.active === 'named' || json.active === 'missing') ? 'work' : 'default';
  const profiles = json ? [...new Set([own, ...(json.inactiveProfile ? ['spare'] : []), active])].sort() : ['default'];
  return {
    configPath: HOME_CONFIG,
    source: u ? legacy ?? HOME_CONFIG : null,
    migratedFrom: legacy,
    legacyError: false,
    activeProfile: active,
    hosts: json?.hosts ?? [],
    config: { version: 1, activeProfile: active, hosts: json?.hosts ?? null, profiles, active: profileViewOf(v.user) },
    project: { root: '<proj>', agentsPath: h.agents ? PROJ_AGENTS : null, orbitPath: h.orbit ? PROJ_ORBIT : null, error: null },
  };
}

function model(plan: Plan): Expected {
  const h = plan.history;
  const v = views(h);
  const rows = expectedRows(v);
  const projectNames = new Set([...v.orbit.workTypes, ...v.agents.workTypes]);
  const probes = plan.probes.map(({ task, tries }) => {
    const row = rows.find((r) => r.task === task)!;
    const modelUp = row.modelEsc !== null && tries >= row.modelEsc.after;
    const target = modelUp && row.modelEsc!.value ? row.modelEsc!.value : row.target;
    const effort = row.effortEsc && tries >= row.effortEsc.after ? row.effortEsc.value : row.effort;
    const options = target.includes('/') ? { ...row.options, ...(modelUp ? row.modelEsc!.options ?? {} : {}) } : null;
    return { task, tries, target, effort, options };
  });
  return {
    rows,
    order: { orbit: v.orbit.workTypes, agents: v.agents.workTypes, userOnly: v.user.workTypes.filter((n) => !projectNames.has(n)) },
    probes,
    loaded: expectedLoaded(h, v),
  };
}

const agentsHasRows = (a: AgentsLayer) => ROLES.some((r) => a.roles[r]) || a.workTypes.length > 0 || Boolean(a.otherFamily || a.interrogate || a.arena);
const jsonLayers = (h: History): JsonLayer[] => [h.orbit, h.user?.form === 'json' && h.user.active !== 'missing' ? h.user : null].filter((l): l is JsonLayer => l !== null);
const allJsonRows = (h: History): JsonRow[] => jsonLayers(h).flatMap((l) => [...ROLES.flatMap((r) => l.roles[r] ?? []), ...l.workTypes, ...l.workTypesAsTaskKeys]);
const panelLists = (v: Views) => LAYERS.flatMap((l) => ['interrogate', 'arena'].flatMap((p) => {
  const c = v[l].cells.get(p);
  return c ? [[...c.panelEntries, ...(c.judge ? [c.judge] : [])]] : [];
}));

function escalatingRows(v: Views) {
  return [...ROLES, ...workTypeNames(v)].map((task) => {
    const m = chosen(v, task, 'model');
    const e = chosen(v, task, 'effort');
    return { task, m, e, mc: m ? v[m].cells.get(task) : undefined, ec: e ? v[e].cells.get(task) : undefined };
  });
}

const STATE_TESTS = {
  'agents-blank-over-user': (_h: History, v: Views) => v.agents.workTypes.some((name) => (['model', 'use'] as const).some((cell) => (
    !filled(v.agents.cells.get(name), cell) && filled(v.user.cells.get(name), cell) && !filled(v.orbit.cells.get(name), cell)))),
  'escalation-only-cell': (_h: History, v: Views) => escalatingRows(v).some((r) => (['model', 'effort'] as const).some((cell) => {
    const won = cell === 'model' ? r.m : r.e;
    const c = cell === 'model' ? r.mc : r.ec;
    return won !== null && c?.[cell] === '' && LAYERS.slice(LAYERS.indexOf(won) + 1).some((l) => (v[l].cells.get(r.task)?.[cell] ?? '') !== '');
  })),
  'policy-off-model-layer': (_h: History, v: Views) => [...ROLES, ...workTypeNames(v)].some((task) => {
    const m = chosen(v, task, 'model');
    return m !== null && v[m].cells.get(task)!.onAllFailed === null && LAYERS.some((l) => l !== m && (v[l].cells.get(task)?.onAllFailed ?? null) !== null);
  }),
  'role-cell-per-layer': (_h: History, v: Views) => ROLES.some((role) => {
    const layers = [chosen(v, role, 'model'), chosen(v, role, 'effort'), chosen(v, role, 'use')];
    return layers.every((l) => l !== null) && new Set(layers).size === 3;
  }),
  'model-from-later-layer': (_h: History, v: Views) => workTypeNames(v).some((name) => {
    const first = LAYERS.find((l) => v[l].cells.has(name));
    const m = chosen(v, name, 'model');
    return m !== null && m !== first;
  }),
  'panel-falls-through': (_h: History, v: Views) => PANEL_SPECS.some(({ task }) => LAYERS.some((l, i) => (
    v[l].cells.get(task)?.model === '' && LAYERS.slice(i + 1).some((later) => (v[later].cells.get(task)?.model ?? '') !== '')))),
  'panel-use-cell': (_h: History, v: Views) => PANEL_SPECS.some(({ task }) => (v.agents.cells.get(task)?.use ?? '') !== ''),
  'panel-effort-cell': (_h: History, v: Views) => ['interrogate', 'arena'].some((task) => (v.agents.cells.get(task)?.effort ?? '') !== ''),
  'alias-row': (h: History) => Boolean(h.agents && agentsRead(h.agents) && ROLES.some((role) => h.agents!.roles[role]?.alias)),
  'orbit-absent': (h: History) => h.orbit === null,
  'agents-absent': (h: History) => h.agents === null,
  'user-absent': (h: History) => h.user === null,
  'no-layers': (h: History) => h.orbit === null && h.agents === null && h.user === null,
  'every-layer-present': (h: History) => h.orbit !== null && h.agents !== null && h.user !== null,
  'split-escalation': (_h: History, v: Views) => escalatingRows(v).some((r) => r.m && r.e && r.mc?.modelEsc && r.ec?.effortEsc && r.m !== r.e),
  'agents-differing-n': (_h: History, v: Views) => escalatingRows(v).some((r) => r.m === 'agents' && r.e === 'agents'
    && r.mc?.modelEsc && r.ec?.effortEsc && r.mc.modelEsc.after !== r.ec.effortEsc.after),
  'json-shared-rule': (_h: History, v: Views) => escalatingRows(v).some((r) => r.m !== null && r.m !== 'agents' && r.m === r.e
    && r.mc?.modelEsc?.value && r.ec?.effortEsc && r.mc.modelEsc.after === r.ec.effortEsc.after),
  'json-cell-form': (_h: History, v: Views) => escalatingRows(v).some((r) => r.m !== null && r.m !== 'agents' && r.m === r.e
    && r.mc?.modelEsc && r.ec?.effortEsc && r.mc.modelEsc.after !== r.ec.effortEsc.after),
  'shadowed-escalation': (_h: History, v: Views) => escalatingRows(v).some((r) => (['model', 'effort'] as const).some((cell) => {
    const won = cell === 'model' ? r.m : r.e;
    if (won === null) return false;
    return LAYERS.slice(LAYERS.indexOf(won) + 1).some((l) => v[l].cells.get(r.task)?.[cell === 'model' ? 'modelEsc' : 'effortEsc']);
  })),
  'escalation-options': (_h: History, v: Views) => escalatingRows(v).some((r) => r.mc?.modelEsc?.value && r.mc.modelEsc.options),
  'options-only-rule': (_h: History, v: Views) => escalatingRows(v).some((r) => r.mc?.modelEsc && !r.mc.modelEsc.value),
  'empty-rule': (h: History) => allJsonRows(h).some((r) => r.emptyRule && r.model.esc === null && r.model.escOptions === null && r.effort.esc === null),
  'user-only-work-type': (_h: History, v: Views) => v.user.workTypes.some((n) => !v.orbit.workTypes.includes(n) && !v.agents.workTypes.includes(n)),
  'shared-work-type': (_h: History, v: Views) => v.user.workTypes.some((n) => v.orbit.workTypes.includes(n) || v.agents.workTypes.includes(n)),
  'both-project-sources': (_h: History, v: Views) => v.orbit.workTypes.length > 0 && v.agents.workTypes.length > 0,
  'spare-profile': (h: History) => h.user?.form === 'json' && h.user.inactiveProfile,
  'agents-decoy-table': (h: History) => Boolean(h.agents && (h.agents.decoyBefore || (h.agents.decoyAfter && h.agents.ending !== 'eof'))),
  'agents-unread-placement': (h: History) => Boolean(h.agents && h.agents.placement !== 'models' && agentsHasRows(h.agents)),
  'agents-unread-header': (h: History) => Boolean(h.agents && h.agents.placement === 'models' && !tableRead(h.agents) && agentsHasRows(h.agents)),
  'agents-terminator': (h: History) => Boolean(h.agents && agentsRead(h.agents) && TERMINATORS.includes(h.agents.ending)),
  'agents-table-end': (h: History) => Boolean(h.agents && agentsRead(h.agents) && ['eof', 'subsection', 'heading'].includes(h.agents.ending)),
  'agents-tight': (h: History) => Boolean(h.agents && agentsRead(h.agents) && h.agents.tight && !h.agents.title && !h.agents.decoyBefore && !h.agents.prose),
  'legacy-user': (h: History, v: Views) => h.user?.form === 'models-md' && v.user.cells.size > 0,
  'claude-legacy-user': (h: History, v: Views) => h.user?.form === 'claude-md' && v.user.cells.size > 0,
  'legacy-decoy': (h: History) => (h.user?.form === 'json' && h.user.legacyDecoy) || (h.user?.form === 'models-md' && h.user.claudeDecoy),
  'task-key-work-type': (h: History) => jsonLayers(h).some((l) => l.workTypesAsTaskKeys.some((k) => !l.workTypes.some((w) => w.name === k.name))),
  'task-key-shadowed': (h: History) => jsonLayers(h).some((l) => l.workTypesAsTaskKeys.some((k) => l.workTypes.some((w) => w.name === k.name))),
  'json-alias-key': (h: History) => jsonLayers(h).some((l) => ROLES.some((r) => l.roles[r]?.alias)),
  'json-bare': (h: History) => Boolean(h.orbit?.omitEmpty || (h.user?.form === 'json' && h.user.omitEmpty)),
  'active-absent': (h: History) => h.user?.form === 'json' && h.user.active === 'absent',
  'active-missing': (h: History) => h.user?.form === 'json' && h.user.active === 'missing',
  'hosts-present': (h: History) => h.user?.form === 'json' && (h.user.hosts?.length ?? 0) > 0,
  'seat-aliases': (_h: History, v: Views) => panelLists(v).some((list) => list.some((s) => ALIAS_ROLE.has(s) || ['opus', 'sonnet', 'inherit'].includes(s))),
  'via-cwd': (h: History) => h.viaCwd,
  'empty-options-first': (_h: History, v: Views) => [...ROLES, ...workTypeNames(v)].some((task) => {
    const opts = LAYERS.map((l) => v[l].cells.get(task)?.options ?? null);
    const firstEmpty = opts.findIndex((o) => o !== null && Object.keys(o).length === 0);
    return firstEmpty >= 0 && opts.slice(firstEmpty + 1).some((o) => o !== null && Object.keys(o).length > 0);
  }),
  'fallbacks-two-layers': (_h: History, v: Views) => [...ROLES, ...workTypeNames(v)].some((task) => LAYERS.filter((l) => (v[l].cells.get(task)?.fallbacks?.length ?? 0) > 0).length >= 2),
  'verifier-family-json': (h: History) => jsonLayers(h).some((l) => VERIFIER_FAMILY.includes(l.roles.verifier?.model.base ?? '') && l.roles.verifier?.onAllFailed === null),
  'on-all-failed-explicit': (h: History) => allJsonRows(h).some((r) => r.onAllFailed !== null),
} satisfies Record<string, (h: History, v: Views) => boolean>;
type State = keyof typeof STATE_TESTS;

function reachOf(states: readonly State[]) {
  return (plan: Plan): string[] => {
    const v = views(plan.history);
    return states.filter((s) => STATE_TESTS[s](plan.history, v));
  };
}

// Constructed histories. Each overlays one boundary on a generated base and
// stays inside the grammar; the minimal ones keep production on a path every
// law accepts, so calibrations can bind to them.

const noRoles = <T>(): Record<Role, T | null> => ({ advisor: null, judgment: null, code: null, verifier: null, gitops: null });
const emptyJson = (): JsonLayer => ({ roles: noRoles<JsonRow>(), otherFamily: null, interrogate: null, arena: null, workTypes: [], workTypesAsTaskKeys: [], omitEmpty: false });
const emptyJsonUser = (): JsonUser => ({ form: 'json', ...emptyJson(), active: 'named', inactiveProfile: false, hosts: null, legacyDecoy: false });
const emptyMd = (): MdLayer => ({
  roles: noRoles<MdRow>(), otherFamily: null, interrogate: null, arena: null, workTypes: [],
  backticks: false, wtFirst: false, title: true, prose: false, crlf: false, header: 'ok', ending: 'blank',
});
const emptyAgents = (): AgentsLayer => ({ ...emptyMd(), placement: 'models', tight: false, decoyBefore: false, decoyAfter: false });
const md = (base: string, esc: { value: string; after: number } | null = null): MdCell => ({ base, esc });
const mdRow = (use: string, model: MdCell, effort: MdCell, alias = false): MdRow => ({ use, model, effort, alias });
const target = (base: string, esc: string | null = null, escOptions: EscOptsKind | null = null): JsonModelCell => ({ base, esc, escOptions });
const effortCell = (base: string, esc: string | null = null): JsonEffortCell => ({ base, esc });
function jsonRow(use: string, model: JsonModelCell | string, effort: JsonEffortCell | string, extra: Partial<JsonRow> = {}): JsonRow {
  return {
    use, model: typeof model === 'string' ? target(model) : model, effort: typeof effort === 'string' ? effortCell(effort) : effort,
    form: 'rule', after: 1, cellEffortAfter: 1, emptyRule: false, options: null, fallbacks: null, onAllFailed: null, alias: false, ...extra,
  };
}
const without = <T extends { name: string }>(list: T[], name: string): T[] => list.filter((w) => w.name !== name).slice(0, 2);
const jsonWithout = <T extends JsonLayer>(layer: T, name: string): T => ({ ...layer, workTypes: without(layer.workTypes, name), workTypesAsTaskKeys: without(layer.workTypesAsTaskKeys, name) });
const baseAfter = (h: History, fallback: number) => (h.user?.form === 'json' ? h.user.roles.code?.after : undefined) ?? h.orbit?.roles.code?.after ?? fallback;
const jsonUserOf = (base: History): JsonUser => ({ ...(base.user?.form === 'json' ? base.user : emptyJsonUser()), active: 'named' });
const readAgents = (base: History): AgentsLayer => {
  const a = base.agents ?? emptyAgents();
  return { ...a, placement: 'models', header: tableRead(a) ? a.header : 'ok' };
};

/** An AGENTS.md `code` row over a user `code` row: a hidden table shows the user's cells, a read one the table's. */
function agentsShape(shape: Partial<AgentsLayer>) {
  return (base: History): History => ({
    orbit: base.orbit && { ...base.orbit, roles: { ...base.orbit.roles, code: null } },
    agents: {
      ...emptyAgents(), backticks: base.agents?.backticks ?? false, crlf: base.agents?.crlf ?? false,
      roles: { ...noRoles<MdRow>(), advisor: mdRow('agents use', md('agents/b'), md('low')), code: mdRow('agents use', md('agents/a'), md('high')) },
      workTypes: [{ name: 'writing', ...mdRow('agents use', md('agents/a'), md('')) }],
      ...shape,
    },
    user: { ...jsonUserOf(base), roles: { ...noRoles<JsonRow>(), code: jsonRow('user use', 'user/b', 'max') } },
    viaCwd: base.viaCwd,
  });
}

const CONSTRUCTED: Record<string, { enters: State[]; build: (base: History) => History }> = {
  'agents-blank-over-user': {
    enters: ['agents-blank-over-user'],
    build: (base) => {
      const agents = readAgents(base);
      const user = jsonUserOf(base);
      return {
        ...base,
        orbit: base.orbit && jsonWithout(base.orbit, 'writing'),
        agents: { ...agents, workTypes: [{ name: 'writing', ...mdRow('', md(''), md('high')) }, ...without(agents.workTypes, 'writing')] },
        user: { ...jsonWithout(user, 'writing'), workTypes: [{ name: 'writing', ...jsonRow('user use', 'user/a', 'medium') }, ...without(user.workTypes, 'writing')] },
      };
    },
  },
  'role-cell-per-layer': {
    enters: ['role-cell-per-layer'],
    build: (base) => ({
      orbit: { ...emptyJson(), roles: { ...noRoles<JsonRow>(), judgment: jsonRow('', 'orbit/a', '') } },
      agents: { ...emptyAgents(), backticks: base.agents?.backticks ?? false, roles: { ...noRoles<MdRow>(), judgment: mdRow('', md(''), md('medium'), base.agents?.roles.judgment?.alias ?? false) } },
      user: { ...emptyJsonUser(), roles: { ...noRoles<JsonRow>(), judgment: jsonRow('user use', 'user/b', 'max') } },
      viaCwd: false,
    }),
  },
  'model-from-later-layer': {
    enters: ['model-from-later-layer'],
    build: (base) => {
      const orbit = jsonWithout(base.orbit ?? emptyJson(), 'data-tuning');
      const user = jsonWithout(jsonUserOf(base), 'data-tuning');
      return {
        ...base,
        orbit: { ...orbit, workTypes: [{ name: 'data-tuning', ...jsonRow('orbit use', '', '') }, ...orbit.workTypes] },
        agents: base.agents && { ...base.agents, workTypes: without(base.agents.workTypes, 'data-tuning') },
        user: { ...user, workTypes: [{ name: 'data-tuning', ...jsonRow('', 'user/a', 'low') }, ...user.workTypes] },
      };
    },
  },
  'panel-cells': {
    enters: ['panel-falls-through', 'panel-use-cell', 'panel-effort-cell'],
    build: (base) => ({
      ...base,
      orbit: { ...(base.orbit ?? emptyJson()), arena: { runners: [], judge: null } },
      agents: {
        ...readAgents(base),
        arena: { use: 'agents use', runners: [], judge: null, spaced: false, effort: 'high' },
        interrogate: { use: 'agents use', seats: ['code'], effort: 'low' },
      },
      user: { ...jsonUserOf(base), arena: { runners: [], judge: 'user/j@high' } },
    }),
  },
  'alias-row': {
    enters: ['alias-row'],
    build: (base) => {
      const agents = readAgents(base);
      return { ...base, agents: { ...agents, roles: { ...agents.roles, verifier: mdRow('agents use', md('agents/a'), md('low'), true) } } };
    },
  },
  'orbit-absent': { enters: ['orbit-absent'], build: (base) => ({ ...base, orbit: null }) },
  'agents-absent': { enters: ['agents-absent'], build: (base) => ({ ...base, agents: null }) },
  'user-absent': { enters: ['user-absent'], build: (base) => ({ ...base, user: null }) },
  'no-layers': { enters: ['no-layers'], build: () => ({ orbit: null, agents: null, user: null, viaCwd: false }) },
  'every-layer-present': {
    enters: ['every-layer-present'],
    build: (base) => ({ ...base, orbit: base.orbit ?? emptyJson(), agents: base.agents ?? emptyAgents(), user: base.user ?? emptyJsonUser() }),
  },
  'split-escalation': {
    enters: ['split-escalation'],
    build: (base) => {
      const agents = readAgents(base);
      const user = jsonUserOf(base);
      return {
        ...base,
        orbit: base.orbit && { ...base.orbit, roles: { ...base.orbit.roles, code: null } },
        agents: { ...agents, roles: { ...agents.roles, code: mdRow('', md(''), md('medium', { value: 'high', after: 3 })) } },
        user: { ...user, roles: { ...user.roles, code: jsonRow('', target('user/a', 'user/big'), '', { after: baseAfter(base, 2) }) } },
      };
    },
  },
  'agents-differing-n': {
    enters: ['agents-differing-n'],
    build: (base) => {
      const agents = readAgents(base);
      const n = Math.min(baseAfter(base, 1), MAX_AFTER - 1);
      return {
        ...base,
        orbit: base.orbit && jsonWithout(base.orbit, 'shader-math'),
        agents: {
          ...agents,
          workTypes: [{ name: 'shader-math', ...mdRow('agents use', md('agents/a', { value: 'agents/big', after: n }), md('high', { value: 'max', after: n + 1 })) }, ...without(agents.workTypes, 'shader-math')],
        },
      };
    },
  },
  'json-shared-rule': {
    enters: ['json-shared-rule'],
    build: (base) => ({
      orbit: { ...emptyJson(), roles: { ...noRoles<JsonRow>(), code: jsonRow('', target('orbit/a', 'orbit/big'), effortCell('low', 'high'), { after: baseAfter(base, 2) }) } },
      agents: null,
      user: null,
      viaCwd: false,
    }),
  },
  'shadowed-escalation': {
    enters: ['shadowed-escalation'],
    build: (base) => {
      const orbit = base.orbit ?? emptyJson();
      const user = jsonUserOf(base);
      return {
        ...base,
        orbit: { ...orbit, roles: { ...orbit.roles, gitops: jsonRow('', 'orbit/a', 'low') } },
        agents: base.agents && { ...base.agents, roles: { ...base.agents.roles, gitops: null } },
        user: { ...user, roles: { ...user.roles, gitops: jsonRow('', target('user/a', 'user/big'), effortCell('high', 'max'), { after: baseAfter(base, 1) }) } },
      };
    },
  },
  'escalation-options': {
    enters: ['escalation-options'],
    build: (base) => {
      const n = Math.min(baseAfter(base, 2), MAX_AFTER - 1);
      const user = jsonUserOf(base);
      return {
        ...base,
        orbit: { ...(base.orbit ?? emptyJson()), roles: { ...(base.orbit ?? emptyJson()).roles, code: jsonRow('', target('orbit/a', 'orbit/big', 'boost'), '', { options: 'mode', after: n }) } },
        agents: base.agents && { ...base.agents, roles: { ...base.agents.roles, code: null } },
        user: { ...user, roles: { ...user.roles, code: jsonRow('', target('user/a', 'user/big', 'mode'), 'low', { options: 'mode-flag', after: n + 1 }) } },
      };
    },
  },
  'options-only-rule': {
    enters: ['options-only-rule', 'shadowed-escalation'],
    build: (base) => {
      const user = jsonUserOf(base);
      return {
        ...base,
        orbit: { ...emptyJson(), roles: { ...noRoles<JsonRow>(), gitops: jsonRow('', target('orbit/a', null, 'mode'), 'low', { options: 'mode-flag', after: baseAfter(base, 2) }) } },
        agents: base.agents && { ...base.agents, roles: { ...base.agents.roles, gitops: null } },
        user: { ...user, roles: { ...user.roles, gitops: jsonRow('', target('user/a', 'user/big'), '', { after: 1 }) } },
      };
    },
  },
  // `orbit models set code orbit/a --escalate <n>:effort=high` over a user Effort, and a work type whose
  // project Model is only `escalate.model` over a user Model.
  'escalation-only-cell': {
    enters: ['escalation-only-cell'],
    build: (base) => {
      const n = baseAfter(base, 2);
      const orbit = jsonWithout(base.orbit ?? emptyJson(), 'writing');
      const user = jsonUserOf(base);
      return {
        ...base,
        orbit: {
          ...orbit,
          roles: { ...orbit.roles, code: jsonRow('', 'orbit/a', effortCell('', 'high'), { after: n }) },
          workTypes: [{ name: 'writing', ...jsonRow('', target('', 'orbit/big'), '', { form: 'cell', after: n }) }, ...orbit.workTypes],
        },
        agents: base.agents && { ...base.agents, roles: { ...base.agents.roles, code: null } },
        user: { ...user, roles: { ...user.roles, code: jsonRow('', 'user/a', 'max') } },
      };
    },
  },
  'json-cell-form': {
    enters: ['json-cell-form'],
    build: (base) => {
      const user = jsonWithout(jsonUserOf(base), 'docs-site');
      return {
        ...base,
        orbit: base.orbit && jsonWithout(base.orbit, 'docs-site'),
        agents: base.agents && { ...base.agents, workTypes: without(base.agents.workTypes, 'docs-site') },
        user: { ...user, workTypes: [{ name: 'docs-site', ...jsonRow('', target('user/a', 'user/big', 'boost'), effortCell('low', 'high'), { form: 'cell', after: 1, cellEffortAfter: 3 }) }, ...user.workTypes] },
      };
    },
  },
  'empty-rule': {
    enters: ['empty-rule'],
    build: (base) => ({
      ...base,
      orbit: { ...(base.orbit ?? emptyJson()), roles: { ...(base.orbit ?? emptyJson()).roles, advisor: jsonRow('', 'orbit/a', '', { emptyRule: true }) } },
      user: { ...jsonUserOf(base), roles: { ...jsonUserOf(base).roles, advisor: jsonRow('', 'user/a', 'low', { emptyRule: true, form: 'cell' }) } },
    }),
  },
  'user-only-work-type': {
    enters: ['user-only-work-type'],
    build: () => ({
      orbit: { ...emptyJson(), workTypes: [{ name: 'writing', ...jsonRow('orbit use', 'orbit/a', '') }] },
      agents: null,
      user: { ...emptyJsonUser(), workTypes: [{ name: 'docs-site', ...jsonRow('user use', 'user/a', '') }] },
      viaCwd: false,
    }),
  },
  'project-and-user-work-types': {
    enters: ['shared-work-type', 'both-project-sources', 'user-only-work-type'],
    build: (base) => {
      const wt = (name: string, t: 'orbit' | 'user') => ({ name, ...jsonRow(`${t} use`, `${t}/a`, '') });
      const mdWt = (name: string) => ({ name, ...mdRow('agents use', md('agents/b'), md('')) });
      return {
        ...base,
        orbit: { ...(base.orbit ?? emptyJson()), workTypes: [wt('writing', 'orbit'), wt('shader-math', 'orbit')], workTypesAsTaskKeys: [] },
        agents: { ...readAgents(base), workTypes: [mdWt('shader-math'), mdWt('data-tuning')] },
        user: { ...jsonUserOf(base), workTypes: [wt('docs-site', 'user'), wt('writing', 'user')], workTypesAsTaskKeys: [] },
      };
    },
  },
  decoys: {
    enters: ['spare-profile', 'agents-decoy-table'],
    build: (base) => ({
      ...base,
      agents: { ...(base.agents ?? emptyAgents()), decoyAfter: true, ending: base.agents?.ending === 'eof' ? 'blank' : base.agents?.ending ?? 'blank' },
      user: { ...jsonUserOf(base), inactiveProfile: true },
    }),
  },
  // A legacy models.md user file (rules.md:89 user profile; config.ts loadConfig) beside a shadowed Claude-path decoy.
  'legacy-user': {
    enters: ['legacy-user', 'legacy-decoy', 'seat-aliases'],
    build: (base) => ({
      ...base,
      user: {
        form: 'models-md',
        claudeDecoy: true,
        md: {
          ...emptyMd(),
          title: false,
          ending: 'eof',
          roles: {
            ...noRoles<MdRow>(),
            advisor: mdRow('user use', md('user/a'), md('high'), true),
            code: mdRow('', md('user/b', { value: 'user/big', after: 2 }), md('')),
            verifier: mdRow('', md('other-family'), md('')),
          },
          otherFamily: { use: '', entries: [], inherit: false, effort: 'low' },
          interrogate: { use: '', seats: ['hard', 'opus', 'user/s'], effort: '' },
          arena: { use: '', runners: ['sonnet'], judge: 'hard', spaced: true, effort: '' },
          workTypes: [{ name: 'writing', ...mdRow('user use', md('user/a'), md('low')) }],
        },
      },
    }),
  },
  'claude-legacy-user': {
    enters: ['claude-legacy-user'],
    build: (base) => ({
      ...base,
      user: {
        form: 'claude-md',
        claudeDecoy: false,
        md: { ...emptyMd(), roles: { ...noRoles<MdRow>(), judgment: mdRow('', md('user/a'), md('max')) }, workTypes: [{ name: 'docs-site', ...mdRow('', md(''), md('low')) }] },
      },
    }),
  },
  'active-absent': {
    enters: ['active-absent', 'hosts-present', 'legacy-decoy'],
    build: (base) => {
      const user = jsonUserOf(base);
      return { ...base, user: { ...user, active: 'absent', hosts: ['claude', 'codex'], legacyDecoy: true, roles: { ...user.roles, code: jsonRow('user use', 'user/a', 'high') } } };
    },
  },
  'active-missing': {
    enters: ['active-missing'],
    build: (base) => {
      const user = jsonUserOf(base);
      return { ...base, user: { ...user, active: 'missing', roles: { ...user.roles, code: jsonRow('user use', 'user/a', 'high') }, otherFamily: { entries: ['userx'], inherit: false, effort: 'low' } } };
    },
  },
  'json-bare': {
    enters: ['json-bare'],
    build: (base) => {
      const user = jsonUserOf(base);
      return { ...base, orbit: { ...emptyJson(), omitEmpty: true }, user: { ...user, omitEmpty: true, roles: { ...user.roles, code: jsonRow('', '', 'high') } } };
    },
  },
  'json-task-keys': {
    enters: ['task-key-work-type', 'task-key-shadowed', 'json-alias-key'],
    build: (base) => {
      const orbit = base.orbit ?? emptyJson();
      const user = jsonWithout(jsonUserOf(base), 'writing');
      return {
        ...base,
        orbit: {
          ...orbit,
          roles: { ...orbit.roles, judgment: jsonRow('orbit use', 'orbit/a', '', { alias: true }) },
          workTypes: [{ name: 'shader-math', ...jsonRow('orbit use', 'orbit/a', '') }],
          workTypesAsTaskKeys: [{ name: 'writing', ...jsonRow('', 'orbit/a', '') }, { name: 'shader-math', ...jsonRow('', 'orbit/b', 'max') }],
        },
        agents: base.agents && { ...base.agents, workTypes: base.agents.workTypes.filter((w) => w.name !== 'writing' && w.name !== 'shader-math') },
        user: { ...user, workTypes: [{ name: 'writing', ...jsonRow('user use', 'user/b', 'low') }, ...user.workTypes] },
      };
    },
  },
  'seat-aliases': {
    enters: ['seat-aliases'],
    build: (base) => ({
      ...base,
      orbit: base.orbit && { ...base.orbit, interrogate: null, arena: null },
      agents: {
        ...readAgents(base),
        interrogate: { use: '', seats: ['opus', 'hard', 'agents/s'], effort: '' },
        arena: { use: '', runners: ['sonnet', 'hard'], judge: 'hard', spaced: false, effort: '' },
      },
      user: { ...jsonUserOf(base), arena: { runners: ['hard'], judge: 'sonnet' }, interrogate: ['inherit', 'hard'] },
    }),
  },
  'via-cwd': { enters: ['via-cwd'], build: (base) => ({ ...base, viaCwd: true }) },
  // A project's provider verifier over an AGENTS.md `other-family, inherit`, and an onAllFailed on a blank Model.
  'policy-off-model-layer': {
    enters: ['policy-off-model-layer'],
    build: (base) => {
      const orbit = base.orbit ?? emptyJson();
      const agents = readAgents(base);
      const user = jsonUserOf(base);
      return {
        ...base,
        orbit: { ...orbit, roles: { ...orbit.roles, verifier: jsonRow('', 'orbit/a', ''), gitops: jsonRow('', '', '', { onAllFailed: 'hold' }) } },
        agents: { ...agents, roles: { ...agents.roles, verifier: mdRow('', md('other-family, inherit'), md('')), gitops: null } },
        user: { ...user, roles: { ...user.roles, gitops: jsonRow('', 'user/a', '') } },
      };
    },
  },
  'row-extras': {
    enters: ['empty-options-first', 'fallbacks-two-layers', 'verifier-family-json', 'on-all-failed-explicit'],
    build: (base) => {
      const user = jsonUserOf(base);
      return {
        ...base,
        orbit: {
          ...emptyJson(),
          roles: {
            ...noRoles<JsonRow>(),
            verifier: jsonRow('', 'other-family', ''),
            code: jsonRow('', 'orbit/a', '', { options: 'empty', fallbacks: [] }),
            gitops: jsonRow('', '', '', { fallbacks: ['orbit/f'] }),
          },
        },
        agents: { ...readAgents(base), roles: { ...noRoles<MdRow>(), verifier: mdRow('', md('other-family, inherit'), md('')) } },
        user: {
          ...user,
          roles: {
            ...user.roles,
            code: jsonRow('', 'user/a', '', { options: 'mode-flag', fallbacks: ['user/f', 'user/g'], onAllFailed: 'hold' }),
            gitops: jsonRow('', 'user/b', '', { fallbacks: ['user/g'], options: 'mode' }),
            advisor: jsonRow('', 'user/a', '', { onAllFailed: 'inherit' }),
          },
        },
      };
    },
  },
};

const AGENTS_SHAPES: Record<string, { enters: State[]; shape: Partial<AgentsLayer> }> = {
  'agents-no-workflow': { enters: ['agents-unread-placement'], shape: { placement: 'no-workflow' } },
  'agents-no-models': { enters: ['agents-unread-placement'], shape: { placement: 'no-models' } },
  'agents-after-section-end': { enters: ['agents-unread-placement'], shape: { placement: 'after-section-end', tight: true } },
  'agents-models-empty-then-sub': { enters: ['agents-unread-placement'], shape: { placement: 'models-empty-then-sub', tight: true } },
  'agents-wrong-header': { enters: ['agents-unread-header'], shape: { header: 'wrong-header' } },
  'agents-short-divider': { enters: ['agents-unread-header'], shape: { header: 'short-divider' } },
  'agents-bad-divider': { enters: ['agents-unread-header'], shape: { header: 'bad-divider' } },
  'agents-no-header': { enters: ['agents-unread-header'], shape: { header: 'no-header', tight: true } },
  'agents-heading-end': { enters: ['agents-table-end'], shape: { ending: 'heading' } },
  'agents-terminator-lead': { enters: ['agents-terminator'], shape: { ending: 'no-lead-pipe' } },
  'agents-terminator-kebab': { enters: ['agents-terminator'], shape: { ending: 'non-kebab' } },
  'agents-terminator-short': { enters: ['agents-terminator'], shape: { ending: 'short-row' } },
  'agents-tight': { enters: ['agents-tight'], shape: { tight: true, title: false } },
  'agents-decoy-before': { enters: ['agents-decoy-table'], shape: { decoyBefore: true, prose: true, crlf: true, header: 'decoy-first' } },
};
for (const [name, { enters, shape }] of Object.entries(AGENTS_SHAPES)) CONSTRUCTED[name] = { enters, build: agentsShape(shape) };

function histories(names: string[], states: readonly State[], runs: number) {
  return {
    arbitrary: historyArb,
    runs,
    fixedSeeds: [20261207],
    bases: 2,
    states,
    constructed: names.map((name) => ({ name, enters: CONSTRUCTED[name].enters.filter((s) => states.includes(s)), build: CONSTRUCTED[name].build })),
  };
}

// Driver. It writes the layers as their real files under a temp HOME and a
// temp project (a minimal valid `.git`, so `projectRoot` stops there), calls
// production, and removes both directories. Paths are recorded with the temp
// roots masked, and source paths become layer names, so traces replay.

function jsonAssignment(t: Layer, row: JsonRow, omitEmpty: boolean): Record<string, unknown> {
  const m = row.model;
  const e = row.effort;
  const modelPart = m.esc !== null || m.escOptions !== null;
  const parts = { ...(m.esc !== null ? { target: m.esc } : {}), ...(m.escOptions ? { options: escOptionsOf(t, m.escOptions) } : {}) };
  const any = modelPart || e.esc !== null || row.emptyRule;
  const escalate = !any ? undefined
    : row.form === 'rule' ? { after: row.after, ...parts, ...(e.esc !== null ? { effort: e.esc } : {}) }
      : { ...(modelPart ? { model: { after: row.after, ...parts } } : {}), ...(e.esc !== null ? { effort: { after: row.cellEffortAfter, effort: e.esc } } : {}) };
  return {
    ...(m.base || !omitEmpty ? { target: m.base } : {}),
    ...(e.base ? { effort: e.base } : {}),
    ...(row.use ? { use: row.use } : {}),
    ...(row.options ? { options: rowOptionsOf(t, row.options) } : {}),
    ...(row.fallbacks ? { fallbacks: row.fallbacks } : {}),
    ...(row.onAllFailed ? { onAllFailed: row.onAllFailed } : {}),
    ...(escalate ? { escalate } : {}),
  };
}
function profileJson(t: Layer, layer: JsonLayer) {
  const tasks: Record<string, unknown> = {};
  const panels: Record<string, unknown> = {};
  for (const role of ROLES) {
    const row = layer.roles[role];
    if (row) tasks[row.alias ? ALIASES[role]! : role] = jsonAssignment(t, row, layer.omitEmpty);
  }
  if (layer.otherFamily) {
    panels['other-family'] = otherFamilyList(layer.otherFamily);
    if (layer.otherFamily.effort) tasks['other-family'] = { ...(layer.omitEmpty ? {} : { target: '' }), effort: layer.otherFamily.effort };
  }
  for (const k of layer.workTypesAsTaskKeys) tasks[k.name] = jsonAssignment(t, k, layer.omitEmpty);
  if (layer.interrogate) panels.interrogate = [...layer.interrogate];
  if (layer.arena) {
    panels.arena = { ...(layer.arena.runners.length ? { runners: [...layer.arena.runners] } : {}), ...(layer.arena.judge !== null ? { judge: layer.arena.judge } : {}) };
  }
  const workTypes = layer.workTypes.map((w) => ({ name: w.name, ...jsonAssignment(t, w, layer.omitEmpty), ...(w.use || !layer.omitEmpty ? { use: w.use } : {}) }));
  const keep = (empty: boolean) => !empty || !layer.omitEmpty;
  return {
    ...(keep(Object.keys(tasks).length === 0) ? { tasks } : {}),
    ...(keep(Object.keys(panels).length === 0) ? { panels } : {}),
    ...(keep(workTypes.length === 0) ? { workTypes } : {}),
  };
}
const SPARE_PROFILE = {
  tasks: Object.fromEntries(ROLES.map((role) => [role, { target: 'spare/x', effort: 'max', use: 'spare use', escalate: { after: 1, target: 'spare/big' } }])),
  panels: { 'other-family': ['sparex'], interrogate: ['code'], arena: { judge: 'code' } },
  workTypes: [{ name: 'spare-only', use: 'spare use', target: 'spare/y' }],
};
function userConfigJson(u: JsonUser) {
  const own = u.active === 'absent' || u.active === 'blank' ? 'default' : 'work';
  const activeProfile = { named: { activeProfile: 'work' }, absent: {}, blank: { activeProfile: '  ' }, missing: { activeProfile: 'gone' } }[u.active];
  return {
    ...(u.omitEmpty ? {} : { version: 1 }),
    ...(u.hosts ? { hosts: u.hosts } : {}),
    ...activeProfile,
    profiles: { [own]: profileJson('user', u), ...(u.inactiveProfile ? { spare: SPARE_PROFILE } : {}) },
  };
}

const HEAD = '| Task | Use for | Model | Effort |';
const WRONG_HEAD = '| Task | Use for | Model | Notes |';
const DIV = '| --- | --- | --- | --- |';
const DECOY_ROWS = ['| code | decoy use | decoy/x | max |', '| decoy-type | decoy use | decoy/y | low |'];
const DECOY_TABLE = [HEAD, DIV, ...DECOY_ROWS];
const HEADERS: Record<Header, string[]> = {
  ok: [HEAD, DIV],
  aligned: [HEAD, '| :--- | :---: | ---: | --- |'],
  'decoy-first': [WRONG_HEAD, DIV, ...DECOY_ROWS, '', HEAD, DIV],
  'wrong-header': [WRONG_HEAD, DIV],
  'short-divider': [HEAD, '| --- | --- | --- |'],
  'bad-divider': [HEAD, '| --- | -- | --- | --- |'],
  'no-header': [],
};
// Each terminator ends the table; the decoy row after it must never be read.
const ENDINGS: Record<Ending, string[]> = {
  blank: [''],
  eof: [],
  subsection: ['### Notes', 'Prose.', ''],
  heading: ['## Next', 'Prose.', ''],
  'short-row': ['| decoy | decoy use | decoy/x |', DECOY_ROWS[0], ''],
  'non-kebab': ['| Not Kebab | decoy use | decoy/x | max |', DECOY_ROWS[0], ''],
  'no-lead-pipe': ['decoy-type | decoy use | decoy/x | max |', DECOY_ROWS[0], ''],
  'no-trail-pipe': ['| decoy-type | decoy use | decoy/x | max', DECOY_ROWS[0], ''],
};

function cellText(cell: MdCell, backticks: boolean): string {
  if (cell.base === '') return '';
  if (cell.esc) return `${cell.base}, ${cell.esc.value} after ${cell.esc.after} failed tries`;
  return backticks ? `\`${cell.base}\`` : cell.base;
}
function mdRowsText(m: MdLayer): string[] {
  const name = (n: string) => (m.backticks ? `\`${n}\`` : n);
  const line = (task: string, use: string, modelCell: string, effort: string) => `| ${name(task)} | ${use} | ${modelCell} | ${effort} |`;
  const roleLines = ROLES.flatMap((role) => {
    const row = m.roles[role];
    return row ? [line(row.alias ? ALIASES[role]! : role, row.use, cellText(row.model, m.backticks), cellText(row.effort, m.backticks))] : [];
  });
  const panelLines = [
    ...(m.otherFamily ? [line('other-family', m.otherFamily.use, listText(otherFamilyList(m.otherFamily)), m.otherFamily.effort)] : []),
    ...(m.interrogate ? [line('interrogate', m.interrogate.use, listText(m.interrogate.seats), m.interrogate.effort)] : []),
    ...(m.arena ? [line('arena', m.arena.use, listText([
      ...m.arena.runners,
      ...(m.arena.judge !== null ? [m.arena.spaced ? `judge = ${m.arena.judge}` : `judge=${m.arena.judge}`] : []),
    ]), m.arena.effort)] : []),
  ];
  const workTypeLines = m.workTypes.map((w) => line(w.name, w.use, cellText(w.model, m.backticks), cellText(w.effort, m.backticks)));
  return m.wtFirst ? [...workTypeLines, ...roleLines, ...panelLines] : [...roleLines, ...panelLines, ...workTypeLines];
}
const tableLines = (m: MdLayer) => [...(m.prose ? ['Rows below.', ''] : []), ...HEADERS[m.header], ...mdRowsText(m), ...ENDINGS[m.ending]];
const eol = (m: MdLayer) => (m.crlf ? '\r\n' : '\n');
const legacyMarkdown = (m: MdLayer) => [...(m.title ? ['Written by /orbit:setup.', ''] : []), ...tableLines(m)].join(eol(m));

function agentsMarkdown(a: AgentsLayer): string {
  const gap = a.tight ? [] : [''];
  const land = a.tight ? [] : ['- Land: pr', ''];
  const table = tableLines(a);
  const body: Record<Placement, string[]> = {
    models: ['## Workflow', ...gap, ...land, '### Models', ...gap, ...table],
    'no-workflow': ['## Setup', ...gap, '### Models', ...gap, ...table],
    'no-models': ['## Workflow', ...gap, '### Other', ...gap, ...table],
    'after-section-end': ['## Workflow', ...gap, ...land, '## Next', ...gap, '### Models', ...gap, ...table],
    'models-empty-then-sub': ['## Workflow', ...gap, '### Models', ...gap, '### Notes', ...gap, ...table],
  };
  return [
    ...(a.title ? ['# Project', ''] : []),
    ...(a.decoyBefore ? ['## Old', '', '### Models', '', ...DECOY_TABLE, ''] : []),
    ...body[a.placement],
    ...(a.decoyAfter && a.ending !== 'eof' ? ['## Elsewhere', '', ...DECOY_TABLE, ''] : []),
  ].join(eol(a));
}

function writeUser(home: string, u: UserLayer): void {
  const orbitDir = join(home, '.config', 'orbit');
  const claudeDir = join(home, '.claude', 'rules');
  const decoy = DECOY_TABLE.join('\n');
  if (u.form === 'json') {
    mkdirSync(orbitDir, { recursive: true });
    writeFileSync(join(orbitDir, 'config.json'), JSON.stringify(userConfigJson(u)));
    if (u.legacyDecoy) writeFileSync(join(orbitDir, 'models.md'), decoy);
  } else if (u.form === 'models-md') {
    mkdirSync(orbitDir, { recursive: true });
    writeFileSync(join(orbitDir, 'models.md'), legacyMarkdown(u.md));
    if (u.claudeDecoy) {
      mkdirSync(claudeDir, { recursive: true });
      writeFileSync(join(claudeDir, 'orbit-models.md'), decoy);
    }
  } else {
    mkdirSync(claudeDir, { recursive: true });
    writeFileSync(join(claudeDir, 'orbit-models.md'), legacyMarkdown(u.md));
  }
}

interface World { home: string; proj: string; label: (source: string) => string; mask: (text: string) => string; release: () => void }
function writeWorld(h: History): World {
  const home = mkdtempSync(join(tmpdir(), 'orbit-merge-home-'));
  const proj = mkdtempSync(join(tmpdir(), 'orbit-merge-proj-'));
  const release = () => {
    rmSync(home, { recursive: true, force: true });
    rmSync(proj, { recursive: true, force: true });
  };
  try {
    mkdirSync(join(proj, '.git', 'objects'), { recursive: true });
    mkdirSync(join(proj, '.git', 'refs'));
    writeFileSync(join(proj, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    if (h.user) writeUser(home, h.user);
    if (h.agents) writeFileSync(join(proj, 'AGENTS.md'), agentsMarkdown(h.agents));
    if (h.orbit) {
      mkdirSync(join(proj, '.orbit'));
      writeFileSync(join(proj, '.orbit', 'config.json'), JSON.stringify(profileJson('orbit', h.orbit)));
    }
  } catch (error) {
    release();
    throw error;
  }
  const roots: Array<[string, string]> = [
    ...[...new Set([proj, realpathSync(proj)])].map((root): [string, string] => [root, '<proj>']),
    ...[...new Set([home, realpathSync(home)])].map((root): [string, string] => [root, '<home>']),
  ].sort((x, y) => y[0].length - x[0].length);
  const mask = (text: string) => roots.reduce((acc, [root, name]) => acc.replaceAll(root, name), text);
  const layerOf = new Map<string, string>([
    ['default', 'default'], [HOME_CONFIG, 'user'], [HOME_MODELS_MD, 'user'], [HOME_CLAUDE_MD, 'user'], [PROJ_AGENTS, 'agents'], [PROJ_ORBIT, 'orbit'],
  ]);
  return { home, proj, label: (source) => layerOf.get(mask(source)) ?? mask(source), mask, release };
}

interface ObservedRow {
  task: string; kind: string; use: string; target: string; targetSource: string; effort: string; effortSource: string;
  options: unknown; fallbacks: unknown; onAllFailed: unknown; userTarget: unknown; userEffort: unknown; entries: unknown; judge: unknown;
}
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

function profileView(p: ProfileConfig): ProfileView {
  const cell = (a?: { use?: string; target?: string; effort?: string }) => ({ use: a?.use ?? '', model: a?.target ?? '', effort: a?.effort ?? '' });
  return {
    roles: Object.fromEntries(ROLES.map((role) => [role, cell(p.tasks[role])])),
    otherFamily: { entries: p.panels['other-family'] ?? [], effort: p.tasks['other-family']?.effort ?? '' },
    interrogate: p.panels.interrogate ?? [],
    arena: { runners: p.panels.arena?.runners ?? [], judge: p.panels.arena?.judge ?? '' },
    workTypes: p.workTypes.map((w) => ({ name: w.name, ...cell(w) })),
  };
}

function driver(plan: Plan, observe: (checkpoint: string, value: unknown) => void): void {
  const h = plan.history;
  const world = writeWorld(h);
  // projectRoot() runs git in process.cwd(), so the default project is this one.
  const cwd = h.viaCwd ? vi.spyOn(process, 'cwd').mockReturnValue(world.proj) : null;
  try {
    const r = cwd ? getEffectiveAssignments(world.home) : getEffectiveAssignments(world.home, world.proj);
    const path = (p: string | undefined) => (p === undefined ? null : world.mask(p));
    observe('rows', r.rows.map((row): ObservedRow => ({
      task: row.task, kind: row.kind, use: row.use, target: row.target, targetSource: world.label(row.targetSource),
      effort: row.effort, effortSource: world.label(row.effortSource),
      options: row.options ?? null, fallbacks: row.fallbacks ?? null, onAllFailed: row.onAllFailed ?? null,
      userTarget: row.userTarget ?? null, userEffort: row.userEffort ?? null, entries: row.entries ?? null, judge: row.judge ?? null,
    })));
    const active = r.config.profiles[r.config.activeProfile];
    observe('loaded', {
      configPath: world.mask(r.configPath),
      source: path(r.source),
      migratedFrom: path(r.migratedFrom),
      legacyError: 'legacyConfigError' in r,
      activeProfile: r.activeProfile,
      hosts: r.hosts ?? null,
      config: {
        version: r.config.version ?? null,
        activeProfile: r.config.activeProfile ?? null,
        hosts: r.config.hosts ?? null,
        profiles: Object.keys(r.config.profiles).sort(),
        active: active ? profileView(active) : null,
      },
      project: { root: world.mask(r.project.root), agentsPath: path(r.project.agentsPath), orbitPath: path(r.project.orbitPath), error: r.project.projectConfigError ?? null },
    } satisfies Loaded);
  } catch (error) {
    observe('error', world.mask(message(error)));
  } finally {
    cwd?.mockRestore();
    world.release();
  }
}

function escalationDriver(plan: Plan, observe: (checkpoint: string, value: unknown) => void): void {
  const world = writeWorld(plan.history);
  try {
    observe('escalation', plan.probes.map(({ task, tries }) => {
      try {
        const r = resolveTask({ task, tries, home: world.home, projectDir: world.proj });
        const picked = r.mode === 'inherit' ? 'inherit'
          : r.mode === 'alias' ? (r.alias ?? '')
            : r.target ? `${r.target.providerInstanceId}/${r.target.model}` : `mode ${r.mode}`;
        const options = r.target ? Object.fromEntries(r.target.options.map((o) => [o.id, o.value])) : null;
        return { task, tries, target: picked, effort: r.requestedEffort ?? '', options };
      } catch (error) {
        return { task, tries, error: world.mask(message(error)) };
      }
    }));
  } finally {
    world.release();
  }
}

// Checks. Each compares one checkpoint with the model and names its law. A
// seat spelled by a role alias may show as written or as its role, so seat
// fields of interrogate and arena compare by role on both sides.

const LAW = {
  cell: 'per-cell precedence',
  source: 'source',
  escalation: 'escalation travels with its cell',
  rows: 'row set and order',
  noThrow: 'no throw on valid input',
  extras: 'row extras',
  loaded: 'the result reports what was loaded',
} as const;

const canonSeat = (seat: unknown) => (typeof seat === 'string' ? ALIAS_ROLE.get(seat) ?? seat : seat);
const canonText = (text: unknown) => (typeof text === 'string' ? text.replace(/\b(?:plan|hard|verify|fast)\b/g, (alias) => ALIAS_ROLE.get(alias)!) : text);
const canonSeats = (list: unknown) => (Array.isArray(list) ? list.map(canonSeat) : list);
function canonRow<T extends { task: string }>(row: T): T {
  if (row.task !== 'interrogate' && row.task !== 'arena') return row;
  const r = row as T & Partial<Record<'target' | 'userTarget' | 'entries' | 'judge', unknown>>;
  return { ...row, target: canonText(r.target), userTarget: canonText(r.userTarget), entries: canonSeats(r.entries), ...('judge' in r ? { judge: canonSeat(r.judge) } : {}) };
}
function canonLoaded(l: Loaded): Loaded {
  const a = l.config?.active;
  return a ? { ...l, config: { ...l.config, active: { ...a, interrogate: canonSeats(a.interrogate) as string[], arena: { runners: canonSeats(a.arena?.runners) as string[], judge: canonSeat(a.arena?.judge) as string } } } } : l;
}

function observed(observations: ReadonlyArray<Observation>, checkpoint: string): unknown {
  return observations.find((o) => o.checkpoint === checkpoint)?.value;
}
const stable = (value: unknown): string => JSON.stringify(value, (_k, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v));
function firstDifference(actual: unknown, owed: unknown, path = ''): string | null {
  if (stable(actual) === stable(owed)) return null;
  if (actual && owed && typeof actual === 'object' && typeof owed === 'object' && !Array.isArray(owed)) {
    for (const key of new Set([...Object.keys(owed), ...Object.keys(actual)])) {
      const found = firstDifference((actual as Record<string, unknown>)[key], (owed as Record<string, unknown>)[key], path ? `${path}.${key}` : key);
      if (found) return found;
    }
  }
  return `${path || 'value'}: got ${JSON.stringify(actual)}, owed ${JSON.stringify(owed)}`;
}

function checkRowFields(law: string, fields: (row: ExpectedRow) => ReadonlyArray<keyof ObservedRow & keyof ExpectedRow>) {
  return (_plan: Plan, observations: ReadonlyArray<Observation>, expected: Expected) => {
    const error = observed(observations, 'error');
    if (error !== undefined) return violation('rows', `getEffectiveAssignments threw: ${String(error)}`, law);
    const rows = (observed(observations, 'rows') ?? []) as ObservedRow[];
    const actual: Record<string, unknown> = {};
    const owed: Record<string, unknown> = {};
    for (const e of expected.rows) {
      const keys = fields(e);
      const pick = (row: ObservedRow | ExpectedRow) => { const c = canonRow(row) as unknown as Record<string, unknown>; return Object.fromEntries(keys.map((f) => [f, c[f]])); };
      const row = rows.find((r) => r.task === e.task);
      actual[e.task] = row ? pick(row) : 'missing';
      owed[e.task] = pick(e);
    }
    return differs('rows', law, actual, owed, firstDifference(actual, owed) ?? 'rows differ') ?? pass;
  };
}

function checkEscalation(_plan: Plan, observations: ReadonlyArray<Observation>, expected: Expected) {
  const actual = (observed(observations, 'escalation') ?? []) as Array<Record<string, unknown>>;
  const label = (p: Record<string, unknown>) => `${String(p.task)} at tries ${String(p.tries)}`;
  const at = (p: Record<string, unknown>) => ('error' in p ? `threw ${String(p.error)}` : `${String(p.target)} @ ${String(p.effort) || '(none)'} ${JSON.stringify(p.options)}`);
  const firstBad = expected.probes.findIndex((p, i) => stable(actual[i]) !== stable(p));
  const difference = firstBad < 0 ? 'probes differ'
    : `${label({ ...expected.probes[firstBad] })}: got ${actual[firstBad] ? at(actual[firstBad]) : 'nothing'}, owed ${at({ ...expected.probes[firstBad] })}`;
  return differs('escalation', LAW.escalation, actual, expected.probes, difference) ?? pass;
}

const keepsOrder = (sequence: string[], order: string[]) => JSON.stringify(sequence.filter((n) => order.includes(n))) === JSON.stringify(order);

function checkRows(_plan: Plan, observations: ReadonlyArray<Observation>, expected: Expected) {
  const error = observed(observations, 'error');
  if (error !== undefined) return violation('rows', `getEffectiveAssignments threw: ${String(error)}`, LAW.rows);
  const rows = (observed(observations, 'rows') ?? []) as ObservedRow[];
  const { orbit, agents, userOnly } = expected.order;
  const project = [...new Set([...orbit, ...agents])];
  const seen = rows.map((r) => `${r.kind}:${r.task}`);
  const fail = (difference: string) => violation('rows', difference, LAW.rows, {
    actual: seen,
    expected: { roles: ROLES, panels: PANEL_SPECS.map((p) => p.task), project: { orbit, agents }, userOnly },
  });
  const sameSet = (got: string[], want: readonly string[]) => got.length === want.length && want.every((w) => got.includes(w));
  if (rows.length !== ROLES.length + PANEL_SPECS.length + project.length + userOnly.length) return fail(`${rows.length} rows, owed ${8 + project.length + userOnly.length}`);
  const roles = rows.slice(0, 5);
  const panels = rows.slice(5, 8);
  const types = rows.slice(8);
  if (!roles.every((r) => r.kind === 'task') || !sameSet(roles.map((r) => r.task), ROLES)) return fail('the first 5 rows are not the 5 roles');
  if (!panels.every((r) => r.kind === 'panel') || !sameSet(panels.map((r) => r.task), PANEL_SPECS.map((p) => p.task))) return fail('rows 6-8 are not the 3 panels');
  if (!types.every((r) => r.kind === 'work-type')) return fail('a row after the panels is not a work type');
  const projectSeen = types.slice(0, project.length).map((r) => r.task);
  const userSeen = types.slice(project.length).map((r) => r.task);
  if (!sameSet(projectSeen, project)) return fail(`project rows ${JSON.stringify(projectSeen)}, owed the set ${JSON.stringify(project)}`);
  const orbitLeads = keepsOrder(projectSeen, orbit) && keepsOrder(projectSeen, agents.filter((n) => !orbit.includes(n)));
  const agentsLead = keepsOrder(projectSeen, agents) && keepsOrder(projectSeen, orbit.filter((n) => !agents.includes(n)));
  if (!orbitLeads && !agentsLead) return fail(`project rows ${JSON.stringify(projectSeen)} break a source's table order`);
  if (JSON.stringify(userSeen) !== JSON.stringify(userOnly)) return fail(`user-only rows ${JSON.stringify(userSeen)}, owed ${JSON.stringify(userOnly)}`);
  return pass;
}

function checkNoThrow(_plan: Plan, observations: ReadonlyArray<Observation>) {
  const error = observed(observations, 'error');
  if (error !== undefined) return violation('rows', `getEffectiveAssignments threw: ${String(error)}`, LAW.noThrow);
  if (!Array.isArray(observed(observations, 'rows'))) return violation('rows', 'no rows were returned', LAW.noThrow);
  return pass;
}

function checkLoaded(_plan: Plan, observations: ReadonlyArray<Observation>, expected: Expected) {
  const error = observed(observations, 'error');
  if (error !== undefined) return violation('loaded', `getEffectiveAssignments threw: ${String(error)}`, LAW.loaded);
  const actual = canonLoaded(observed(observations, 'loaded') as Loaded);
  const owed = canonLoaded(expected.loaded);
  return differs('loaded', LAW.loaded, actual, owed, firstDifference(actual, owed) ?? 'loaded differs') ?? pass;
}

function corruptAt<T>(checkpoint: string, change: (value: T) => T) {
  return (trace: ReadonlyArray<Observation>) => trace.map((o) => (o.checkpoint === checkpoint ? { ...o, value: change(o.value as T) } : o));
}
const editRow = (task: string, edit: Partial<ObservedRow>) => corruptAt<ObservedRow[]>('rows', (rows) => rows.map((r) => (r.task === task ? { ...r, ...edit } : r)));

const resolvePlan = (history: History): Plan => ({ history, probes: probesOf(history) });

const SHARED_LIMITS = 'Not generated: malformed files (bad JSON, wrong shapes, a wrong version, a non-object profile), duplicate Models rows, invalid panel seats, an escalation with an empty value, provider-native effort tokens and bare model aliases as role Models; so projectConfigError, legacyConfigError and the duplicate-row error are judged only absent. Values come from small per-layer pools (two targets, one escalated target, the five standard efforts, n from 1 to 4, four work-type names, three option sets). Not observed: the escalate field\'s shape.';

const CELL_STATES = [
  'agents-blank-over-user', 'role-cell-per-layer', 'model-from-later-layer', 'panel-falls-through', 'panel-use-cell', 'panel-effort-cell', 'alias-row',
  'orbit-absent', 'agents-absent', 'user-absent', 'no-layers', 'spare-profile', 'agents-decoy-table',
  'agents-unread-placement', 'agents-unread-header', 'agents-terminator', 'agents-table-end', 'agents-tight',
  'legacy-user', 'claude-legacy-user', 'legacy-decoy', 'active-absent', 'hosts-present', 'active-missing',
  'task-key-work-type', 'task-key-shadowed', 'json-alias-key', 'seat-aliases', 'via-cwd', 'escalation-only-cell',
] as const satisfies readonly State[];
oracleProperty<History, Expected, Plan>({
  id: 'models-merge-cell-precedence',
  owns: ['src/config.ts#getEffectiveAssignments', 'src/config.ts#rowsToProfile'],
  law: {
    statement: 'For every role, panel and work-type row and every cell (Model, Use for, Effort), the effective value is the first non-blank value from .orbit/config.json, then the AGENTS.md `## Workflow` > `### Models` table, then the user\'s active profile (config.json, else the legacy models.md), else the default: Model `inherit` (other-family `inherit`, interrogate `judgment, other-family`, arena runners judgment, code and judge other-family), a role\'s built-in Use for or a work type\'s own name, blank Effort. A Model or Effort cell that holds only an escalation (a JSON `escalate` part on a blank base) is non-blank: it is chosen, with its base blank (Model `inherit`, Effort none). A table outside `### Models` of `## Workflow`, under another header or divider, or after a line that ends the table is no layer; a JSON `tasks` key that names a work type is that work type unless the layer\'s workTypes names it, and a role key may be its alias. A panel\'s Use for is always its built-in text, interrogate and arena always have a blank Effort, and a seat spelled by a legacy role alias may show as written or as its role.',
    authority: `plugin/rules.md:89 ("Each cell comes from the project's .orbit/config.json, else its AGENTS.md table, else that user-wide profile, else the default. An empty cell, a missing row and a missing table all fall through to the next source.") and :95 ("For a row in both tables, resolve Use for, Model and Effort cell by cell."). ${AUTHOR}: every cell of every row merges this way. ${LEAD}, from rules.md:89 ("A work type's cell may add \`, <value> after <n> failed tries\`": the escalation is part of the cell's value): a cell holding only an escalation is non-blank. Panel Use for, under rules.md:95 ("Panels name their roles, so they never take a work type"; the JSON config has no field for it). interrogate and arena Effort, under docs/guide/08-make-it-fit.md:64 and docs/cli.md:80 (each seat takes @<effort>; the CLI refuses --effort on them). Seat aliases, under docs/cli.md:54 ("Legacy aliases plan, hard, verify, and fast also resolve"), which names no spelling for orbit models list.`,
    limits: `${SHARED_LIMITS} Arena's Model is one cell shown as \`runners=[...] judge=...\`, so a cell naming only a judge keeps the default runners. AGENTS.md drops an Effort or Use for cell on a panel row without a warning; whether it should warn is not judged. A work type with no Model cell shows \`inherit\`; whether the lead then runs it on \`code\` (rules.md:95, "A work type's empty Model is the code model") is outside this oracle. Whether a seat alias shows as written or as its role is not judged.`,
  },
  histories: histories([
    'agents-blank-over-user', 'role-cell-per-layer', 'model-from-later-layer', 'panel-cells', 'alias-row', 'orbit-absent', 'agents-absent', 'user-absent', 'no-layers', 'decoys',
    ...Object.keys(AGENTS_SHAPES), 'legacy-user', 'claude-legacy-user', 'active-absent', 'active-missing', 'json-task-keys', 'seat-aliases', 'via-cwd', 'escalation-only-cell',
  ], CELL_STATES, 30),
  resolve: resolvePlan,
  model,
  reached: reachOf(CELL_STATES),
  driver,
  check: checkRowFields(LAW.cell, () => ['use', 'target', 'effort']),
  calibrations: [{
    name: 'last layer wins',
    law: LAW.cell,
    history: { constructed: 'role-cell-per-layer' },
    corrupt: editRow('judgment', { target: 'user/b' }),
  }],
  work: { ratio: 1 },
});

const SOURCE_STATES = ['model-from-later-layer', 'role-cell-per-layer', 'agents-blank-over-user', 'alias-row', 'user-only-work-type', 'legacy-user', 'task-key-work-type', 'escalation-only-cell'] as const satisfies readonly State[];
oracleProperty<History, Expected, Plan>({
  id: 'models-merge-source',
  owns: ['src/config.ts#getEffectiveAssignments', 'src/config.ts#rowsToProfile'],
  law: {
    statement: 'For every role, panel and work-type row, targetSource names the layer whose Model cell is the effective value and effortSource the layer whose Effort cell is (.orbit/config.json, AGENTS.md or the user file that supplied the user profile), else `default`; never the layer where the row first appears.',
    authority: `cli/test/cli.test.ts:390 (advisor's targetSource is AGENTS.md and its effortSource the user config); plugin/rules.md:89. ${AUTHOR}: each cell's source is the layer of that cell.`,
    limits: `${SHARED_LIMITS} Use for has no source field, so its layer is judged only through its value (per-cell precedence). The three user files all count as the user layer here; which one supplied it is judged by the loaded law.`,
  },
  histories: histories(['model-from-later-layer', 'role-cell-per-layer', 'agents-blank-over-user', 'alias-row', 'user-only-work-type', 'legacy-user', 'json-task-keys', 'escalation-only-cell'], SOURCE_STATES, 30),
  resolve: resolvePlan,
  model,
  reached: reachOf(SOURCE_STATES),
  driver,
  check: checkRowFields(LAW.source, () => ['targetSource', 'effortSource']),
  calibrations: [{
    name: 'source of the row, not the cell',
    law: LAW.source,
    history: { constructed: 'role-cell-per-layer' },
    corrupt: editRow('judgment', { effortSource: 'orbit' }),
  }],
  work: { ratio: 1 },
});

// The probes sit at n-1, n and past the largest n of every escalation the row
// carries in any layer, so a rule applied a try early or late, from a shadowed
// cell, or at another cell's n shows at some probe.

const ESCALATION_STATES = ['split-escalation', 'agents-differing-n', 'json-shared-rule', 'json-cell-form', 'shadowed-escalation', 'escalation-options', 'options-only-rule', 'escalation-only-cell'] as const satisfies readonly State[];
oracleProperty<History, Expected, Plan>({
  id: 'models-merge-escalation',
  owns: ['src/config.ts#getEffectiveAssignments', 'src/config.ts#rowsToProfile'],
  law: {
    statement: 'For every role and work-type row and every try count, resolveTask runs on the chosen Model cell\'s escalated value once that cell\'s own n tries have failed and on its base value before, with the row\'s options plus that escalation\'s options on a provider target, and asks for the chosen Effort cell\'s escalated effort on the same terms; an escalation written on a cell that lost the precedence never applies. An AGENTS.md cell carries its own `, <value> after <n> failed tries`; a JSON `escalate` is one rule `{after, target, effort, options}` whose target and options belong to that layer\'s Model cell and effort to its Effort cell at the shared after, or the cell form `{model: {after, target, options}, effort: {after, effort}}` with each part at its own after. A part with options and no target keeps the base target. A JSON part on a blank base makes its cell the chosen one, so it applies over a later layer\'s base value, stepping up from a blank base (Model `inherit`, no effort).',
    authority: `plugin/rules.md:89 ("A work type's cell may add \`, <value> after <n> failed tries\`, and that value holds once n tries at the unit have failed."), under which each escalating cell keeps its own n. ${AUTHOR}: an escalation applies only when the cell it is written in is chosen, for roles as well as work types. ${LEAD}: a cell holding only an escalation is non-blank, so it is chosen (\`orbit models set code x/y --escalate 2:effort=high\` asks for high at try 2). Row options, under rules.md:89 cell rule (${ADVISOR}: options come from the first layer that sets them).`,
    limits: `${SHARED_LIMITS} resolveTask runs without a T3 catalog, so availability, family checks and the effort option's mapping are not judged; the observation is the resolved target (inherit, an alias, or provider/model), requestedEffort, and the options on a provider target. Panels take no escalation, and a row whose Model in any layer is a roster (the verifier's other-family) is not probed.`,
  },
  histories: histories(['split-escalation', 'agents-differing-n', 'json-shared-rule', 'json-cell-form', 'shadowed-escalation', 'escalation-options', 'options-only-rule', 'escalation-only-cell'], ESCALATION_STATES, 12),
  resolve: resolvePlan,
  model,
  reached: reachOf(ESCALATION_STATES),
  driver: escalationDriver,
  check: checkEscalation,
  calibrations: [{
    name: 'escalates a try early',
    law: LAW.escalation,
    history: { constructed: 'json-shared-rule' },
    corrupt: (trace, plan) => {
      const n = plan.history.orbit?.roles.code?.after ?? 1;
      return corruptAt<Array<Record<string, unknown>>>('escalation', (probes) => probes.map((p) => (p.tries === n - 1 ? { ...p, target: 'orbit/big' } : p)))(trace);
    },
  }],
  work: { ratio: 1 },
});

const ROW_STATES = ['user-only-work-type', 'shared-work-type', 'both-project-sources', 'spare-profile', 'agents-decoy-table', 'task-key-work-type', 'legacy-user', 'agents-terminator'] as const satisfies readonly State[];
oracleProperty<History, Expected, Plan>({
  id: 'models-merge-rows',
  owns: ['src/config.ts#getEffectiveAssignments', 'src/config.ts#rowsToProfile'],
  law: {
    statement: 'The rows are the 5 roles, then the 3 panels (other-family, interrogate, arena), then one row per work type that any layer names: first the project\'s work types (.orbit/config.json and AGENTS.md), each source in its own order, then the user-only work types in the user profile\'s order. A JSON source\'s order is its workTypes list, then the work types it writes as `tasks` keys. The order between the two project sources, where they share a name or interleave, is free.',
    authority: `plugin/rules.md:95 ("Project work types come first in table order, followed by user-wide work types absent from the project, in their table order."). ${AUTHOR}: rows are roles, panels, then work types. rules.md does not state the order between .orbit/config.json and AGENTS.md work types, so any order keeping each source's own order is accepted. ${ADVISOR}: a JSON \`tasks\` key that names a work type moves into workTypes (config.ts cloneProfile).`,
    limits: `${SHARED_LIMITS} The order of the roles among themselves and of the panels among themselves is not judged.`,
  },
  histories: histories(['user-only-work-type', 'project-and-user-work-types', 'decoys', 'json-task-keys', 'legacy-user', 'agents-terminator-kebab'], ROW_STATES, 30),
  resolve: resolvePlan,
  model,
  reached: reachOf(ROW_STATES),
  driver,
  check: checkRows,
  calibrations: [{
    name: 'user-only row before a project row',
    law: LAW.rows,
    history: { constructed: 'user-only-work-type' },
    corrupt: corruptAt<ObservedRow[]>('rows', (rows) => [...rows.slice(0, 8), ...rows.slice(8).reverse()]),
  }],
  work: { ratio: 1 },
});

const NO_THROW_STATES = ['no-layers', 'every-layer-present', 'alias-row', 'json-bare', 'empty-rule'] as const satisfies readonly State[];
oracleProperty<History, Expected, Plan>({
  id: 'models-merge-no-throw',
  owns: ['src/config.ts#getEffectiveAssignments', 'src/config.ts#rowsToProfile'],
  law: {
    statement: 'For every set of valid files (each layer present or absent, every generated row, cell and file shape), getEffectiveAssignments returns its rows without throwing.',
    authority: `${AUTHOR}: valid input never makes the merge throw; a duplicate Models row may (config.ts parseMarkdownModelsTable).`,
    limits: `${SHARED_LIMITS} Duplicate rows and malformed files are outside the grammar, so their errors are not judged.`,
  },
  histories: histories(['no-layers', 'every-layer-present', 'alias-row', 'json-bare', 'empty-rule'], NO_THROW_STATES, 30),
  resolve: resolvePlan,
  model,
  reached: reachOf(NO_THROW_STATES),
  driver,
  check: checkNoThrow,
  calibrations: [{
    name: 'throws',
    law: LAW.noThrow,
    history: { constructed: 'no-layers' },
    corrupt: (trace) => trace.map((o) => (o.checkpoint === 'rows' ? { checkpoint: 'error', value: 'Duplicate Models row: plan' } : o)),
  }],
  work: { ratio: 1 },
});

// The model reads row extras from the same views: the user view's own cells,
// the first layer whose options or fallbacks is set, and the chosen Model
// cell's onAllFailed.

const EXTRAS_STATES = [
  'empty-options-first', 'fallbacks-two-layers', 'verifier-family-json', 'on-all-failed-explicit', 'policy-off-model-layer', 'legacy-user', 'active-missing', 'json-bare',
  'role-cell-per-layer', 'panel-falls-through', 'seat-aliases',
] as const satisfies readonly State[];
oracleProperty<History, Expected, Plan>({
  id: 'models-merge-row-extras',
  owns: ['src/config.ts#getEffectiveAssignments', 'src/config.ts#rowsToProfile'],
  law: {
    statement: 'For every row, userTarget and userEffort are the user active profile\'s own Model and Effort for that row (\'\' when it has none; other-family: its entries joined by \', \' and its Effort; interrogate: its seats joined; arena: its runners joined; interrogate and arena userEffort \'\'). options and fallbacks each come from the first layer that sets them (a non-empty value), else {} and []. onAllFailed comes from the layer whose Model cell is chosen: its own onAllFailed, else, for the verifier, `ask` for a Model of `other-family` and `inherit` for `other-family, inherit`, else absent; an onAllFailed in any other layer never applies. Panel entries are the chosen Model cell\'s list (other-family and interrogate) or runners (arena), else the default list (other-family none, interrogate judgment and other-family, arena judgment and code), and arena\'s judge is the chosen cell\'s judge, else other-family.',
    authority: `${ADVISOR}: these rules. userTarget and userEffort, under plugin/skills/setup/SKILL.md:62 and :88 (setup reads userTarget on the other-family and verifier rows). options and fallbacks, under plugin/rules.md:89 (the cell rule, what roles always did). onAllFailed, under rules.md:89 (verifier bullet: "It falls back to a native verifier only when the verifier Model is other-family, inherit") and plugin/docs/harness/t3-seats.md; ${LEAD}: onAllFailed travels with the Model cell, so a provider verifier a project chose never falls back to native because a later layer says \`other-family, inherit\`. Entries and judge follow the chosen Model cell, under per-cell precedence.`,
    limits: `${SHARED_LIMITS} Whether a seat alias shows as written or as its role is not judged. Panels never carry options, fallbacks or onAllFailed.`,
  },
  histories: histories(['row-extras', 'policy-off-model-layer', 'legacy-user', 'active-missing', 'json-bare', 'role-cell-per-layer', 'panel-cells', 'seat-aliases'], EXTRAS_STATES, 30),
  resolve: resolvePlan,
  model,
  reached: reachOf(EXTRAS_STATES),
  driver,
  check: checkRowFields(LAW.extras, (row) => [
    'options', 'fallbacks', 'onAllFailed', 'userTarget', 'userEffort',
    ...(row.kind === 'panel' ? ['entries' as const] : []), ...(row.task === 'arena' ? ['judge' as const] : []),
  ]),
  calibrations: [{
    name: 'userTarget from the merged row',
    law: LAW.extras,
    history: { constructed: 'role-cell-per-layer' },
    corrupt: editRow('judgment', { userTarget: 'orbit/a' }),
  }],
  work: { ratio: 1 },
});

const LOADED_STATES = ['legacy-user', 'claude-legacy-user', 'legacy-decoy', 'active-absent', 'hosts-present', 'active-missing', 'json-bare', 'via-cwd', 'no-layers', 'every-layer-present', 'spare-profile'] as const satisfies readonly State[];
oracleProperty<History, Expected, Plan>({
  id: 'models-merge-loaded',
  owns: ['src/config.ts#getEffectiveAssignments', 'src/config.ts#rowsToProfile'],
  law: {
    statement: 'For every set of valid files, configPath is <home>/.config/orbit/config.json; source names the file that supplied the user layer (config.json, else the legacy ~/.config/orbit/models.md, else ~/.claude/rules/orbit-models.md) and is absent when there is none, and migratedFrom names the legacy file when one supplied it; activeProfile is the config\'s activeProfile (\'default\' when absent or blank, or for a legacy file); hosts echoes the config\'s hosts, else []; config is the loaded config (version 1, that activeProfile, its hosts, its profile names with the active one always present, and the active profile\'s rows equal to the user layer); project names the project root and the AGENTS.md and .orbit/config.json paths of the files present, with no projectConfigError; and no legacyConfigError is reported. The project root is projectRoot(projectDir), and projectRoot() of the working directory when projectDir is omitted.',
    authority: `${ADVISOR}: these rules. cli/src/cli.ts status and doctor print activeProfile, source, hosts, configPath and project.root (models list scope); config.ts loadConfig names the legacy paths; src/paths.ts:84 (projectRoot runs git in process.cwd()).`,
    limits: `${SHARED_LIMITS} migratedFrom and legacyConfigError for a malformed legacy file, and projectConfigError, need malformed files, so only their absence is judged. config is compared through each row's cells, not its raw JSON.`,
  },
  histories: histories(['legacy-user', 'claude-legacy-user', 'active-absent', 'active-missing', 'json-bare', 'via-cwd', 'no-layers', 'every-layer-present', 'decoys'], LOADED_STATES, 30),
  resolve: resolvePlan,
  model,
  reached: reachOf(LOADED_STATES),
  driver,
  check: checkLoaded,
  calibrations: [{
    name: 'source names config.json for a legacy file',
    law: LAW.loaded,
    history: { constructed: 'legacy-user' },
    corrupt: corruptAt<Loaded>('loaded', (l) => ({ ...l, source: HOME_CONFIG })),
  }],
  work: { ratio: 1 },
});
