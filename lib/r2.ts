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
export async function putObject(key: string, body: ArrayBuffer, contentType: string): Promise<void> {
  const { aws: a } = aws();
  const bytes = new Uint8Array(body);
  // Sign first, then send plain bytes ourselves: inside Next.js a signed Request's body is turned
  // into a stream without a length, and R2 refuses that (HTTP 411 "Length Required").
  const signed = await a.sign(objectUrl(key), {
    method: "PUT",
    body: bytes,
    headers: {
      "Content-Type": contentType,
      // Saved clips never change: let browsers and Cloudflare cache them for a year.
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
  const res = await fetch(signed.url, { method: "PUT", headers: signed.headers, body: bytes, cache: "no-store" });
  if (!res.ok) throw new Error(`Clip upload failed (HTTP ${res.status})`);
}

/** Public address of a saved file, e.g. https://clips.kavachx.io/alerts/abc.mp4 */
export function publicUrl(key: string): string {
  return `${config().publicUrl}/${key.split("/").map(encodeURIComponent).join("/")}`;
}
