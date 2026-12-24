/** "What I saved": a picture made of counts. No titles, accounts, links or text of any save go in. */

import { KINDS, labelSvg } from "../../../engine/public/labels.js";
import type { Kind } from "./rules";

export type Numbers = { total: number; used: number; kinds: { kind: Kind; count: number }[] };

const W = 1200;
const H = 1200;
/** Short enough to stand under a label at one size. */
const SHORT: Partial<Record<Kind, string>> = {
  TOOL: "tools", AESTHETIC: "looks", PRODUCT: "to buy", REPO: "repos", HOOK: "hooks", LIFE_ADVICE: "advice",
};
const RED = "#c91f2c";
const YELLOW = "#ffc31f";

function labelPicture(kind: Kind, size: number): Promise<HTMLImageElement> {
  const svg = labelSvg(kind).replace("<svg", `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"`);
  const image = new Image();
  image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  return image.decode().then(() => image);
}

export async function drawCard(canvas: HTMLCanvasElement, { total, used, kinds }: Numbers): Promise<void> {
  await Promise.all([document.fonts.load("100px Shrikhand"), document.fonts.load('700 40px "Anek Latin"')]);
  const pictures = await Promise.all(kinds.map(({ kind }) => labelPicture(kind, 400)));
  canvas.width = W;
  canvas.height = H;
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = RED;
  pen.fillRect(0, 0, W, H);
  pen.strokeStyle = YELLOW;
  pen.lineWidth = 8;
  pen.strokeRect(32, 32, W - 64, H - 64);

  const number = (n: number) => n.toLocaleString("en");
  const lines: [string, string][] = [
    [`${number(total)} saved.`, "#fff"],
    [used ? `${number(used)} used.` : "None used yet.", YELLOW],
  ];
  // One size for both lines, whatever the numbers are.
  let size = 190;
  const wide = () => Math.max(...lines.map(([line]) => pen.measureText(line).width));
  do pen.font = `${(size -= 4)}px Shrikhand`;
  while (wide() > W - 176);
  pen.textBaseline = "alphabetic";
  let y = 96 + size * 0.86;
  for (const [line, colour] of lines) {
    pen.fillStyle = colour;
    pen.fillText(line, 88, y);
    y += size * 1.02;
  }

  // The labels fill what is left, however many there are.
  const top = y - size * 0.6;
  const bottom = H - 150;
  const across = kinds.length <= 3 ? Math.max(kinds.length, 1) : kinds.length <= 4 ? 2 : kinds.length <= 6 ? 3 : 4;
  const down = Math.max(1, Math.ceil(kinds.length / across));
  const gap = 28;
  const caption = 58;
  const tile = Math.min((W - 176 - gap * (across - 1)) / across, (bottom - top - gap * (down - 1)) / down - caption);
  const left = 88;
  // Spread to both edges, but two labels alone do not stand at opposite ends.
  const spread = Math.min((W - 176 - tile * across) / Math.max(1, across - 1), tile * 0.6);
  kinds.forEach(({ kind, count }, index) => {
    const x = left + (index % across) * (tile + spread);
    const at = top + Math.floor(index / across) * (tile + caption + gap);
    pen.drawImage(pictures[index]!, x, at, tile, tile);
    pen.fillStyle = "#fff";
    pen.font = '700 34px "Anek Latin"';
    const name = SHORT[kind] ?? (count === 1 ? KINDS[kind].one : KINDS[kind].name).toLowerCase();
    pen.fillText(`${number(count)} ${name}`, x, at + tile + 42);
  });

  pen.fillStyle = "#fff";
  pen.font = '800 38px "Anek Latin"';
  pen.fillText("STASH", 88, H - 84);
  pen.font = '600 34px "Anek Latin"';
  pen.textAlign = "right";
  pen.fillText("What did you save?", W - 88, H - 84);
  pen.textAlign = "left";
  canvas.setAttribute(
    "aria-label",
    `${lines.map(([line]) => line).join(" ")} ${kinds.map(({ kind, count }) => `${KINDS[kind].name}: ${count}`).join(", ")}.`,
  );
}

export const saveCard = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The picture could not be made."))), "image/png"),
  );

export const copyCard = (canvas: HTMLCanvasElement) =>
  navigator.clipboard.write([new ClipboardItem({ "image/png": saveCard(canvas) })]);
