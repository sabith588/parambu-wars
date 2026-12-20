// Tiny WebSocket wrapper. One handler per message type (set again to replace it).

export class Net {
  constructor() { this.ws = null; this.h = {}; this.id = null; }
  on(type, fn) { this.h[type] = fn; return this; }
  off(type) { delete this.h[type]; return this; }
  get connected() { return !!this.ws && this.ws.readyState === 1; }

  connect(url) {
    return new Promise((resolve, reject) => {
      if (this.connected) { resolve(); return; }
      let ws;
      try { ws = new WebSocket(url); } catch (e) { reject(e); return; }
      const timer = setTimeout(() => { reject(new Error('timeout')); try { ws.close(); } catch (e) { /* ignore */ } }, 6000);
      ws.onopen = () => { clearTimeout(timer); this.ws = ws; resolve(); };
      ws.onerror = () => { clearTimeout(timer); reject(new Error('connect failed')); };
      ws.onmessage = ev => {
        let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        const f = this.h[m.t]; if (f) f(m);
      };
      ws.onclose = () => { const was = this.ws; this.ws = null; if (was && this.h.close) this.h.close(); };
    });
  }

  send(o) { if (this.connected) this.ws.send(JSON.stringify(o)); }
  relay(d, to) { this.send(to ? { t: 'm', to, d } : { t: 'm', d }); }
  close() { if (this.ws) { try { this.ws.close(); } catch (e) { /* ignore */ } } this.ws = null; }
}
