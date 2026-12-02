import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..'));
const plugin = join(root, 'plugin');
const skills = new Set(readdirSync(join(plugin, 'skills')).filter((d) => existsSync(join(plugin, 'skills', d, 'SKILL.md'))));
const agents = new Set(readdirSync(join(plugin, 'agents')).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)));
const isDir = (p) => existsSync(p) && statSync(p).isDirectory();

const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z', '--', 'plugin/*.md', 'plugin/**/*.md'], { cwd: root, encoding: 'utf8' })
  .split('\0')
  .filter(Boolean)
  .map((f) => join(root, f))
  .filter((f) => existsSync(f));

const skillDir = (file) => {
  const parts = relative(plugin, file).split(sep);
  return parts[0] === 'skills' && parts.length > 2 ? join(plugin, 'skills', parts[1]) : null;
};

// Each path resolves against the file's dir, its skill dir (playbooks/*.md are relative to it) and plugin/, and must land inside plugin/ since only plugin/ ships.
function pathBases(file, ref) {
  if (/^\$\{CLAUDE_(SKILL_DIR|PLUGIN_ROOT)\}\//.test(ref)) return { path: ref, bases: [] };
  const anchored = ref.match(/^<orbit-plugin>\/(.*)$/);
  if (anchored) {
    if (/[*<]/.test(anchored[1])) return null;
    return { path: anchored[1], bases: [plugin] };
  }
  if (/[*<${~]/.test(ref) || ref.startsWith('/') || !ref.includes('/')) return null;
  const bases = [dirname(file), skillDir(file), plugin].filter(Boolean);
  const first = ref.split('/')[0];
  if (first !== '.' && first !== '..' && !bases.some((b) => isDir(join(b, first)))) return null;
  return { path: ref, bases };
}

const NOT_SKILLS = new Set(['loop', 'tmp']);
const SLASH_COMMAND = /(?<![\w./~:\\>}*-])\/([a-z][a-z0-9-]*)(?![\w/-]|\.\w|:)/g;
const AGENT = /`([a-z][a-z0-9-]*)`(?= (?:sub)?agents?\b)|`([a-z][a-z0-9-]*-agent)`|subagent_type: "([a-z][a-z0-9-]*)"/g;

const refs = { command: 0, agent: 0, path: 0 };
let broken = 0;
const fail = (file, i, ref, kind) => {
  broken++;
  console.log(`FAIL: ${relative(root, file)}:${i + 1} -> ${ref} (${kind})`);
};

for (const file of files) {
  let fence = null;
  readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    for (const [ref] of line.matchAll(/(?<![\w./-])\/?orbit:[a-z][a-z0-9-]*/g)) fail(file, i, ref, 'orbit: prefix');
    for (const [ref, name] of line.matchAll(SLASH_COMMAND)) {
      if (name.length < 2 || name.endsWith('-') || NOT_SKILLS.has(name)) continue;
      refs.command++;
      if (!skills.has(name)) fail(file, i, ref, 'command');
    }
    for (const [, ...names] of line.matchAll(AGENT)) {
      const name = names.find(Boolean);
      if (name === 'general-purpose') continue;
      refs.agent++;
      if (!agents.has(name)) fail(file, i, name, 'agent');
    }
    const marker = line.match(/^\s*(`{3,}|~{3,})/)?.[1];
    if (marker && (!fence || (marker[0] === fence[0] && marker.length >= fence.length))) {
      fence = fence ? null : marker;
      return;
    }
    // Paths are read from inline code only: fenced blocks hold templates and sample output for the user's project.
    if (fence) return;
    for (const [, , code] of line.matchAll(/(`+)(.+?)\1/g)) {
      for (const token of code.split(/\s+/)) {
        const ref = token.replace(/^["'(]+|["'),.:;]+$/g, '').replace(/#.*$/, '');
        if (!/\.(md|mjs|ts|sh|tsv|json)$|(^|\/)scripts\//.test(ref)) continue;
        const target = pathBases(file, ref);
        if (!target) continue;
        refs.path++;
        const resolves = (b) => {
          const p = resolve(b, target.path);
          return (p === plugin || p.startsWith(plugin + sep)) && existsSync(p);
        };
        if (!target.bases.some(resolves)) fail(file, i, ref, 'path');
      }
    }
  });
}

console.log(`${refs.command + refs.agent + refs.path} references checked, ${broken} broken`);
process.exit(broken ? 1 : 0);
