// Settings > Licences: whose fonts, sounds and engine parts are in the app, with their notices (resources/legal/licenses.json,
// made by client/tools/licenses.mjs). Their licences ask for it.
import { Node } from 'cc';
import { tr } from './i18n';
import { at, INK, sizeOf, text } from './kit';
import { openPopup } from './popup';
import { loadJson } from './res';
import { Screen } from './screen';
import { Scroller } from './scroll';

const W = 660;
const TEXT_W = W - 96;

interface Part {
  value: string;
  head: boolean;
  /** Centre, once it was drawn the first time */
  y: number;
  h: number;
  node: Node | null;
}

export async function licencesPopup(): Promise<void> {
  const { sections } = await loadJson<{ sections: { title: string; text: string[] }[] }>('legal/licenses');
  const visible = Math.min(860, Screen.top - Screen.bottom - 300);
  const p = openPopup({ w: W, h: visible + 60, title: tr('UI_LICENCES') });
  const list = new Scroller(p.body, W - 40, visible);
  // Seventy thousand letters: one label for each paragraph, and only those near the window are there
  const parts: Part[] = sections.flatMap((s) => [s.title, ...s.text].map((value, i) => ({ value, head: i === 0, y: 0, h: 0, node: null })));
  const make = (part: Part): void => {
    const { head } = part;
    const l = text(list.content, part.value, head ? 32 : 24, { color: head ? INK.ink : INK.sub, outline: null, align: 'left', width: TEXT_W, lineHeight: head ? 40 : 33 });
    l.updateRenderData(true);
    part.h = sizeOf(l.node).h;
    part.node = l.node;
  };
  let known = 0;
  let end = -8;
  const show = (offset: number): void => {
    // Heights are known only once drawn: go on to two windows below the edge
    while (known < parts.length && -end < offset + 3 * visible) {
      const part = parts[known];
      if (part.head && known) end -= 26;
      make(part);
      part.y = end - part.h / 2;
      end -= part.h + 18;
      known++;
    }
    for (let i = 0; i < known; i++) {
      const part = parts[i];
      const top = -part.y - part.h / 2;
      const near = top < offset + 2 * visible && top + part.h > offset - visible;
      if (near) {
        if (!part.node) make(part);
        at(part.node!, -TEXT_W / 2, part.y);
      } else if (part.node) {
        part.node.destroy();
        part.node = null;
      }
    }
  };
  const grow = (offset: number): void => {
    const before = end;
    show(offset);
    if (end !== before) list.setContentHeight(-end + 10);
  };
  grow(0);
  list.onMove = grow;
}
