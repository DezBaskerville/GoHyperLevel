#!/usr/bin/env node
/**
 * German UI and server texts that still have no English entry.
 *
 *   node scripts/i18n-missing.mjs            # one line per gap
 *   node scripts/i18n-missing.mjs --summary  # counts by area
 *   node scripts/i18n-missing.mjs --json
 *
 * Reuses scripts/i18n-check.mjs (the same parser `npm run i18n:check` uses):
 *  - call:    a t()/tr() text with no entry in that namespace's English catalog or in core
 *  - ui:      German JSX text, labels, placeholders, toasts and other shown strings with no English catalog entry
 *  - server:  a German message passed to bad()/notFound()/HttpError that server/i18n/errors-en.ts does not cover
 *
 * German is the source language. A string that already has an English catalog entry is not listed, even when a
 * screen still has to call t() before it will show that entry.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { GERMAN, readCatalog, readRegistry, repoRoot, scanSource } from './i18n-check.mjs';

const read = (rel) => readFileSync(join(repoRoot, rel), 'utf8');
const exists = (rel) => {
  try {
    return statSync(join(repoRoot, rel)).isFile() || statSync(join(repoRoot, rel)).isDirectory();
  } catch {
    return false;
  }
};
const walk = (dir) =>
  readdirSync(join(repoRoot, dir)).flatMap((f) => {
    const rel = `${dir}/${f}`;
    if (statSync(join(repoRoot, rel)).isDirectory()) return walk(rel);
    return /\.tsx?$/.test(f) && !/\.d\.ts$/.test(f) ? [rel] : [];
  });

/** Broader than the UI word list: server messages are often a short "Passwort falsch" with no umlaut. */
const SERVER_DE = /[äöüÄÖÜß]|\b(nicht|kein|keine|fehlt|falsch|ungültig|ungueltig|bitte|bereits|noch|oder|und|für|fuer|von|der|die|das|ein|eine|ist|sind|muss|kann|wird|wurde|Fehler|fehler|unbekannt|erwartet|angeben|zuerst|schon|ohne|mit|auf|aus|bei|nach|zum|zur|im|dem|den|des|wenn|dann|aber|hier|diese|dieser|dieses|nur|auch|gibt|soll)\b/i;

function calleeName(e) {
  if (!e) return '';
  if (ts.isIdentifier(e)) return e.text;
  if (ts.isPropertyAccessExpression(e)) return e.name.text;
  if (ts.isNewExpression(e)) return calleeName(e.expression);
  return '';
}

/** `{v0}` / `{v1}` stand for the holes of a template literal, in order – the same shape as errors-en.ts. */
function patternsOf(node) {
  if (!node) return [];
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) return patternsOf(node.expression);
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
  if (ts.isTemplateExpression(node)) {
    let i = 0;
    let s = node.head.text;
    for (const span of node.templateSpans) s += `{v${i++}}` + span.literal.text;
    return [s];
  }
  if (ts.isConditionalExpression(node)) return [...patternsOf(node.whenTrue), ...patternsOf(node.whenFalse)];
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.BarBarToken) return [...patternsOf(node.left), ...patternsOf(node.right)];
  return [];
}

/** Namespace of the `const name = useT('…')` / `tr('…')` that is in scope for this call. */
function namespaceInScope(node, name) {
  const declared = (block) => {
    for (const s of block.statements ?? []) {
      if (!ts.isVariableStatement(s)) continue;
      for (const d of s.declarationList.declarations) {
        if (!ts.isIdentifier(d.name) || d.name.text !== name || !d.initializer || !ts.isCallExpression(d.initializer)) continue;
        const c = calleeName(d.initializer.expression);
        const arg = d.initializer.arguments[0];
        if ((c === 'useT' || c === 'tr') && arg && ts.isStringLiteral(arg)) return arg.text;
      }
    }
    return undefined;
  };
  let n = node;
  while (n) {
    if (ts.isBlock(n) || ts.isSourceFile(n) || ts.isModuleBlock(n)) {
      const hit = declared(n);
      if (hit) return hit;
    }
    n = n.parent;
  }
  return undefined;
}

function readErrorKeys() {
  const rel = 'server/i18n/errors-en.ts';
  const sf = ts.createSourceFile(rel, read(rel), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const keys = new Set();
  const visit = (n) => {
    if (ts.isPropertyAssignment(n)) {
      const name = n.name && (ts.isStringLiteral(n.name) || ts.isIdentifier(n.name) || ts.isNumericLiteral(n.name)) ? n.name.text : undefined;
      if (name) keys.add(name);
    }
    n.forEachChild(visit);
  };
  visit(sf);
  return keys;
}

/**
 * @returns {{ rule: 'call' | 'ui' | 'server', file: string, line: number, text: string, namespace?: string }[]}
 */
export function missingTranslations(root = repoRoot) {
  const reg = readRegistry(root);
  const catalogs = {};
  for (const [ns, rel] of Object.entries(reg.catalogs.en ?? {})) {
    if (exists(rel)) catalogs[ns] = readCatalog(rel, root);
  }
  const covered = new Set(Object.values(catalogs).flatMap((c) => [...c.keys()]));
  const findings = [];
  const add = (rule, file, line, text, extra = {}) => findings.push({ rule, file, line, text, ...extra });

  for (const rel of walk('web/src')) {
    // catalogs and the English handbook are the translations themselves (German key → English value)
    if (rel.startsWith('web/src/i18n/') || rel.endsWith('.en.ts') || rel.endsWith('.test.ts') || rel.endsWith('.test.tsx')) continue;
    const src = read(rel);
    const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true, rel.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const { calls, untranslated } = scanSource(rel, src, { catalogKeys: covered, scan: true });
    // scanSource reports the line, not the node. Resolve the namespace from the first t()/tr() on that line
    // whose text is the key – a file can use several namespaces (settings + calendar in one file).
    const callsByLine = new Map();
    const visitCalls = (n) => {
      if (ts.isCallExpression(n)) {
        const expr = n.expression;
        const ident = ts.isIdentifier(expr) ? expr : ts.isPropertyAccessExpression(expr) && expr.name.text === 'plural' && ts.isIdentifier(expr.expression) ? expr.expression : undefined;
        const arg = ident && n.arguments[0];
        const key = arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) ? arg.text : undefined;
        if (ident && key !== undefined) {
          const line = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
          const list = callsByLine.get(line) ?? [];
          list.push({ key, ns: namespaceInScope(n, ident.text) });
          callsByLine.set(line, list);
        }
      }
      n.forEachChild(visitCalls);
    };
    visitCalls(sf);
    const seen = new Set();
    for (const c of calls) {
      const hit = (callsByLine.get(c.line) ?? []).find((x) => x.key === c.key);
      const ns = hit?.ns;
      const id = `${ns ?? ''}\0${c.key}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const own = ns ? catalogs[ns] : undefined;
      if (own?.has(c.key) || catalogs.core?.has(c.key)) continue;
      if (!ns && covered.has(c.key)) continue;
      add('call', rel, c.line, c.key, { namespace: ns });
    }
    for (const u of untranslated) add('ui', rel, u.line, u.text, { why: u.why });
  }

  const errors = readErrorKeys();
  for (const rel of walk('server')) {
    if (rel === 'server/i18n/errors-en.ts' || rel.endsWith('.test.ts')) continue;
    const src = read(rel);
    const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const seen = new Set();
    const visit = (n) => {
      if (ts.isCallExpression(n) || ts.isNewExpression(n)) {
        const name = calleeName(n.expression);
        const arg = name === 'bad' || name === 'notFound' ? n.arguments?.[0] : name === 'HttpError' ? n.arguments?.[1] : undefined;
        for (const text of patternsOf(arg)) {
          const key = text.replace(/\s+/g, ' ').trim();
          if (!key || key.length > 2000 || seen.has(key) || errors.has(key) || !SERVER_DE.test(key)) continue;
          seen.add(key);
          const line = sf.getLineAndCharacterOfPosition((arg ?? n).getStart(sf)).line + 1;
          add('server', rel, line, key);
        }
      }
      n.forEachChild(visit);
    };
    visit(sf);
  }
  return findings;
}

const isMain = process.argv[1] && /i18n-missing\.mjs$/.test(process.argv[1]);
if (isMain) {
  const args = process.argv.slice(2);
  const findings = missingTranslations();
  if (args.includes('--json')) {
    console.log(JSON.stringify(findings, null, 2));
  } else if (args.includes('--summary')) {
    const by = new Map();
    for (const f of findings) {
      const area = f.file.split('/').slice(0, 3).join('/');
      const k = `${f.rule} ${area}`;
      by.set(k, (by.get(k) ?? 0) + 1);
    }
    const rules = { call: 0, ui: 0, server: 0 };
    for (const f of findings) rules[f.rule] += 1;
    console.log(`${findings.length} missing (${rules.call} t()/tr() calls, ${rules.ui} UI strings, ${rules.server} server texts)`);
    for (const [k, n] of [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40)) console.log(String(n).padStart(5), k);
  } else if (!findings.length) {
    console.log('i18n: every German UI string and server error text has an English entry.');
  } else {
    for (const f of findings) console.log(`${f.rule.padEnd(8)} ${relative(repoRoot, join(repoRoot, f.file))}:${f.line}  ${f.namespace ? `[${f.namespace}] ` : ''}${f.text}${f.why ? `  (${f.why})` : ''}`);
    console.log(`\n${findings.length} missing – an English catalog entry (web) or errors-en.ts (server) is still needed`);
  }
  process.exit(findings.length ? 1 : 0);
}
