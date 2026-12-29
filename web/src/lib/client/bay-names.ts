// The terminals' names over the 3D Bay, each on a line to its dock and clear of the others.
import { type Camera, Vector3 } from "three";

export interface Place {
  id: string;
  name: string;
  at: Vector3;
  /** Shown before the others from afar, where not all fit. */
  first: boolean;
  /** Only the special event docks, shown close in. */
  close: boolean;
}

interface Box {
  x: number;
  y: number;
  right: number;
  bottom: number;
}

const TALL = 20;

/** Where a name goes beside its dock, or null where nothing is free. */
export function beside([x, y]: [number, number], width: number, [w, h]: [number, number], taken: readonly Box[]) {
  for (const dy of [-36, 16, -60, 40, -88, 68])
    for (const dx of [12, -width / 2, -width - 12]) {
      const box = { x: x + dx, y: y + dy, right: x + dx + width, bottom: y + dy + TALL };
      if (box.x < 4 || box.right > w - 4 || box.y < 4 || box.bottom > h - 32) continue;
      if (!taken.some((r) => box.x < r.right && box.right > r.x && box.y < r.bottom && box.bottom > r.y)) return box;
    }
  return null;
}

/** Draws the names that fit. `metres` is how much of the ground a CSS pixel covers in the middle of the view. */
export function drawNames(
  canvas: HTMLCanvasElement,
  camera: Camera,
  places: readonly Place[],
  metres: number,
  controls: readonly Element[],
) {
  const ctx = canvas.getContext("2d");
  const [w, h] = [canvas.clientWidth, canvas.clientHeight];
  if (!ctx || !w) return;
  ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.font = "600 12px Helvetica, Arial, sans-serif";
  ctx.textBaseline = "middle";
  const all = canvas.getBoundingClientRect();
  const taken: Box[] = controls.map((c) => {
    const r = c.getBoundingClientRect();
    return {
      x: r.left - all.left - 4,
      y: r.top - all.top - 4,
      right: r.right - all.left + 4,
      bottom: r.bottom - all.top + 4,
    };
  });
  const far = metres > 30;
  const point = new Vector3();
  for (const { name, at } of [...places]
    .filter((p) => (far ? p.first : true) && (!p.close || metres < 9))
    .sort((a, b) => Number(b.first) - Number(a.first))) {
    point.copy(at).project(camera);
    if (point.z > 1) continue;
    const [x, y] = [((point.x + 1) * w) / 2, ((1 - point.y) * h) / 2];
    if (x < 0 || x > w || y < 0 || y > h) continue;
    const width = ctx.measureText(name).width + 14;
    const box = beside([x, y], width, [w, h], taken);
    if (!box) continue;
    taken.push({ x: box.x - 4, y: box.y - 4, right: box.right + 4, bottom: box.bottom + 4 });
    ctx.strokeStyle = "#143653";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(Math.max(box.x + 8, Math.min(x, box.right - 8)), box.y + TALL / 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, width, TALL, 7);
    ctx.fillStyle = "#f5fbfcf2";
    ctx.fill();
    ctx.fillStyle = "#102c48";
    ctx.fillText(name, box.x + 7, box.y + TALL / 2 + 0.5);
  }
}
