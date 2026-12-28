#!/usr/bin/env node
// Plays a finger's movement on the served web build and shows what the game made of it, frame by frame (./run.sh stroke, docs/05 section 9):
//   stroke <out folder> [options] '<name>[@<level or page>]: <x,y,ms x,y,ms ... up> [| second finger]' ...
// x, y = share of the page (0-1, from the upper left corner, like cdp tap), ms from the start. "up" = the finger is lifted at its last point,
// "up:120" = so long after it, no "up" = it stays down for half a second. Between two points it moves evenly, one point every 8 ms.
// @12 starts level 12 anew first, @store opens that page; without it the game goes on as it stands.
//   --cells            x, y in cells from the board's upper left corner (0.5,0.5 = middle of the first cell). For a gameplay whose board
//                      (gsDebug.ui.page('game').board) has screenAt(x, y): a point in cells -> design units from the lower left corner
//   --watch='<JS>'     asked in the page at every frame; each change is printed with its time (a position, a state, what is selected)
//   --crop=x,y,w,h     part of the page on the sheet (shares, default all of it); --after=<ms> = how long it looks on after the last event (700)
// Real touch events go through the browser, like those of a phone. Written per stroke: <name>.jpg (every frame, the time under it) and
// <name>.json (events, frames, answers). Printed: how even the frames came and how long a touch took to be on the picture.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const USE = "stroke <out folder> [--cells] [--watch='<JS>'] [--crop=x,y,w,h] [--after=700] '<name>[@level or page]: <x,y,ms ... up> [| second finger]' ...";
const PORT = Number(process.env.CDP_PORT ?? 9333);
const args = process.argv.slice(2);
const option = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const [out, ...plays] = args.filter((a) => !a.startsWith('--'));
if (!out || plays.length === 0) throw new Error(USE);
const CELLS = args.includes('--cells');
const WATCH = option('watch') ?? 'null';
const CROP = (option('crop') ?? '0,0,1,1').split(',').map(Number);
const AFTER = Number(option('after') ?? 700);
/** Milliseconds between two points of the finger */
const STEP = 8;
/** Frames on the sheet, one row, width of one */
const SHEET = { most: 84, cols: 14, w: 150 };

const parse = (play) => {
  const m = play.match(/^(\w+)(?:@(\w+))?:\s*(.+)$/);
  if (!m) throw new Error(`not <name>[@level or page]: <points>: ${play}`);
  const fingers = m[3].split('|').map((s, id) => {
    const words = s.trim().split(/\s+/);
    const last = words[words.length - 1].match(/^up(?::(\d+))?$/);
    if (last) words.pop();
    const pts = words.map((w) => w.split(',').map(Number));
    if (pts.length === 0 || pts.some((p) => p.length !== 3 || p.some(Number.isNaN))) throw new Error(`not x,y,ms: ${s}`);
    return { id, pts, up: last ? pts[pts.length - 1][2] + Number(last[1] ?? 0) : null };
  });
  return { name: m[1], where: m[2] ?? '', fingers };
};
/** Where a finger is at t */
const at = ({ pts }, t) => {
  const i = pts.findIndex((p) => p[2] >= t);
  if (i < 0) return pts[pts.length - 1];
  if (i === 0) return pts[0];
  const [a, b] = [pts[i - 1], pts[i]];
  const k = (t - a[2]) / Math.max(1, b[2] - a[2]);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const page = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json()).then((l) => l.find((p) => p.type === 'page' && p.url.includes('localhost')));
if (!page) throw new Error(`No page of the game on debug port ${PORT}`);
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let n = 0;
const waiting = new Map();
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  waiting.get(d.id)?.(d.result ?? d.error);
  waiting.delete(d.id);
};
const send = (method, params = {}) => new Promise((r) => (waiting.set(++n, r), ws.send(JSON.stringify({ id: n, method, params }))));
const js = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};
const touch = (type, touchPoints) => send('Input.dispatchTouchEvent', { type, touchPoints });
const checked = async (type, points) => {
  const result = await touch(type, points);
  if (result?.code !== undefined) throw new Error(result.message);
};
const startTouch = async (points, alreadyDown) => {
  try { await checked('touchStart', points); }
  catch (error) {
    if (!alreadyDown || !String(error.message).includes('no prior active touch points')) throw error;
    await checked('touchMove', points);
  }
};
const endTouch = async (released, remaining) => {
  if (!remaining.length) return checked('touchEnd', []);
  // Legacy CDP requires the released pointer on touchEnd; newer synthetic pointer actions
  // instead release a point omitted from touchMove and reject a nonempty touchEnd.
  try { await checked('touchEnd', [released]); }
  catch (error) {
    if (!String(error.message).includes('must not have any touch points')) throw error;
    await checked('touchMove', remaining);
  }
};


/** Runs in the page: where 0,0 and 1,1 lie in CSS pixels, and a log written after every drawing */
function listen(cells, crop, w, most, watch) {
  const c = document.querySelector('canvas');
  const r = c.getBoundingClientRect();
  const v = cc.view.getVisibleSize();
  const point = (x, y) => {
    if (!cells) return [x * innerWidth, y * innerHeight];
    const s = gsDebug.ui.page('game').board.screenAt(x, y);
    return [r.left + (s.x * r.width) / v.width, r.top + ((v.height - s.y) * r.height) / v.height];
  };
  const L = (window.__stroke = { log: [], events: [], shots: [], on: true, t0: performance.now(), touched: 0 });
  const k = c.width / r.width;
  const from = [(crop[0] * innerWidth - r.left) * k, (crop[1] * innerHeight - r.top) * k, crop[2] * innerWidth * k, crop[3] * innerHeight * k];
  Object.assign(L, { w, h: Math.round((w * from[3]) / from[2]) });
  for (const type of ['touchstart', 'touchmove', 'touchend']) {
    window.addEventListener(type, (e) => window.__stroke === L && L.on && L.events.push([type, performance.now() - L.t0, e.timeStamp - L.t0]), { capture: true, passive: true });
  }
  const frame = () => {
    if (!L.on || window.__stroke !== L) return cc.director.off('director_after_draw', frame);
    let seen;
    try {
      seen = watch();
    } catch (e) {
      seen = String(e);
    }
    // Two frames before the first touch, then as many as the sheet holds
    if (!L.events.length) L.touched = Math.max(0, L.log.length - 1);
    L.log.push({ t: performance.now() - L.t0, page: gsDebug.ui.currentName, seen });
    const s = document.createElement('canvas');
    s.width = w;
    s.height = L.h;
    if (L.log.length - L.touched <= most) s.getContext('2d').drawImage(c, ...from, 0, 0, w, L.h);
    L.shots.push(s);
    if (L.shots.length > L.touched + most) L.shots.length = L.touched + most;
  };
  cc.director.on('director_after_draw', frame);
  const [a, b] = [point(0, 0), point(1, 1)];
  return { x0: a[0], y0: a[1], w: b[0] - a[0], h: b[1] - a[1] };
}
/** Runs in the page: ends the log, puts the frames on one sheet */
function sheet(most, cols) {
  const L = window.__stroke;
  L.on = false;
  const shots = L.shots.slice(L.touched, L.touched + most);
  const s = document.createElement('canvas');
  s.width = cols * (L.w + 4);
  s.height = Math.ceil(shots.length / cols) * (L.h + 20);
  const g = s.getContext('2d');
  g.fillStyle = '#223';
  g.fillRect(0, 0, s.width, s.height);
  g.fillStyle = '#fff';
  g.font = '13px sans-serif';
  const zero = L.events[0]?.[1] ?? 0;
  shots.forEach((c, i) => {
    const x = (i % cols) * (L.w + 4);
    const y = Math.floor(i / cols) * (L.h + 20);
    g.drawImage(c, x, y);
    g.fillText(`${Math.round(L.log[L.touched + i].t - zero)} ms`, x + 4, y + L.h + 14);
  });
  return { log: L.log, events: L.events, sheet: s.toDataURL('image/jpeg', 0.85) };
}

async function run({ name, where, fingers }) {
  const end = Math.max(...fingers.map((f) => f.up ?? f.pts[f.pts.length - 1][2] + 500));
  if (where) {
    await js(`gsDebug.closeAllPopups(), ${/^\d+$/.test(where) ? `gsDebug.ui.go('game', { level: ${where}, restart: true })` : `gsDebug.ui.go('${where}')`}`);
    // Read, laid out, everything in its place
    await sleep(1500);
  }
  const geo = await js(`(${listen})(${CELLS}, ${JSON.stringify(CROP)}, ${SHEET.w}, ${SHEET.most}, () => (${WATCH}))`);
  const css = ([x, y], id) => ({ x: geo.x0 + x * geo.w, y: geo.y0 + y * geo.h, id });
  const down = new Set();
  const touches = (t) => fingers.filter((f) => down.has(f.id)).map((f) => css(at(f, t), f.id));
  await sleep(120);
  const start = performance.now();
  for (;;) {
    const t = performance.now() - start;
    for (const f of fingers) {
      if (!down.has(f.id) && !f.done && t >= f.pts[0][2]) {
        const alreadyDown = down.size > 0;
        down.add(f.id);
        await startTouch(touches(f.pts[0][2]), alreadyDown);
      } else if (down.has(f.id) && f.up !== null && t >= f.up) {
        // The last place first: a phone reports it with the release
        await checked('touchMove', touches(f.up));
        down.delete(f.id);
        f.done = true;
        await endTouch(css(at(f, f.up), f.id), touches(t));
      }
    }
    if (down.size && fingers.some((f) => down.has(f.id) && t <= f.pts[f.pts.length - 1][2] + STEP)) void touch('touchMove', touches(t));
    if (t > end) break;
    await sleep(STEP);
  }
  await sleep(AFTER);
  if (down.size) await checked('touchEnd', []);
  const { log, events, sheet: picture } = await js(`(${sheet})(${SHEET.most}, ${SHEET.cols})`);
  writeFileSync(join(out, `${name}.jpg`), Buffer.from(picture.split(',')[1], 'base64'));
  writeFileSync(join(out, `${name}.json`), JSON.stringify({ fingers, geo, events, log }));

  const zero = events[0]?.[1];
  if (zero === undefined) {
    console.log(`== ${name}: the page got no touch at all (a browser started before --touch-events was set? ./run.sh cdp close)`);
    return;
  }
  // Touch to picture: from an event to the end of the drawing that follows it
  const late = events.map(([, seen, made]) => (log.find((f) => f.t >= seen)?.t ?? NaN) - made).filter((v) => v >= 0).sort((a, b) => a - b);
  const gaps = log.slice(1).map((f, i) => f.t - log[i].t).sort((a, b) => a - b);
  const mid = (a) => (a[Math.floor(a.length / 2)] ?? NaN).toFixed(1);
  const most = (a) => (a[a.length - 1] ?? NaN).toFixed(1);
  console.log(`== ${name}: ${log.length} frames, one every ${mid(gaps)} ms (longest ${most(gaps)}); ${events.length} touch events; touch to picture ${mid(late)} ms, at most ${most(late)}`);
  let before = '';
  for (const f of log) {
    const now = [f.page, ...(WATCH === 'null' ? [] : [JSON.stringify(f.seen)])].join(' | ');
    if (now !== before) console.log(`${(f.t - zero).toFixed(0).padStart(6)} ms  ${now}`);
    before = now;
  }
}

mkdirSync(out, { recursive: true });
for (const play of plays.map(parse)) await run(play);
ws.close();
