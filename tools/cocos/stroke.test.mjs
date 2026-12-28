// Run with STROKE_TEST_CHROME=/path/to/chromium node --test tools/cocos/stroke.test.mjs.
// This uses a local canvas and a fresh browser, not a game or a device.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import test from 'node:test';

const chrome = process.env.STROKE_TEST_CHROME;
const run = promisify(execFile);
const here = (file) => fileURLToPath(new URL(file, import.meta.url));
const fixture = `<!doctype html><style>body{margin:0;touch-action:none}canvas{width:100vw;height:100vh;touch-action:none}</style>
<canvas width="720" height="1280"></canvas><script>
const events = window.events = [], callbacks = new Set();
for (const type of ['touchstart','touchend']) addEventListener(type, e => events.push({
  type, active: Array.from(e.touches, t => t.identifier), changed: Array.from(e.changedTouches, t => t.identifier)
}), {passive:true});
window.cc = { view: {getVisibleSize: () => ({width:720,height:1280})}, director: {
  on: (_, fn) => callbacks.add(fn), off: (_, fn) => callbacks.delete(fn)
}};
window.gsDebug = {ui: {currentName:'fixture'}};
function frame() { for (const fn of [...callbacks]) fn(); requestAnimationFrame(frame); } frame();
</script>`;

for (const flag of [[], ['--enable-features=SyntheticPointerActions']]) {
  const name = flag.length ? 'synthetic pointer actions' : 'default CDP';
  test(`${name}: releases only the requested finger`, { skip: !chrome, timeout: 30000 }, async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'scaffold-stroke-test-'));
    const server = createServer((_, response) => response.end(fixture));
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = `http://localhost:${server.address().port}`;
    const profile = join(root, 'profile');
    const browser = spawn(chrome, [
      '--headless', '--disable-gpu', '--disable-dev-shm-usage', '--no-first-run',
      '--remote-debugging-port=0', '--touch-events=enabled', '--window-size=430,900',
      `--user-data-dir=${profile}`, ...flag,
      ...(process.env.STROKE_TEST_CHROME_ARGS ?? '').split(/\s+/).filter(Boolean), address,
    ], { stdio: 'ignore' });
    t.after(async () => {
      if (browser.exitCode === null) { browser.kill(); await once(browser, 'exit'); }
      server.close();
      await rm(root, { recursive: true, force: true });
    });
    let port;
    for (let i = 0; i < 60 && !port; i++) {
      try { port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; }
      catch { await new Promise((resolve) => setTimeout(resolve, 100)); }
    }
    assert.ok(port, 'the isolated browser exposes a CDP port');
    const env = { ...process.env, CDP_PORT: port };
    await run(process.execPath, [here('stroke.mjs'), root, '--after=250',
      'single: 0.2,0.3,0 0.4,0.5,180 up',
      'secondUp: 0.2,0.3,0 0.4,0.5,320 up | 0.7,0.3,80 0.55,0.5,170 up',
      'firstUp: 0.2,0.3,0 0.4,0.5,170 up | 0.7,0.3,0 0.55,0.5,320 up',
      'together: 0.2,0.3,0 0.4,0.5,160 up | 0.7,0.3,0 0.55,0.5,160 up',
      'held: 0.2,0.3,0 0.4,0.5,120',
    ], { env, timeout: 25000 });
    const { stdout } = await run(process.execPath, [here('cdp.mjs'), 'eval', 'events'], { env, timeout: 5000 });
    const ends = JSON.parse(stdout).filter((event) => event.type === 'touchend');
    assert.deepEqual(ends.map(({ active, changed }) => [active, changed]), [
      [[], [0]], [[0], [1]], [[], [0]], [[1], [0]], [[], [1]], [[1], [0]], [[], [1]], [[], [0]],
    ]);
  });
}
