import { randomBytes, timingSafeEqual } from 'node:crypto';
import { request, type IncomingMessage, type Server } from 'node:http';
import { duplexPair } from 'node:stream';
import type { App } from './app.js';

/** Per-process secret marking our own relay calls. An in-process dispatch has no peer address to recognise them by (core/app.ts isRelay). */
const RELAY_SECRET = randomBytes(24).toString('hex');
export function isSelfRelay(v: unknown): boolean {
  return typeof v === 'string' && v.length === RELAY_SECRET.length && timingSafeEqual(Buffer.from(v), Buffer.from(RELAY_SECRET));
}

type Init = { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal };

/**
 * fetch() against this server itself (MCP relay, key test, academy seed).
 * SiteGround's nodejs-uservice intercepts listen(): server.address() reports a TCP port nothing accepts, and there is
 * no socket path to dial, so 127.0.0.1:PORT is refused. With app.selfServer set, the request is handed to that Server
 * in-process (duplexPair + emit 'connection') and never touches the network. TCP fetch remains only when nothing listened.
 */
export function selfFetch(app: App, path: string, init: Init = {}): Promise<Response> {
  if (app.selfServer) return dispatchInProcess(app.selfServer, path, init);
  if (app.selfSocket) return dispatchOnSocket(app.selfSocket, path, init);
  return fetch(app.selfUrl + path, init);
}

function relayHeaders(init: Init): Record<string, string> {
  return {
    host: 'localhost',
    ...(init.headers ?? {}),
    'x-pghl-relay': RELAY_SECRET,
    ...(init.body !== undefined ? { 'content-length': String(Buffer.byteLength(init.body)) } : {}),
  };
}

function dispatchInProcess(server: Server, path: string, init: Init): Promise<Response> {
  const [clientEnd, serverEnd] = duplexPair();
  // A bare duplex has no remoteAddress. Mark it loopback so rate limits and ctx.ip keep treating this as our own call.
  Object.assign(serverEnd, { remoteAddress: '127.0.0.1' });
  server.emit('connection', serverEnd);
  return new Promise((resolve, reject) => {
    const req = request({ createConnection: () => clientEnd, path, method: init.method ?? 'GET', headers: relayHeaders(init) }, (res) => {
      readResponse(res).then(resolve, reject);
    });
    req.on('error', reject);
    init.signal?.addEventListener('abort', () => req.destroy(init.signal?.reason as Error), { once: true });
    req.end(init.body);
  });
}

function dispatchOnSocket(socketPath: string, path: string, init: Init): Promise<Response> {
  return new Promise((resolve, reject) => {
    const req = request({ socketPath, path, method: init.method ?? 'GET', headers: relayHeaders(init) }, (res) => {
      readResponse(res).then(resolve, reject);
    });
    req.on('error', reject);
    init.signal?.addEventListener('abort', () => req.destroy(init.signal?.reason as Error), { once: true });
    req.end(init.body);
  });
}

/** Same response assembly for the in-process pair and a unix socket: status, headers, body. Never the request's headers or body. */
function readResponse(res: IncomingMessage): Promise<Response> {
  return new Promise((resolve, reject) => {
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
}

/** "fetch failed" plus the network cause (code, address:port) – never headers or bodies, so no keys end up in a message. */
export function netCause(e: unknown): string {
  const c = (e as { cause?: { code?: string; errno?: number; address?: string; port?: number; message?: string } })?.cause;
  if (!c) return ` (no-cause: ${(e as Error)?.name})`;
  const where = c.address ? ` ${c.address}${c.port ? `:${c.port}` : ''}` : '';
  return ` (${c.code ?? c.errno ?? c.message ?? 'unknown'}${where})`;
}
