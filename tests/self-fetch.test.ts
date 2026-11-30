import type { AddressInfo } from 'node:net';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { clientIp, isRelay } from '../server/core/app.js';
import type { App } from '../server/core/app.js';
import { selfFetch } from '../server/core/self-fetch.js';

/**
 * SiteGround reports a TCP port from server.address() that nothing accepts. selfFetch must still reach a listening
 * server by handing a duplex pair to server.emit('connection'), not by dialing selfUrl.
 */

describe('selfFetch in-process', () => {
  let close: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await close?.();
    close = undefined;
  });

  it('returns status and body through the server without dialing the TCP port', async () => {
    const seen: { url?: string; relay?: string | string[]; ip?: string; body?: string } = {};
    const server = createServer((req: IncomingMessage, res: ServerResponse) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        seen.url = req.url;
        seen.relay = req.headers['x-pghl-relay'];
        seen.ip = req.socket?.remoteAddress;
        seen.body = Buffer.concat(chunks).toString();
        res.writeHead(201, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true, echo: seen.body }));
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    close = () => new Promise((r) => server.close(() => r()));
    const port = (server.address() as AddressInfo).port;
    expect(port).toBeGreaterThan(0);
    // Port 1 accepts nothing. A TCP fallback would fail; only the in-process pair can hit this server.
    const app = { selfServer: server, selfUrl: 'http://127.0.0.1:1' } as App;
    const res = await selfFetch(app, '/api/echo?n=1', { method: 'POST', headers: { 'content-type': 'application/json', 'x-pghl-via': 'mcp' }, body: '{"n":1}' });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, echo: '{"n":1}' });
    expect(seen.url).toBe('/api/echo?n=1');
    expect(seen.body).toBe('{"n":1}');
    expect(seen.relay).toMatch(/^[0-9a-f]{48}$/);
    expect(seen.ip).toBe('127.0.0.1');
  });

  it('does not crash when the socket has no remoteAddress', () => {
    const req = { headers: { 'x-pghl-via': 'mcp' }, socket: {} } as IncomingMessage;
    expect(clientIp(req, false)).toBe('');
    expect(isRelay({ req, ip: undefined } as never)).toBe(false);
    expect(isRelay({ req, ip: '' } as never)).toBe(false);
  });
});
