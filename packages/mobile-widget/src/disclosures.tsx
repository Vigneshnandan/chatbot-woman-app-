import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { DisclosureState } from '@womanapp/shared-client';

const DISCLOSURE_KEY = 'womanapp:chatbot:disclosures';

async function loadDisclosures(): Promise<DisclosureState> {
  try {
    const raw = await AsyncStorage.getItem(DISCLOSURE_KEY);
    if (raw) return JSON.parse(raw) as DisclosureState;
  } catch { /* ignore */ }
  return {
    medicalDisclaimerAccepted: false,
    transparencyNoticeAccepted: false,
  };
}

async function saveDisclosures(state: DisclosureState): Promise<void> {
  try {
    await AsyncStorage.setItem(DISCLOSURE_KEY, JSON.stringify(state));
  } catch { /* ignore */ }
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
    padding: 24,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 24,
    width: '100%',
    maxWidth: 400,
    alignItems: 'center',
  },
  title: { fontSize: 20, fontWeight: '700', marginBottom: 16, textAlign: 'center' },
  body: { fontSize: 14, lineHeight: 22, color: '#333', textAlign: 'center', marginBottom: 8 },
  dangerTitle: { color: '#c0392b' },
  neutralTitle: { color: '#2c3e50' },
  button: {
    marginTop: 16,
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 8,
  },
  dangerButton: { backgroundColor: '#c0392b' },
  neutralButton: { backgroundColor: '#2c3e50' },
  outlineButton: {
    borderWidth: 1,
    borderColor: '#ccc',
    backgroundColor: '#fff',
  },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  outlineButtonText: { color: '#333', fontSize: 14 },
  row: { flexDirection: 'row', gap: 12, marginTop: 16 },
});

// ---- Medical Disclaimer ----

interface MedicalDisclaimerProps {
  visible: boolean;
  onAccept: () => void;
}

export function MedicalDisclaimerModal({ visible, onAccept }: MedicalDisclaimerProps) {
  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={[styles.title, styles.dangerTitle]}>Medical Disclaimer</Text>
          <Text style={styles.body}>
            The information provided by this assistant is for general informational
            purposes only and is not a substitute for professional medical advice,
            diagnosis, or treatment.
          </Text>
          <Text style={styles.body}>
            <Text style={{ fontWeight: '700' }}>If you are in crisis,</Text> please
            contact your local emergency services or a crisis helpline immediately
            (e.g., 988 in the US, 111 in the UK).
          </Text>
          <TouchableOpacity
            style={[styles.button, styles.dangerButton]}
            onPress={onAccept}
          >
            <Text style={styles.buttonText}>I Understand</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

// ---- Transparency Notice ----

interface TransparencyNoticeProps {
  visible: boolean;
  onAccept: () => void;
  onOptOut: () => void;
}

export function TransparencyNoticeModal({
  visible,
  onAccept,
  onOptOut,
}: TransparencyNoticeProps) {
  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={[styles.title, styles.neutralTitle]}>AI Transparency</Text>
          <Text style={styles.body}>
            This assistant is powered by{' '}
            <Text style={{ fontWeight: '700' }}>Groq (Llama 3.3)</Text> with a{' '}
            <Text style={{ fontWeight: '700' }}>Google Gemini 2.0 Flash</Text>{' '}
            fallback. Your messages are sent to these third-party AI providers to
            generate responses.
          </Text>
          <Text style={styles.body}>
            You can opt out at any time from Settings. If you opt out, the chat
            widget will be disabled and no data will be sent to AI providers.
          </Text>
          <View style={styles.row}>
            <TouchableOpacity
              style={[styles.button, styles.outlineButton]}
              onPress={onOptOut}
            >
              <Text style={styles.outlineButtonText}>Opt Out</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.button, styles.neutralButton]}
              onPress={onAccept}
            >
              <Text style={styles.buttonText}>I Agree</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

// ---- Hook ----

export function useDisclosures() {
  const [state, setState] = useState<DisclosureState>({
    medicalDisclaimerAccepted: false,
    transparencyNoticeAccepted: false,
  });
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    loadDisclosures().then((s) => {
      setState(s);
      setLoaded(true);
    });
  }, []);

  const acceptMedicalDisclaimer = useCallback(() => {
    const next = { ...state, medicalDisclaimerAccepted: true };
    setState(next);
    saveDisclosures(next);
  }, [state]);

  const acceptTransparencyNotice = useCallback(() => {
    const next = { ...state, transparencyNoticeAccepted: true };
    setState(next);
    saveDisclosures(next);
  }, [state]);

  const optOut = useCallback(() => {
    const next = { ...state, transparencyNoticeAccepted: false };
    setState(next);
    saveDisclosures(next);
  }, [state]);

  return { state, loaded, acceptMedicalDisclaimer, acceptTransparencyNotice, optOut };
}
