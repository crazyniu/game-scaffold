// Test packages only: the game renders its own screen into a file in the app's writable folder, so a Mac tool can copy
// it off an iPhone (devicectl), which can't be screenshotted or tapped from the Mac (launch flag shot=<seconds>, docs/05 §9).
// Raw RGBA, file name <name>_<w>x<h>.rgba; rows may be bottom-up depending on the graphics backend.
import { Camera, Director, director, native, RenderTexture, sys } from 'cc';
import { Screen } from '../ui/screen';

function frames(n: number): Promise<void> {
  return new Promise((resolve) => {
    const step = (): void => {
      if (--n <= 0) resolve();
      else director.once(Director.EVENT_AFTER_DRAW, step);
    };
    director.once(Director.EVENT_AFTER_DRAW, step);
  });
}

/** Renders every active camera into one texture and writes it out; returns the file path, '' off native */
export async function captureScreen(name: string): Promise<string> {
  const scene = director.getScene();
  if (!sys.isNative || !scene) return '';
  const w = Math.round(Screen.W);
  const h = Math.round(Screen.H);
  const rt = new RenderTexture();
  rt.reset({ width: w, height: h });
  const cams = scene.getComponentsInChildren(Camera).filter((c) => c.enabledInHierarchy);
  const old = cams.map((c) => c.targetTexture);
  cams.forEach((c) => (c.targetTexture = rt));
  await frames(2);
  const px = rt.readPixels(0, 0, w, h);
  cams.forEach((c, i) => (c.targetTexture = old[i]));
  rt.destroy();
  if (!px) return '';
  const path = `${native.fileUtils.getWritablePath()}${name}_${w}x${h}.rgba`;
  const copy = new Uint8Array(px.length);
  copy.set(px);
  return native.fileUtils.writeDataToFile(copy.buffer, path) ? path : '';
}
