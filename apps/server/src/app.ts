import { createServer, type Server as HttpServer } from 'node:http';
import { Server as IoServer } from 'socket.io';
import { MAX_PLAYERS } from '@catx/shared';

export interface AppServer {
  http: HttpServer;
  io: IoServer;
}

/** Creates the HTTP + Socket.IO server without starting it, so tests can listen on a random port. */
export function createAppServer(): AppServer {
  const http = createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, maxPlayers: MAX_PLAYERS }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  const io = new IoServer(http, { cors: { origin: '*' } });

  io.on('connection', (socket) => {
    // Game event handlers are wired here in prompt 04.
    socket.emit('hello', { serverNow: Date.now() });
  });

  return { http, io };
}
