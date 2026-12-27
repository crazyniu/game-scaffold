// What page_walk.mjs runs inside the game: brings on a state and says what is wrong with its keys and words, by what the engine draws.
/** Part of a key's points that may lie under something: a badge on its corner, a finger pointing at it */
const COVERED = 0.12;
/** Nodes with the pieces of the level: they lie over each other by the rules, so they are no keys. A game with another board names it here */
const BOARD = ['board'];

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

function install(COVERED, BOARD, coveredPart) {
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
  /** Which parts of a picture have colour, 48 x 48; null = cannot be read, then all of it counts */
  const maps = new Map();
  const alpha = (sf) => {
    if (maps.has(sf)) return maps.get(sf);
    let map = null;
    try {
      const { x, y, width: w, height: h } = sf.rect;
      const c = new OffscreenCanvas(48, 48).getContext('2d');
      c.drawImage(sf.texture.image.data, x, y, w, h, 0, 0, 48, 48);
      map = c.getImageData(0, 0, 48, 48).data;
    } catch {
      // An atlas or a compressed texture
    }
    maps.set(sf, map);
    return map;
  };
  const inks = (r) => (u, v) => {
    if (r instanceof cc.Label) return v > 0.25 && v < 0.75;
    if (!(r instanceof cc.Sprite) || r.type !== cc.Sprite.Type.SIMPLE) return true;
    const map = alpha(r.spriteFrame);
    return !map || map[(Math.floor((1 - v) * 47.9) * 48 + Math.floor(u * 47.9)) * 4 + 3] > 128;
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
    find(popup ?? ui.pages);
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
      } else if (b.x0 < view.x0 - 2 || b.x1 > view.x1 + 2 || b.y0 < view.y0 - 2 || b.y1 > view.y1 + 2) found.add(`key ${nameOf(k)} leaves the screen`);
      for (const d of own) {
        if (!(d.r instanceof cc.Label) || !d.r.string) continue;
        const y = (d.b.y0 + d.b.y1) / 2;
        // A name under an icon stands beside the plate, not on it
        if (y > plate.b.y0 && y < plate.b.y1 && (d.b.x0 < plate.b.x0 - 6 || d.b.x1 > plate.b.x1 + 6)) found.add(`the word ${nameOf(d.n)} is wider than its key`);
      }
      const last = list.lastIndexOf(own[own.length - 1]);
      for (const d of list.slice(last + 1)) {
        if (d.solid < 0.35) continue;
        const part = coveredPart(b, d.b, inks(d.r));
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
      const texts = new Map();
      for (const f of D.fitLog) texts.set(f.text, { text: f.text.replace(/\n/g, ' '), k: f.size / f.base, need: Math.round((f.need * f.size) / f.base), room: f.room, over: (f.need * f.size) / f.base > f.room + 3 });
      return JSON.stringify({ faults: Array.from(faults), texts: Array.from(texts.values()) });
    },
  };
}

/** The function as text, with what it needs from here */
export const FAULTS = `() => (${install})(${COVERED}, ${JSON.stringify(BOARD)}, ${coveredPart})`;
