// Shapes drawn in code (cc.Graphics) that are still there after their page was hidden.
// On phones the engine drops what a Graphics has drawn when its node is hidden (UIRenderer.onDisable) and does not send it again
// when the node comes back: the bars of the pause key were gone after a popup that hides the keys (docs/12 section 8).
// A browser keeps the shape; forgetHiddenShapes() makes the web test build behave like a phone.
// Use drawn() for every shape; for a key or an icon take a picture.
import { _decorator, Component, Graphics, type Node } from 'cc';

type Paint = (g: Graphics) => void;

/** Paints its shape each time the node is shown, the way the engine's own rectangle Mask does */
@_decorator.ccclass('Drawn')
class Drawn extends Component {
  g: Graphics | null = null;
  paint: Paint | null = null;

  protected override onEnable(): void {
    this.redraw();
  }

  redraw(): void {
    if (!this.g || !this.paint) return;
    this.g.clear();
    this.paint(this.g);
  }
}

/** Draw on `n`, now and whenever it is shown again. `paint` sets its own colours and must not depend on what was drawn before. */
export function drawn(n: Node, paint: Paint): Graphics {
  const g = n.addComponent(Graphics);
  const d = n.addComponent(Drawn);
  d.g = g;
  d.paint = paint;
  if (d.enabledInHierarchy) d.redraw();
  return g;
}

/** Web test build: a hidden shape is lost, as on a phone. Boot calls it once, before anything is drawn. */
export function forgetHiddenShapes(): void {
  const proto = Graphics.prototype as unknown as { onDisable(this: Graphics): void };
  const off = proto.onDisable;
  proto.onDisable = function (this: Graphics): void {
    off.call(this);
    this.clear();
  };
}
