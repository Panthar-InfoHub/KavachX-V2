// Free motion check on the VM: shrink the picture to a small grey copy and count how many pixels
// changed compared with the last picture sent to the AI. Nothing changed → skip the AI call.
import sharp from "sharp";
import { settings } from "./settings.ts";

const W = 96;
const H = 72;

/** Small grey copy (96×72 bytes). */
export async function thumb(jpeg: Buffer): Promise<Buffer> {
  return sharp(jpeg).resize(W, H, { fit: "fill" }).greyscale().raw().toBuffer();
}

/** Share of pixels (0–1) that changed between two grey copies, ignoring the top strip (camera clock). */
export function changedShare(a: Buffer, b: Buffer): number {
  const firstRow = Math.round(H * settings.motionIgnoreTop);
  let changed = 0;
  let total = 0;
  for (let y = firstRow; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (Math.abs(a[i] - b[i]) > settings.motionPixelDiff) changed++;
      total++;
    }
  }
  return total ? changed / total : 0;
}
