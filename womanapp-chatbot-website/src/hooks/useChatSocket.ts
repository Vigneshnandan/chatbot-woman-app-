import { useEffect, useRef, useState } from 'react'
import { io, type Socket } from 'socket.io-client'

const WS_URL = import.meta.env.VITE_WS_URL ?? 'http://localhost:3000'

export type ConnectionState = 'connected' | 'reconnecting' | 'offline'

export function useChatSocket(token: string | null) {
  const socketRef = useRef<Socket | null>(null)
  const [connectionState, setConnectionState] =
    useState<ConnectionState>('offline')

  useEffect(() => {
    if (!token) {
      socketRef.current?.close()
      socketRef.current = null
      setConnectionState('offline')
      return
    }

    const socket = io(`${WS_URL}/ws/chatbot`, {
      auth: { token },
      transports: ['websocket', 'polling'],
    })

    socket.on('connect', () => setConnectionState('connected'))
    socket.on('disconnect', () => setConnectionState('offline'))
    socket.on('reconnect_attempt', () => setConnectionState('reconnecting'))
    socket.on('connect_error', () => setConnectionState('offline'))

    socketRef.current = socket

    return () => {
      socket.close()
      socketRef.current = null
      setConnectionState('offline')
    }
  }, [token])

  return { socketRef, connectionState }
}
