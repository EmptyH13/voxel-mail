import "server-only";
import { AwsClient } from "aws4fetch";
import { env } from "./env";

let client: AwsClient | undefined;

function r2(): AwsClient {
  client ??= new AwsClient({
    accessKeyId: env().R2_ACCESS_KEY_ID,
    secretAccessKey: env().R2_SECRET_ACCESS_KEY,
    service: "s3",
    region: "auto",
    retries: 2,
  });
  return client;
}

function objectUrl(key: string): string {
  const path = key.split("/").map(encodeURIComponent).join("/");
  return `${env().R2_ENDPOINT.replace(/\/+$/, "")}/${env().R2_BUCKET}/${path}`;
}

export async function getObject(key: string): Promise<ArrayBuffer | null> {
  const response = await r2().fetch(objectUrl(key));
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`R2 GET responded ${response.status}`);
  return response.arrayBuffer();
}

export async function putObject(key: string, body: Uint8Array<ArrayBuffer>, contentType: string) {
  const response = await r2().fetch(objectUrl(key), {
    method: "PUT",
    body,
    headers: { "content-type": contentType, "content-disposition": "attachment" },
  });
  if (!response.ok) throw new Error(`R2 PUT responded ${response.status}`);
}

export async function deleteObject(key: string) {
  const response = await r2().fetch(objectUrl(key), { method: "DELETE" });
  if (!response.ok && response.status !== 404) {
    throw new Error(`R2 DELETE responded ${response.status}`);
  }
}

export async function deleteObjects(keys: string[]) {
  const concurrency = 20;
  for (let i = 0; i < keys.length; i += concurrency) {
    await Promise.all(keys.slice(i, i + concurrency).map(deleteObject));
  }
}

export async function presignDownload(key: string, filename: string, contentType: string) {
  const ascii = filename.replace(/[^\x20-\x7e]|["\\%]/g, "_");
  const encoded = encodeURIComponent(filename).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  const url = new URL(objectUrl(key));
  url.searchParams.set("X-Amz-Expires", "60");
  url.searchParams.set("response-content-type", contentType);
  url.searchParams.set(
    "response-content-disposition",
    `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`,
  );
  const signed = await r2().sign(url.toString(), { aws: { signQuery: true } });
  return signed.url;
}
