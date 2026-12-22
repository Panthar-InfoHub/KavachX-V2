// Upload to Cloudflare R2 (S3-compatible) with the VM's own token (bucket kavach-clips only).
// Sign first, then send the bytes with a plain fetch (same approach as the app's lib/r2.ts).
import { AwsClient } from "aws4fetch";
import { settings } from "./settings.ts";

let client: AwsClient | null = null;

function aws(): AwsClient {
  if (!settings.r2AccountId || !settings.r2AccessKeyId || !settings.r2SecretAccessKey) {
    throw new Error("R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY missing in /etc/kavach/watcher.env");
  }
  client ??= new AwsClient({
    accessKeyId: settings.r2AccessKeyId,
    secretAccessKey: settings.r2SecretAccessKey,
    service: "s3",
    region: "auto",
  });
  return client;
}

export async function putObject(key: string, body: Uint8Array<ArrayBuffer>, contentType: string): Promise<void> {
  const url =
    `https://${settings.r2AccountId}.r2.cloudflarestorage.com/${settings.r2Bucket}/` +
    key.split("/").map(encodeURIComponent).join("/");
  const signed = await aws().sign(url, {
    method: "PUT",
    body,
    headers: { "Content-Type": contentType, "Cache-Control": "public, max-age=31536000, immutable" },
  });
  const res = await fetch(signed.url, {
    method: "PUT",
    headers: signed.headers,
    body,
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`R2 upload failed (HTTP ${res.status}) ${(await res.text()).slice(0, 200)}`);
}
