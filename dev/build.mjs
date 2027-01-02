/* Builds index.html (computers) and phone.html (phones) from src/, each one page that opens by double-click.
   src/page.html is the markup; each whole line `@@ css/…` or `@@ js/…` in it is replaced by that file,
   verbatim. The JS files are one IIFE cut into pieces (it opens in js/00-helpers.js and closes in
   js/85-boot.js), so they share one scope and must join in name order; they are not modules.

   src/phone.html is the phone's page. Its `@@ markup` is everything between the styles and the scripts of page.html,
   and its `@@ scripts` are page.html's own, in the same order, with the phone's file (js/82-phone.js) before the last:
   so both pages always run the same drawing engine.

     node dev/build.mjs           write both pages
     node dev/build.mjs --check   fail if a page is stale or ARCHITECTURE.md misses a file
                                  (both refuse two functions of one name)
     node dev/build.mjs --force   overwrite an index.html that was edited by hand

   Line 2 of index.html says it is built, with a hash of the rest, so a hand edit to index.html is
   caught before a build would overwrite it. No dependencies: plain Node. */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = p => readFileSync(join(root, p), 'utf8');
const sha = s => createHash('sha256').update(s).digest('hex').slice(0, 16);
const BANNER = /^<!-- Built from src\/ by dev\/build\.mjs .* sha256 ([0-9a-f]{16}) -->\n/m;

// the page without its banner line, and the hash that line recorded (null when there is none)
function split(html) {
  const m = html.match(BANNER);
  return m ? { body: html.replace(BANNER, ''), hash: m[1] } : { body: html, hash: null };
}

const PAGES = { 'index.html': 'src/page.html', 'phone.html': 'src/phone.html' };
function source(page) {
  const src = read(page);
  if (page === 'src/page.html') return src;
  const desk = read('src/page.html'), markup = desk.slice(desk.indexOf('<div class="stage"'), desk.indexOf('<script src="js/shaders.js">'));
  const scripts = desk.match(/^@@ js\/.*\n/gm);
  scripts.splice(-1, 0, '@@ js/82-phone.js\n');
  return src.replace('@@ markup\n', () => markup).replace('@@ scripts\n', () => scripts.join(''));
}
export function build(name = 'index.html') {
  const body = source(PAGES[name]).replace(/^@@ (\S+)\n/gm, (_, p) => read('src/' + p));
  const i = body.indexOf('\n') + 1;   // after <!doctype html>
  return body.slice(0, i) + `<!-- Built from src/ by dev/build.mjs (edit src/, then run: node dev/build.mjs) · sha256 ${sha(body)} -->\n` + body.slice(i);
}

// every source file is named in ARCHITECTURE.md, and every file it names exists
function mapProblems() {
  const map = read('ARCHITECTURE.md'), files = ['src/page.html', 'src/phone.html', 'js/shaders.js'];
  for (const d of ['src/css', 'src/js']) for (const n of readdirSync(join(root, d))) if (/\.(css|js)$/.test(n)) files.push(`${d}/${n}`);
  for (const n of readdirSync(join(root, 'dev'))) if (/\.(m?js|sh)$/.test(n)) files.push(`dev/${n}`);
  const missing = files.filter(f => !map.includes('`' + f + '`'));
  const gone = [...map.matchAll(/`((?:src|dev|js)\/[^`\s*]+\.[a-z]+)`/g)].map(m => m[1]).filter(p => !existsSync(join(root, p)));
  return [...missing.map(f => `ARCHITECTURE.md does not list ${f}`), ...gone.map(f => `ARCHITECTURE.md names ${f}, which does not exist`)];
}

// the JS files share one scope, so a second function of the same name would quietly replace the first
function nameProblems() {
  const at = new Map(), out = [];
  for (const n of readdirSync(join(root, 'src/js')).filter(n => n.endsWith('.js'))) for (const [, name] of read('src/js/' + n).matchAll(/^(?:async )?function (\w+)/gm)) {
    if (at.has(name)) out.push(`function ${name} is in both src/js/${at.get(name)} and src/js/${n}`); else at.set(name, n);
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), names = Object.keys(PAGES);
  const cur = n => existsSync(join(root, n)) ? read(n) : null;
  if (args.includes('--check')) {
    const problems = [...mapProblems(), ...nameProblems()];
    for (const n of names) if (cur(n) !== build(n)) problems.push(`${n} is stale: run node dev/build.mjs (or move a hand edit into src/ first)`);
    if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
    console.log('index.html and phone.html are current and ARCHITECTURE.md lists every file.');
  } else {
    const twice = nameProblems();
    if (twice.length) { console.error(twice.join('\n')); process.exit(1); }
    for (const n of names) {
      const out = build(n), was = cur(n);
      if (was === null || was === out || args.includes('--force')) continue;
      const { body, hash } = split(was);
      if (hash !== sha(body) && body !== split(out).body) {
        console.error(`${n} was edited by hand since the last build. Move the change into src/, then build again\n(or run with --force to discard it).`);
        process.exit(1);
      }
    }
    for (const n of names) writeFileSync(join(root, n), build(n));
    console.log('Built index.html and phone.html from src/.');
  }
}
