import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { io } from 'socket.io-client';
import { API_ORIGIN, getAccessToken } from '../lib/api';
import { cloudRealtimeEnabled, SupabaseRealtimeClient, type RealtimeClient } from '../lib/realtimeAdapter';
import { useAuth } from './AuthContext';

interface SocketContextValue {
  socket: RealtimeClient | null;
  connected: boolean;
}

const SocketContext = createContext<SocketContextValue>({ socket: null, connected: false });

/** One authenticated realtime connection shared by board, chat, notifications, and AI. */
export function SocketProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [socket, setSocket] = useState<RealtimeClient | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!user) {
      setSocket(null);
      setConnected(false);
      return;
    }

    if (cloudRealtimeEnabled) {
      const client = new SupabaseRealtimeClient({
        id: user.id,
        name: user.name,
        email: user.email,
      });
      setSocket(client);
      const timer = window.setInterval(() => setConnected(client.connected), 1000);
      return () => {
        window.clearInterval(timer);
        client.disconnect();
        setSocket(null);
        setConnected(false);
      };
    }

    const instance = io(API_ORIGIN || undefined, {
      auth: { token: getAccessToken() },
      withCredentials: true,
      transports: ['websocket', 'polling'],
    }) as unknown as RealtimeClient;
    // Keep auth fresh if the connection drops and reconnects after token refresh.
    (instance as any).io?.on('reconnect_attempt', () => {
      (instance as any).auth = { token: getAccessToken() };
    });
    (instance as any).on('connect', () => setConnected(true));
    (instance as any).on('disconnect', () => setConnected(false));
    setSocket(instance);

    return () => {
      instance.disconnect();
      setSocket(null);
      setConnected(false);
    };
  }, [user?.id]);

  return (
    <SocketContext.Provider value={{ socket, connected }}>
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket(): SocketContextValue {
  return useContext(SocketContext);
}
