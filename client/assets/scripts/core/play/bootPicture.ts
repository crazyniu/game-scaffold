// Where the painting of the loading page lies: it covers the screen, and what must be seen (title and hero) stays whole.
// The numbers of the game's own two paintings stand beside them: client/assets/boot/picture.json.

export interface PictureRoom {
  /** Screen, design units */
  w: number;
  h: number;
  /** From the top edge of the screen: the first line free of the camera, and the line where the loading bar begins */
  top: number;
  bar: number;
}

/** boot/picture.json */
export interface BootPicture {
  /** The loading bar's middle, share of the screen's height from below */
  barY: number;
  /** Screens at least this many widths high get the tall painting, the others the wide one */
  tallFrom: number;
  tall: PictureFile;
  wide: PictureFile;
}

export interface PictureFile extends Omit<PictureArt, 'w' | 'h'> {
  /** Name of the picture in the boot bundle */
  file: string;
}

export interface PictureArt {
  w: number;
  h: number;
  /** Shares of the picture's height from its top edge: where the title begins and where the hero ends */
  from: number;
  to: number;
  /** Of the rows that fall away, the share above the screen */
  over: number;
}

export interface PictureSpot {
  w: number;
  h: number;
  /** Units of the picture above the screen's top edge; less than 0 = so much sky is missing above it */
  cut: number;
}

/** Air between the camera and the title, between the hero and the bar */
const GAP = 4;

/**
 * The rows that fall away go above and below by `over`. The picture stands higher only when the hero would stand in the bar,
 * never so high that the title reaches the camera; when the title is there already, it stands lower.
 */
export function pictureSpot(room: PictureRoom, art: PictureArt): PictureSpot {
  // One unit more on each side: no thin line at an edge
  const k = Math.max((room.w + 2) / art.w, (room.h + 2) / art.h);
  const h = art.h * k;
  const over = Math.max((h - room.h) * art.over, h * art.to + GAP - room.bar);
  return { w: art.w * k, h, cut: Math.min(over, h * art.from - room.top - GAP, h - room.h) };
}
