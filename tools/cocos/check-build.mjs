// 构建完查一遍：场景上挂的自定义组件（Boot 等）在打出来的脚本包里都注册了。
// Cocos 3.8.8 命令行构建偶尔「成功」退出（36、Gradle 也成功），脚本却没编全：主包 index.js 里有 Boot.ts 的模块，
// 却没有 _RF.push 那行 uuid 注册，场景反序列化时找不到组件类，报 JS Error 3817（组件被移除），装到手机上一直停在 Logo
// （issue #2，2026-12-06 华为真机两次冷启动都这样）。退出码、Gradle 都看不出来，只能查产物。
// 用法：node tools/cocos/check-build.mjs <client 目录> <构建目录>（tools/cocos/creator.sh 的 cocos_build_once 构建成功后自动跑）
// 有缺的退出码 1：package.sh / run.sh 按构建失败处理，还原 .meta、清缓存重来（最多 3 次）。
import fs from 'node:fs';
import path from 'node:path';

const [client, out] = process.argv.slice(2);
if (!client || !out || !fs.existsSync(out)) {
  console.error(`check-build: 没有构建目录 ${out}`);
  process.exit(1);
}

function walk(d, keep, acc = []) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) {
      if (e.name !== 'node_modules') walk(p, keep, acc);
    } else if (keep(p)) acc.push(p);
  }
  return acc;
}

// 场景里自定义组件的 __type__ 是脚本 uuid 的压缩形式（23 个字符），引擎自带的是 cc.Xxx
const want = new Map();
for (const f of walk(path.join(client, 'assets'), (p) => p.endsWith('.scene'))) {
  const scene = JSON.parse(fs.readFileSync(f, 'utf8'));
  for (const o of Array.isArray(scene) ? scene : []) {
    const t = o?.__type__;
    if (typeof t === 'string' && !t.includes('.') && /^[0-9a-zA-Z+/]{22,23}$/.test(t)) want.set(t, path.relative(client, f));
  }
}
if (want.size === 0) {
  console.error('check-build: 场景里一个自定义组件都没找到，检查脚本本身是不是该改了');
  process.exit(1);
}

// 脚本包：各 bundle 的 index.js（微信开了 md5Cache，文件名带哈希：index.a4042.js），加上 src/chunks 下的。
// 原生只查这次构建写的 data/：proj/ 里 Gradle 的中间产物可能留着上一次的包，会把缺的掩过去
const root = fs.existsSync(path.join(out, 'data')) ? path.join(out, 'data') : out;
const scripts = walk(root, (p) => /[\\/]assets[\\/][^\\/]+[\\/]index(\.[0-9a-f]+)?\.js$/.test(p) || /[\\/]src[\\/]chunks[\\/][^\\/]+\.js$/.test(p));
const code = scripts.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
// 压缩过的包写成 _RF.push({},"<uuid>"；网页版是调试构建（不压缩），逗号后面多一个空格
const registered = new Set([...code.matchAll(/_RF\.push\(\{\},\s*"([0-9a-zA-Z+/]{22,23})"/g)].map((m) => m[1]));
const missing = [...want].filter(([id]) => !registered.has(id));
if (scripts.length === 0 || missing.length > 0) {
  console.error(`✗ 构建产物缺脚本注册（${root}，查了 ${scripts.length} 个脚本文件）：`);
  for (const [id, scene] of missing) console.error(`  ${scene} 上的组件 ${id}`);
  console.error('  这样的包装到手机上会停在 Logo（JS Error 3817），按构建失败重来');
  process.exit(1);
}
console.log(`· 脚本注册齐了：场景上的 ${want.size} 个自定义组件都在包里`);
