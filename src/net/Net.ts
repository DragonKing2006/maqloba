import type { ClientMsg, ServerMsg } from '../shared/protocol.ts';

// WebSocket link to the Maqlouba server. Keeps the session token in sessionStorage, so a dropped
// connection (or a page reload) rejoins the same seat inside the server's grace period.
export type NetStatus = 'offline' | 'connecting' | 'online' | 'reconnecting';

// Where the server lives: ?server=wss://... for testing, VITE_MULTIPLAYER_URL in a build,
// or the dev server's own host on port 8787 during `npm run dev`. Never a hard-coded production host.
export function serverUrl(): string | null {
  const q = new URLSearchParams(location.search).get('server');
  if (q && /^wss?:\/\//.test(q)) return q;
  const env = import.meta.env.VITE_MULTIPLAYER_URL as string | undefined;
  if (env) return env;
  if (import.meta.env.DEV) return `ws://${location.hostname || 'localhost'}:8790`;
  return null;
}

export class Net {
  status: NetStatus = 'offline';
  id = '';
  rtt = 0;
  onMsg: (m: ServerMsg) => void = () => {};
  onStatus: (s: NetStatus, detail?: string) => void = () => {};
  private ws: WebSocket | null = null;
  private want = false;
  private tries = 0;
  private pingT = 0;
  private droppedAt = 0;
  private everOnline = false;   // a free Render server may be asleep before the first connection
  readonly url: string | null = serverUrl();

  connect() {
    if (!this.url) { this.set('offline', 'NO SERVER CONFIGURED FOR THIS BUILD'); return; }
    if (this.ws && this.ws.readyState <= WebSocket.OPEN) return;
    this.want = true;
    // Wake a sleeping free-tier server with a plain HTTP request (its health check) while the socket tries.
    if (!this.everOnline && !this.droppedAt) void fetch(this.url.replace(/^ws/, 'http').replace(/\/$/, '') + '/health', { mode: 'no-cors' }).catch(() => {});
    this.set(this.droppedAt ? 'reconnecting' : 'connecting', this.droppedAt && !this.everOnline ? 'WAKING UP THE SERVER… (UP TO A MINUTE)' : undefined);
    let ws: WebSocket;
    try { ws = new WebSocket(this.url); } catch { this.set('offline', 'BAD SERVER ADDRESS'); return; }
    this.ws = ws;
    ws.onopen = () => {
      this.tries = 0;
      ws.send(JSON.stringify({ t: 'hello', token: sessionStorage.getItem('mq_token') ?? undefined } satisfies ClientMsg));
    };
    ws.onmessage = (e) => {
      let m: ServerMsg;
      try { m = JSON.parse(String(e.data)); } catch { return; }
      if (m.t === 'welcome') {
        this.id = m.id; sessionStorage.setItem('mq_token', m.token);
        this.droppedAt = 0; this.everOnline = true; this.set('online');
        clearInterval(this.pingT);
        this.pingT = window.setInterval(() => this.send({ t: 'ping', ts: performance.now(), rtt: Math.round(this.rtt) }), 1000);
      }
      if (m.t === 'pong') { const r = performance.now() - m.ts; this.rtt = this.rtt ? this.rtt * 0.7 + r * 0.3 : r; return; }
      this.onMsg(m);
    };
    ws.onclose = () => {
      clearInterval(this.pingT);
      if (this.ws !== ws) return;
      this.ws = null;
      if (!this.want) { this.set('offline'); return; }
      if (!this.droppedAt) this.droppedAt = performance.now();
      // Mid-game drops: retry within the server's 20 s grace period. First connection: a sleeping
      // free server can take about a minute to wake, so keep trying for 90 s. Then give up honestly.
      const limit = this.everOnline ? 18000 : 90000;
      if (performance.now() - this.droppedAt > limit) {
        this.droppedAt = 0; this.tries = 0;
        this.set('offline', this.everOnline ? 'LOST CONNECTION TO THE SERVER' : 'SERVER NOT REACHABLE — OPEN PLAY ONLINE AGAIN TO RETRY');
        return;
      }
      this.set('reconnecting', this.everOnline ? undefined : 'WAKING UP THE SERVER… (UP TO A MINUTE)');
      setTimeout(() => this.want && this.connect(), Math.min(3000, 400 * 2 ** this.tries++));
    };
  }

  send(m: ClientMsg) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }

  close() {
    this.want = false; this.droppedAt = 0;
    clearInterval(this.pingT);
    this.ws?.close();
    this.ws = null;
    this.set('offline');
  }

  private set(s: NetStatus, detail?: string) { this.status = s; this.onStatus(s, detail); }
}
