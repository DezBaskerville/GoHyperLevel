import { randomBytes, timingSafeEqual } from 'node:crypto';
import { request } from 'node:http';
import type { App } from './app.js';

/** Per-process secret marking our own relay calls: over a unix socket there is no 127.0.0.1 to recognise them by (core/app.ts isRelay). */
const RELAY_SECRET = randomBytes(24).toString('hex');
export function isSelfRelay(v: unknown): boolean {
  return typeof v === 'string' && v.length === RELAY_SECRET.length && timingSafeEqual(Buffer.from(v), Buffer.from(RELAY_SECRET));
}

/**
 * fetch() against this server itself (MCP relay, key test, academy seed). Hosts that bind the app to a unix socket
 * (e.g. SiteGround Node.js apps, where Nginx reaches the app over a unix socket) give no TCP port to dial, so 127.0.0.1:PORT is refused and
 * fetch fails with "fetch failed". With app.selfSocket set the request goes over that socket instead.
 */
export function selfFetch(app: App, path: string, init: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal } = {}): Promise<Response> {
  if (!app.selfSocket) return fetch(app.selfUrl + path, init);
  init = { ...init, headers: { ...(init.headers ?? {}), 'x-pghl-relay': RELAY_SECRET } };
  const socketPath = app.selfSocket;
  return new Promise((resolve, reject) => {
    const req = request({ socketPath, path, method: init.method ?? 'GET', headers: { host: 'localhost', ...(init.headers ?? {}), ...(init.body !== undefined ? { 'content-length': String(Buffer.byteLength(init.body)) } : {}) } }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('error', reject);
      res.on('end', () => {
        const status = res.statusCode ?? 502;
        const headers = new Headers();
        for (const [k, v] of Object.entries(res.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
        resolve(new Response(status === 204 || status === 304 ? null : Buffer.concat(chunks), { status, headers }));
      });
    });
    req.on('error', reject);
    init.signal?.addEventListener('abort', () => req.destroy(init.signal?.reason as Error), { once: true });
    req.end(init.body);
  });
}

/** "fetch failed" plus the network cause (code, address:port) – never headers or bodies, so no keys end up in a message. */
export function netCause(e: unknown): string {
  const c = (e as { cause?: { code?: string; errno?: number; address?: string; port?: number; message?: string } })?.cause;
  if (!c) return ` (no-cause: ${(e as Error)?.name})`;
  const where = c.address ? ` ${c.address}${c.port ? `:${c.port}` : ''}` : '';
  return ` (${c.code ?? c.errno ?? c.message ?? 'unknown'}${where})`;
}
