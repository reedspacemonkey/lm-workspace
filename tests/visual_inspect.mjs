#!/usr/bin/env node
/**
 * Static checks for HTML pages, run before looking at them in a browser:
 * inline scripts parse, element ids are unique, required elements exist,
 * and forbidden text is absent. Used by agent/skills/visual-inspect-and-revise.skill.md.
 *
 *   node tests/visual_inspect.mjs [page.html ...] [--require '#id' | '.class' ...]
 *                                 [--forbid REGEX ...] [--config file.json]
 *
 * With no page, checks index.html. Per-page requirements can live in
 * tests/visual_inspect.config.json: { "index.html": { "require": [...], "forbid": [...] } }.
 * Exit codes: 0 all checks passed, 1 a check failed, 2 bad arguments or unreadable file.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const JS_TYPES = new Set(['', 'text/javascript', 'application/javascript', 'module']);
const JSON_TYPES = new Set(['application/json', 'application/ld+json', 'importmap']);

function parseArgs(argv) {
  const opts = { pages: [], require: [], forbid: [], config: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      if (i + 1 >= argv.length) usage(`${a} needs a value`);
      return argv[++i];
    };
    if (a === '--require') opts.require.push(value());
    else if (a === '--forbid') opts.forbid.push(value());
    else if (a === '--config') opts.config = value();
    else if (a === '-h' || a === '--help') usage();
    else if (a.startsWith('--')) usage(`unknown option ${a}`);
    else opts.pages.push(a);
  }
  if (!opts.pages.length) opts.pages.push('index.html');
  return opts;
}

function usage(error) {
  const text = "usage: visual_inspect.mjs [page.html ...] [--require '#id'|'.class' ...] [--forbid REGEX ...] [--config file.json]";
  if (error) {
    console.error(`error: ${error}\n${text}`);
    process.exit(2);
  }
  console.log(text);
  process.exit(0);
}

function loadConfig(explicit) {
  const fallback = path.join(path.dirname(fileURLToPath(import.meta.url)), 'visual_inspect.config.json');
  const file = explicit || (fs.existsSync(fallback) ? fallback : null);
  if (!file) return {};
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    usage(`can't read config ${file}: ${err.message}`);
  }
}

const lineAt = (text, index) => text.slice(0, index).split('\n').length;
const attr = (attrs, name) => (attrs.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i')) || [])[1];

// Markup with scripts, styles and comments blanked out, so ids or classes
// that only appear inside script strings or CSS don't count. Lengths are kept,
// so offsets still map to the same lines.
function markupOnly(html) {
  const blank = (m) => m.replace(/[^\n]/g, ' ');
  return html
    .replace(/<!--[\s\S]*?-->/g, blank)
    .replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi, (m, open, body, close) => open + blank(body) + close)
    .replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (m, open, body, close) => open + blank(body) + close);
}

function checkScripts(page, html, issues) {
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match;
  let n = 0;
  while ((match = re.exec(html))) {
    n++;
    const [, attrs, body] = match;
    if (attr(attrs, 'src') !== undefined || !body.trim()) continue;
    const type = (attr(attrs, 'type') || '').toLowerCase();
    const bodyLine = lineAt(html, match.index + match[0].indexOf('>') + 1);
    if (JSON_TYPES.has(type)) {
      try {
        JSON.parse(body);
      } catch (err) {
        issues.push(`${page}:${bodyLine} script #${n} (${type}): invalid JSON: ${err.message}`);
      }
      continue;
    }
    if (!JS_TYPES.has(type)) continue; // templates and other data blocks
    const tmp = path.join(os.tmpdir(), `visual-inspect-${process.pid}-${n}.${type === 'module' ? 'mjs' : 'js'}`);
    fs.writeFileSync(tmp, body);
    const res = spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8' });
    fs.rmSync(tmp, { force: true });
    if (res.status !== 0) {
      const where = Number((res.stderr.match(/:(\d+)\r?\n/) || [])[1] || 1);
      const what = (res.stderr.match(/^\w*Error: .*$/m) || [res.stderr.trim().split('\n').pop()])[0];
      issues.push(`${page}:${bodyLine + where - 1} script #${n}: ${what}`);
    }
  }
}

function checkIds(page, markup, issues) {
  const seen = new Map();
  for (const m of markup.matchAll(/<[a-z][^>]*?\sid\s*=\s*["']([^"']+)["']/gi)) {
    const line = lineAt(markup, m.index);
    if (seen.has(m[1])) issues.push(`${page}:${line} duplicate id "${m[1]}" (first on line ${seen.get(m[1])})`);
    else seen.set(m[1], line);
  }
}

function hasElement(markup, selector) {
  if (selector.startsWith('#')) {
    return new RegExp(`\\sid\\s*=\\s*["']${escapeRe(selector.slice(1))}["']`).test(markup);
  }
  if (selector.startsWith('.')) {
    return new RegExp(`\\sclass\\s*=\\s*["'][^"']*(?<![\\w-])${escapeRe(selector.slice(1))}(?![\\w-])`).test(markup);
  }
  return markup.includes(selector);
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function inspect(page, opts, config) {
  let html;
  try {
    html = fs.readFileSync(page, 'utf8');
  } catch (err) {
    usage(`can't read ${page}: ${err.message}`);
  }
  const own = config[page] || config[path.basename(page)] || {};
  const required = [...(own.require || []), ...opts.require];
  const forbidden = [...(own.forbid || []), ...opts.forbid];
  const markup = markupOnly(html);
  const issues = [];

  checkScripts(page, html, issues);
  checkIds(page, markup, issues);
  for (const sel of required) {
    if (!hasElement(markup, sel)) issues.push(`${page}: required element ${sel} not found`);
  }
  for (const pattern of forbidden) {
    let re;
    try {
      re = new RegExp(pattern);
    } catch (err) {
      usage(`--forbid ${pattern}: ${err.message}`);
    }
    const m = re.exec(html);
    if (m) issues.push(`${page}:${lineAt(html, m.index)} forbidden text /${pattern}/ found: ${JSON.stringify(m[0].slice(0, 60))}`);
  }
  return { issues, checked: { required: required.length, forbidden: forbidden.length } };
}

const opts = parseArgs(process.argv.slice(2));
const config = loadConfig(opts.config);
let failed = 0;
for (const page of opts.pages) {
  const { issues, checked } = inspect(page, opts, config);
  if (issues.length) {
    failed++;
    console.error(`FAIL ${page}`);
    for (const issue of issues) console.error(`  - ${issue}`);
  } else {
    console.log(`ok   ${page}: scripts parse, ids unique, ${checked.required} required element(s) present, ${checked.forbidden} forbidden pattern(s) absent`);
  }
}
process.exit(failed ? 1 : 0);
