// UI rules a script can see in the code (docs/09 section 6, docs/12 section 8), part of ./run.sh check:
//   shape   no round or free-form drawn Mask, and a drawn Graphics shape only where DRAWN (the scaffold's own)
//           or tools/ui/accepted.json (a game's) says why it is safe; everything else draws through drawn() of ui/drawn.ts
//   helper  a function other files call with a parent never draws with Graphics itself: it can't know that its caller hides and
//           shows that parent (Bird Sort's plate() under the pause key, 2026-12-22). Can't be accepted
//   key     Settings, Back, Close and the coin pill come from ui/keys.ts; nobody else loads their pictures; home and the level use them
//   word    those functions take no text
//   grey    the grey key picture only for "cannot be pressed" (kit.ts: enabled: false, setEnabled, lockPlate)
//   ribbon  no ribbon picture, anywhere
//   picture every picture the code names is there (a missing one shows nothing: a count badge without its plate, 2026-12-22)
//   top     the level page takes its top row from uiLayout.levelTop, with the coin pill, and its combo counter is ComboChip;
//   resize  the level and the result page follow a window change under open popups too (where the shell waits for popups to close;
//           older games lay out at once and have no Shell.canRelayout)
//   result  every result layout takes its keys from game/resultKeys.ts (Next and the ad key in one row), and no Home key stands there
// A game keeps what the owner accepted through tools/ui/accepted.json; shape, helper, picture and resize are faults in any design.
// Each rule is shown to catch a bad sample in tests/uiRules.test.ts. Usage: npx tsx tools/ui/rules.ts (in client/)
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { readAccepted, sift } from './accepted';

const RULES = ['shape', 'helper', 'key', 'word', 'grey', 'ribbon', 'result', 'picture', 'top', 'resize'] as const;

export interface Problem {
  rule: (typeof RULES)[number];
  file: string;
  line: number;
  text: string;
}

const SCRIPTS = 'assets/scripts';
const PICTURES = 'assets/resources/ui';
const KEYS = 'ui/keys.ts';
const KIT = 'ui/kit.ts';
/** The four functions of ui/keys.ts and the parameter types they may have */
const KEY_FUNCTIONS: Record<string, string[]> = {
  settingsKey: ['Node', '() => void'],
  backKey: ['Node', '() => void'],
  closeKey: ['Node', '() => void'],
  // The string is the number of coins
  coinPill: ['Node', 'string', '() => void'],
};
const KEY_PICTURES = /^(kit\/ic_(gear|back|x)|skin\/f_g_(gear|back|x))$/;

/**
 * Where a shape may be drawn with cc.Graphics, by "file#function": iOS throws the shape away once its node was hidden and does not
 * draw it again (docs/12 section 8). Allowed only when the node is never shown a second time, or is drawn anew each time.
 */
export const DRAWN: Record<string, string> = {
  'ui/drawn.ts#drawn': 'paints the shape again each time the node is shown',
  'ui/loading.ts#constructor': 'the loading page is shown once and destroyed',
  'ui/loading.ts#showFail': 'the loading page is shown once and destroyed',
  'ui/shell.ts#spinner': 'built for one wait and destroyed after it',
  'ui/noAds.ts#noAdsIcon': 'the store and the popup build it anew each time they open',
  'studio/splash.ts#showStudioSplash': 'the splash is shown once and destroyed',
};

const where = (n: ts.Node): string => {
  for (let p: ts.Node | undefined = n.parent; p; p = p.parent) {
    if (ts.isConstructorDeclaration(p)) return 'constructor';
    if ((ts.isFunctionDeclaration(p) || ts.isMethodDeclaration(p)) && p.name) return p.name.getText();
  }
  return '(file)';
};

/** The exported function around `n` that takes a parent Node, if there is one */
const helperOf = (n: ts.Node): string => {
  for (let p: ts.Node | undefined = n.parent; p; p = p.parent) {
    if (!ts.isFunctionDeclaration(p) || !p.name) continue;
    const shared = p.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) && p.parameters.some((a) => /^(cc\.)?Node\b/.test(a.type?.getText() ?? ''));
    return shared ? p.name.text : '';
  }
  return '';
};

/** Everything one file can break. `drawn` collects the DRAWN entries that were needed */
export function checkSource(file: string, text: string, drawn: Set<string> = new Set()): Problem[] {
  const out: Problem[] = [];
  const src = ts.createSourceFile(file, text, ts.ScriptTarget.ES2020, true);
  const add = (rule: Problem['rule'], n: ts.Node, msg: string): void => void out.push({ rule, file, line: src.getLineAndCharacterOfPosition(n.getStart()).line + 1, text: msg });
  const visit = (n: ts.Node): void => {
    if (ts.isPropertyAccessExpression(n) && /^(GRAPHICS_(STENCIL|ELLIPSE)|ELLIPSE)$/.test(n.name.text)) {
      add('shape', n, `Mask type ${n.name.text}: iOS loses the cut-out on the second visit; use a picture that is already round, or GRAPHICS_RECT`);
    }
    if (ts.isIdentifier(n) && n.text === 'Graphics' && ((ts.isCallExpression(n.parent) && n.parent.arguments.includes(n)) || (ts.isNewExpression(n.parent) && n.parent.expression === n))) {
      const id = `${file}#${where(n)}`;
      if (id in DRAWN) drawn.add(id);
      else if (helperOf(n)) add('helper', n, `${helperOf(n)}() draws with Graphics on a parent it is given: on a phone the shape is gone once a caller has hidden and shown that parent; draw through drawn() of ui/drawn.ts, for a key or an icon take a picture`);
      else add('shape', n, `a shape drawn with Graphics in ${id}: iOS loses it once the page was hidden; use a picture (bars: progressBar) or drawn() of ui/drawn.ts, or, when it is drawn anew each time it shows, say so in client/tools/ui/accepted.json`);
    }
    if (ts.isStringLiteralLike(n) && !ts.isImportDeclaration(n.parent)) {
      if (KEY_PICTURES.test(n.text) && file !== KEYS && file !== KIT) add('key', n, `'${n.text}': take settingsKey, backKey or closeKey of ui/keys.ts`);
      if (/^(skin\/j_btn_gray|kit\/btn_gray)$/.test(n.text) && file !== KIT) add('grey', n, `'${n.text}': grey means "cannot be pressed"; use enabled: false, setEnabled(false) or lockPlate()`);
      if (/^gray$/.test(n.text) && ((ts.isPropertyAssignment(n.parent) && n.parent.name.getText() === 'color') || (ts.isCallExpression(n.parent) && /setColor$/.test(n.parent.expression.getText())))) {
        add('grey', n, "a grey button that can be pressed; a second choice is 'blue', what cannot be pressed is enabled: false");
      }
      if (/^[a-z0-9_]+\/[a-z0-9_/]*ribbon/i.test(n.text)) add('ribbon', n, `'${n.text}': no ribbons (docs/03 section 4.9)`);
    }
    if (ts.isCallExpression(n) && n.expression.getText() === 'capsule' && file !== KEYS && n.arguments.some((a) => ts.isStringLiteralLike(a) && /(^|\/)coins?$/.test(a.text))) {
      add('key', n, 'a coin pill of its own: take coinPill of ui/keys.ts');
    }
    if (ts.isFunctionDeclaration(n) && n.name && n.name.text in KEY_FUNCTIONS) {
      const name = n.name.text;
      if (file !== KEYS) add('key', n, `${name} belongs to ui/keys.ts alone`);
      const types = n.parameters.map((p) => p.type?.getText() ?? 'any');
      const want = KEY_FUNCTIONS[name];
      if (types.length > want.length || types.some((t, i) => t !== want[i])) add('word', n, `${name}(${types.join(', ')}): these keys take (${want.join(', ')}), no text and no size`);
      const writes = (m: ts.Node): void => {
        if (ts.isCallExpression(m) && /^(text|outlined|tr)$/.test(m.expression.getText())) add('word', m, `${name} writes a word; small keys never carry one`);
        ts.forEachChild(m, writes);
      };
      if (n.body) writes(n.body);
    }
    ts.forEachChild(n, visit);
  };
  visit(src);
  if (/^game\/result\w*\.ts$/.test(file)) {
    const home = /'(clay\/ic_home|H_TO_HOME|UI_TAB_HOME)'/.exec(text);
    if (home) out.push({ rule: 'result', file, line: text.slice(0, home.index).split('\n').length, text: `${home[0]}: no Home key on the result page (owner 2026-12-22)` });
    if (/:\s*ResultStyle\s*=\s*\{/.test(text) && !/\bdrawResultKeys\(/.test(text)) out.push({ rule: 'result', file, line: 1, text: 'a result layout with keys of its own: draw them with drawResultKeys() of game/resultKeys.ts' });
  }
  return out;
}

/** Pictures are named in full in the code: 'skin/f_board', 'icon/coin'. These folders and every folder of the game's own; kit.ts maps names to other files (ALIAS, IMG_ALIAS) */
const FOLDERS = ['skin', 'icon', 'clay', 'home', 'kit', 'win', 'avatar'];

export function missingPictures(files: Map<string, string>, pictures: string[]): Problem[] {
  const there = new Set(pictures.map((p) => p.replace(/^.*\/ui\//, '').replace(/\.(png|jpg)$/, '')));
  const mapped = new Set(Array.from((files.get(KIT) ?? '').matchAll(/^\s*'([a-z0-9_]+\/[a-z0-9_]+)':/gm)).map((m) => m[1]));
  const folders = new Set([...FOLDERS, ...Array.from(there).filter((p) => p.includes('/')).map((p) => p.split('/')[0])]);
  const PICTURE_NAME = new RegExp(`'((?:${Array.from(folders).join('|')})\\/[a-z0-9_]*[a-z0-9])'`, 'g');
  const out: Problem[] = [];
  files.forEach((text, file) => {
    text.split('\n').forEach((row, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(row)) return;
      for (const m of Array.from(row.matchAll(PICTURE_NAME))) {
        // 'shelf/ice_cap' + n: the start of a name
        const start = /^\s*\+/.test(row.slice(m.index! + m[0].length));
        if (start ? !Array.from(there).some((p) => p.startsWith(m[1])) : !there.has(m[1]) && !mapped.has(m[1])) out.push({ rule: 'picture', file, line: i + 1, text: `'${m[1]}': no such picture in ${PICTURES}; nothing would be drawn` });
      }
    });
  });
  return out;
}

/** The rules over all files together: `files` maps a path under assets/scripts to its text */
export function checkAll(files: Map<string, string>, pictures: string[] = [], drawn: Set<string> = new Set()): Problem[] {
  const out: Problem[] = [];
  files.forEach((text, file) => out.push(...checkSource(file, text, drawn)));
  const keys = files.get(KEYS) ?? '';
  for (const name of Object.keys(KEY_FUNCTIONS)) {
    if (!keys.includes(`export function ${name}(`)) out.push({ rule: 'key', file: KEYS, line: 1, text: `${name}() is missing` });
  }
  const users = Array.from(files).filter(([f, t]) => f !== KEYS && /\bsettingsKey\(/.test(t)).map(([f]) => f);
  for (const [dir, what] of [['pages/', 'home'], ['game/', 'the level page']]) {
    if (!users.some((f) => f.startsWith(dir))) out.push({ rule: 'key', file: dir, line: 1, text: `${what} does not take its Settings key from ui/keys.ts` });
  }
  // Coins top left, the combo strip under them, the "+N" beside them (owner 2026-12-22): one maths, one strip
  const waits = /\bcanRelayout\b/.test(files.get('ui/shell.ts') ?? '');
  files.forEach((t, f) => {
    if (!f.startsWith('game/')) return;
    const miss = (what: string): void => void out.push({ rule: 'top', file: f, line: 1, text: `${what} (docs/09 section 8)` });
    if (/\bsettingsKey\(/.test(t)) for (const fn of ['levelTop(', 'coinPill(']) if (!t.includes(fn)) miss(`the top of a level without ${fn}...)`);
    if (waits && /\bextends Page\b/.test(t) && !/\brelayoutUnderPopups\s*=\s*true/.test(t)) out.push({ rule: 'resize', file: f, line: 1, text: 'a level or result page that waits for its popups to close before it follows the window: relayoutUnderPopups = true (docs/12 section 8)' });
    if (t.includes("'UI_COMBO_WORD'") && !t.includes('new ComboChip(')) miss('a combo counter of its own: use ComboChip of ui/parts.ts, directly under the coin pill');
  });
  if (pictures.length) out.push(...missingPictures(files, pictures));
  for (const p of pictures) if (/ribbon/i.test(p)) out.push({ rule: 'ribbon', file: p, line: 1, text: 'no ribbon pictures (docs/03 section 4.9)' });
  return out;
}

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const client = fileURLToPath(new URL('../..', import.meta.url));
  const root = join(client, SCRIPTS);
  const files = new Map(walk(root).filter((f) => f.endsWith('.ts')).map((f) => [relative(root, f), readFileSync(f, 'utf8')]));
  const pictures = walk(join(client, PICTURES)).filter((f) => /\.(png|jpg)$/.test(f)).map((f) => relative(client, f));
  const list = readAccepted();
  const { left: found, kept, wrong } = sift(checkAll(files, pictures), list, [...RULES]);
  for (const w of wrong) console.error(`client/tools/ui/accepted.json: ${w}`);
  for (const p of found) console.error(`${p.file}:${p.line}  [${p.rule}] ${p.text}`);
  if (found.length || wrong.length) {
    console.error(`UI rules: ${found.length + wrong.length} broken. Why they exist: docs/09 section 6 (fixed layout), docs/12 section 8 (iOS and Graphics)`);
    process.exit(1);
  }
  console.log(`UI rules: ${files.size} scripts, ${pictures.length} pictures, all kept${kept ? `, ${kept} accepted (client/tools/ui/accepted.json)` : ''}${list.look.check ? '' : `; the look is not checked: ${list.look.reason}`}`);
}
