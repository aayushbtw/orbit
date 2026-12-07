import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// '/' targets are machine paths quoted as examples, not repo links.
const skipPrefixes = ['http:', 'https:', 'mailto:', '/'];
const skipParts = ['${', '<', '{{'];

// Optional file arguments replace the default set, so a negative case can be checked in isolation.
const files = process.argv.length > 2
  ? process.argv.slice(2).map((f) => resolve(f))
  : execFileSync('git', ['ls-files', '-z', '--', 'plugin/*.md', 'plugin/**/*.md', 'README.md', 'docs/*.md'], { cwd: repo, encoding: 'utf8' })
    .split('\0')
    .filter(Boolean)
    .map((f) => join(repo, f));

function proseLines(text) {
  const out = [];
  let fence = null;
  text.split('\n').forEach((line, i) => {
    const marker = line.match(/^\s*(`{3,}|~{3,})/)?.[1];
    if (marker && (!fence || (marker[0] === fence[0] && marker.length >= fence.length))) {
      fence = fence ? null : marker;
      return;
    }
    if (!fence) out.push([line, i + 1]);
  });
  return out;
}

function slug(heading) {
  return heading
    .replace(/<[^>]+>/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[`*]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

const anchorCache = new Map();
function anchors(file) {
  if (!anchorCache.has(file)) {
    const seen = new Map();
    const set = new Set();
    for (const [line] of proseLines(readFileSync(file, 'utf8'))) {
      const heading = line.match(/^ {0,3}#{1,6}\s+(.*?)\s*#*\s*$/)?.[1];
      if (heading !== undefined) {
        const base = slug(heading);
        const n = seen.get(base) ?? 0;
        seen.set(base, n + 1);
        set.add(n ? `${base}-${n}` : base);
      }
      for (const [, id] of line.matchAll(/<a\s+(?:name|id)="([^"]+)"/g)) set.add(id.toLowerCase());
    }
    anchorCache.set(file, set);
  }
  return anchorCache.get(file);
}

function targets(line) {
  const clean = line.replace(/(`+).*?\1/g, '');
  const found = [...clean.matchAll(/!?\[[^\]]*\]\(\s*([^)\s]+)[^)]*\)/g)].map((m) => m[1]);
  for (const [, attr, value] of clean.matchAll(/\b(src|srcset)="([^"]+)"/g)) {
    found.push(...(attr === 'srcset' ? value.split(',').map((s) => s.trim().split(/\s+/)[0]) : [value]));
  }
  return found;
}

let checked = 0;
let broken = 0;
for (const file of files) {
  for (const [line, n] of proseLines(readFileSync(file, 'utf8'))) {
    for (const target of targets(line)) {
      if (skipPrefixes.some((p) => target.startsWith(p)) || skipParts.some((p) => target.includes(p))) continue;
      if (!target.startsWith('#') && !/[/.]/.test(target)) continue;
      checked++;
      const [pathPart, fragment] = target.replace(/\?[^#]*/, '').split('#');
      const dest = pathPart ? resolve(dirname(file), decodeURIComponent(pathPart)) : file;
      let problem = null;
      if (!existsSync(dest)) problem = 'missing file';
      else if (fragment && dest.endsWith('.md') && statSync(dest).isFile() && !anchors(dest).has(decodeURIComponent(fragment).toLowerCase())) problem = 'missing anchor';
      if (problem) {
        broken++;
        console.log(`FAIL: ${relative(repo, file)}:${n} -> ${target} (${problem})`);
      }
    }
  }
}

console.log(`${checked} links checked, ${broken} broken`);
process.exit(broken ? 1 : 0);
