import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  createApiClient,
  createSocketClient,
} from '@womanapp/shared-client';
import type {
  ApiClient,
  ChatConversationResponse,
  ChatMessageResponse,
  SocketClient,
} from '@womanapp/shared-client';
import { MedicalDisclaimer, TransparencyNotice, useDisclosures } from './disclosures';

// ---- Styles (inline for zero-config drop-in) ----

const styles = {
  fab: {
    position: 'fixed' as const,
    bottom: 24,
    right: 24,
    width: 60,
    height: 60,
    borderRadius: '50%',
    border: 'none',
    background: '#6c5ce7',
    color: '#fff',
    fontSize: 28,
    cursor: 'pointer',
    boxShadow: '0 4px 16px rgba(108,92,231,0.4)',
    zIndex: 99990,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  panel: {
    position: 'fixed' as const,
    bottom: 100,
    right: 24,
    width: 380,
    maxHeight: 'calc(100vh - 140px)',
    background: '#fff',
    borderRadius: 16,
    boxShadow: '0 8px 32px rgba(0,0,0,0.15)',
    zIndex: 99991,
    display: 'flex',
    flexDirection: 'column' as const,
    overflow: 'hidden',
    fontFamily: 'system-ui, sans-serif',
  },
  header: {
    padding: '16px 20px',
    background: '#6c5ce7',
    color: '#fff',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitle: { fontSize: 16, fontWeight: 600, margin: 0 },
  closeBtn: {
    background: 'none',
    border: 'none',
    color: '#fff',
    fontSize: 20,
    cursor: 'pointer',
    padding: 4,
  },
  messagesContainer: {
    flex: 1,
    overflowY: 'auto' as const,
    padding: 16,
    display: 'flex',
    flexDirection: 'column' as const,
    gap: 8,
  },
  userBubble: {
    alignSelf: 'flex-end' as const,
    background: '#6c5ce7',
    color: '#fff',
    borderRadius: '16px 16px 4px 16px',
    padding: '10px 16px',
    maxWidth: '80%',
    fontSize: 14,
    lineHeight: 1.5,
  },
  assistantBubble: {
    alignSelf: 'flex-start' as const,
    background: '#f1f0f7',
    color: '#333',
    borderRadius: '16px 16px 16px 4px',
    padding: '10px 16px',
    maxWidth: '80%',
    fontSize: 14,
    lineHeight: 1.5,
  },
  bubbleMeta: { fontSize: 11, color: '#999', marginTop: 4 },
  inputRow: {
    display: 'flex' as const,
    gap: 8,
    padding: '12px 16px',
    borderTop: '1px solid #eee',
  },
  input: {
    flex: 1,
    border: '1px solid #ddd',
    borderRadius: 24,
    padding: '10px 16px',
    fontSize: 14,
    outline: 'none',
  },
  sendBtn: {
    borderRadius: '50%',
    width: 40,
    height: 40,
    border: 'none',
    background: '#6c5ce7',
    color: '#fff',
    fontSize: 18,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  flagBtn: {
    background: 'none',
    border: 'none',
    color: '#999',
    fontSize: 12,
    cursor: 'pointer',
    padding: '2px 4px',
    marginLeft: 8,
  },
};

// ---- Props ----

export interface ChatWidgetProps {
  /** Base URL of the backend API (e.g. `http://localhost:3000/api/v1`). */
  apiBaseUrl: string;
  /** WebSocket URL (e.g. `ws://localhost:3000/ws/chatbot`). */
  wsUrl: string;
  /** Function that returns the current Bearer access token. */
  getAccessToken: () => string | null;
}

// ---- Component ----

export function ChatWidget({ apiBaseUrl, wsUrl, getAccessToken }: ChatWidgetProps) {
  const [open, setOpen] = useState(false);
  const [conversations, setConversations] = useState<ChatConversationResponse[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const socketRef = useRef<SocketClient | null>(null);
  const apiRef = useRef<ApiClient | null>(null);

  const { state: disclosures, acceptMedicalDisclaimer, acceptTransparencyNotice, optOut } =
    useDisclosures();

  // Init API + WS clients
  useEffect(() => {
    apiRef.current = createApiClient({ baseUrl: apiBaseUrl, getAccessToken });
  }, [apiBaseUrl, getAccessToken]);

  const connectSocket = useCallback(() => {
    if (socketRef.current) socketRef.current.disconnect();
    const socket = createSocketClient({ url: wsUrl, getAccessToken });

    socket.on('chatbot:token', (payload) => {
      setConversations((prev) => {
        const updated = [...prev];
        const convIdx = updated.findIndex((c) => c.id === activeId);
        if (convIdx === -1) return prev;
        const conv = { ...updated[convIdx] };
        const msgs = [...conv.messages];
        const last = msgs[msgs.length - 1];
        if (last?.role === 'assistant' && last.content === '') {
          msgs[msgs.length - 1] = { ...last, content: last.content + payload.text };
        } else {
          // Empty assistant bubble for accumulating stream
          msgs.push({
            id: '',
            role: 'assistant',
            content: payload.text,
            flagged: false,
            createdAt: new Date().toISOString(),
          });
        }
        conv.messages = msgs;
        updated[convIdx] = conv;
        return updated;
      });
    });

    socket.on('chatbot:done', (payload) => {
      setStreaming(false);
      // Reload conversations to get persisted messages
      apiRef.current?.listConversations().then(setConversations).catch(() => {});
    });

    socket.on('error', (payload) => {
      setStreaming(false);
      console.error('Chat WS error:', payload);
    });

    socketRef.current = socket;
  }, [wsUrl, getAccessToken, activeId]);

  // Load conversations on mount
  useEffect(() => {
    apiRef.current?.listConversations().then(setConversations).catch(() => {});
  }, []);

  // Scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [conversations]);

  const activeConversation = conversations.find((c) => c.id === activeId) ?? null;

  const handleNewConversation = useCallback(async () => {
    if (!apiRef.current) return;
    try {
      const conv = await apiRef.current.createConversation();
      setConversations((prev) => [conv, ...prev]);
      setActiveId(conv.id);
      connectSocket();
    } catch (err) {
      console.error('Failed to create conversation', err);
    }
  }, [connectSocket]);

  const handleSelectConversation = useCallback(
    (id: string) => {
      setActiveId(id);
      connectSocket();
    },
    [connectSocket],
  );

  const handleDeleteConversation = useCallback(
    async (id: string) => {
      if (!apiRef.current) return;
      try {
        await apiRef.current.deleteConversation(id);
        setConversations((prev) => prev.filter((c) => c.id !== id));
        if (activeId === id) setActiveId(null);
      } catch (err) {
        console.error('Failed to delete conversation', err);
      }
    },
    [activeId],
  );

  const handleFlagMessage = useCallback(async (messageId: string) => {
    if (!apiRef.current) return;
    try {
      await apiRef.current.flagMessage(messageId);
    } catch (err) {
      console.error('Failed to flag message', err);
    }
  }, []);

  const handleSend = useCallback(() => {
    const text = input.trim();
    if (!text || !activeId || streaming) return;

    if (socketRef.current?.connected) {
      // Optimistic user message
      const userMsg: ChatMessageResponse = {
        id: '',
        role: 'user',
        content: text,
        flagged: false,
        createdAt: new Date().toISOString(),
      };
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeId ? { ...c, messages: [...c.messages, userMsg] } : c,
        ),
      );
      // Empty assistant bubble for stream
      const assistantMsg: ChatMessageResponse = {
        id: '',
        role: 'assistant',
        content: '',
        flagged: false,
        createdAt: new Date().toISOString(),
      };
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeId ? { ...c, messages: [...c.messages, assistantMsg] } : c,
        ),
      );
      setStreaming(true);
      socketRef.current.send({ conversationId: activeId, content: text });
      setInput('');
    } else {
      // Fallback to REST
      setStreaming(true);
      apiRef.current
        ?.sendMessage(activeId, { content: text })
        .then((conv) => {
          setConversations((prev) =>
            prev.map((c) => (c.id === activeId ? conv : c)),
          );
          setStreaming(false);
        })
        .catch(() => setStreaming(false));
      setInput('');
    }
  }, [input, activeId, streaming]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend],
  );

  // ---- Disclosures that must show before chat ----

  if (!disclosures.medicalDisclaimerAccepted) {
    return <MedicalDisclaimer onAccept={acceptMedicalDisclaimer} />;
  }

  if (!disclosures.transparencyNoticeAccepted) {
    return (
      <>
        <MedicalDisclaimer onAccept={acceptMedicalDisclaimer} />
        <TransparencyNotice onAccept={acceptTransparencyNotice} onOptOut={optOut} />
      </>
    );
  }

  // If opted out, show nothing
  if (optOut) return null;

  // ---- Render ----

  return (
    <>
      {/* FAB */}
      <button
        style={styles.fab}
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? 'Close chat' : 'Open chat'}
      >
        {open ? '\u2715' : '\uD83D\uDCAC'}
      </button>

      {/* Panel */}
      {open && (
        <div style={styles.panel}>
          {/* Header */}
          <div style={styles.header}>
            <h3 style={styles.headerTitle}>Woman Assistant</h3>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {!activeId && (
                <button
                  onClick={handleNewConversation}
                  style={{
                    ...styles.closeBtn,
                    fontSize: 13,
                    background: 'rgba(255,255,255,0.2)',
                    borderRadius: 12,
                    padding: '4px 12px',
                  }}
                >
                  + New Chat
                </button>
              )}
              <button style={styles.closeBtn} onClick={() => setOpen(false)}>
                \u2715
              </button>
            </div>
          </div>

          {/* Conversations list or messages */}
          {!activeId ? (
            <div style={{ padding: 16, overflowY: 'auto', flex: 1 }}>
              {conversations.length === 0 && (
                <p style={{ color: '#999', fontSize: 14, textAlign: 'center' }}>
                  No conversations yet. Start a new chat!
                </p>
              )}
              {conversations.map((conv) => (
                <div
                  key={conv.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px 12px',
                    borderRadius: 8,
                    cursor: 'pointer',
                    marginBottom: 4,
                  }}
                  onMouseEnter={(e) =>
                    ((e.currentTarget as HTMLElement).style.background = '#f5f5f5')
                  }
                  onMouseLeave={(e) =>
                    ((e.currentTarget as HTMLElement).style.background = 'transparent')
                  }
                >
                  <div
                    style={{ flex: 1 }}
                    onClick={() => handleSelectConversation(conv.id)}
                  >
                    <p style={{ margin: 0, fontSize: 14, fontWeight: 500 }}>
                      {conv.messages[0]?.content?.slice(0, 50) ?? 'New chat'}
                    </p>
                    <p style={{ margin: 0, fontSize: 11, color: '#999' }}>
                      {new Date(conv.updatedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteConversation(conv.id);
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#e74c3c',
                      cursor: 'pointer',
                      fontSize: 16,
                      padding: 4,
                    }}
                    title="Delete conversation"
                  >
                    \uD83D\uDDD1\uFE0F
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <>
              {/* Messages */}
              <div style={styles.messagesContainer}>
                <button
                  onClick={() => setActiveId(null)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#6c5ce7',
                    cursor: 'pointer',
                    fontSize: 13,
                    textAlign: 'left',
                    padding: 0,
                    marginBottom: 8,
                  }}
                >
                  &larr; Back to conversations
                </button>

                {activeConversation?.messages.map((msg, i) => (
                  <div key={msg.id || `msg-${i}`}>
                    <div
                      style={
                        msg.role === 'user' ? styles.userBubble : styles.assistantBubble
                      }
                    >
                      {msg.content || (msg.role === 'assistant' ? '\u2022' : '')}
                      <div style={styles.bubbleMeta}>
                        {new Date(msg.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        {msg.role === 'assistant' && msg.id && (
                          <button
                            style={styles.flagBtn}
                            onClick={() => handleFlagMessage(msg.id)}
                            title="Report this response"
                          >
                            Flag
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
                <div ref={messagesEndRef} />
              </div>

              {/* Input */}
              <div style={styles.inputRow}>
                <input
                  style={styles.input}
                  placeholder="Type a message..."
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  disabled={streaming}
                />
                <button
                  style={styles.sendBtn}
                  onClick={handleSend}
                  disabled={streaming || !input.trim()}
                >
                  {streaming ? '\u2026' : '\u2191'}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}
