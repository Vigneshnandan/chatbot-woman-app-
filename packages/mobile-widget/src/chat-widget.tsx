import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Modal,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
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
import {
  MedicalDisclaimerModal,
  TransparencyNoticeModal,
  useDisclosures,
} from './disclosures';

// ---- Styles ----

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#6c5ce7',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 8,
    shadowColor: '#6c5ce7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
    zIndex: 9999,
  },
  fabText: { color: '#fff', fontSize: 28 },
  panel: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    top: 0,
    backgroundColor: '#fff',
    zIndex: 9998,
  },
  header: {
    padding: 16,
    backgroundColor: '#6c5ce7',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '600' },
  headerRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  headerBtn: { color: '#fff', fontSize: 14, paddingHorizontal: 8 },
  backBtn: { color: '#6c5ce7', fontSize: 14, padding: 4, marginBottom: 8 },
  closeBtn: { color: '#fff', fontSize: 20, padding: 4 },
  conversationItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  convText: { fontSize: 14, fontWeight: '500', flex: 1 },
  convDate: { fontSize: 11, color: '#999', marginTop: 2 },
  deleteBtn: { color: '#e74c3c', fontSize: 18, padding: 4 },
  messageList: { flex: 1, padding: 16 },
  userBubble: {
    alignSelf: 'flex-end',
    backgroundColor: '#6c5ce7',
    borderRadius: 16,
    borderBottomRightRadius: 4,
    padding: 10,
    maxWidth: '80%',
    marginBottom: 8,
  },
  assistantBubble: {
    alignSelf: 'flex-start',
    backgroundColor: '#f1f0f7',
    borderRadius: 16,
    borderBottomLeftRadius: 4,
    padding: 10,
    maxWidth: '80%',
    marginBottom: 8,
  },
  bubbleText: { fontSize: 14, lineHeight: 20 },
  userText: { color: '#fff' },
  assistantText: { color: '#333' },
  meta: { fontSize: 11, color: '#999', marginTop: 4 },
  flagBtn: { fontSize: 11, color: '#999', marginLeft: 8 },
  inputRow: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: '#eee',
    alignItems: 'center',
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 14,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#6c5ce7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: { color: '#999', fontSize: 14, textAlign: 'center', marginTop: 40 },
});

// ---- Props ----

export interface ChatWidgetProps {
  apiBaseUrl: string;
  wsUrl: string;
  getAccessToken: () => string | null;
}

// ---- Component ----

export function ChatWidget({ apiBaseUrl, wsUrl, getAccessToken }: ChatWidgetProps) {
  const [open, setOpen] = useState(false);
  const [conversations, setConversations] = useState<ChatConversationResponse[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const socketRef = useRef<SocketClient | null>(null);
  const apiRef = useRef<ApiClient | null>(null);

  const {
    state: disclosures,
    loaded,
    acceptMedicalDisclaimer,
    acceptTransparencyNotice,
    optOut,
  } = useDisclosures();

  // Init API client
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

    socket.on('chatbot:done', () => {
      setStreaming(false);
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
      Alert.alert('Thank you', 'This response has been flagged for review.');
    } catch (err) {
      console.error('Failed to flag message', err);
    }
  }, []);

  const handleSend = useCallback(() => {
    const text = input.trim();
    if (!text || !activeId || streaming) return;

    if (socketRef.current?.connected) {
      const userMsg: ChatMessageResponse = {
        id: '',
        role: 'user',
        content: text,
        flagged: false,
        createdAt: new Date().toISOString(),
      };
      const assistantMsg: ChatMessageResponse = {
        id: '',
        role: 'assistant',
        content: '',
        flagged: false,
        createdAt: new Date().toISOString(),
      };
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeId
            ? { ...c, messages: [...c.messages, userMsg, assistantMsg] }
            : c,
        ),
      );
      setStreaming(true);
      socketRef.current.send({ conversationId: activeId, content: text });
      setInput('');
    } else {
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

  const activeConversation = conversations.find((c) => c.id === activeId) ?? null;

  // ---- Disclosure flow ----

  if (!loaded) return null;

  const showMedical = !disclosures.medicalDisclaimerAccepted;
  const showTransparency = !showMedical && !disclosures.transparencyNoticeAccepted;
  const optedOut = !showMedical && !showTransparency && !disclosures.transparencyNoticeAccepted;

  if (optedOut && !open) return null;

  // ---- Render ----

  return (
    <View style={{ flex: 1 }}>
      {/* Disclosures */}
      <MedicalDisclaimerModal
        visible={showMedical}
        onAccept={acceptMedicalDisclaimer}
      />
      <TransparencyNoticeModal
        visible={showTransparency}
        onAccept={acceptTransparencyNotice}
        onOptOut={optOut}
      />

      {/* FAB */}
      {!open && (
        <TouchableOpacity
          style={styles.fab}
          onPress={() => setOpen(true)}
          activeOpacity={0.8}
        >
          <Text style={styles.fabText}>{'\uD83D\uDCAC'}</Text>
        </TouchableOpacity>
      )}

      {/* Panel */}
      {open && (
        <KeyboardAvoidingView
          style={styles.panel}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Woman Assistant</Text>
            <View style={styles.headerRow}>
              {!activeId && (
                <TouchableOpacity onPress={handleNewConversation}>
                  <Text style={styles.headerBtn}>+ New Chat</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity onPress={() => { setOpen(false); setActiveId(null); }}>
                <Text style={styles.closeBtn}>{'\u2715'}</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Content */}
          {!activeId ? (
            // Conversation list
            <FlatList
              data={conversations}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.messageList}
              ListEmptyComponent={
                <Text style={styles.emptyText}>
                  No conversations yet. Start a new chat!
                </Text>
              }
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.conversationItem}
                  onPress={() => handleSelectConversation(item.id)}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.convText} numberOfLines={1}>
                      {item.messages[0]?.content?.slice(0, 50) ?? 'New chat'}
                    </Text>
                    <Text style={styles.convDate}>
                      {new Date(item.updatedAt).toLocaleDateString()}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => handleDeleteConversation(item.id)}
                  >
                    <Text style={styles.deleteBtn}>{'\uD83D\uDDD1\uFE0F'}</Text>
                  </TouchableOpacity>
                </TouchableOpacity>
              )}
            />
          ) : (
            // Messages view
            <>
              <FlatList
                data={activeConversation?.messages ?? []}
                keyExtractor={(item, i) => item.id || `msg-${i}`}
                contentContainerStyle={styles.messageList}
                renderItem={({ item: msg }) => (
                  <View>
                    <View
                      style={
                        msg.role === 'user' ? styles.userBubble : styles.assistantBubble
                      }
                    >
                      <Text
                        style={[
                          styles.bubbleText,
                          msg.role === 'user' ? styles.userText : styles.assistantText,
                        ]}
                      >
                        {msg.content || (msg.role === 'assistant' ? '\u2022' : '')}
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <Text style={styles.meta}>
                          {new Date(msg.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </Text>
                        {msg.role === 'assistant' && msg.id && (
                          <TouchableOpacity onPress={() => handleFlagMessage(msg.id)}>
                            <Text style={styles.flagBtn}>Flag</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>
                  </View>
                )}
                ListHeaderComponent={
                  <TouchableOpacity onPress={() => setActiveId(null)}>
                    <Text style={styles.backBtn}>&larr; Back to conversations</Text>
                  </TouchableOpacity>
                }
              />
              <View style={styles.inputRow}>
                <TextInput
                  style={styles.input}
                  placeholder="Type a message..."
                  value={input}
                  onChangeText={setInput}
                  editable={!streaming}
                />
                <TouchableOpacity
                  style={styles.sendBtn}
                  onPress={handleSend}
                  disabled={streaming || !input.trim()}
                >
                  <Text style={{ color: '#fff', fontSize: 18 }}>
                    {streaming ? '\u2026' : '\u2191'}
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </KeyboardAvoidingView>
      )}
    </View>
  );
}
