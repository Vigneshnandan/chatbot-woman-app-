import type { WsDonePayload, WsErrorPayload, WsTokenPayload } from './types';

export type WsEventMap = {
  'chatbot:token': (payload: WsTokenPayload) => void;
  'chatbot:done': (payload: WsDonePayload) => void;
  error: (payload: WsErrorPayload) => void;
};

export interface SocketClientConfig {
  /** Full WS URL, e.g. `ws://localhost:3000/ws/chatbot`. */
  url: string;
  getAccessToken: () => string | null;
}

export function createSocketClient(config: SocketClientConfig) {
  let ws: WebSocket | null = null;
  const listeners = new Map<string, Set<(...args: unknown[]) => void>>();

  function connect(): void {
    const token = config.getAccessToken();
    ws = new WebSocket(`${config.url}?token=${token ?? ''}`);

    ws.onmessage = (event: MessageEvent) => {
      try {
        const msg = JSON.parse(event.data as string) as {
          event: string;
          data: unknown;
        };
        const eventListeners = listeners.get(msg.event);
        if (eventListeners) {
          for (const fn of eventListeners) {
            fn(msg.data);
          }
        }
      } catch {
        // ignore malformed messages
      }
    };

    ws.onclose = () => {
      ws = null;
    };
  }

  return {
    on<E extends keyof WsEventMap>(
      event: E,
      handler: WsEventMap[E],
    ): void {
      if (!listeners.has(event)) {
        listeners.set(event, new Set());
      }
      (listeners.get(event) as Set<(...args: unknown[]) => void>).add(
        handler as (...args: unknown[]) => void,
      );
    },

    off<E extends keyof WsEventMap>(
      event: E,
      handler: WsEventMap[E],
    ): void {
      listeners.get(event)?.delete(handler as (...args: unknown[]) => void);
    },

    send(payload: { conversationId: string; content: string }): void {
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        connect();
        // Retry after connection opens
        const onOpen = () => {
          ws?.send(JSON.stringify(payload));
          ws?.removeEventListener('open', onOpen);
        };
        ws?.addEventListener('open', onOpen);
        return;
      }
      ws.send(JSON.stringify(payload));
    },

    disconnect(): void {
      ws?.close();
      ws = null;
      listeners.clear();
    },

    get connected(): boolean {
      return ws !== null && ws.readyState === WebSocket.OPEN;
    },
  };
}

export type SocketClient = ReturnType<typeof createSocketClient>;
