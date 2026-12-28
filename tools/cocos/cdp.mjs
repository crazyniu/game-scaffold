#!/usr/bin/env node
// Look at and drive the web build: talks to the browser without a window that ./run.sh cdp starts (run.sh, cdp_browser).
//   shot <out.jpg> [x,y,w,h]    picture at double resolution, whole page or a part (fractions 0-1)
//   tap <x,y>                   tap at fractions (0-1) of the page: real input events, like a finger (Cocos misses synthetic DOM events)
//   eval '<expression>'         evaluate in the page, prints JSON
//   logs [seconds]              reload, then collect console output and exceptions for so long
//   size <w>x<h>                size of the page, e.g. 390x844 (notch phone), 375x667, 768x1024; stays until changed
//   open <url or ?query>        go to another page, e.g. '?level=5&play=1' on the same server
//   reload                      reload bypassing the cache (rebuilt images keep their file names)
//   burst <dir> <count> <interval ms> '<JS>'   run the JS, then one picture after the other (animations)
//   watch [log file]            asks the page every 2 s; no answer for 4 s = stuck: pauses it, notes the call stack 3 times, lets it go on;
//                               exceptions are noted too. Until Ctrl+C (rare hangs, a sound that never stops)
// Only Node's own fetch / WebSocket.
const PORT = Number(process.env.CDP_PORT ?? 9333);
const [cmd = 'logs', arg = '6'] = process.argv.slice(2);

// The browser may have been started a moment ago: up to 15 s
let page;
let seen = [];
for (let i = 0; i < 60 && !page; i++) {
  try {
    seen = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
    page = seen.find((p) => p.type === 'page' && p.url.includes('localhost'));
  } catch {
    /* not up yet */
  }
  if (!page) await new Promise((r) => setTimeout(r, 250));
}
if (!page) {
  console.error(`No page of the game on debug port ${PORT}`, seen.map((p) => p.url));
  process.exit(1);
}
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0;
const waiting = new Map();
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const n = ++id;
    waiting.set(n, resolve);
    ws.send(JSON.stringify({ id: n, method, params }));
  });
// The browser repeats what the page wrote before we came: only logs and watch show that, the others what comes from now on (and every exception)
let loud = cmd === 'logs' || cmd === 'watch';
const fmt = (a) => (a.type === 'string' ? a.value : a.description ?? JSON.stringify(a.value));
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && waiting.has(d.id)) {
    waiting.get(d.id)(d.result ?? d.error);
    waiting.delete(d.id);
  } else if (d.method === 'Runtime.consoleAPICalled') {
    if (loud) console.log(`[${d.params.type}]`, d.params.args.map(fmt).join(' '));
  } else if (d.method === 'Runtime.exceptionThrown') {
    const e = d.params.exceptionDetails;
    console.log('[exception]', e.exception?.description ?? e.text);
  }
};
await new Promise((r) => (ws.onopen = r));
/** What does not answer in time gives undefined: a picture asked for while the page goes away is never answered */
const inTime = (ms, asked) => Promise.race([asked, new Promise((r) => setTimeout(r, ms))]);
await send('Runtime.enable');
if (cmd === 'eval') loud = true;
/** Until the game is past its splash and loading page: a shot of a page that has only just been opened would show those (a page that waits
 *  there on purpose: SHOT_NOW=1 takes it as it is) */
const DRAWN = "(() => { const c = typeof cc !== 'undefined' && cc.director?.getScene?.()?.getChildByName('Canvas'); return !!c && !c.getChildByName('studioSplash') && !c.getChildByName('loading'); })()";
const drawn = async () => {
  if (process.env.SHOT_NOW) return;
  const at = Date.now();
  while (Date.now() - at < 30000) {
    const r = await send('Runtime.evaluate', { expression: DRAWN, returnByValue: true });
    if (r.result?.value) return;
    await new Promise((res) => setTimeout(res, 250));
  }
  console.error('! the game is still on its loading page after 30 s');
};
if (cmd === 'open') {
  const url = /^https?:/.test(arg) ? arg : new URL(arg, page.url).href;
  await send('Page.navigate', { url });
  await new Promise((r) => setTimeout(r, 500));
  await drawn();
  console.log(url);
  process.exit(0);
}
if (cmd === 'size') {
  const [w, h] = arg.split('x').map(Number);
  if (!w || !h) throw new Error('size <w>x<h>, e.g. 390x844');
  const { windowId } = await send('Browser.getWindowForTarget');
  const inner = async () => (await send('Runtime.evaluate', { expression: '[innerWidth, innerHeight]', returnByValue: true })).result.value;
  await send('Browser.setWindowBounds', { windowId, bounds: { width: w, height: h } });
  await new Promise((r) => setTimeout(r, 400));
  // What the window itself takes comes on top
  const got = await inner();
  if (got[0] !== w || got[1] !== h) await send('Browser.setWindowBounds', { windowId, bounds: { width: w + (w - got[0]), height: h + (h - got[1]) } });
  await new Promise((r) => setTimeout(r, 400));
  console.log((await inner()).join('x'));
  process.exit(0);
}
if (cmd === 'watch') {
  const { appendFileSync } = await import('node:fs');
  const out = process.argv[3] ?? '/tmp/game_watch.log';
  const log = (t) => {
    const line = `${new Date().toISOString()} ${t}`;
    console.log(line);
    appendFileSync(out, line + '\n');
  };
  let pausedStack = null;
  const prev = ws.onmessage;
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.method === 'Debugger.paused') {
      pausedStack = d.params.callFrames.slice(0, 25).map((f) => `    ${f.functionName || '(匿名)'}  ${f.url.split('/').slice(-2).join('/')}:${f.location.lineNumber + 1}:${f.location.columnNumber + 1}`).join('\n');
      return;
    }
    if (d.method === 'Runtime.exceptionThrown') {
      const e = d.params.exceptionDetails;
      log(`[异常] ${e.exception?.description ?? e.text}`);
      return;
    }
    prev(m);
  };
  await send('Debugger.enable');
  log(`开始盯着页面（${page.url}），日志写到 ${out}`);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ping = () => Promise.race([send('Runtime.evaluate', { expression: 'Date.now()', returnByValue: true }).then(() => true), sleep(4000).then(() => false)]);
  for (;;) {
    await sleep(2000);
    if (await ping()) continue;
    log('页面 4 秒没有回应，暂停看它卡在哪');
    for (let k = 1; k <= 3; k++) {
      pausedStack = null;
      ws.send(JSON.stringify({ id: ++id, method: 'Debugger.pause' }));
      for (let w = 0; w < 50 && pausedStack === null; w++) await sleep(100);
      log(`第 ${k} 次暂停的调用栈：\n${pausedStack ?? '    （没停下来）'}`);
      ws.send(JSON.stringify({ id: ++id, method: 'Debugger.resume' }));
      await sleep(1000);
    }
    // 卡了好一阵也别刷屏：等它恢复（或者一直等）
    while (!(await ping())) await sleep(5000);
    log('页面恢复响应了');
  }
}
if (cmd === 'reload') {
  await send('Network.enable');
  await send('Network.clearBrowserCache');
  await send('Page.reload', { ignoreCache: true });
  console.log('reloaded without cache');
  process.exit(0);
}
if (cmd === 'tap') {
  const [fx, fy] = arg.split(',').map(Number);
  const r = await send('Runtime.evaluate', { expression: 'JSON.stringify([innerWidth, innerHeight])', returnByValue: true });
  const [w, h] = JSON.parse(r.result.value);
  const x = fx * w;
  const y = fy * h;
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await new Promise((res) => setTimeout(res, 60));
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  console.log(`tapped ${Math.round(x)},${Math.round(y)}`);
  process.exit(0);
}
if (cmd === 'eval') {
  const r = await send('Runtime.evaluate', { expression: arg, returnByValue: true, awaitPromise: true });
  console.log(JSON.stringify(r.result?.value ?? r.exceptionDetails ?? r, null, 1));
  process.exit(0);
}
if (cmd === 'shot') {
  await drawn();
  const { writeFileSync } = await import('node:fs');
  const vp = (await send('Runtime.evaluate', { expression: '[innerWidth, innerHeight]', returnByValue: true })).result.value;
  await send('Emulation.setDeviceMetricsOverride', { width: vp[0], height: vp[1], deviceScaleFactor: 2, mobile: false });
  await new Promise((r) => setTimeout(r, 900));
  const [fx, fy, fw, fh] = (process.argv[4] ?? '0,0,1,1').split(',').map(Number);
  const clip = { x: vp[0] * fx, y: vp[1] * fy, width: vp[0] * fw, height: vp[1] * fh, scale: 1 };
  const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 90, clip });
  writeFileSync(arg, Buffer.from(r.data, 'base64'));
  await send('Emulation.clearDeviceMetricsOverride');
  console.log(`SHOT_DONE ${arg}`);
  process.exit(0);
}
if (cmd === 'burst') {
  // 连拍看动画：先在页面里执行 JS，再每隔 ms 截一张（1 倍、JPEG），存成 <目录>/f00.jpg…
  // 用法：node tools/cocos/cdp.mjs burst <目录> <张数> <间隔毫秒> '<JS>'
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const [, dir, n = '10', ms = '120', js = ''] = process.argv.slice(2);
  mkdirSync(dir, { recursive: true });
  const vp = (await send('Runtime.evaluate', { expression: '[innerWidth, innerHeight]', returnByValue: true })).result.value;
  const clip = { x: 0, y: 0, width: vp[0], height: vp[1], scale: Number(process.env.BURST_SCALE ?? 0.36) };
  if (js) await inTime(2000, send('Runtime.evaluate', { expression: js }));
  const t0 = Date.now();
  let lost = 0;
  for (let i = 0; i < Number(n); i++) {
    const wait = t0 + i * Number(ms) - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    const r = await inTime(3000, send('Page.captureScreenshot', { format: 'jpeg', quality: 62, clip }));
    if (r?.data) writeFileSync(`${dir}/f${String(i).padStart(2, '0')}.jpg`, Buffer.from(r.data, 'base64'));
    else lost++;
  }
  console.log(`BURST_DONE ${dir} ${Date.now() - t0}ms${lost ? `, ${lost} pictures missing: the page was reloading` : ''}`);
  process.exit(0);
}
await send('Page.enable');
await send('Page.reload', { ignoreCache: true });
setTimeout(() => process.exit(0), Number(arg) * 1000);
