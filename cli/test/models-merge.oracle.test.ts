/**
 * This oracle owns the promise that `orbit models` merges its three config
 * layers cell by cell, checked on the rows `getEffectiveAssignments(home,
 * projectDir)` returns and on what `resolveTask` picks at a try count. It owns
 * `src/config.ts#getEffectiveAssignments` and `src/config.ts#rowsToProfile`.
 *
 * ```ts
 * getEffectiveAssignments(home, proj).rows
 * // → each cell from .orbit/config.json, else AGENTS.md, else the user profile, else the default
 * // → targetSource / effortSource name the layer that supplied that cell, else 'default'
 * // → 5 roles, 3 panels, project work types, then user-only work types
 * // → returns for every set of valid files
 * resolveTask({ task: 'code', tries: 3, home, projectDir: proj }) // → each chosen cell's own "after 3 failed tries" value
 * ```
 *
 * The user profile runs `writing` on `user/a`, and AGENTS.md says
 * `| writing | | | high |`. What does `writing` run on? `user/a` at `high`: the
 * blank Model cell falls through to the user profile. A merge that takes the
 * row as its unit, or fills a blank cell with its default while it parses the
 * table, runs `writing` on `inherit` and names AGENTS.md as the source.
 *
 * The layers are `.orbit/config.json`, the `## Workflow` > `### Models` table
 * of AGENTS.md, the user's active profile, then the built-in defaults. The cell
 * is a row's Model, Use for or Effort, merged on its own: a blank cell, a
 * missing row, a missing table and a missing file all fall through. The
 * escalation is a cell's `, <value> after <n> failed tries`. It belongs to the
 * cell it is written in. A JSON `escalate: {after, target, effort}` is one rule
 * whose `target` part belongs to that layer's Model cell and whose `effort`
 * part belongs to its Effort cell, at the shared `after`.
 *
 * Per-cell precedence: for every role, panel and work-type row and every cell,
 * the value is the first non-blank one in layer order, else the default
 * (Model `inherit`, a role's built-in Use for or a work type's name, blank
 * Effort). plugin/rules.md:89 says "Each cell comes from the project's
 * .orbit/config.json, else its AGENTS.md table, else that user-wide profile,
 * else the default", and :95 says "resolve Use for, Model and Effort cell by
 * cell". Source: `targetSource` and `effortSource` name the chosen cell's
 * layer, not the layer where the row first appears. Escalation travels with
 * its cell: each chosen cell steps up once its own n tries have failed
 * (rules.md:89, "that value holds once n tries at the unit have failed"), so
 * a Model rule in one layer survives an Effort rule in another, and a rule on
 * a cell that lost the precedence never applies. Row set and order: roles,
 * panels, then every named work type, project rows first and user-only rows
 * after in user order (rules.md:95). No throw: valid files never make the
 * merge throw. Decision by Aayush (GitHub aayushbtw), 2026-12-07: these laws
 * hold for roles and panels as well as work types. rules.md:95 does not order
 * the two project sources' work types, so any order that keeps each source's
 * own order is allowed. Under rules.md, a panel's Use for
 * is its built-in text ("Panels name their roles, so they never take a work
 * type"), and `interrogate` and `arena` take no Effort, since each seat takes
 * `@<effort>` (docs/guide/08-make-it-fit.md:64). Arena's Model is one cell, so
 * a cell that names only a judge keeps the default runners. A break shows as a
 * spawn on the wrong model or effort, or `orbit models list` naming the
 * wrong file.
 *
 * The model reads only the history: per layer, the cells of each row, and
 * picks the first non-blank one per cell. Constructed histories reach each
 * boundary: a blank AGENTS.md work-type cell over a user value, Model and
 * Effort escalations from different layers, one AGENTS.md row with two n, a
 * shadowed escalation, a work type whose Model comes from a later layer than
 * its first row, user-only work types, an alias row, each layer absent, a
 * decoy profile and a decoy table. The driver writes a temp HOME and project,
 * records each row's cells and sources (paths mapped to layer names), and
 * calls `resolveTask` at the tries around every n. It never reads
 * `row.escalate`, whose shape is not promised.
 *
 * Limits: malformed files, duplicate rows, verifier's `other-family`,
 * options, fallbacks, `onAllFailed`, provider-native efforts, bare model
 * aliases and legacy models.md are not generated; each law's `limits` lists
 * the rest.
 */
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fc from 'fast-check';
import { differs, oracleProperty, pass, violation, type Observation } from '@tanstack/oracles';
import { getEffectiveAssignments } from '../src/config.js';
import { resolveTask } from '../src/resolve.js';

const AUTHOR = 'Decision by Aayush (GitHub aayushbtw), 2026-12-07';

// ---------------------------------------------------------------------------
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
const ALIASES: Partial<Record<Role, string>> = { advisor: 'plan', judgment: 'hard', verifier: 'verify', gitops: 'fast' };

const DEFAULT_RUNNERS = ['judgment', 'code'];
const DEFAULT_JUDGE = 'other-family';
interface RowSpec { task: string; kind: 'task' | 'panel' | 'work-type'; use: string; model: string; takesUse: boolean; takesEffort: boolean }
const PANEL_SPECS: RowSpec[] = [
  { task: 'other-family', kind: 'panel', use: 'Panel seat on another family under T3 Code', model: 'inherit', takesUse: false, takesEffort: true },
  { task: 'interrogate', kind: 'panel', use: 'Adversarial review seats', model: 'judgment, other-family', takesUse: false, takesEffort: false },
  { task: 'arena', kind: 'panel', use: 'Parallel bakeoff runners and judge', model: arenaText(DEFAULT_RUNNERS, DEFAULT_JUDGE), takesUse: false, takesEffort: false },
];
const WORK_TYPES = ['writing', 'shader-math', 'data-tuning', 'docs-site'] as const;
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const MAX_AFTER = 4;

/** The arena row's Model cell as `orbit models list` prints it. */
function arenaText(runners: readonly string[], judge: string): string {
  return `runners=[${runners.join(', ')}] judge=${judge}`;
}

// ---------------------------------------------------------------------------
// History. A history is three optional layers. Each value carries its layer's
// name (`orbit/a`, `agents use`, `userx`), so a cell taken from the wrong layer
// shows. Blank is ''. Legality lives in the shapes: an escalation sits only on
// a non-blank cell, AGENTS.md spells a role once (canonical or alias), and
// work-type names are unique per layer. So the nearest invalid history, a table
// with both `plan` and `advisor` (a duplicate the parser rejects), is out of
// reach.

interface Esc { value: string; after: number }
/** An AGENTS.md cell: its base value and its own `, <value> after <n> failed tries`. */
interface MdCell { base: string; esc: Esc | null }
interface MdRow { use: string; model: MdCell; effort: MdCell; alias?: boolean }
/** A JSON cell: its base value and its part of the row's `escalate` rule. */
interface JsonCell { base: string; esc: string | null }
/** A JSON assignment; `after` is the rule's shared n, unused when neither cell escalates. */
interface JsonRow { use: string; model: JsonCell; effort: JsonCell; after: number }
interface OtherFamilyCell { entries: string[]; inherit: boolean; effort: string }
interface ArenaCell { runners: string[]; judge: string | null }
interface MdOtherFamily extends OtherFamilyCell { use: string }
interface MdSeats { use: string; seats: string[]; effort: string }
interface MdArena extends ArenaCell { use: string; spaced: boolean; effort: string }

interface JsonLayer {
  roles: Record<Role, JsonRow | null>;
  otherFamily: OtherFamilyCell | null;
  interrogate: string[] | null;
  arena: ArenaCell | null;
  workTypes: Array<JsonRow & { name: string }>;
}
/** `spare` adds an inactive profile whose every value is `spare/...`. */
interface UserLayer extends JsonLayer { spare: boolean }
/** `decoy` adds a Models table outside `## Workflow`; `ticks` wraps names and plain cells in backticks. */
interface AgentsLayer {
  roles: Record<Role, MdRow | null>;
  otherFamily: MdOtherFamily | null;
  interrogate: MdSeats | null;
  arena: MdArena | null;
  workTypes: Array<MdRow & { name: string }>;
  decoy: boolean;
  ticks: boolean;
  wtFirst: boolean;
}
interface History { orbit: JsonLayer | null; agents: AgentsLayer | null; user: UserLayer | null }

const optional = <T>(arb: fc.Arbitrary<T>, freq: number): fc.Arbitrary<T | null> => fc.option(arb, { nil: null, freq });
const afterArb = fc.integer({ min: 1, max: MAX_AFTER });

function mdCell(bases: string[], escs: string[]): fc.Arbitrary<MdCell> {
  return fc.oneof(
    { arbitrary: fc.record({ base: fc.constant(''), esc: fc.constant(null) }), weight: 3 },
    { arbitrary: fc.record({ base: fc.constantFrom(...bases), esc: fc.constant(null) }), weight: 3 },
    { arbitrary: fc.record({ base: fc.constantFrom(...bases.filter((b) => b !== 'inherit')), esc: fc.record({ value: fc.constantFrom(...escs), after: afterArb }) }), weight: 1 },
  );
}
function jsonCell(bases: string[], escs: string[]): fc.Arbitrary<JsonCell> {
  return fc.oneof(
    { arbitrary: fc.record({ base: fc.constant(''), esc: fc.constant(null) }), weight: 3 },
    { arbitrary: fc.record({ base: fc.constantFrom(...bases), esc: fc.constant(null) }), weight: 3 },
    { arbitrary: fc.record({ base: fc.constantFrom(...bases.filter((b) => b !== 'inherit')), esc: fc.constantFrom(...escs) }), weight: 1 },
  );
}
const models = (t: Layer) => ['inherit', `${t}/a`, `${t}/b`];
const useArb = (t: Layer) => fc.constantFrom('', `${t} use`);
const effortOrBlank = fc.constantFrom('', ...EFFORTS);
const seatsArb = (t: Layer) => fc.uniqueArray(fc.constantFrom('judgment', 'code', 'other-family', `${t}/s@high`), { maxLength: 3 });
const runnersArb = (t: Layer) => fc.uniqueArray(fc.constantFrom('judgment', 'code', `${t}/r`), { maxLength: 2 });
const judgeArb = (t: Layer) => fc.option(fc.constantFrom('other-family', 'judgment', `${t}/j@high`), { nil: null });
const otherFamilyArb = (t: Layer) => fc.record({ entries: fc.uniqueArray(fc.constantFrom(`${t}x`, `${t}y/m`), { maxLength: 2 }), inherit: fc.boolean(), effort: effortOrBlank });

function mdRowArb(t: Layer) {
  return fc.record({ use: useArb(t), model: mdCell(models(t), [`${t}/big`]), effort: mdCell(EFFORTS, EFFORTS) });
}
function jsonRowArb(t: Layer) {
  return fc.record({ use: useArb(t), model: jsonCell(models(t), [`${t}/big`]), effort: jsonCell(EFFORTS, EFFORTS), after: afterArb });
}
function jsonLayerFields(t: Layer) {
  const row = optional(jsonRowArb(t), 2);
  return {
    roles: fc.record({ advisor: row, judgment: row, code: row, verifier: row, gitops: row }),
    otherFamily: optional(otherFamilyArb(t), 2),
    interrogate: optional(seatsArb(t), 2),
    arena: optional(fc.record({ runners: runnersArb(t), judge: judgeArb(t) }), 2),
    workTypes: fc.uniqueArray(fc.record({ name: fc.constantFrom(...WORK_TYPES), use: useArb(t), model: jsonCell(models(t), [`${t}/big`]), effort: jsonCell(EFFORTS, EFFORTS), after: afterArb }), { selector: (w) => w.name, maxLength: 3 }),
  };
}
const agentsArb: fc.Arbitrary<AgentsLayer> = (() => {
  const t: Layer = 'agents';
  const aliased = optional(fc.record({ use: useArb(t), model: mdCell(models(t), [`${t}/big`]), effort: mdCell(EFFORTS, EFFORTS), alias: fc.boolean() }), 2);
  return fc.record({
    roles: fc.record({ advisor: aliased, judgment: aliased, code: optional(mdRowArb(t), 2), verifier: aliased, gitops: aliased }),
    otherFamily: optional(fc.record({ use: useArb(t), entries: fc.uniqueArray(fc.constantFrom(`${t}x`, `${t}y/m`), { maxLength: 2 }), inherit: fc.boolean(), effort: effortOrBlank }), 2),
    interrogate: optional(fc.record({ use: useArb(t), seats: seatsArb(t), effort: effortOrBlank }), 2),
    arena: optional(fc.record({ use: useArb(t), runners: runnersArb(t), judge: judgeArb(t), spaced: fc.boolean(), effort: effortOrBlank }), 2),
    workTypes: fc.uniqueArray(fc.record({ name: fc.constantFrom(...WORK_TYPES), use: useArb(t), model: mdCell(models(t), [`${t}/big`]), effort: mdCell(EFFORTS, EFFORTS) }), { selector: (w) => w.name, maxLength: 3 }),
    decoy: fc.boolean(),
    ticks: fc.boolean(),
    wtFirst: fc.boolean(),
  });
})();
const historyArb: fc.Arbitrary<History> = fc.record({
  orbit: optional(fc.record(jsonLayerFields('orbit')), 4),
  agents: optional(agentsArb, 4),
  user: optional(fc.record({ ...jsonLayerFields('user'), spare: fc.boolean() }), 4),
});

// ---------------------------------------------------------------------------
// Model. Each layer becomes a map from row name to its cells; the expected row
// takes each cell from the first layer where it is non-blank (rules.md:89).

interface Cells { use: string; model: string; modelEsc: Esc | null; effort: string; effortEsc: Esc | null }
type LayerCells = Record<Layer, Map<string, Cells>>;

const listText = (entries: string[]) => entries.join(', ');
const otherFamilyText = (o: OtherFamilyCell) => listText([...o.entries, ...(o.inherit ? ['inherit'] : [])]);
// One cell: a judge alone keeps the default runners, and runners alone the default judge.
const arenaCellText = (a: ArenaCell) => (a.runners.length || a.judge !== null
  ? arenaText(a.runners.length ? a.runners : DEFAULT_RUNNERS, a.judge ?? DEFAULT_JUDGE)
  : '');

function mdCells(row: MdRow): Cells {
  return { use: row.use, model: row.model.base, modelEsc: row.model.esc, effort: row.effort.base, effortEsc: row.effort.esc };
}
function jsonCells(row: JsonRow): Cells {
  const part = (value: string | null) => (value === null ? null : { value, after: row.after });
  return { use: row.use, model: row.model.base, modelEsc: part(row.model.esc), effort: row.effort.base, effortEsc: part(row.effort.esc) };
}
const panelCells = (use: string, model: string, effort: string): Cells => ({ use, model, modelEsc: null, effort, effortEsc: null });

function layerCells(h: History): LayerCells {
  const orbit = new Map<string, Cells>();
  const agents = new Map<string, Cells>();
  const user = new Map<string, Cells>();
  for (const [layer, map] of [[h.orbit, orbit], [h.user, user]] as const) {
    if (!layer) continue;
    for (const role of ROLES) { const row = layer.roles[role]; if (row) map.set(role, jsonCells(row)); }
    if (layer.otherFamily) map.set('other-family', panelCells('', otherFamilyText(layer.otherFamily), layer.otherFamily.effort));
    if (layer.interrogate) map.set('interrogate', panelCells('', listText(layer.interrogate), ''));
    if (layer.arena) map.set('arena', panelCells('', arenaCellText(layer.arena), ''));
    for (const w of layer.workTypes) map.set(w.name, jsonCells(w));
  }
  const a = h.agents;
  if (a) {
    for (const role of ROLES) { const row = a.roles[role]; if (row) agents.set(role, mdCells(row)); }
    if (a.otherFamily) agents.set('other-family', panelCells(a.otherFamily.use, otherFamilyText(a.otherFamily), a.otherFamily.effort));
    if (a.interrogate) agents.set('interrogate', panelCells(a.interrogate.use, listText(a.interrogate.seats), a.interrogate.effort));
    if (a.arena) agents.set('arena', panelCells(a.arena.use, arenaCellText(a.arena), a.arena.effort));
    for (const w of a.workTypes) agents.set(w.name, mdCells(w));
  }
  return { orbit, agents, user };
}

const workTypeNames = (h: History): string[] => [...new Set([
  ...(h.orbit?.workTypes ?? []), ...(h.agents?.workTypes ?? []), ...(h.user?.workTypes ?? []),
].map((w) => w.name))];

function rowSpecs(h: History): RowSpec[] {
  return [
    ...ROLES.map((role): RowSpec => ({ task: role, kind: 'task', use: ROLE_USE[role], model: 'inherit', takesUse: true, takesEffort: true })),
    ...PANEL_SPECS,
    ...workTypeNames(h).map((name): RowSpec => ({ task: name, kind: 'work-type', use: name, model: 'inherit', takesUse: true, takesEffort: true })),
  ];
}

/** The layer whose cell wins: the first where that cell is non-blank. */
function chosen(cells: LayerCells, task: string, cell: 'use' | 'model' | 'effort'): Layer | null {
  return LAYERS.find((layer) => (cells[layer].get(task)?.[cell] ?? '') !== '') ?? null;
}

interface ExpectedRow {
  task: string; kind: RowSpec['kind']; use: string; target: string; targetSource: Source;
  effort: string; effortSource: Source; modelEsc: Esc | null; effortEsc: Esc | null;
}
interface ProbeResult { task: string; tries: number; target: string; effort: string }
interface Expected {
  rows: ExpectedRow[];
  order: { orbit: string[]; agents: string[]; userOnly: string[] };
  probes: ProbeResult[];
}
interface Probe { task: string; tries: number }
interface Plan { history: History; probes: Probe[] }

function expectedRows(h: History): ExpectedRow[] {
  const cells = layerCells(h);
  return rowSpecs(h).map((spec) => {
    const m = chosen(cells, spec.task, 'model');
    const e = spec.takesEffort ? chosen(cells, spec.task, 'effort') : null;
    const u = spec.takesUse ? chosen(cells, spec.task, 'use') : null;
    const mc = m ? cells[m].get(spec.task)! : null;
    const ec = e ? cells[e].get(spec.task)! : null;
    return {
      task: spec.task,
      kind: spec.kind,
      use: u ? cells[u].get(spec.task)!.use : spec.use,
      target: mc ? mc.model : spec.model,
      targetSource: m ?? 'default',
      effort: ec ? ec.effort : '',
      effortSource: e ?? 'default',
      modelEsc: mc?.modelEsc ?? null,
      effortEsc: ec?.effortEsc ?? null,
    };
  });
}

/** Rows with an escalation in any layer, at n-1 and n for every n, and past the largest n. */
function probesOf(h: History): Probe[] {
  const cells = layerCells(h);
  return [...ROLES, ...workTypeNames(h)].flatMap((task) => {
    const ns = LAYERS.flatMap((layer) => {
      const c = cells[layer].get(task);
      return [c?.modelEsc?.after, c?.effortEsc?.after].filter((n): n is number => n !== undefined);
    });
    if (!ns.length) return [];
    const tries = [...new Set([...ns.flatMap((n) => [n - 1, n]), Math.max(...ns) + 1])].sort((x, y) => x - y);
    return tries.map((t) => ({ task, tries: t }));
  });
}

function model(plan: Plan): Expected {
  const h = plan.history;
  const rows = expectedRows(h);
  const projectNames = new Set([...(h.orbit?.workTypes ?? []), ...(h.agents?.workTypes ?? [])].map((w) => w.name));
  const probes = plan.probes.map(({ task, tries }) => {
    const row = rows.find((r) => r.task === task)!;
    const step = (base: string, esc: Esc | null) => (esc && tries >= esc.after ? esc.value : base);
    return { task, tries, target: step(row.target, row.modelEsc), effort: step(row.effort, row.effortEsc) };
  });
  return {
    rows,
    order: {
      orbit: (h.orbit?.workTypes ?? []).map((w) => w.name),
      agents: (h.agents?.workTypes ?? []).map((w) => w.name),
      userOnly: (h.user?.workTypes ?? []).map((w) => w.name).filter((n) => !projectNames.has(n)),
    },
    probes,
  };
}

// ---------------------------------------------------------------------------
// Reach. Each state is a predicate over the history.

const STATE_TESTS = {
  'agents-blank-over-user': (h: History, c: LayerCells) => (h.agents?.workTypes ?? []).some((w) => (['model', 'use'] as const).some((cell) => (
    c.agents.get(w.name)?.[cell] === '' && (c.user.get(w.name)?.[cell] ?? '') !== '' && (c.orbit.get(w.name)?.[cell] ?? '') === ''))),
  'role-cell-per-layer': (_h: History, c: LayerCells) => ROLES.some((role) => {
    const layers = [chosen(c, role, 'model'), chosen(c, role, 'effort'), chosen(c, role, 'use')];
    return layers.every((l) => l !== null) && new Set(layers).size === 3;
  }),
  'model-from-later-layer': (h: History, c: LayerCells) => workTypeNames(h).some((name) => {
    const first = LAYERS.find((l) => c[l].has(name));
    const m = chosen(c, name, 'model');
    return m !== null && m !== first;
  }),
  'panel-falls-through': (_h: History, c: LayerCells) => PANEL_SPECS.some(({ task }) => LAYERS.some((l, i) => (
    c[l].get(task)?.model === '' && LAYERS.slice(i + 1).some((later) => (c[later].get(task)?.model ?? '') !== '')))),
  'panel-use-cell': (h: History) => [h.agents?.otherFamily, h.agents?.interrogate, h.agents?.arena].some((p) => (p?.use ?? '') !== ''),
  'panel-effort-cell': (h: History) => [h.agents?.interrogate, h.agents?.arena].some((p) => (p?.effort ?? '') !== ''),
  'alias-row': (h: History) => ROLES.some((role) => h.agents?.roles[role]?.alias === true),
  'orbit-absent': (h: History) => h.orbit === null,
  'agents-absent': (h: History) => h.agents === null,
  'user-absent': (h: History) => h.user === null,
  'no-layers': (h: History) => h.orbit === null && h.agents === null && h.user === null,
  'every-layer-present': (h: History) => h.orbit !== null && h.agents !== null && h.user !== null,
  'split-escalation': (h: History, c: LayerCells) => escalatingRows(h, c).some((r) => r.m && r.e && r.mc?.modelEsc && r.ec?.effortEsc && r.m !== r.e),
  'agents-differing-n': (h: History, c: LayerCells) => escalatingRows(h, c).some((r) => r.m === 'agents' && r.e === 'agents'
    && r.mc?.modelEsc && r.ec?.effortEsc && r.mc.modelEsc.after !== r.ec.effortEsc.after),
  'json-shared-rule': (h: History, c: LayerCells) => escalatingRows(h, c).some((r) => r.m !== null && r.m !== 'agents' && r.m === r.e
    && r.mc?.modelEsc && r.ec?.effortEsc),
  'shadowed-escalation': (h: History, c: LayerCells) => escalatingRows(h, c).some((r) => (['model', 'effort'] as const).some((cell) => {
    const won = cell === 'model' ? r.m : r.e;
    if (won === null) return false;
    return LAYERS.slice(LAYERS.indexOf(won) + 1).some((l) => c[l].get(r.task)?.[cell === 'model' ? 'modelEsc' : 'effortEsc']);
  })),
  'user-only-work-type': (h: History) => (h.user?.workTypes ?? []).some((w) => ![...(h.orbit?.workTypes ?? []), ...(h.agents?.workTypes ?? [])].some((p) => p.name === w.name)),
  'shared-work-type': (h: History) => (h.user?.workTypes ?? []).some((w) => [...(h.orbit?.workTypes ?? []), ...(h.agents?.workTypes ?? [])].some((p) => p.name === w.name)),
  'both-project-sources': (h: History) => (h.orbit?.workTypes.length ?? 0) > 0 && (h.agents?.workTypes.length ?? 0) > 0,
  'spare-profile': (h: History) => h.user?.spare === true,
  'agents-decoy-table': (h: History) => h.agents?.decoy === true,
} satisfies Record<string, (h: History, c: LayerCells) => boolean>;
type State = keyof typeof STATE_TESTS;

function escalatingRows(h: History, c: LayerCells) {
  return [...ROLES, ...workTypeNames(h)].map((task) => {
    const m = chosen(c, task, 'model');
    const e = chosen(c, task, 'effort');
    return { task, m, e, mc: m ? c[m].get(task) : undefined, ec: e ? c[e].get(task) : undefined };
  });
}

function reachOf(states: readonly State[]) {
  return (plan: Plan): string[] => {
    const c = layerCells(plan.history);
    return states.filter((s) => STATE_TESTS[s](plan.history, c));
  };
}

// ---------------------------------------------------------------------------
// Constructed histories. Each overlays one boundary on a generated base and
// stays inside the grammar; the minimal ones keep production on a path every
// law accepts, so calibrations can bind to them.

const noRoles = <T>(): Record<Role, T | null> => ({ advisor: null, judgment: null, code: null, verifier: null, gitops: null });
const emptyJson = (): JsonLayer => ({ roles: noRoles<JsonRow>(), otherFamily: null, interrogate: null, arena: null, workTypes: [] });
const emptyUser = (): UserLayer => ({ ...emptyJson(), spare: false });
const emptyAgents = (): AgentsLayer => ({ roles: noRoles<MdRow>(), otherFamily: null, interrogate: null, arena: null, workTypes: [], decoy: false, ticks: false, wtFirst: false });
const md = (base: string, esc: Esc | null = null): MdCell => ({ base, esc });
const js = (base: string, esc: string | null = null): JsonCell => ({ base, esc });
const jsonRow = (use: string, model: JsonCell, effort: JsonCell, after = 1): JsonRow => ({ use, model, effort, after });
const without = <T extends { name: string }>(list: T[], name: string): T[] => list.filter((w) => w.name !== name).slice(0, 2);
const baseAfter = (h: History, fallback: number) => h.user?.roles.code?.after ?? h.orbit?.roles.code?.after ?? fallback;

const CONSTRUCTED: Record<string, { enters: State[]; build: (base: History) => History }> = {
  'agents-blank-over-user': {
    enters: ['agents-blank-over-user'],
    build: (base) => {
      const agents = base.agents ?? emptyAgents();
      const user = base.user ?? emptyUser();
      return {
        orbit: base.orbit && { ...base.orbit, workTypes: without(base.orbit.workTypes, 'writing') },
        agents: { ...agents, workTypes: [{ name: 'writing', use: '', model: md(''), effort: md('high') }, ...without(agents.workTypes, 'writing')] },
        user: { ...user, workTypes: [{ name: 'writing', ...jsonRow('user use', js('user/a'), js('medium')) }, ...without(user.workTypes, 'writing')] },
      };
    },
  },
  'role-cell-per-layer': {
    enters: ['role-cell-per-layer'],
    build: (base) => ({
      orbit: { ...emptyJson(), roles: { ...noRoles<JsonRow>(), judgment: jsonRow('', js('orbit/a'), js('')) } },
      agents: { ...emptyAgents(), ticks: base.agents?.ticks ?? false, roles: { ...noRoles<MdRow>(), judgment: { use: '', model: md(''), effort: md('medium'), alias: base.agents?.roles.judgment?.alias ?? false } } },
      user: { ...emptyUser(), roles: { ...noRoles<JsonRow>(), judgment: jsonRow('user use', js('user/b'), js('max')) } },
    }),
  },
  'model-from-later-layer': {
    enters: ['model-from-later-layer'],
    build: (base) => {
      const orbit = base.orbit ?? emptyJson();
      const user = base.user ?? emptyUser();
      return {
        orbit: { ...orbit, workTypes: [{ name: 'data-tuning', ...jsonRow('orbit use', js(''), js('')) }, ...without(orbit.workTypes, 'data-tuning')] },
        agents: base.agents && { ...base.agents, workTypes: without(base.agents.workTypes, 'data-tuning') },
        user: { ...user, workTypes: [{ name: 'data-tuning', ...jsonRow('', js('user/a'), js('low')) }, ...without(user.workTypes, 'data-tuning')] },
      };
    },
  },
  'panel-cells': {
    enters: ['panel-falls-through', 'panel-use-cell', 'panel-effort-cell'],
    build: (base) => ({
      orbit: { ...(base.orbit ?? emptyJson()), arena: { runners: [], judge: null } },
      agents: {
        ...(base.agents ?? emptyAgents()),
        arena: { use: 'agents use', runners: [], judge: null, spaced: false, effort: 'high' },
        interrogate: { use: 'agents use', seats: ['code'], effort: 'low' },
      },
      user: { ...(base.user ?? emptyUser()), arena: { runners: [], judge: 'user/j@high' } },
    }),
  },
  'alias-row': {
    enters: ['alias-row'],
    build: (base) => {
      const agents = base.agents ?? emptyAgents();
      return { ...base, agents: { ...agents, roles: { ...agents.roles, verifier: { use: 'agents use', model: md('agents/a'), effort: md('low'), alias: true } } } };
    },
  },
  'orbit-absent': { enters: ['orbit-absent'], build: (base) => ({ ...base, orbit: null }) },
  'agents-absent': { enters: ['agents-absent'], build: (base) => ({ ...base, agents: null }) },
  'user-absent': { enters: ['user-absent'], build: (base) => ({ ...base, user: null }) },
  'no-layers': { enters: ['no-layers'], build: () => ({ orbit: null, agents: null, user: null }) },
  'every-layer-present': {
    enters: ['every-layer-present'],
    build: (base) => ({ orbit: base.orbit ?? emptyJson(), agents: base.agents ?? emptyAgents(), user: base.user ?? emptyUser() }),
  },
  'split-escalation': {
    enters: ['split-escalation'],
    build: (base) => {
      const agents = base.agents ?? emptyAgents();
      const user = base.user ?? emptyUser();
      return {
        orbit: base.orbit && { ...base.orbit, roles: { ...base.orbit.roles, code: null } },
        agents: { ...agents, roles: { ...agents.roles, code: { use: '', model: md(''), effort: md('medium', { value: 'high', after: 3 }) } } },
        user: { ...user, roles: { ...user.roles, code: jsonRow('', js('user/a', 'user/big'), js(''), baseAfter(base, 2)) } },
      };
    },
  },
  'agents-differing-n': {
    enters: ['agents-differing-n'],
    build: (base) => {
      const agents = base.agents ?? emptyAgents();
      const n = Math.min(baseAfter(base, 1), MAX_AFTER - 1);
      return {
        orbit: base.orbit && { ...base.orbit, workTypes: without(base.orbit.workTypes, 'shader-math') },
        agents: {
          ...agents,
          workTypes: [{ name: 'shader-math', use: 'agents use', model: md('agents/a', { value: 'agents/big', after: n }), effort: md('high', { value: 'max', after: n + 1 }) }, ...without(agents.workTypes, 'shader-math')],
        },
        user: base.user,
      };
    },
  },
  'json-shared-rule': {
    enters: ['json-shared-rule'],
    build: (base) => ({
      orbit: { ...emptyJson(), roles: { ...noRoles<JsonRow>(), code: jsonRow('', js('orbit/a', 'orbit/big'), js('low', 'high'), baseAfter(base, 2)) } },
      agents: null,
      user: null,
    }),
  },
  'shadowed-escalation': {
    enters: ['shadowed-escalation'],
    build: (base) => {
      const orbit = base.orbit ?? emptyJson();
      const user = base.user ?? emptyUser();
      return {
        orbit: { ...orbit, roles: { ...orbit.roles, gitops: jsonRow('', js('orbit/a'), js('low')) } },
        agents: base.agents && { ...base.agents, roles: { ...base.agents.roles, gitops: null } },
        user: { ...user, roles: { ...user.roles, gitops: jsonRow('', js('user/a', 'user/big'), js('high', 'max'), baseAfter(base, 1)) } },
      };
    },
  },
  'user-only-work-type': {
    enters: ['user-only-work-type'],
    build: () => ({
      orbit: { ...emptyJson(), workTypes: [{ name: 'writing', ...jsonRow('orbit use', js('orbit/a'), js('')) }] },
      agents: null,
      user: { ...emptyUser(), workTypes: [{ name: 'docs-site', ...jsonRow('user use', js('user/a'), js('')) }] },
    }),
  },
  'project-and-user-work-types': {
    enters: ['shared-work-type', 'both-project-sources', 'user-only-work-type'],
    build: (base) => {
      const wt = (name: string, t: 'orbit' | 'user') => ({ name, ...jsonRow(`${t} use`, js(`${t}/a`), js('')) });
      const mdWt = (name: string) => ({ name, use: 'agents use', model: md('agents/b'), effort: md('') });
      return {
        orbit: { ...(base.orbit ?? emptyJson()), workTypes: [wt('writing', 'orbit'), wt('shader-math', 'orbit')] },
        agents: { ...(base.agents ?? emptyAgents()), workTypes: [mdWt('shader-math'), mdWt('data-tuning')] },
        user: { ...(base.user ?? emptyUser()), workTypes: [wt('docs-site', 'user'), wt('writing', 'user')] },
      };
    },
  },
  decoys: {
    enters: ['spare-profile', 'agents-decoy-table'],
    build: (base) => ({ ...base, agents: { ...(base.agents ?? emptyAgents()), decoy: true }, user: { ...(base.user ?? emptyUser()), spare: true } }),
  },
};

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

// ---------------------------------------------------------------------------
// Driver. It writes the three layers as their real files under a temp HOME and
// a temp project (a minimal valid `.git`, so `projectRoot` stops there), calls
// production, and removes both directories. Source paths become layer names;
// any other string is recorded with the temp paths masked, so traces replay.

function jsonAssignment(row: JsonRow) {
  const escalate = row.model.esc !== null || row.effort.esc !== null
    ? { escalate: { after: row.after, ...(row.model.esc !== null ? { target: row.model.esc } : {}), ...(row.effort.esc !== null ? { effort: row.effort.esc } : {}) } }
    : {};
  return { target: row.model.base, ...(row.effort.base ? { effort: row.effort.base } : {}), ...escalate };
}
function profileJson(layer: JsonLayer) {
  const tasks: Record<string, unknown> = {};
  const panels: Record<string, unknown> = {};
  for (const role of ROLES) {
    const row = layer.roles[role];
    if (row) tasks[role] = { ...jsonAssignment(row), ...(row.use ? { use: row.use } : {}) };
  }
  if (layer.otherFamily) {
    panels['other-family'] = [...layer.otherFamily.entries, ...(layer.otherFamily.inherit ? ['inherit'] : [])];
    if (layer.otherFamily.effort) tasks['other-family'] = { target: '', effort: layer.otherFamily.effort };
  }
  if (layer.interrogate) panels.interrogate = [...layer.interrogate];
  if (layer.arena) {
    panels.arena = { ...(layer.arena.runners.length ? { runners: [...layer.arena.runners] } : {}), ...(layer.arena.judge !== null ? { judge: layer.arena.judge } : {}) };
  }
  return { tasks, panels, workTypes: layer.workTypes.map((w) => ({ name: w.name, use: w.use, ...jsonAssignment(w) })) };
}
const SPARE_PROFILE = {
  tasks: Object.fromEntries(ROLES.map((role) => [role, { target: 'spare/x', effort: 'max', use: 'spare use', escalate: { after: 1, target: 'spare/big' } }])),
  panels: { 'other-family': ['sparex'], interrogate: ['code'], arena: { judge: 'code' } },
  workTypes: [{ name: 'spare-only', use: 'spare use', target: 'spare/y' }],
};

function cellText(cell: MdCell, ticks: boolean): string {
  if (cell.base === '') return '';
  if (cell.esc) return `${cell.base}, ${cell.esc.value} after ${cell.esc.after} failed tries`;
  return ticks ? `\`${cell.base}\`` : cell.base;
}
const TABLE_HEAD = ['| Task | Use for | Model | Effort |', '| --- | --- | --- | --- |'];
function agentsMarkdown(a: AgentsLayer): string {
  const name = (n: string) => (a.ticks ? `\`${n}\`` : n);
  const line = (task: string, use: string, modelCell: string, effort: string) => `| ${name(task)} | ${use} | ${modelCell} | ${effort} |`;
  const roleLines = ROLES.flatMap((role) => {
    const row = a.roles[role];
    return row ? [line(row.alias ? ALIASES[role]! : role, row.use, cellText(row.model, a.ticks), cellText(row.effort, a.ticks))] : [];
  });
  const panelLines = [
    ...(a.otherFamily ? [line('other-family', a.otherFamily.use, otherFamilyText(a.otherFamily), a.otherFamily.effort)] : []),
    ...(a.interrogate ? [line('interrogate', a.interrogate.use, listText(a.interrogate.seats), a.interrogate.effort)] : []),
    ...(a.arena ? [line('arena', a.arena.use, listText([
      ...a.arena.runners,
      ...(a.arena.judge !== null ? [a.arena.spaced ? `judge = ${a.arena.judge}` : `judge=${a.arena.judge}`] : []),
    ]), a.arena.effort)] : []),
  ];
  const workTypeLines = a.workTypes.map((w) => line(w.name, w.use, cellText(w.model, a.ticks), cellText(w.effort, a.ticks)));
  const rows = a.wtFirst ? [...workTypeLines, ...roleLines, ...panelLines] : [...roleLines, ...panelLines, ...workTypeLines];
  return [
    '# Project', '', '## Workflow', '', '- Land: pr', '',
    ...(rows.length ? ['### Models', '', ...TABLE_HEAD, ...rows, ''] : []),
    ...(a.decoy ? ['## Elsewhere', '', ...TABLE_HEAD, '| code | decoy use | decoy/x | max |', '| decoy-type | decoy use | decoy/y | low |', ''] : []),
  ].join('\n');
}

interface World { home: string; proj: string; label: (source: string) => string; mask: (text: string) => string; release: () => void }
function writeWorld(h: History): World {
  const home = mkdtempSync(join(tmpdir(), 'orbit-merge-home-'));
  const proj = mkdtempSync(join(tmpdir(), 'orbit-merge-proj-'));
  try {
    mkdirSync(join(proj, '.git', 'objects'), { recursive: true });
    mkdirSync(join(proj, '.git', 'refs'));
    writeFileSync(join(proj, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    if (h.user) {
      mkdirSync(join(home, '.config', 'orbit'), { recursive: true });
      const profiles = { work: profileJson(h.user), ...(h.user.spare ? { spare: SPARE_PROFILE } : {}) };
      writeFileSync(join(home, '.config', 'orbit', 'config.json'), JSON.stringify({ version: 1, activeProfile: 'work', profiles }));
    }
    if (h.agents) writeFileSync(join(proj, 'AGENTS.md'), agentsMarkdown(h.agents));
    if (h.orbit) {
      mkdirSync(join(proj, '.orbit'));
      writeFileSync(join(proj, '.orbit', 'config.json'), JSON.stringify(profileJson(h.orbit)));
    }
  } catch (error) {
    rmSync(home, { recursive: true, force: true });
    rmSync(proj, { recursive: true, force: true });
    throw error;
  }
  const roots = [...new Set([proj, realpathSync(proj)])];
  const homes = [...new Set([home, realpathSync(home)])];
  const sources = new Map<string, string>([
    ['default', 'default'],
    ...homes.map((root): [string, string] => [join(root, '.config', 'orbit', 'config.json'), 'user']),
    ...roots.flatMap((root): Array<[string, string]> => [[join(root, '.orbit', 'config.json'), 'orbit'], [join(root, 'AGENTS.md'), 'agents']]),
  ]);
  const mask = (text: string) => [...roots, ...homes].sort((x, y) => y.length - x.length)
    .reduce((acc, root) => acc.replaceAll(root, root.includes('home') ? '<home>' : '<proj>'), text);
  return {
    home,
    proj,
    label: (source) => sources.get(source) ?? mask(source),
    mask,
    release: () => {
      rmSync(home, { recursive: true, force: true });
      rmSync(proj, { recursive: true, force: true });
    },
  };
}

interface ObservedRow { task: string; kind: string; use: string; target: string; targetSource: string; effort: string; effortSource: string }
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Records `rows` (each row's cells and sources) or `error` (what the merge threw). */
function driver(plan: Plan, observe: (checkpoint: string, value: unknown) => void): void {
  const world = writeWorld(plan.history);
  try {
    const { rows } = getEffectiveAssignments(world.home, world.proj);
    observe('rows', rows.map((r): ObservedRow => ({
      task: r.task, kind: r.kind, use: r.use, target: r.target, targetSource: world.label(r.targetSource),
      effort: r.effort, effortSource: world.label(r.effortSource),
    })));
  } catch (error) {
    observe('error', world.mask(message(error)));
  } finally {
    world.release();
  }
}

/** Records `escalation`: what `resolveTask` picks for each probe, read from its public result. */
function escalationDriver(plan: Plan, observe: (checkpoint: string, value: unknown) => void): void {
  const world = writeWorld(plan.history);
  try {
    observe('escalation', plan.probes.map(({ task, tries }) => {
      try {
        const r = resolveTask({ task, tries, home: world.home, projectDir: world.proj });
        const target = r.mode === 'inherit' ? 'inherit'
          : r.mode === 'alias' ? (r.alias ?? '')
            : r.target ? `${r.target.providerInstanceId}/${r.target.model}` : `mode ${r.mode}`;
        return { task, tries, target, effort: r.requestedEffort ?? '' };
      } catch (error) {
        return { task, tries, error: world.mask(message(error)) };
      }
    }));
  } finally {
    world.release();
  }
}

// ---------------------------------------------------------------------------
// Checks. Each compares one checkpoint with the model and names its law.

const LAW = {
  cell: 'per-cell precedence',
  source: 'source',
  escalation: 'escalation travels with its cell',
  rows: 'row set and order',
  noThrow: 'no throw on valid input',
} as const;

function observed(observations: ReadonlyArray<Observation>, checkpoint: string): unknown {
  return observations.find((o) => o.checkpoint === checkpoint)?.value;
}
function firstDifference(actual: Record<string, unknown>, owed: Record<string, unknown>): string {
  for (const key of Object.keys(owed)) {
    if (JSON.stringify(actual[key]) !== JSON.stringify(owed[key])) return `${key}: got ${JSON.stringify(actual[key])}, owed ${JSON.stringify(owed[key])}`;
  }
  return 'rows differ';
}

/** Compares the named fields of every expected row, keyed by task. */
function checkRowFields(law: string, fields: ReadonlyArray<keyof ObservedRow & keyof ExpectedRow>) {
  return (_plan: Plan, observations: ReadonlyArray<Observation>, expected: Expected) => {
    const error = observed(observations, 'error');
    if (error !== undefined) return violation('rows', `getEffectiveAssignments threw: ${String(error)}`, law);
    const rows = (observed(observations, 'rows') ?? []) as ObservedRow[];
    const pick = (row: ObservedRow | ExpectedRow) => Object.fromEntries(fields.map((f) => [f, row[f]]));
    const actual = Object.fromEntries(expected.rows.map((e) => {
      const row = rows.find((r) => r.task === e.task);
      return [e.task, row ? pick(row) : 'missing'];
    }));
    const owed = Object.fromEntries(expected.rows.map((e) => [e.task, pick(e)]));
    return differs('rows', law, actual, owed, firstDifference(actual, owed)) ?? pass;
  };
}

function checkEscalation(_plan: Plan, observations: ReadonlyArray<Observation>, expected: Expected) {
  const actual = (observed(observations, 'escalation') ?? []) as Array<Record<string, unknown>>;
  const label = (p: Record<string, unknown>) => `${String(p.task)} at tries ${String(p.tries)}`;
  const at = (p: Record<string, unknown>) => ('error' in p ? `threw ${String(p.error)}` : `${String(p.target)} @ ${String(p.effort) || '(none)'}`);
  const firstBad = expected.probes.findIndex((p, i) => JSON.stringify(actual[i]) !== JSON.stringify(p));
  const difference = firstBad < 0 ? 'probes differ'
    : `${label({ ...expected.probes[firstBad] })}: got ${actual[firstBad] ? at(actual[firstBad]) : 'nothing'}, owed ${at({ ...expected.probes[firstBad] })}`;
  return differs('escalation', LAW.escalation, actual, expected.probes, difference) ?? pass;
}

/** True when `sequence` lists the names of `order` that it holds in `order`'s order. */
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
  // Either project source may lead where they share a name; each keeps its own table order.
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

/** A corrupted copy of one checkpoint's value. */
function corruptAt<T>(checkpoint: string, change: (value: T) => T) {
  return (trace: ReadonlyArray<Observation>) => trace.map((o) => (o.checkpoint === checkpoint ? { ...o, value: change(o.value as T) } : o));
}
const editRow = (task: string, edit: Partial<ObservedRow>) => corruptAt<ObservedRow[]>('rows', (rows) => rows.map((r) => (r.task === task ? { ...r, ...edit } : r)));

const resolvePlan = (history: History): Plan => ({ history, probes: probesOf(history) });

const SHARED_LIMITS = 'Not generated: malformed files and projectConfigError, duplicate AGENTS.md rows, the legacy models.md migration, verifier\'s `other-family` Model and onAllFailed, options, fallbacks, escalation options, provider-native effort tokens, bare model aliases (opus, sonnet), alias spellings in JSON task keys or panel seats, and a JSON escalate part on a blank cell. Values come from small per-layer pools (two targets, one escalated target, the five standard efforts, n from 1 to 4, four work-type names). Not observed: options, fallbacks, the escalate field\'s shape, onAllFailed, userTarget, userEffort, entries and judge.';

// ---------------------------------------------------------------------------
// L1. Per-cell precedence.

const CELL_STATES = ['agents-blank-over-user', 'role-cell-per-layer', 'model-from-later-layer', 'panel-falls-through', 'panel-use-cell', 'panel-effort-cell', 'alias-row', 'orbit-absent', 'agents-absent', 'user-absent', 'no-layers', 'spare-profile', 'agents-decoy-table'] as const satisfies readonly State[];
oracleProperty<History, Expected, Plan>({
  id: 'models-merge-cell-precedence',
  owns: ['src/config.ts#getEffectiveAssignments', 'src/config.ts#rowsToProfile'],
  law: {
    statement: 'For every role, panel and work-type row and every cell (Model, Use for, Effort), the effective value is the first non-blank value from .orbit/config.json, then the AGENTS.md `## Workflow` > `### Models` table, then the user\'s active profile, else the default: Model `inherit` (other-family `inherit`, interrogate `judgment, other-family`, arena runners judgment, code and judge other-family), a role\'s built-in Use for or a work type\'s own name, blank Effort. A panel\'s Use for is always its built-in text, and interrogate and arena always have a blank Effort.',
    authority: `plugin/rules.md:89 ("Each cell comes from the project's .orbit/config.json, else its AGENTS.md table, else that user-wide profile, else the default. An empty cell, a missing row and a missing table all fall through to the next source.") and :95 ("For a row in both tables, resolve Use for, Model and Effort cell by cell."). ${AUTHOR}: every cell of every row merges this way. Panel Use for, under rules.md:95 ("Panels name their roles, so they never take a work type"; the JSON config has no field for it). interrogate and arena Effort, under docs/guide/08-make-it-fit.md:64 and docs/cli.md:80 (each seat takes @<effort>; the CLI refuses --effort on them).`,
    limits: `${SHARED_LIMITS} Arena's Model is one cell shown as \`runners=[...] judge=...\`, so a cell naming only a judge keeps the default runners. AGENTS.md drops an Effort or Use for cell on a panel row without a warning; whether it should warn is not judged. A work type with no Model cell shows \`inherit\`; whether the lead then runs it on \`code\` (rules.md:95, "A work type's empty Model is the code model") is outside this oracle.`,
  },
  histories: histories(['agents-blank-over-user', 'role-cell-per-layer', 'model-from-later-layer', 'panel-cells', 'alias-row', 'orbit-absent', 'agents-absent', 'user-absent', 'no-layers', 'decoys'], CELL_STATES, 30),
  resolve: resolvePlan,
  model,
  reached: reachOf(CELL_STATES),
  driver,
  check: checkRowFields(LAW.cell, ['use', 'target', 'effort']),
  calibrations: [{
    name: 'last layer wins',
    law: LAW.cell,
    history: { constructed: 'role-cell-per-layer' },
    corrupt: editRow('judgment', { target: 'user/b' }),
  }],
});

// ---------------------------------------------------------------------------
// L2. Source.

const SOURCE_STATES = ['model-from-later-layer', 'role-cell-per-layer', 'agents-blank-over-user', 'alias-row', 'user-only-work-type'] as const satisfies readonly State[];
oracleProperty<History, Expected, Plan>({
  id: 'models-merge-source',
  owns: ['src/config.ts#getEffectiveAssignments', 'src/config.ts#rowsToProfile'],
  law: {
    statement: 'For every role, panel and work-type row, targetSource names the layer whose Model cell is the effective value and effortSource the layer whose Effort cell is (.orbit/config.json, AGENTS.md or the user config file), else `default`; never the layer where the row first appears.',
    authority: `cli/test/cli.test.ts:390 (advisor's targetSource is AGENTS.md and its effortSource the user config); plugin/rules.md:89. ${AUTHOR}: each cell's source is the layer of that cell.`,
    limits: `${SHARED_LIMITS} Use for has no source field, so its layer is judged only through its value (per-cell precedence).`,
  },
  histories: histories(['model-from-later-layer', 'role-cell-per-layer', 'agents-blank-over-user', 'alias-row', 'user-only-work-type'], SOURCE_STATES, 30),
  resolve: resolvePlan,
  model,
  reached: reachOf(SOURCE_STATES),
  driver,
  check: checkRowFields(LAW.source, ['targetSource', 'effortSource']),
  calibrations: [{
    name: 'source of the row, not the cell',
    law: LAW.source,
    history: { constructed: 'role-cell-per-layer' },
    corrupt: editRow('judgment', { effortSource: 'orbit' }),
  }],
});

// ---------------------------------------------------------------------------
// L3. Escalation travels with its cell. The probes sit at n-1, n and past
// the largest n of every escalation the row carries in any layer, so a rule
// applied a try early or late, from a shadowed cell, or at another cell's n
// shows at some probe.

const ESCALATION_STATES = ['split-escalation', 'agents-differing-n', 'json-shared-rule', 'shadowed-escalation'] as const satisfies readonly State[];
oracleProperty<History, Expected, Plan>({
  id: 'models-merge-escalation',
  owns: ['src/config.ts#getEffectiveAssignments', 'src/config.ts#rowsToProfile'],
  law: {
    statement: 'For every role and work-type row and every try count, resolveTask runs on the chosen Model cell\'s escalated value once that cell\'s own n tries have failed and on its base value before, and asks for the chosen Effort cell\'s escalated effort on the same terms; an escalation written on a cell that lost the precedence never applies. An AGENTS.md cell carries its own `, <value> after <n> failed tries`; a JSON `escalate: {after, target, effort}` is one rule whose target part belongs to that layer\'s Model cell and whose effort part to its Effort cell, at the shared after.',
    authority: `plugin/rules.md:89 ("A work type's cell may add \`, <value> after <n> failed tries\`, and that value holds once n tries at the unit have failed."), under which each escalating cell keeps its own n. ${AUTHOR}: an escalation applies only when the cell it is written in is chosen, for roles as well as work types.`,
    limits: `${SHARED_LIMITS} resolveTask runs without a T3 catalog, so availability, family checks and the effort option's mapping are not judged; the observation is the resolved target (inherit, an alias, or provider/model) and requestedEffort. Panels take no escalation.`,
  },
  histories: histories(['split-escalation', 'agents-differing-n', 'json-shared-rule', 'shadowed-escalation'], ESCALATION_STATES, 15),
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
});

// ---------------------------------------------------------------------------
// L4. Row set and order.

const ROW_STATES = ['user-only-work-type', 'shared-work-type', 'both-project-sources', 'spare-profile', 'agents-decoy-table'] as const satisfies readonly State[];
oracleProperty<History, Expected, Plan>({
  id: 'models-merge-rows',
  owns: ['src/config.ts#getEffectiveAssignments', 'src/config.ts#rowsToProfile'],
  law: {
    statement: 'The rows are the 5 roles, then the 3 panels (other-family, interrogate, arena), then one row per work type that any layer names: first the project\'s work types (.orbit/config.json and AGENTS.md), each source in its own table order, then the user-only work types in the user profile\'s order. The order between the two project sources, where they share a name or interleave, is free.',
    authority: `plugin/rules.md:95 ("Project work types come first in table order, followed by user-wide work types absent from the project, in their table order."). ${AUTHOR}: rows are roles, panels, then work types. rules.md does not state the order between .orbit/config.json and AGENTS.md work types, so any order keeping each source's own order is accepted.`,
    limits: `${SHARED_LIMITS} The order of the roles among themselves and of the panels among themselves is not judged.`,
  },
  histories: histories(['user-only-work-type', 'project-and-user-work-types', 'decoys'], ROW_STATES, 30),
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
});

// ---------------------------------------------------------------------------
// L5. No throw on valid input.

const NO_THROW_STATES = ['no-layers', 'every-layer-present', 'alias-row'] as const satisfies readonly State[];
oracleProperty<History, Expected, Plan>({
  id: 'models-merge-no-throw',
  owns: ['src/config.ts#getEffectiveAssignments', 'src/config.ts#rowsToProfile'],
  law: {
    statement: 'For every set of valid files (each layer present or absent, every generated row and cell), getEffectiveAssignments returns its rows without throwing.',
    authority: `${AUTHOR}: valid input never makes the merge throw; a duplicate Models row may (config.ts:179).`,
    limits: `${SHARED_LIMITS} Duplicate rows and malformed files are outside the grammar, so their errors are not judged.`,
  },
  histories: histories(['no-layers', 'every-layer-present', 'alias-row'], NO_THROW_STATES, 30),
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
});
