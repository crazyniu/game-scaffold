// R2 through its S3 API (SigV4, no dependencies), for the publish tools (docs/15 §5).
import crypto from 'node:crypto';

export interface Creds {
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export const sha = (d: string | Buffer): string => crypto.createHash('sha256').update(d).digest('hex');
const hmac = (k: string | Buffer, d: string): Buffer => crypto.createHmac('sha256', k).update(d).digest();
const enc = (s: string): string => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());

/** GET resolves to null when the key is not there; everything else that fails throws */
export async function r2(c: Creds, method: 'GET' | 'PUT', key: string, body?: string, headers: Record<string, string> = {}): Promise<string | null> {
  const host = `${c.accountId}.r2.cloudflarestorage.com`;
  const path = `/${c.bucket}/${key.split('/').map(enc).join('/')}`;
  const amz = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
  const day = amz.slice(0, 8);
  const payload = sha(body ?? '');
  const h: Record<string, string> = { host, 'x-amz-content-sha256': payload, 'x-amz-date': amz };
  for (const [k, v] of Object.entries(headers)) h[k.toLowerCase()] = v;
  const names = Object.keys(h).sort();
  const canon = [method, path, '', names.map((n) => `${n}:${h[n].trim()}\n`).join(''), names.join(';'), payload].join('\n');
  const scope = `${day}/auto/s3/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amz, scope, sha(canon)].join('\n');
  const kSign = hmac(hmac(hmac(hmac('AWS4' + c.secretAccessKey, day), 'auto'), 's3'), 'aws4_request');
  h.authorization = `AWS4-HMAC-SHA256 Credential=${c.accessKeyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${crypto.createHmac('sha256', kSign).update(toSign).digest('hex')}`;
  delete h.host;
  const res = await fetch(`https://${host}${path}`, { method, headers: h, body });
  if (method === 'GET' && res.status === 404) return null;
  if (!res.ok) throw new Error(`R2 ${method} ${key}: ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.text();
}
