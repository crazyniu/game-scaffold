#!/usr/bin/env node
// Walks through the pages and popups of the game in every language, in the web build
// (./run.sh page-walk [375x667 390x844 768x1024] [de,ar,...] [--only=level,pack]).
// On each it asks the engine what is really drawn, and looks for what a picture of one language on one phone does not show:
//   - a key with something drawn over it (a card, a counter, the next piece), a key that leaves the screen
//   - a word wider than its key, a text that does not fit even at its smallest size
//   - a line that is broken inside a word (at an apostrophe, a hyphen) or before a closing sign
//   - a font the browser refuses, so that a system font stands in for it
//   - as a note, not a fault: texts that had to shrink, the smallest first (shorten them in i18n/strings.csv, docs/10 section 8)
// Pictures: client/build/walk/<size>_<language>.jpg, all states of a language side by side. Look at them: a machine does not see an ugly page.
// client/build/walk/lines_<size>.txt: every text of several lines as it is broken, to be read by eye.
// Without arguments: 375x667, all languages, four windows at once in the browser of ./run.sh cdp, each with a save of its own. About two minutes.
//
// A game adds the states of its own level to STATES: the tray full, a lesson, a booster chosen. That is where keys get covered.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FAULTS } from './page_walk_page.mjs';

/** Name, and what brings it on (runs in the page: D = gsDebug, page(name) = go there). The pages of ui.register come by themselves */
const STATES = [
  ['settings', "page('home').then(() => D.Popups.settingsPopup('home'))"],
  ['coins', 'D.Popups.needCoins(50)'],
  ['prize', "D.Popups.rewardPopup([{ icon: 'icon/coin', amount: '×100' }], { coins: 100 })"],
  ['daily', 'D.dailyGiftPopup(() => undefined)'],
  ['pack', "page('home').then(() => D.Popups.giftPopup(['undo', 'hint', 'shuffle'], 1, () => undefined))"],
  ['first', "page('game', { level: 1, restart: true })"],
  ['level', "page('game', { level: 12, restart: true })"],
  ['opened', "page('game', { level: 12, restart: true }).then(() => D.ui.page('game').startTutorial('hint', () => undefined))"],
  ['pause', "page('game', { level: 12, restart: true }).then(() => D.Flow.pause(D.ui.page('game')))"],
  ['result', "page('result', { level: 12, kind: 'hard', combo: 12, best: 9, result: { rewarded: true, replay: false, coins_base: 60, coins_combo: 12, coins_best: 0, coins_stars: 0, coins: 72, level_up: true, new_skills: [], milestone: 0 } })"],
];
/** Pages that are no player's: test mode; and those a state above opens with what they need */
const SKIP = ['adtest', 'lab', 'game', 'result'];
/** A state stands still after so many ms: keys pop in, numbers roll */
const REST = 1100;

const PORT = Number(process.env.CDP_PORT ?? 9333);
const args = process.argv.slice(2).filter((a) => !a.startsWith('--only='));
/** --only=level,pack: these pages and states, by the beginning of their names; the others are left out */
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
const sizes = args.filter((a) => /^\d+x\d+$/.test(a));
if (!sizes.length) sizes.push('375x667');
const all = readFileSync(new URL('../../../i18n/strings.csv', import.meta.url), 'utf8').replace(/^\ufeff/, '').split(/\r?\n/, 1)[0].split(',').filter((c) => /^[a-z]{2}(_[A-Z]{2})?$/.test(c));
const langs = args.filter((a) => !sizes.includes(a)).flatMap((a) => a.split(','));
const odd = langs.filter((l) => !all.includes(l));
if (odd.length) throw new Error(`Not a language of i18n/strings.csv: ${odd.join(', ')}`);
if (!langs.length) langs.push(...all);

const OUT = fileURLToPath(new URL('../../build/walk/', import.meta.url));
mkdirSync(OUT, { recursive: true });
const local = `http://127.0.0.1:${PORT}/json`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let tab;
for (let i = 0; i < 60 && !tab; i++) {
  tab = await fetch(local).then((r) => r.json()).then((l) => l.find((p) => p.type === 'page' && p.url.includes('localhost')), () => undefined);
  if (!tab) await sleep(250);
}
if (!tab) throw new Error(`No page of the game on debug port ${PORT}`);

async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const waiting = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    waiting.get(d.id)?.(d.result ?? d.error);
    waiting.delete(d.id);
  };
  const send = (method, params = {}) => new Promise((r) => (waiting.set(++id, r), ws.send(JSON.stringify({ id, method, params }))));
  const js = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result?.value;
  };
  return { send, js, close: () => ws.close() };
}

const browser = await connect((await (await fetch(`${local}/version`)).json()).webSocketDebuggerUrl);
let bad = 0;
const small = new Map();
const broken = new Set();

/** One window with its own save goes on taking languages of one size until none is left */
async function walk(size, todo) {
  const [width, height] = size.split('x').map(Number);
  const { browserContextId } = await browser.send('Target.createBrowserContext');
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId, newWindow: true });
  const { send, js, close } = await connect(`ws://127.0.0.1:${PORT}/devtools/page/${targetId}`);
  const metrics = (w, h, k) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: k, mobile: true });
  try {
    for (let lang = todo.shift(); lang; lang = todo.shift()) {
      await metrics(width, height, 1);
      // Playtest mode, as ./run.sh serves it: coins, boosters and all levels, so the pages are full
      await send('Page.navigate', { url: new URL(`/?page=home&lang=${lang}`, tab.url).href });
      for (const t = Date.now(); !(await js("typeof gsDebug === 'object' && gsDebug.ui.currentName === 'home' && gsDebug.ui.covered === null").catch(() => false)); await sleep(150)) {
        if (Date.now() - t > 60000) throw new Error('The game does not start');
      }
      await js("System.import('cc').then((m) => ((globalThis.walkCC = m), 1))");
      await js(`(${FAULTS})(); 1`);
      const pages = (await js("[...gsDebug.ui.registry.keys()].join(' ')")).split(' ').filter((p) => !SKIP.includes(p));
      const shots = [];
      // A font the browser refuses: every text is drawn, and measured here, in a system font
      const said = (await js("[...document.fonts].filter((f) => f.status === 'error').map((f) => f.family).join(' ')")).split(' ').filter(Boolean).map((f) => `the font ${f} is refused by the browser`);
      for (const [name, open] of [...pages.map((p) => [p, `page('${p}')`]), ...STATES].filter(([n]) => !only || only.some((o) => n.startsWith(o)))) {
        const r = JSON.parse(await js(`pageWalk.state(${JSON.stringify(open)}, ${REST})`).catch((e) => JSON.stringify({ faults: [String(e.message).split('\n')[0]], texts: [] })));
        shots.push((await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 })).data);
        said.push(...r.faults.map((f) => `${name}: ${f}`));
        for (const l of r.lines ?? []) broken.add(`${lang} ${name}: ${l.replace(/\n/g, ' ')}`);
        for (const t of r.texts) {
          if (t.over) said.push(`${name}: "${t.text}" does not fit at its smallest size (${t.need} wide, room for ${t.room})`);
          else small.set(`${lang} "${t.text}"`, Math.min(t.k, small.get(`${lang} "${t.text}"`) ?? 1));
        }
      }
      bad += said.length;
      console.log(`${size} ${lang}: ${shots.length} states, ${said.length ? `${said.length} faults` : 'nothing covered, every word in its place'}`);
      for (const s of said) console.log(`  ✗ ${s}`);
      // The states side by side in one picture; in rows where they are wide: Chrome paints 16384 pixels and then begins again from the left
      const columns = Math.min(shots.length, Math.floor(16384 / (width + 8)));
      await send('Page.navigate', { url: 'about:blank' });
      await metrics(columns * (width + 8), Math.ceil(shots.length / columns) * (height + 8), 1);
      await js(`Promise.all(${JSON.stringify(shots)}.map((d) => { const i = new Image(); i.src = 'data:image/jpeg;base64,' + d; i.style.cssText = 'margin:0 8px 8px 0;width:${width}px;height:${height}px'; document.body.style.cssText = 'margin:0;display:flex;flex-wrap:wrap;background:#fff'; document.body.append(i); return i.decode(); })).then(() => 1)`);
      writeFileSync(`${OUT}${size}_${lang}.jpg`, Buffer.from((await send('Page.captureScreenshot', { format: 'jpeg', quality: 82 })).data, 'base64'));
    }
  } catch (e) {
    bad++;
    console.log(`  ✗ ${size}: ${e.message}`);
  }
  close();
  await browser.send('Target.disposeBrowserContext', { browserContextId });
}

const at = Date.now();
for (const size of sizes) {
  const todo = [...langs];
  await Promise.all([1, 2, 3, 4].slice(0, langs.length).map(() => walk(size, todo)));
  writeFileSync(`${OUT}lines_${size}.txt`, `${[...broken].sort().join('\n')}\n`);
  broken.clear();
}
browser.close();
if (small.size) console.log(`· ${small.size} texts had to shrink: ${[...small].sort((a, b) => a[1] - b[1]).filter(([, k], i) => i < 10 || k < 0.9).map(([t, k]) => `${t} ${Math.round(k * 100)} %`).join(', ')}`);
console.log(`${bad ? `✗ ${bad} faults` : '✓ no faults'}, ${Math.round((Date.now() - at) / 1000)} s. Pictures: client/build/walk/`);
process.exit(bad ? 1 : 0);
