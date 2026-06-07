import { useEffect, useRef, useCallback } from 'react';
import { useAppStore } from '../store/useAppStore.js';

interface WebSocketHandlers {
  onMessage?: (data: ArrayBuffer | string) => void;
  onBinaryMessage?: (data: Uint8Array) => void;
  onTextMessage?: (data: any) => void;
  onOpen?: () => void;
  onClose?: () => void;
  onError?: (error: Event) => void;
}

export function useWebSocket(handlers: WebSocketHandlers = {}) {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const reconnectAttempts = useRef(0);
  const maxReconnectAttempts = 5;

  const {
    serverUrl,
    autoReconnect,
    setConnection,
  } = useAppStore();

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN || 
        wsRef.current?.readyState === WebSocket.CONNECTING) {
      return;
    }

    setConnection({ state: 'connecting' });

    try {
      const ws = new WebSocket(serverUrl);
      ws.binaryType = 'arraybuffer';
      wsRef.current = ws;

      ws.onopen = () => {
        console.log('WebSocket connected');
        reconnectAttempts.current = 0;
        setConnection({ state: 'connected' });
        handlers.onOpen?.();
      };

      ws.onmessage = (event) => {
        if (event.data instanceof ArrayBuffer) {
          const uint8 = new Uint8Array(event.data);
          handlers.onBinaryMessage?.(uint8);
          handlers.onMessage?.(event.data);
        } else if (typeof event.data === 'string') {
          try {
            const parsed = JSON.parse(event.data);
            handlers.onTextMessage?.(parsed);
            handlers.onMessage?.(event.data);
          } catch (e) {
            console.warn('Failed to parse JSON message:', e);
          }
        }
      };

      ws.onclose = (event) => {
        console.log('WebSocket closed:', event.code, event.reason);
        setConnection({ state: 'disconnected' });
        handlers.onClose?.();

        if (autoReconnect && reconnectAttempts.current < maxReconnectAttempts) {
          const delay = Math.min(1000 * Math.pow(2, reconnectAttempts.current), 10000);
          console.log(`Reconnecting in ${delay}ms (attempt ${reconnectAttempts.current + 1})`);
          setConnection({ state: 'reconnecting' });
          
          reconnectTimeoutRef.current = setTimeout(() => {
            reconnectAttempts.current++;
            connect();
          }, delay);
        }
      };

      ws.onerror = (error) => {
        console.error('WebSocket error:', error);
        setConnection({ state: 'error', error: 'Connection error' });
        handlers.onError?.(error);
      };
    } catch (error) {
      console.error('Failed to create WebSocket:', error);
      setConnection({ state: 'error', error: 'Failed to connect' });
    }
  }, [serverUrl, autoReconnect, setConnection, handlers]);

  const disconnect = useCallback(() => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    
    reconnectAttempts.current = 0;
    setConnection({ state: 'disconnected' });
  }, [setConnection]);

  const send = useCallback((data: string | ArrayBuffer | Uint8Array) => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) {
      console.warn('WebSocket not ready, cannot send');
      return false;
    }

    try {
      if (typeof data === 'string') {
        wsRef.current.send(data);
      } else if (data instanceof Uint8Array) {
        wsRef.current.send(data.buffer);
      } else {
        wsRef.current.send(data);
      }
      return true;
    } catch (error) {
      console.error('Failed to send:', error);
      return false;
    }
  }, []);

  const sendJson = useCallback((data: any) => {
    return send(JSON.stringify(data));
  }, [send]);

  const isConnected = useCallback(() => {
    return wsRef.current?.readyState === WebSocket.OPEN;
  }, []);

  useEffect(() => {
    return () => {
      disconnect();
    };
  }, [disconnect]);

  return {
    connect,
    disconnect,
    send,
    sendJson,
    isConnected,
    readyState: wsRef.current?.readyState ?? WebSocket.CLOSED,
  };
}
