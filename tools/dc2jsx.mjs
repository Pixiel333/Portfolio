#!/usr/bin/env node
/*
 * Converts the validated mockups (design/mockups/*.dc.html, exported from the
 * Claude design canvas) into Preact components under src/dc/.
 *
 *   npm run import-mockups
 *
 * Each mockup holds three parts: <helmet> (fonts + CSS), the template
 * (HTML with {{ holes }}, <sc-for> and <sc-if>) and a logic class
 * (`class Component extends DCLogic`, React style). The template becomes
 * JSX, the class is kept as written, and a few site-specific patches are
 * applied (routes, language from the URL, themes saved, big screens...).
 * The texts are never rewritten: they are copied as they are.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Parser } from 'htmlparser2';
import * as acorn from 'acorn';
import MagicString from 'magic-string';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SRC = path.join(ROOT, 'design/mockups');
const OUT = path.join(ROOT, 'src/dc');

// Canvas uploads -> files in public/img
const BLOBS = {
  f6079d4ee747ec17270bcbe771624255: '/img/capy-happy.png',
  '6bdb1201e5e336b070bb21502aa2894c': '/img/capy-sad.png',
  e250c40f16aa46211ce00301693bd373: '/img/logo-a.png',
  ef7d69bc7172313960f05fe30ae13c7a: '/img/allan-badge.webp',
  '4db0e1914ece72edea5002f09932227b': '/img/washi.png',
  '958937d731d1d757ee1983e745dd3fb0': '/img/logo-ac-dark.png',
  c67f7a4483470b2df97150d4a5b75ab2: '/img/logo-ac-light.png',
  e1eb4613b4048fe5f3451d24920f5ed4: '/img/allan-hero.webp',
  d0cae6c9813fded11c5817563febfb71: '/img/kali-wallpaper.jpg',
};

// Boards turned into pages. `patches` are exact text replacements in the
// logic class: each must match exactly `n` times (default 1), so a change in
// a mockup that breaks a patch stops the import instead of failing silently.
const BOARDS = [
  {
    name: 'OldSite', file: 'OldSitePro.dc.html', themeBoot: true, globalKeys: true, zoomAware: true, desk: 'capyos',
    patches: [
      // relayout(): work in the root's own CSS pixels when big screens zoom the page
      ['const R = root.getBoundingClientRect(), b = el.getBoundingClientRect(), W = R.width, CW = 150, BW = 362;\n    const bl = b.left - R.left, bt = b.top - R.top, br = b.right - R.left, bb = b.bottom - R.top;',
        'const f = zoomOf(root), R = root.getBoundingClientRect(), b = el.getBoundingClientRect(), W = R.width / f, CW = 150, BW = 362;\n    const bl = (b.left - R.left) / f, bt = (b.top - R.top) / f, br = (b.right - R.left) / f, bb = (b.bottom - R.top) / f;'],
      ['this.lastPos = { y: y, anchorTop: bt, rootTop: R.top + window.scrollY };',
        'this.lastPos = { y: y * f, anchorTop: bt * f, rootTop: R.top + window.scrollY };'],
      // the Konami toast and the theme wipe are placed from pointer coordinates
      ['if (r) this.lastPt = { x: e.clientX - r.left, y: e.clientY - r.top };',
        'if (r) { const f = zoomOf(this.root); this.lastPt = { x: (e.clientX - r.left) / f, y: (e.clientY - r.top) / f }; }'],
      ['const x = e && e.clientX ? e.clientX : window.innerWidth - 120, y = e && e.clientY ? e.clientY : 40;',
        'const zf = zoomOf(this.root), x = (e && e.clientX ? e.clientX : window.innerWidth - 120) / zf, y = (e && e.clientY ? e.clientY : 40) / zf;'],
      ['if (i > 0 && this.lastPos) { const lp = this.lastPos; top = Math.max(0, lp.rootTop + Math.min(lp.y - 20, lp.anchorTop) - 96); }',
        'if (i > 0 && this.lastPos) { const lp = this.lastPos, f = zoomOf(this.root); top = Math.max(0, lp.rootTop + Math.min(lp.y - 20 * f, lp.anchorTop) - 96 * f); }'],
    ],
  },
  { name: 'Error404', file: 'Error404.dc.html', themeBoot: true, zoomAware: true },
  // desk: which desktop the visitor is on; deskLinks: the app's "Bureau" button goes back to it
  { name: 'Desktop', file: 'Desktop.dc.html', desk: 'capyos' },
  { name: 'AttackPath', file: 'AttackPath.dc.html', deskLinks: true },
  { name: 'Capture', file: 'Capture.dc.html', deskLinks: true },
  { name: 'Report', file: 'Report.dc.html', deskLinks: true },
  { name: 'Kali', file: 'Kali.dc.html', desk: 'kali' },
];

// Google Fonts family -> self-hosted @fontsource package (no request to Google)
const VARIABLE_FONTS = {
  Fraunces: { pkg: '@fontsource-variable/fraunces', css: ['opsz.css', 'opsz-italic.css'], family: 'Fraunces Variable' },
  'Source Serif 4': { pkg: '@fontsource-variable/source-serif-4', css: ['opsz.css'], family: 'Source Serif 4 Variable' },
};
const SKIP_FONTS = new Set(['Sora']); // only used by an unused theme of the mockup

const between = (s, a, b, from = 0) => {
  const i = s.indexOf(a, from);
  if (i < 0) throw new Error('missing ' + a);
  const j = s.indexOf(b, i + a.length);
  if (j < 0) throw new Error('missing ' + b);
  return s.slice(i + a.length, j);
};
const mapBlobs = (s) => s.replace(/\/_blob\/([0-9a-f]{32})/g, (m, id) => {
  if (!BLOBS[id]) throw new Error('unknown asset ' + id);
  return BLOBS[id];
});

/* ---------- template parsing ---------- */

function parseTemplate(html) {
  const root = { type: 'root', children: [] };
  const stack = [root];
  let attrs = [];
  const parser = new Parser({
    onattribute(name, value, quote) { attrs.push({ name, value, bare: value === '' && (quote === undefined || quote === null) }); },
    onopentag(name) {
      const el = { type: 'el', name, attrs, children: [] };
      attrs = [];
      stack[stack.length - 1].children.push(el);
      stack.push(el);
    },
    ontext(text) {
      const kids = stack[stack.length - 1].children;
      const last = kids[kids.length - 1];
      if (last && last.type === 'text') last.data += text;
      else kids.push({ type: 'text', data: text });
    },
    onclosetag() { stack.pop(); },
  }, { lowerCaseTags: false, lowerCaseAttributeNames: false, recognizeSelfClosing: true, decodeEntities: true });
  parser.write(html);
  parser.end();
  return root;
}

const HOLE = /\{\{\s*(.+?)\s*\}\}/g;
function splitHoles(s) {
  const parts = [];
  let last = 0;
  for (const m of s.matchAll(HOLE)) {
    if (m.index > last) parts.push({ lit: s.slice(last, m.index) });
    parts.push({ path: m[1] });
    last = m.index + m[0].length;
  }
  if (last < s.length) parts.push({ lit: s.slice(last) });
  return parts;
}
function pathExpr(p, scope) {
  if (/^(true|false|null|undefined)$/.test(p) || /^-?\d+(\.\d+)?$/.test(p)) return p;
  if (/^'[^']*'$|^"[^"]*"$/.test(p)) return JSON.stringify(p.slice(1, -1));
  if (!/^[A-Za-z_$][\w$]*(\.[\w$]+)*$/.test(p)) throw new Error('hole is not a plain path: ' + p);
  const segs = p.split('.');
  let out = scope.has(segs[0]) ? segs[0] : 'v.' + segs[0];
  for (const s of segs.slice(1)) out += /^\d+$/.test(s) ? `?.[${s}]` : `?.${s}`;
  return out;
}
const tplLit = (s) => s.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');

function attrJsx(el, a, scope) {
  let { name } = a;
  if (name.startsWith('hint-')) return '';
  const tag = el.name;
  const type = (el.attrs.find((x) => x.name === 'type') || {}).value;
  if (name === 'onChange' && (tag === 'input' || tag === 'textarea') && type !== 'checkbox' && type !== 'radio') name = 'onInput';
  if (name === 'onDoubleClick') name = 'onDblClick';
  const okName = /^[A-Za-z_][\w-]*$/.test(name);
  const put = (expr) => (okName ? ` ${name}={${expr}}` : ` {...{${JSON.stringify(name)}: ${expr}}}`);
  if (a.bare) return okName ? ` ${name}` : put('true');
  const parts = splitHoles(a.value);
  const isHref = name === 'href';
  if (parts.every((p) => 'lit' in p)) {
    const val = mapBlobs(a.value);
    if (isHref && /\.dc\.html/.test(val)) return put(`$$R(${JSON.stringify(val)})`);
    return put(JSON.stringify(val));
  }
  let expr;
  if (parts.length === 1) expr = pathExpr(parts[0].path, scope);
  else expr = '`' + parts.map((p) => ('lit' in p ? tplLit(mapBlobs(p.lit)) : '${$$S(' + pathExpr(p.path, scope) + ')}')).join('') + '`';
  if (isHref) expr = `$$R(${expr})`;
  return put(expr);
}

const RAW_TEXT = new Set(['pre', 'textarea']);
function genChildren(nodes, scope, ctx) {
  return nodes.map((n) => genNode(n, scope, ctx)).join('');
}
function genNode(n, scope, ctx) {
  if (n.type === 'text') {
    if (!ctx.raw && /^\s*$/.test(n.data)) return n.data.includes('\n') ? '{" "}' : (n.data ? JSON.stringify(n.data).replace(/^(.*)$/, '{$1}') : '');
    return splitHoles(n.data).map((p) => ('lit' in p ? `{${JSON.stringify(p.lit)}}` : `{${pathExpr(p.path, scope)}}`)).join('');
  }
  const get = (k) => (n.attrs.find((a) => a.name === k) || {}).value;
  if (n.name === 'sc-for') {
    const list = splitHoles(get('list') || '');
    if (list.length !== 1 || !list[0].path) throw new Error('bad sc-for list');
    const as = get('as') || 'item';
    const inner = new Set(scope); inner.add(as); inner.add('$index');
    const body = genChildren(n.children, inner, ctx);
    const listExpr = pathExpr(list[0].path, scope);
    const map = `$$L(${listExpr}).map((${as}, $index) => (<Fragment key={$index}>${body}</Fragment>))`;
    // a language switcher with a single language (allanchapuis.fr) is not shown
    if (listExpr === 'v.langs') return `{$$L(v.langs).length > 1 ? ${map} : null}`;
    return `{${map}}`;
  }
  if (n.name === 'sc-if') {
    const val = splitHoles(get('value') || '');
    if (val.length !== 1 || !val[0].path) throw new Error('bad sc-if value');
    return `{${pathExpr(val[0].path, scope)} ? (<Fragment>${genChildren(n.children, scope, ctx)}</Fragment>) : null}`;
  }
  if (n.name === 'dc-import') throw new Error('dc-import is not supported');
  const attrs = n.attrs.map((a) => attrJsx(n, a, scope)).join('');
  const inner = { ...ctx, raw: ctx.raw || RAW_TEXT.has(n.name) };
  let kids = genChildren(n.children, scope, inner);
  if (n.isRoot && ctx.themeBoot) kids = '<script dangerouslySetInnerHTML={THEME_BOOT} />' + kids;
  // the box around a language switcher goes away with it when it holds nothing
  // else (the clock and buttons next to a switcher stay on allanchapuis.fr)
  const isLangLoop = (c) => c.type === 'el' && c.name === 'sc-for' && /\{\{\s*langs\s*\}\}/.test((c.attrs.find((a) => a.name === 'list') || {}).value || '');
  const langOnly = n.children.some(isLangLoop) && n.children.every((c) => isLangLoop(c) || (c.type === 'text' && !c.data.trim()));
  const el = kids ? `<${n.name}${attrs}>${kids}</${n.name}>` : `<${n.name}${attrs} />`;
  return langOnly ? `{$$L(v.langs).length > 1 ? (${el}) : null}` : el;
}

/* ---------- logic class ---------- */

function transformScript(code, board) {
  // 1) exact patches
  for (const [from, to, n = 1] of board.patches || []) {
    const count = code.split(from).length - 1;
    if (count !== n) throw new Error(`${board.name}: patch matched ${count} times: ${from.slice(0, 80)}`);
    code = code.split(from).join(to);
  }
  // 2) language: start from the page language, offer only the site's languages
  const langList = "[['fr', 'FR'], ['en', 'EN'], ['ja', '日本語']]";
  if (code.includes(langList)) code = code.split(langList).join('LANG_CHOICES');
  const stateLang = /(state = \{[^\n]*?)\blang: 'fr'/;
  if (stateLang.test(code)) code = code.replace(stateLang, "$1lang: pageLang(this.props)");
  // Japanese-only branches (`x === 'ja' ? ... : ...`) are dropped from the .fr build
  code = code.replace(/(\b[\w$.]+)\s*===\s*'ja'/g, "(__IS_COM__ && $1 === 'ja')");
  // 3) English and Japanese texts only exist in the allanchapuis.com build
  const ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'script' });
  const ms = new MagicString(code);
  let wrapped = 0;
  (function walk(node) {
    if (!node || typeof node.type !== 'string') return;
    // man pages of the terminals: MAN.cmd = [usage, fr, en, ja]
    if (node.type === 'VariableDeclarator' && node.id.name === 'MAN' && node.init && node.init.type === 'ObjectExpression') {
      for (const prop of node.init.properties) {
        const arr = prop.value;
        if (arr.type !== 'ArrayExpression' || arr.elements.length !== 4) throw new Error('unexpected MAN entry');
        for (const el of arr.elements.slice(2)) {
          ms.prependLeft(el.start, '__IS_COM__ ? ');
          ms.appendRight(el.end, " : ''");
          wrapped += 1;
        }
      }
      return;
    }
    if (node.type === 'Property' && !node.computed && !node.shorthand) {
      const k = node.key.type === 'Identifier' ? node.key.name : node.key.type === 'Literal' ? node.key.value : null;
      if (k === 'en' || k === 'ja') {
        ms.prependLeft(node.value.start, '__IS_COM__ ? ');
        ms.appendRight(node.value.end, ' : undefined');
        wrapped += 1;
        return;
      }
    }
    for (const key of Object.keys(node)) {
      const val = node[key];
      if (Array.isArray(val)) val.forEach(walk);
      else if (val && typeof val.type === 'string') walk(val);
    }
  })(ast);
  return { code: mapBlobs(ms.toString()), wrapped };
}

/* ---------- fonts ---------- */

function fontImports(links) {
  const out = [];
  const aliases = {};
  for (const href of links) {
    const u = new URL(href.replace(/&amp;/g, '&'));
    for (const fam of u.searchParams.getAll('family')) {
      const [name, spec = ''] = fam.split(':');
      const family = name.replace(/\+/g, ' ');
      if (SKIP_FONTS.has(family)) continue;
      if (VARIABLE_FONTS[family]) {
        const vf = VARIABLE_FONTS[family];
        const ital = /ital/.test(spec);
        out.push(`import '${vf.pkg}/${vf.css[0]}';`);
        if (ital && vf.css[1]) out.push(`import '${vf.pkg}/${vf.css[1]}';`);
        aliases[family] = vf.family;
        continue;
      }
      const pkg = '@fontsource/' + family.toLowerCase().replace(/ /g, '-');
      if (!fs.existsSync(path.join(ROOT, 'node_modules', pkg))) throw new Error('font package missing: ' + pkg);
      const axes = spec.split('@')[0].split(',');
      const tuples = (spec.split('@')[1] || '400').split(';');
      for (const t of tuples) {
        const vals = t.split(',');
        const ital = axes.includes('ital') ? vals[axes.indexOf('ital')] === '1' : false;
        const w = axes.includes('wght') ? vals[axes.indexOf('wght')] : vals[0];
        out.push(`import '${pkg}/${w}${ital ? '-italic' : ''}.css';`);
      }
    }
  }
  return { imports: [...new Set(out)], aliases };
}

/* ---------- main ---------- */

fs.mkdirSync(OUT, { recursive: true });
for (const board of BOARDS) {
  const src = fs.readFileSync(path.join(SRC, board.file), 'utf8');
  const helmet = between(src, '<helmet>', '</helmet>');
  const css = mapBlobs(between(helmet, '<style>', '</style>'));
  const links = [...helmet.matchAll(/<link href="([^"]+)" rel="stylesheet">/g)].map((m) => m[1]);
  const tplHtml = between(src, '</helmet>', '</x-dc>');
  const open = src.indexOf('<script type="text/x-dc"');
  const script = src.slice(src.indexOf('>', open) + 1, src.lastIndexOf('</script>'));

  const tree = parseTemplate(tplHtml);
  const roots = tree.children.filter((c) => c.type === 'el');
  if (roots.length !== 1) throw new Error(board.name + ': expected one root element');
  roots[0].isRoot = true;
  const jsx = genNode(roots[0], new Set(), { themeBoot: !!board.themeBoot })
    .split('"Langue / Language / 言語"').join('(__IS_COM__ ? "Langue / Language / 言語" : "Langue")');

  const { code, wrapped } = transformScript(script, board);
  const { imports, aliases } = fontImports(links);
  let outCss = css;
  for (const [fam, alias] of Object.entries(aliases)) outCss = outCss.split(`'${fam}'`).join(`'${alias}','${fam}'`);

  const opts = { globalKeys: !!board.globalKeys, zoomAware: !!board.zoomAware, desk: board.desk || '', deskLinks: !!board.deskLinks };
  const header = `/* Generated by tools/dc2jsx.mjs from design/mockups/${board.file}.\n * Texts come from the validated mockup. Edit the mockup and run \`npm run import-mockups\`,\n * or edit this file by hand (a new import overwrites it). */\n`;
  const jsOut = `${header}/* eslint-disable */
import { Fragment } from 'preact';
import { DCLogic, $$L, $$S, $$R, LANG_CHOICES, pageLang, zoomOf, THEME_BOOT } from './runtime.js';
import './${board.name}.css';
import './${board.name}.fonts.js';
${code.trim()}

Component.prototype.__opts = ${JSON.stringify(opts)};
Component.prototype.__tpl = function (v) {
  return (${jsx});
};

export default Component;
`;
  fs.writeFileSync(path.join(OUT, board.name + '.jsx'), jsOut);
  fs.writeFileSync(path.join(OUT, board.name + '.css'), header + outCss.trim() + '\n');
  fs.writeFileSync(path.join(OUT, board.name + '.fonts.js'), header + imports.join('\n') + '\n');
  console.log(`${board.name}: ${(jsOut.length / 1024).toFixed(0)} KB, ${wrapped} EN/JA blocks, ${imports.length} font files`);
}
