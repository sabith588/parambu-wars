const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MIME = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
};

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(process.cwd(), p);
  fs.readFile(f, (e, d) => {
    if (e) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    res.end(d);
  });
});

// Minimal RFC 6455 WebSocket relay with Custom Rooms
const clients = new Map(); // id -> { sock, room }
const rooms = new Map();   // code -> { adminId, started, members: Set<id> }
let nextId = 1;

function encodeFrame(text) {
  const payload = Buffer.from(text, 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x81, len]);
  } else {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  }
  return Buffer.concat([header, payload]);
}

function sendTo(id, msg) {
  const c = clients.get(id);
  if (c && !c.sock.destroyed) c.sock.write(encodeFrame(JSON.stringify(msg)));
}

function broadcastRoom(roomCode, senderId, msg) {
  const room = rooms.get(roomCode);
  if (!room) return;
  const frame = encodeFrame(JSON.stringify(msg));
  for (const id of room.members) {
    if (id !== senderId) {
      const c = clients.get(id);
      if (c && !c.sock.destroyed) c.sock.write(frame);
    }
  }
}

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key) return socket.destroy();
  const accept = crypto
    .createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');

  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );

  const id = `p-${nextId++}`;
  clients.set(id, { sock: socket, room: null });
  sendTo(id, { type: 'welcome', id });

  let buf = Buffer.alloc(0);
  socket.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const opcode = buf[0] & 0x0f;
      if (opcode === 0x8) {
        socket.end();
        return;
      }
      let len = buf[1] & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2);
        offset = 4;
      }
      if (buf.length < offset + 4 + len) return;
      const mask = buf.subarray(offset, offset + 4);
      const data = buf.subarray(offset + 4, offset + 4 + len);
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4];
      buf = buf.subarray(offset + 4 + len);

      try {
        const msg = JSON.parse(data.toString('utf8'));
        const client = clients.get(id);
        if (msg.type === 'create_room') {
          const code = Math.random().toString(36).substring(2, 6).toUpperCase();
          rooms.set(code, { adminId: id, started: false, members: new Set([id]) });
          client.room = code;
          sendTo(id, { type: 'room_joined', code, isAdmin: true, count: 1 });
        } else if (msg.type === 'join_room') {
          const code = String(msg.code || '').toUpperCase().trim();
          const room = rooms.get(code);
          if (!room) {
            sendTo(id, { type: 'room_error', error: 'Room not found' });
          } else {
            room.members.add(id);
            client.room = code;
            sendTo(id, { type: 'room_joined', code, isAdmin: false, count: room.members.size });
            broadcastRoom(code, id, { type: 'room_update', count: room.members.size });
            if (room.started) sendTo(id, { type: 'room_started' });
          }
        } else if (msg.type === 'start_room') {
          const room = client.room && rooms.get(client.room);
          if (room && room.adminId === id) {
            room.started = true;
            broadcastRoom(client.room, null, {
              type: 'room_started',
              mode: msg.mode || 'ffa',
              botCount: typeof msg.botCount === 'number' ? msg.botCount : 6,
            });
          }
        } else if ((msg.type === 'state' || msg.type === 'hit' || msg.type === 'ko') && client.room) {
          msg.id = id;
          broadcastRoom(client.room, id, msg);
        }
      } catch {}
    }
  });

  socket.on('close', () => {
    const client = clients.get(id);
    if (client && client.room) {
      const room = rooms.get(client.room);
      if (room) {
        room.members.delete(id);
        broadcastRoom(client.room, id, { type: 'leave', id });
        broadcastRoom(client.room, id, { type: 'room_update', count: room.members.size });
        if (room.members.size === 0) rooms.delete(client.room);
      }
    }
    clients.delete(id);
  });
  socket.on('error', () => clients.delete(id));
});

server.listen(8080, () => {
  console.log('Parambu Wars HTTP + WebSocket server running on http://localhost:8080');
});
