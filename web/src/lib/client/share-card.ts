// The picture a rider shares (docs/design/boat-card.md): the 3D scene, then
// the engine's words on the water. 1080 × 1350, the tall shape chat apps and
// feeds show whole.
import type { ShareCard } from "../engine/boat-share";

const WIDTH = 1080;
const HEIGHT = 1350;
const EDGE = 64;
const INK = "#0b2545";
const PALE = "#f4f9ff";
const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';

const image = async (src: string): Promise<HTMLImageElement> => {
  const el = new Image();
  el.src = src;
  await el.decode();
  return el;
};

export const CARD = { width: WIDTH, height: HEIGHT };

/** Where the words are: their part of the picture, from this far down. */
const WORDS = HEIGHT - 420;

/** Calms the water behind the words with its own middle color, and says what color they are on it. */
function calm(ctx: CanvasRenderingContext2D): string {
  const { data } = ctx.getImageData(0, WORDS, WIDTH, HEIGHT - WORDS);
  const sum: [number, number, number] = [0, 0, 0];
  let count = 0;
  for (let i = 0; i < data.length; i += 4 * 97, count++) for (const c of [0, 1, 2] as const) sum[c] += data[i + c] ?? 0;
  const [r, g, b] = sum.map((c) => Math.round(c / count)) as typeof sum;
  const wash = ctx.createLinearGradient(0, WORDS, 0, HEIGHT);
  wash.addColorStop(0, `rgb(${[r, g, b].join()}, 0)`);
  wash.addColorStop(0.5, `rgb(${[r, g, b].join()}, 0.6)`);
  wash.addColorStop(1, `rgb(${[r, g, b].join()}, 0.75)`);
  ctx.fillStyle = wash;
  ctx.fillRect(0, WORDS, WIDTH, HEIGHT - WORDS);
  const light = 0.2126 * (r / 255) ** 2.2 + 0.7152 * (g / 255) ** 2.2 + 0.0722 * (b / 255) ** 2.2;
  // Ink and pale words stand out alike at 0.2.
  return light < 0.2 ? PALE : INK;
}

/** The boat of the mark, all in one color. */
async function mark(color: string): Promise<HTMLCanvasElement> {
  const canvas = Object.assign(document.createElement("canvas"), { width: 168, height: 84 });
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("No 2D canvas");
  ctx.drawImage(await image("/mark.svg"), 0, 0, 168, 84);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 168, 84);
  return canvas;
}

/** Text no wider than `room`: smaller where it has to be. */
function write(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  weight: number,
  room: number,
) {
  let px = size;
  do ctx.font = `${String(weight)} ${String(px)}px ${FONT}`;
  while (ctx.measureText(text).width > room && (px -= 2) > 20);
  ctx.fillText(text, x, y);
  return ctx.measureText(text).width;
}

/** `scene` null: no 3D here, so the boat's portrait stands in. */
export async function paintCard(card: ShareCard, scene: HTMLCanvasElement | null, portrait: string): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("No 2D canvas");
  const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  sky.addColorStop(0, "#9cc8f2");
  sky.addColorStop(0.6, "#eaf4fe");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  if (scene) ctx.drawImage(scene, 0, 0);
  else {
    ctx.fillStyle = "#3aa3cf";
    ctx.fillRect(0, 700, WIDTH, HEIGHT - 700);
    ctx.drawImage(await image(portrait), 190, 290, 700, 457);
  }
  const ink = calm(ctx);
  ctx.fillStyle = ink;
  ctx.textBaseline = "alphabetic";
  const room = WIDTH - 2 * EDGE;
  const base = HEIGHT - EDGE;
  write(ctx, card.lead, EDGE, base - 250, 42, 700, room);
  const period = card.period === null ? 0 : 190;
  ctx.letterSpacing = "-6px";
  const wide = write(ctx, card.value, EDGE - 6, base - 82, 176, 700, room - period);
  ctx.letterSpacing = "0px";
  if (card.period !== null) write(ctx, card.period, EDGE + wide + 14, base - 82, 76, 700, period);
  write(ctx, card.detail, EDGE, base, 36, 400, room - 330);
  ctx.font = `700 36px ${FONT}`;
  const name = ctx.measureText("WhenBoat").width;
  ctx.fillText("WhenBoat", WIDTH - EDGE - name, base);
  ctx.drawImage(
    ink === PALE ? await mark(PALE) : await image("/mark.svg"),
    WIDTH - EDGE - name - 98,
    base - 34,
    84,
    42,
  );
  if (scene) {
    ctx.font = `400 20px ${FONT}`;
    ctx.fillText("© OpenStreetMap", EDGE, HEIGHT - 22);
  }
  return new Promise((done, fail) => {
    canvas.toBlob(
      (blob) => {
        if (blob) done(blob);
        else fail(Error("No picture"));
      },
      "image/jpeg",
      0.92,
    );
  });
}
