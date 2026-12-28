// Cloudflare R2 (S3-compatible) — where saved clips live. Server-side only.
// Uploads are signed with the bucket's API token; files are served publicly from R2_PUBLIC_URL
// (custom domain clips.kavachx.io, set on the bucket).
import { AwsClient } from "aws4fetch";

function config() {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET;
  const publicUrl = process.env.R2_PUBLIC_URL;
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket || !publicUrl) {
    throw new Error("Clip storage is not set up (R2_* settings missing)");
  }
  return { accountId, accessKeyId, secretAccessKey, bucket, publicUrl: publicUrl.replace(/\/$/, "") };
}

/** True when all R2 settings exist (saving is skipped quietly otherwise). */
export function r2Configured(): boolean {
  try {
    config();
    return true;
  } catch {
    return false;
  }
}

let client: AwsClient | null = null;
function aws() {
  const c = config();
  client ??= new AwsClient({ accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey, service: "s3", region: "auto" });
  return { c, aws: client };
}

function objectUrl(key: string) {
  const { c } = aws();
  return `https://${c.accountId}.r2.cloudflarestorage.com/${c.bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;
}

/** Uploads a file. Overwrites a file with the same key. */
export async function putObject(
  key: string,
  body: ArrayBuffer,
  contentType: string,
  // Saved clips never change: let browsers and Cloudflare cache them for a year.
  cacheControl = "public, max-age=31536000, immutable"
): Promise<void> {
  const { aws: a } = aws();
  const bytes = new Uint8Array(body);
  // Sign first, then send plain bytes ourselves: inside Next.js a signed Request's body is turned
  // into a stream without a length, and R2 refuses that (HTTP 411 "Length Required").
  const signed = await a.sign(objectUrl(key), {
    method: "PUT",
    body: bytes,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": cacheControl,
    },
  });
  const res = await fetch(signed.url, { method: "PUT", headers: signed.headers, body: bytes, cache: "no-store" });
  if (!res.ok) throw new Error(`Clip upload failed (HTTP ${res.status})`);
}

/** Reads a file with our own access (not through its public address). null = it is not there. */
export async function getObject(key: string): Promise<ArrayBuffer | null> {
  const signed = await aws().aws.sign(objectUrl(key), { method: "GET" });
  const res = await fetch(signed.url, { headers: signed.headers, cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`File download failed (HTTP ${res.status})`);
  return res.arrayBuffer();
}

/** Deletes a file; fine when it is already gone. */
export async function deleteObject(key: string): Promise<void> {
  const signed = await aws().aws.sign(objectUrl(key), { method: "DELETE" });
  const res = await fetch(signed.url, { method: "DELETE", headers: signed.headers, cache: "no-store" });
  if (!res.ok && res.status !== 404) throw new Error(`File delete failed (HTTP ${res.status})`);
}

/** Public address of a saved file, e.g. https://clips.kavachx.io/alerts/abc.mp4 */
export function publicUrl(key: string): string {
  return `${config().publicUrl}/${key.split("/").map(encodeURIComponent).join("/")}`;
}
