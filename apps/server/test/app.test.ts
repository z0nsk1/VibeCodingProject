import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import { createAppServer, type AppServer } from '../src/app';

let server: AppServer;
let url: string;

beforeAll(async () => {
  server = createAppServer();
  await new Promise<void>((resolve) => server.http.listen(0, resolve));
  url = `http://localhost:${(server.http.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.io.close(() => resolve()));
});

describe('server', () => {
  it('answers /health', async () => {
    const res = await fetch(`${url}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, maxPlayers: 20 });
  });

  it('accepts socket connections', async () => {
    const socket: Socket = connect(url, { transports: ['websocket'] });
    const hello = await new Promise<{ serverNow: number }>((resolve) =>
      socket.on('hello', resolve),
    );
    expect(typeof hello.serverNow).toBe('number');
    socket.disconnect();
  });
});
