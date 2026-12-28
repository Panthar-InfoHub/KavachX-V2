// The Ask page's connection to its routes, and getting a file ready to send. Browser only.
import { type Attached, MAX_BYTES } from "@/lib/chat/types";

/** fetch with an answer in JSON; a failure becomes an Error with words for the owner. */
export async function talk<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new Error("No connection. Check your internet and try again.");
  }
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.error ?? "That didn't work just now. Please try again in a moment.");
  return body;
}

/** Long side of a photo that is sent: small print on a bill stays readable. */
const MAX_SIDE = 2_200;

/** Phone photos are 5 to 12 MB: made smaller here, as JPEG. Anything the browser can't open is sent as it is. */
async function smaller(file: File): Promise<File> {
  if (!file.type.startsWith("image/") && !/\.hei[cf]$/i.test(file.name)) return file;
  if (/^image\/(?:jpeg|png|webp)$/.test(file.type) && file.size < 700_000) return file;
  try {
    const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(picture.width, picture.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * scale);
    canvas.height = Math.round(picture.height * scale);
    const c = canvas.getContext("2d")!;
    // See-through parts of a screenshot would turn black.
    c.fillStyle = "white";
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    return blob ? new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

export async function upload(file: File, signal: AbortSignal): Promise<Attached> {
  const ready = await smaller(file);
  if (ready.size > MAX_BYTES) throw new Error("This file is too big. The limit is 4 MB.");
  const form = new FormData();
  form.append("file", ready, ready.name);
  return talk<Attached>("/api/chat/files", { method: "POST", body: form, signal });
}
