import type { Transport } from "./client";

export interface WebSocketTransportOptions {
  /** e.g. wss://api.example.com/v1/workspaces/<id>/sync */
  url: string;
  /** Called on every connect, so an expired token is replaced before it is used. */
  getToken: () => Promise<string> | string;
  /** Defaults to the global WebSocket (browsers, React Native, Node 22+). */
  WebSocketImpl?: typeof WebSocket;
}

/**
 * Connects with the standard WebSocket API. The token rides in a subprotocol because browsers
 * can't set headers on sockets and a token in the URL would end up in request logs.
 */
export function webSocketTransport(opts: WebSocketTransportOptions): Transport {
  return (handlers) => {
    const Impl = opts.WebSocketImpl ?? WebSocket;
    let ws: WebSocket | null = null;
    let closed = false;
    const fail = (code: number, reason: string) => {
      if (closed) return;
      closed = true;
      handlers.onClose(code, reason);
    };
    Promise.resolve(opts.getToken()).then(
      (token) => {
        if (closed) return;
        ws = new Impl(opts.url, ["prism.v1", `prism.auth.${token}`]);
        ws.onopen = () => handlers.onOpen();
        ws.onmessage = (ev) => {
          if (typeof ev.data === "string") handlers.onMessage(ev.data);
        };
        ws.onclose = (ev) => fail(ev.code, ev.reason);
        ws.onerror = () => {
          // onclose follows with the code.
        };
      },
      () => fail(4401, "no token"),
    );
    return {
      send: (text) => {
        if (ws?.readyState === 1) ws.send(text);
      },
      close: (code = 1000, reason = "") => {
        closed = true;
        ws?.close(code, reason);
      },
    };
  };
}
