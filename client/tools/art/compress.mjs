// 包体压缩：assets 下的 PNG 自己修好透明边、打上记号，Cocos 打包时就原样拷进包（docs/03 第 6 节、docs/12）。
// - 透明边：全透明像素的颜色换成旁边看得见的颜色（见 bleed），线性过滤、mipmap 取样时边上不混进一圈灰蓝。
//   这事原来交给 Cocos 的「修透明边」（.meta 的 fixAlphaTransparencyArtifacts），可它会把图重新存成全彩 RGBA，
//   256 色压缩白做，2026-12-08 量过包里的图比仓库里大 40%（12.6 → 17.8 MB）。
// - PALETTE 里的目录：256 色调色板。原来就是调色板图的用它自己的调色板（看得见的像素不动）；全彩的新图先量化
//   （libimagequant，肉眼无差）。全透明像素另占 TRANSPARENT 个 alpha 0 的调色板位，颜色是边色聚成的几类；
//   看得见的颜色多到放不下，把最像的几对并掉。比不修边的调色板图大一点（透明处不再是一个颜色）。
// - KEEP_RGBA 里的目录（程序画的平面部件，渐变多，量化会出色带）：只修透明边，还是全彩，无损。
// - 修过的图带一个 tEXt 记号（MARK）；tools/cocos/meta.mjs 见到记号就在 .meta 里关掉 Cocos 的修透明边。
// 已经带记号的跳过（可以反复跑，不会越压越糊）。
// 用法：node tools/art/compress.mjs [--dry | --check] [文件名…]（--check：有没处理过的图就报错，./run.sh check 用；
// 给了文件名只处理这几张；COMPRESS_TRACE=1 打出每张走的哪条路）
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import sharp from 'sharp';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const RES = join(ROOT, 'assets/resources');
/** 新游戏加了放位图的目录，加进这里（程序画的平面部件放 KEEP_RGBA） */
const PALETTE = ['ui/kit', 'ui/icon', 'ui/clay', 'ui/home', 'card'].map((d) => join(RES, d));
const KEEP_RGBA = ['ui/skin'].map((d) => join(RES, d));
/** 全透明像素用几个调色板位（边色聚几类） */
const TRANSPARENT = 16;
/** 处理过的记号：tEXt 关键字、内容（tools/cocos/meta.mjs 认「任意名字:bleed-1」，各游戏沿用这个就行） */
const MARK = { key: 'Comment', text: 'scaffold:bleed-1' };
const check = process.argv.includes('--check');
const dry = check || process.argv.includes('--dry');
/** 只处理这几张（文件名，不带目录）；不给就全处理 */
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const trace = (...a) => process.env.COMPRESS_TRACE && console.error(...a);

// ---------- PNG 块 ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** PNG 的块：[{ type, data }] */
function chunks(buf) {
  const out = [];
  for (let at = 8; at + 8 <= buf.length; ) {
    const len = buf.readUInt32BE(at);
    const type = buf.toString('latin1', at + 4, at + 8);
    out.push({ type, data: buf.subarray(at + 8, at + 8 + len) });
    at += 12 + len;
    if (type === 'IEND') break;
  }
  return out;
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const markChunk = () => chunk('tEXt', Buffer.from(`${MARK.key}\0${MARK.text}`, 'latin1'));

/** 这张图处理过没有 */
export function isMarked(buf) {
  // 别的游戏打的「名字:bleed-1」也算（从底座开的游戏可能改过名字）
  return chunks(buf).some((c) => c.type === 'tEXt' && /^Comment\0[a-z0-9-]+:bleed-1$/.test(c.data.toString('latin1')));
}

/** 解开调色板 PNG（sharp 出的，不隔行；色少时 sharp 会存成 1/2/4 位）：每个像素的调色板序号、调色板 RGBA */
function decodePalette(buf) {
  const cs = chunks(buf);
  const ihdr = cs.find((c) => c.type === 'IHDR').data;
  const w = ihdr.readUInt32BE(0);
  const h = ihdr.readUInt32BE(4);
  const depth = ihdr[8];
  if (![1, 2, 4, 8].includes(depth) || ihdr[9] !== 3 || ihdr[12] !== 0) throw new Error(`不是不隔行的调色板 PNG（位深 ${depth}、类型 ${ihdr[9]}）`);
  const plte = cs.find((c) => c.type === 'PLTE').data;
  const trns = cs.find((c) => c.type === 'tRNS')?.data ?? Buffer.alloc(0);
  const n = plte.length / 3;
  const pal = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    pal.set(plte.subarray(i * 3, i * 3 + 3), i * 4);
    pal[i * 4 + 3] = i < trns.length ? trns[i] : 255;
  }
  const raw = zlib.inflateSync(Buffer.concat(cs.filter((c) => c.type === 'IDAT').map((c) => c.data)));
  const idx = new Uint8Array(w * h);
  // 滤波按字节算（调色板图每像素不到一字节时前一个“像素”就是前一个字节），解完再按位深拆
  const stride = Math.ceil((w * depth) / 8);
  const per = 8 / depth;
  const mask = (1 << depth) - 1;
  let prev = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = new Uint8Array(stride);
    for (let x = 0; x < stride; x++) {
      const a = x > 0 ? cur[x - 1] : 0;
      const b = prev[x];
      const c = x > 0 ? prev[x - 1] : 0;
      let v = line[x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[x] = v & 0xff;
    }
    if (depth === 8) idx.set(cur, y * w);
    else for (let x = 0; x < w; x++) idx[y * w + x] = (cur[(x / per) | 0] >> (8 - depth * ((x % per) + 1))) & mask;
    prev = cur;
  }
  return { w, h, idx, pal, n };
}

/** 写 8 位调色板 PNG（每行不滤波：调色板图这样压得最好），带记号 */
function encodePalette(w, h, idx, pal, n) {
  if (n > 256) throw new Error(`调色板 ${n} 色，超过 256`);
  // 有透明的调色板位排在前面，tRNS 短
  const order = [...Array(n).keys()].sort((a, b) => (pal[a * 4 + 3] === 255) - (pal[b * 4 + 3] === 255));
  const to = new Uint8Array(n);
  order.forEach((old, i) => (to[old] = i));
  const plte = Buffer.alloc(n * 3);
  const alpha = [];
  order.forEach((old, i) => {
    plte[i * 3] = pal[old * 4];
    plte[i * 3 + 1] = pal[old * 4 + 1];
    plte[i * 3 + 2] = pal[old * 4 + 2];
    if (pal[old * 4 + 3] < 255) alpha.push(pal[old * 4 + 3]);
  });
  const raw = Buffer.alloc(h * (w + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw[y * (w + 1) + 1 + x] = to[idx[y * w + x]];
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 3;
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', ihdr),
    chunk('PLTE', plte),
    ...(alpha.length ? [chunk('tRNS', Buffer.from(alpha))] : []),
    markChunk(),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9, memLevel: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** 在 PNG 的 IHDR 后面插上记号 */
function withMark(buf) {
  const cs = chunks(buf).filter((c) => !(c.type === 'tEXt' && c.data.toString('latin1').startsWith(`${MARK.key}\0`)));
  return Buffer.concat([SIGNATURE, ...cs.flatMap((c, i) => (i === 0 ? [chunk(c.type, c.data), markChunk()] : [chunk(c.type, c.data)]))]);
}

// ---------- 修透明边 ----------

/**
 * 全透明像素（alpha 0）的颜色换成周围看得见的像素的颜色，一圈圈往外铺满（贴图开着 mipmap，缩小时远处的
 * 透明像素也会混进来）。紧贴的第一圈取八邻里看得见的像素按 alpha 加权平均（alpha 一两点的颜色本来就不准，
 * 分量小）；再往外照抄邻居，颜色成片、压得小。原地改 rgba；返回全透明像素的个数
 */
function bleed(rgba, w, h) {
  const n = w * h;
  const weight = new Float32Array(n);
  let hidden = 0;
  for (let i = 0; i < n; i++) {
    if (rgba[i * 4 + 3] > 0) weight[i] = rgba[i * 4 + 3];
    else hidden++;
  }
  if (hidden === 0 || hidden === n) return hidden;
  const queued = new Uint8Array(n);
  const around = (i, fn) => {
    const x = i % w;
    const y = (i - x) / w;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const xx = x + dx;
        const yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < w && yy < h) fn(yy * w + xx);
      }
  };
  let front = [];
  const enqueue = (list) => (j) => {
    if (weight[j] === 0 && !queued[j]) {
      queued[j] = 1;
      list.push(j);
    }
  };
  for (let i = 0; i < n; i++) if (weight[i] > 0) around(i, enqueue(front));
  for (let wave = 0; front.length; wave++) {
    const rgb = new Float32Array(front.length * 3);
    front.forEach((i, f) => {
      let s = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      around(i, (j) => {
        const q = weight[j];
        if (q === 0 || (wave > 0 && s > 0)) return;
        s += q;
        r += rgba[j * 4] * q;
        g += rgba[j * 4 + 1] * q;
        b += rgba[j * 4 + 2] * q;
      });
      rgb.set([r / s, g / s, b / s], f * 3);
    });
    // 这一圈算完再一起写，结果不受扫的先后影响
    front.forEach((i, f) => {
      rgba[i * 4] = Math.round(rgb[f * 3]);
      rgba[i * 4 + 1] = Math.round(rgb[f * 3 + 1]);
      rgba[i * 4 + 2] = Math.round(rgb[f * 3 + 2]);
      weight[i] = 255;
    });
    const next = [];
    const add = enqueue(next);
    for (const i of front) around(i, add);
    front = next;
  }
  return hidden;
}

/** 把一堆 RGB 聚成 k 类（k-means，取样最多 20000 个点，跑 10 轮）：中心 Float64Array(k*3) */
function cluster(colors, k) {
  const m = colors.length / 3;
  const step = Math.max(1, Math.floor(m / 20000));
  const sample = [];
  for (let i = 0; i < m; i += step) sample.push(i);
  const centers = new Float64Array(k * 3);
  // 初值：最远点取法，颜色分得开
  centers.set(colors.subarray(sample[0] * 3, sample[0] * 3 + 3), 0);
  const best = new Float64Array(sample.length).fill(Infinity);
  for (let c = 1; c < k; c++) {
    let far = 0;
    let farD = -1;
    sample.forEach((s, j) => {
      const d = dist(colors, s, centers, c - 1);
      if (d < best[j]) best[j] = d;
      if (best[j] > farD) {
        farD = best[j];
        far = s;
      }
    });
    centers.set(colors.subarray(far * 3, far * 3 + 3), c * 3);
  }
  for (let round = 0; round < 10; round++) {
    const sum = new Float64Array(k * 4);
    for (const s of sample) {
      const c = nearest(colors, s, centers, k);
      sum[c * 4] += colors[s * 3];
      sum[c * 4 + 1] += colors[s * 3 + 1];
      sum[c * 4 + 2] += colors[s * 3 + 2];
      sum[c * 4 + 3]++;
    }
    for (let c = 0; c < k; c++) if (sum[c * 4 + 3]) for (let ch = 0; ch < 3; ch++) centers[c * 3 + ch] = sum[c * 4 + ch] / sum[c * 4 + 3];
  }
  return centers;
}
function dist(colors, s, centers, c) {
  const dr = colors[s * 3] - centers[c * 3];
  const dg = colors[s * 3 + 1] - centers[c * 3 + 1];
  const db = colors[s * 3 + 2] - centers[c * 3 + 2];
  return dr * dr + dg * dg + db * db;
}
function nearest(colors, s, centers, k) {
  let best = 0;
  let bestD = Infinity;
  for (let c = 0; c < k; c++) {
    const d = dist(colors, s, centers, c);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

/**
 * 调色板图：修边，带记号。原来就是调色板图的直接用它的调色板（不再量化一遍，免得越压越糊）；
 * 全彩的新图先用 sharp 量化（libimagequant，最多 256 色；看得见的像素达不到画质要求就留全彩）
 */
async function toPalette(buf) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const rgba = new Uint8Array(data);
  const hidden = bleed(rgba, w, h);
  let q = buf[25] === 3 ? decodePalette(buf) : null;
  trace(q ? '  原来是调色板图' : '  全彩，量化');
  if (!q) {
    // 注意 sharp 的 colours 只换算成位深（2 的幂），要不了 240 这种数；透明位不够在 withClear 里并色腾
    const out = await sharp(Buffer.from(rgba), { raw: { width: w, height: h, channels: 4 } })
      .png({ palette: true, quality: 95, effort: 10, dither: 1.0, compressionLevel: 9, bitdepth: 8 })
      .toBuffer();
    if (out[25] !== 3) return toRgba(buf);
    q = decodePalette(out);
  }
  if (hidden === 0) return encodePalette(w, h, q.idx, q.pal, q.n);
  // 全透明的像素：原来就透明的，加上量化时 alpha 只有一两点、被并进透明位的
  const clear = (i) => q.pal[q.idx[i] * 4 + 3] === 0;
  return withClear(w, h, q, clear, rgba, TRANSPARENT);
}

/**
 * 调色板图里全透明的像素（clear）改用铺出来的边色：边色聚成 k 类，各占一个 alpha 0 的位。
 * 聚类只看贴着看得见像素的一圈（线性过滤只会采到这一圈），远处的就近归类。
 * 只留看得见的像素用到的调色板位，后面接 k 个透明位；看得见的颜色多到放不下，先把最像的几对并掉
 */
function withClear(w, h, { idx, pal, n }, clear, rgba, k) {
  const at = [];
  const ring = [];
  for (let i = 0; i < w * h; i++) {
    if (!clear(i)) continue;
    at.push(i);
    const x = i % w;
    const y = (i - x) / w;
    let near = false;
    for (let dy = -1; dy <= 1 && !near; dy++)
      for (let dx = -1; dx <= 1 && !near; dx++) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < w && yy < h && !clear(yy * w + xx)) near = true;
      }
    if (near) ring.push(at.length - 1);
  }
  if (at.length === 0) return encodePalette(w, h, idx, pal, n);
  const colors = new Float64Array(at.length * 3);
  at.forEach((i, j) => colors.set([rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]], j * 3));
  const pick = ring.length ? ring : at.map((_, j) => j);
  const ringColors = new Float64Array(pick.length * 3);
  pick.forEach((j, r) => ringColors.set(colors.subarray(j * 3, j * 3 + 3), r * 3));
  k = Math.min(k, pick.length);
  const centers = cluster(ringColors, k);
  const { map, out } = visibleEntries(w * h, idx, pal, n, clear, 256 - k);
  const base = out.length / 4;
  for (let c = 0; c < k; c++) out.push(Math.round(centers[c * 3]), Math.round(centers[c * 3 + 1]), Math.round(centers[c * 3 + 2]), 0);
  const next = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) if (!clear(i)) next[i] = map[idx[i]];
  at.forEach((i, j) => (next[i] = base + nearest(colors, j, centers, k)));
  return encodePalette(w, h, next, Uint8Array.from(out), out.length / 4);
}

/**
 * 看得见的像素用到的调色板位，压到最多 limit 个：每次并掉“并了以后误差加得最少”的一对（按像素数加权，
 * 在预乘 alpha 的颜色里量距离）。返回 旧位 → 新位 的对照、新调色板 RGBA
 */
function visibleEntries(size, idx, pal, n, clear, limit) {
  const count = new Float64Array(n);
  for (let i = 0; i < size; i++) if (!clear(i)) count[idx[i]]++;
  // 每个位：预乘颜色 + alpha、像素数
  const live = [];
  const at = new Float64Array(n * 4);
  for (let e = 0; e < n; e++) {
    if (!count[e]) continue;
    const a = pal[e * 4 + 3];
    at.set([(pal[e * 4] * a) / 255, (pal[e * 4 + 1] * a) / 255, (pal[e * 4 + 2] * a) / 255, a], e * 4);
    live.push(e);
  }
  const owner = Int16Array.from({ length: n }, (_, e) => e);
  const merged = live.length > limit;
  while (live.length > limit) {
    let bi = 0;
    let bj = 1;
    let best = Infinity;
    for (let x = 0; x < live.length; x++)
      for (let y = x + 1; y < live.length; y++) {
        const i = live[x];
        const j = live[y];
        let d = 0;
        for (let c = 0; c < 4; c++) d += (at[i * 4 + c] - at[j * 4 + c]) ** 2;
        const cost = ((count[i] * count[j]) / (count[i] + count[j])) * d;
        if (cost < best) {
          best = cost;
          bi = x;
          bj = y;
        }
      }
    const i = live[bi];
    const j = live[bj];
    const t = count[i] + count[j];
    for (let c = 0; c < 4; c++) at[i * 4 + c] = (at[i * 4 + c] * count[i] + at[j * 4 + c] * count[j]) / t;
    count[i] = t;
    for (let e = 0; e < n; e++) if (owner[e] === j) owner[e] = i;
    live.splice(bj, 1);
  }
  const map = new Int16Array(n).fill(-1);
  const out = [];
  for (const e of live) {
    map[e] = out.length / 4;
    if (!merged) out.push(pal[e * 4], pal[e * 4 + 1], pal[e * 4 + 2], pal[e * 4 + 3]);
    else {
      const a = at[e * 4 + 3];
      const un = (v) => (a > 0 ? Math.min(255, Math.round((v * 255) / a)) : 0);
      out.push(un(at[e * 4]), un(at[e * 4 + 1]), un(at[e * 4 + 2]), Math.round(a));
    }
  }
  for (let e = 0; e < n; e++) map[e] = map[owner[e]];
  return { map, out };
}

/** 全彩图：只修边（无损），带记号 */
async function toRgba(buf) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const rgba = new Uint8Array(data);
  bleed(rgba, info.width, info.height);
  const out = await sharp(Buffer.from(rgba), { raw: { width: info.width, height: info.height, channels: 4 } })
    .png({ compressionLevel: 9, adaptiveFiltering: true }) // 不给 effort / quality：给了 sharp 就转调色板
    .toBuffer();
  return withMark(out);
}

// ---------- 跑一遍 ----------

let before = 0;
let after = 0;
let changed = 0;
const todo = [];
for (const [dirs, make] of [
  [PALETTE, toPalette],
  [KEEP_RGBA, toRgba],
]) {
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir)) {
      if (!f.endsWith('.png') || (only.length && !only.includes(f))) continue;
      trace(f);
      const p = join(dir, f);
      const buf = readFileSync(p);
      before += buf.length;
      if (isMarked(buf)) {
        after += buf.length;
        continue;
      }
      changed++;
      if (check) {
        todo.push(p.slice(ROOT.length + 1));
        after += buf.length;
        continue;
      }
      const out = await make(buf);
      after += out.length;
      if (!dry) writeFileSync(p, out);
    }
  }
}
const mb = (n) => (n / 1048576).toFixed(1);
if (check) {
  if (changed > 0) {
    console.error(`✗ 有 ${changed} 张图没处理（没修透明边、没压缩），先跑 ./run.sh art-compress：\n  ${todo.slice(0, 10).join('\n  ')}`);
    process.exit(1);
  }
  process.exit(0);
}
console.log(`✓ ${changed} 张处理过：${mb(before)} MB → ${mb(after)} MB${dry ? '（--dry，没写文件）' : ''}`);
