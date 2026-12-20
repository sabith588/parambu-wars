export class MultiplayerClient {
  constructor() {
    this.peer = null;
    this.myId = null;
    this.isAdmin = false;
    this.connected = false;
    this.conns = new Map(); // admin: peerId -> DataConnection
    this.hostConn = null;   // client: DataConnection to admin
    this.remotePlayers = new Map();
    this._lastSend = 0;

    this.onRoomJoined = null;
    this.onRoomUpdate = null;
    this.onRoomStarted = null;
    this.onRoomError = null;
    this.onHitReceived = null;
    this.onKoReceived = null;
  }

  createRoom() {
    const code = Math.random().toString(36).substring(2, 6).toUpperCase();
    const peerId = `parambu-${code}`;
    this.isAdmin = true;
    this.peer = new window.Peer(peerId);

    this.peer.on('open', () => {
      this.myId = peerId;
      this.connected = true;
      if (this.onRoomJoined) this.onRoomJoined({ code, isAdmin: true, count: 1 });
    });

    this.peer.on('connection', (conn) => {
      conn.on('open', () => {
        this.conns.set(conn.peer, conn);
        const count = this.conns.size + 1;
        this._broadcastAdmin({ type: 'room_update', count });
        if (this.onRoomUpdate) this.onRoomUpdate({ count });
      });

      conn.on('data', (msg) => {
        if (!msg || typeof msg !== 'object') return;
        msg.id = conn.peer;
        if (msg.type === 'hit' && msg.targetId === this.myId && this.onHitReceived) {
          this.onHitReceived(msg.damage || 15, msg.id);
        } else if (msg.type === 'ko' && msg.killerId === this.myId && this.onKoReceived) {
          this.onKoReceived(msg.id);
        } else if (msg.type === 'state') {
          this.remotePlayers.set(conn.peer, msg);
        }
        // Relay to all other peers
        for (const [pid, c] of this.conns.entries()) {
          if (pid !== conn.peer && c.open) c.send(msg);
        }
      });

      conn.on('close', () => {
        this.conns.delete(conn.peer);
        this.remotePlayers.delete(conn.peer);
        const count = this.conns.size + 1;
        this._broadcastAdmin({ type: 'leave', id: conn.peer });
        this._broadcastAdmin({ type: 'room_update', count });
        if (this.onRoomUpdate) this.onRoomUpdate({ count });
      });
    });

    this.peer.on('error', (err) => {
      if (this.onRoomError) this.onRoomError(err.message || 'Failed to create room');
    });
  }

  joinRoom(code) {
    const clean = String(code || '').toUpperCase().trim();
    if (!clean) {
      if (this.onRoomError) this.onRoomError('Enter a room code');
      return;
    }
    this.isAdmin = false;
    this.peer = new window.Peer();

    this.peer.on('open', (id) => {
      this.myId = id;
      const conn = this.peer.connect(`parambu-${clean}`, { reliable: false });
      this.hostConn = conn;

      conn.on('open', () => {
        this.connected = true;
        if (this.onRoomJoined) this.onRoomJoined({ code: clean, isAdmin: false, count: 2 });
      });

      conn.on('data', (msg) => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'room_update' && this.onRoomUpdate) {
          this.onRoomUpdate(msg);
        } else if (msg.type === 'room_started' && this.onRoomStarted) {
          this.onRoomStarted(msg);
        } else if (msg.type === 'hit' && msg.targetId === this.myId && this.onHitReceived) {
          this.onHitReceived(msg.damage || 15, msg.id);
        } else if (msg.type === 'ko' && msg.killerId === this.myId && this.onKoReceived) {
          this.onKoReceived(msg.id);
        } else if (msg.type === 'state' && msg.id && msg.id !== this.myId) {
          this.remotePlayers.set(msg.id, msg);
        } else if (msg.type === 'leave' && msg.id) {
          this.remotePlayers.delete(msg.id);
        }
      });

      conn.on('close', () => {
        this.connected = false;
        this.remotePlayers.clear();
      });
    });

    this.peer.on('error', () => {
      if (this.onRoomError) this.onRoomError('Room not found');
    });
  }

  startRoom(opts = {}) {
    if (!this.isAdmin) return;
    const msg = { type: 'room_started', ...opts };
    this._broadcastAdmin(msg);
    if (this.onRoomStarted) this.onRoomStarted(msg);
  }

  _broadcastAdmin(msg) {
    for (const c of this.conns.values()) {
      if (c.open) c.send(msg);
    }
  }

  _send(msg) {
    if (!this.connected) return;
    msg.id = this.myId;
    if (this.isAdmin) {
      this._broadcastAdmin(msg);
    } else if (this.hostConn && this.hostConn.open) {
      this.hostConn.send(msg);
    }
  }

  sendHit(targetId, damage) {
    this._send({ type: 'hit', targetId, damage });
  }

  sendKo(killerId) {
    this._send({ type: 'ko', killerId });
  }

  sendState(player, nowMs, name = 'Player') {
    if (!this.connected) return;
    if (nowMs - this._lastSend < 50) return;
    this._lastSend = nowMs;
    this._send({
      type: 'state',
      name,
      hp: player.hp,
      x: player.x,
      y: player.y,
      z: player.z,
      vx: player.vx,
      vz: player.vz,
      vy: player.vy,
      yaw: player.yaw,
      pitch: player.pitch,
      weapon: player.weapon,
      grounded: player.grounded,
      jetpacking: player.jetpacking,
      alive: player.alive,
    });
  }
}
