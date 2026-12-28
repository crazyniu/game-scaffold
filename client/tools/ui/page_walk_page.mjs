// What page_walk.mjs runs inside the game: brings on a state and says what is wrong with its keys and words, by what the engine draws.
/** Part of a key's points that may lie under something: a badge on its corner, a finger pointing at it */
const COVERED = 0.12;
/** Nodes with the pieces of the level: they lie over each other by the rules, so they are no keys. A game with another board names it here */
const BOARD = ['board'];
/** Dark pages that lie over the level and let nothing under them be pressed (a booster that has just opened): only their own keys count */
const SHADES = ['tutor'];

/** Of the points of a key (all inside it, a little in from the edge), the part that `over` covers. Boxes: { x0, x1, y0, y1 }; inks(x, y): is it solid there */
export function coveredPart(key, over, inks) {
  let hit = 0;
  const [nx, ny] = [12, 6];
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      const x = key.x0 + (key.x1 - key.x0) * (0.06 + (0.88 * i) / (nx - 1));
      const y = key.y0 + (key.y1 - key.y0) * (0.1 + (0.8 * j) / (ny - 1));
      if (x > over.x0 && x < over.x1 && y > over.y0 && y < over.y1 && inks((x - over.x0) / (over.x1 - over.x0), (y - over.y0) / (over.y1 - over.y0))) hit++;
    }
  }
  return hit / (nx * ny);
}

/** Does something solid of a key lie outside the screen: a figure that looks out of its disc has empty corners */
export function leaves(b, view, inks) {
  const n = 24;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const u = (i + 0.5) / n;
      const v = (j + 0.5) / n;
      const x = b.x0 + (b.x1 - b.x0) * u;
      const y = b.y0 + (b.y1 - b.y0) * v;
      if ((x < view.x0 - 2 || x > view.x1 + 2 || y < view.y0 - 2 || y > view.y1 + 2) && inks(u, v)) return true;
    }
  }
  return false;
}

/**
 * Where a text of several lines is broken in the wrong place, as `end / start`: inside a word (the engine breaks at an apostrophe and a hyphen
 * too), a line that begins with a closing sign or a small kana, one that ends with an opening sign. `lines` = as the engine draws them
 */
export function badBreaks(text, lines) {
  const wrong = [];
  let at = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const from = text.indexOf(line, at);
    if (!line || from < 0) continue;
    const [before, first] = [text.slice(0, from).match(/\S+$/u)?.[0] ?? '', line.match(/^\S+/u)[0]];
    // Between two letters of a script that writes its words apart. Thai has a mark at every place where it may break
    const word = /[^\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}\u200b\u3000-\u303f\uff00-\uffef]$/u.test(before) && /^[^\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}\u200b\u3000-\u303f\uff00-\uffef]/u.test(first);
    const last = i > 0 ? lines[i - 1].trimEnd() : '';
    if (i > 0 && (word || /^[?!:;,.…%»)\]’'”、。，！？：；」』）・ーっゃゅょッャュョ々]/u.test(first) || /[«(\[¿¡„“‘「『（]$/u.test(last))) wrong.push(`${last.match(/\S+$/u)?.[0] ?? ''} / ${first}`);
    at = from + line.length;
  }
  return wrong;
}

function install(COVERED, BOARD, SHADES, coveredPart, leaves, badBreaks) {
  const D = globalThis.gsDebug;
  // The global `cc` of a build lacks most classes
  const cc = globalThis.walkCC;
  const ui = D.ui;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  /** A node's own rectangle on the screen (the engine's getBoundingBoxToWorld takes its children in) */
  const box = (n) => {
    const { width: w, height: h, anchorX: ax, anchorY: ay } = n.getComponent(cc.UITransform);
    const m = n.worldMatrix;
    const xs = [];
    const ys = [];
    for (const [x, y] of [[-ax * w, -ay * h], [w - ax * w, -ay * h], [-ax * w, h - ay * h], [w - ax * w, h - ay * h]]) {
      xs.push(m.m00 * x + m.m04 * y + m.m12);
      ys.push(m.m01 * x + m.m05 * y + m.m13);
    }
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  };
  const area = (b) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
  const both = (a, b) => ({ x0: Math.max(a.x0, b.x0), x1: Math.min(a.x1, b.x1), y0: Math.max(a.y0, b.y0), y1: Math.min(a.y1, b.y1) });
  const under = (n, top) => {
    for (; n; n = n.parent) if (n === top) return true;
    return false;
  };
  const maskOf = (n) => {
    for (; n; n = n.parent) if (n.getComponent(cc.Mask)) return n;
    return null;
  };
  /** Everything that is drawn, in the order it is drawn, with how solid it is */
  const drawn = () => {
    const out = [];
    const go = (n, solid) => {
      if (!n.activeInHierarchy) return;
      const s = solid * ((n.getComponent(cc.UIOpacity)?.opacity ?? 255) / 255);
      if (s < 0.03) return;
      const r = n.getComponent(cc.UIRenderer);
      if (r?.enabled && !n.getComponent(cc.Mask) && (!(r instanceof cc.Sprite) || r.spriteFrame)) out.push({ n, r, solid: (s * r.color.a) / 255, b: box(n) });
      for (const c of n.children) go(c, s);
    };
    go(ui.root, 1);
    return out;
  };
  /**
   * Which parts of a picture have colour, 48 x 48; null = cannot be read (an atlas, a compressed texture), then all of it counts.
   * The engine drops its own copy once the picture is on the graphics card: then the file is read again, and the next look knows it
   */
  const maps = new Map();
  const alpha = (sf) => {
    if (maps.has(sf)) return maps.get(sf);
    maps.set(sf, null);
    const { x, y, width: w, height: h } = sf.rect;
    const read = (picture) => {
      const c = new OffscreenCanvas(48, 48).getContext('2d');
      c.drawImage(picture, x, y, w, h, 0, 0, 48, 48);
      maps.set(sf, c.getImageData(0, 0, 48, 48).data);
    };
    const image = sf.texture?.image;
    try {
      if (image?.data) read(image.data);
      else if (image?._uuid) {
        fetch(cc.assetManager.utils.getUrlWithUuid(image._uuid, { isNative: true, nativeExt: '.png' }))
          .then((r) => (r.ok ? r.blob().then(createImageBitmap).then(read) : undefined))
          .catch(() => undefined);
      }
    } catch {
      // Stays unread
    }
    return maps.get(sf);
  };
  const inks = (r) => (u, v) => {
    if (r instanceof cc.Label) return v > 0.25 && v < 0.75;
    if (!(r instanceof cc.Sprite) || r.type !== cc.Sprite.Type.SIMPLE) return true;
    const map = alpha(r.spriteFrame);
    return !map || map[(Math.floor((1 - v) * 47.9) * 48 + Math.floor(u * 47.9)) * 4 + 3] > 128;
  };
  /** Where a turned picture (light rays going round) has colour, asked by a point of the upright box round it, which is larger than the picture */
  const turned = (d) => {
    const m = d.n.worldMatrix;
    const solid = inks(d.r);
    if (Math.abs(m.m01) < 1e-3 && Math.abs(m.m04) < 1e-3) return solid;
    const { width: w, height: h, anchorX: ax, anchorY: ay } = d.n.getComponent(cc.UITransform);
    const det = m.m00 * m.m05 - m.m01 * m.m04;
    return (u, v) => {
      const x = d.b.x0 + (d.b.x1 - d.b.x0) * u - m.m12;
      const y = d.b.y0 + (d.b.y1 - d.b.y0) * v - m.m13;
      const [s, t] = [(m.m05 * x - m.m04 * y) / det / w + ax, (m.m00 * y - m.m01 * x) / det / h + ay];
      return s >= 0 && s < 1 && t >= 0 && t < 1 && solid(s, t);
    };
  };
  const nameOf = (n) => {
    const words = n.getComponentsInChildren(cc.Label).map((l) => l.string).filter(Boolean);
    return words.length ? `"${words[0].replace(/\n/g, ' ').slice(0, 24)}"` : `${n.parent?.name}/${n.name}`;
  };

  /** What is wrong now: text -> how much of it */
  const look = () => {
    const found = new Set();
    const list = drawn();
    const view = box(ui.root);
    // With a popup open only its keys can be pressed
    const popup = ui.popups.children.filter((n) => n.activeInHierarchy).pop();
    const keys = [];
    const find = (n) => {
      if (!n.activeInHierarchy || BOARD.includes(n.name)) return;
      if (n.hasEventListener(cc.Node.EventType.TOUCH_START)) keys.push(n);
      n.children.forEach(find);
    };
    const shade = drawn().find((d) => SHADES.includes(d.n.parent?.name))?.n.parent;
    find(popup ?? shade ?? ui.pages);
    for (const k of keys) {
      const own = list.filter((d) => under(d.n, k));
      const plate = own.filter((d) => d.r instanceof cc.Sprite).sort((a, b) => area(b.b) - area(a.b))[0];
      // What only catches or drags the finger (a page, a list) is no key
      if (!plate || area(plate.b) > area(view) * 0.5) continue;
      let b = plate.b;
      const mask = maskOf(k);
      if (mask) {
        // In a list: only what is in its window, and nothing about a card that is half out of it
        const seen = both(b, box(mask));
        if (area(seen) < area(b) * 0.6) continue;
        b = seen;
      } else if (leaves(b, view, inks(plate.r))) found.add(`key ${nameOf(k)} leaves the screen`);
      for (const d of own) {
        if (!(d.r instanceof cc.Label) || !d.r.string) continue;
        const y = (d.b.y0 + d.b.y1) / 2;
        // A name under an icon stands beside the plate, not on it
        if (y > plate.b.y0 && y < plate.b.y1 && (d.b.x0 < plate.b.x0 - 6 || d.b.x1 > plate.b.x1 + 6)) found.add(`the word ${nameOf(d.n)} is wider than its key`);
      }
      const last = list.lastIndexOf(own[own.length - 1]);
      for (const d of list.slice(last + 1)) {
        if (d.solid < 0.35) continue;
        const part = coveredPart(b, d.b, turned(d));
        if (part > COVERED) found.add(`${d.n.parent?.name}/${d.n.name} lies over key ${nameOf(k)} (${Math.round(part * 100)} %)`);
      }
    }
    return found;
  };

  const page = async (name, arg) => {
    D.closeAllPopups();
    await ui.go(name, arg);
    await ui.pageReady();
  };
  globalThis.pageWalk = {
    /** Brings a state on, waits until it stands and looks three times: what only passes over a key is no fault */
    async state(open, rest) {
      if (!open.startsWith('page(')) D.closeAllPopups();
      D.fitLog.length = 0;
      await new Function('D', 'page', `return ${open}`)(D, page);
      await wait(rest);
      let faults = look();
      for (let i = 0; i < 2; i++) {
        await wait(150);
        const again = new Set(Array.from(look(), (f) => f.replace(/ \(\d+ %\)$/, '')));
        faults = new Set(Array.from(faults).filter((f) => again.has(f.replace(/ \(\d+ %\)$/, ''))));
      }
      const lines = [];
      for (const { r } of drawn()) {
        const l = r instanceof cc.Label ? r.textLayoutData?.parsedString ?? [] : [];
        if (l.length < 2) continue;
        lines.push(l.join(' / '));
        for (const b of badBreaks(r.string, l)) faults.add(`a line is broken in the wrong place: "${b}"`);
      }
      const texts = new Map();
      for (const f of D.fitLog) texts.set(f.text, { text: f.text.replace(/\n/g, ' '), k: f.size / f.base, need: Math.round((f.need * f.size) / f.base), room: f.room, over: (f.need * f.size) / f.base > f.room + 3 });
      return JSON.stringify({ faults: Array.from(faults), texts: Array.from(texts.values()), lines });
    },
  };
}

/** The function as text, with what it needs from here */
export const FAULTS = `() => (${install})(${COVERED}, ${JSON.stringify(BOARD)}, ${JSON.stringify(SHADES)}, ${coveredPart}, ${leaves}, ${badBreaks})`;
