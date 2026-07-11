import React, { useCallback, useEffect, useState } from 'react';
import type { DisclosureState } from '@womanapp/shared-client';

const DISCLOSURE_KEY = 'womanapp:chatbot:disclosures';

function loadDisclosures(): DisclosureState {
  try {
    const raw = localStorage.getItem(DISCLOSURE_KEY);
    if (raw) return JSON.parse(raw) as DisclosureState;
  } catch { /* ignore */ }
  return {
    medicalDisclaimerAccepted: false,
    transparencyNoticeAccepted: false,
  };
}

function saveDisclosures(state: DisclosureState): void {
  try {
    localStorage.setItem(DISCLOSURE_KEY, JSON.stringify(state));
  } catch { /* ignore */ }
}

// ---- Medical Disclaimer (FR-CB.4) ----

interface MedicalDisclaimerProps {
  onAccept: () => void;
}

export function MedicalDisclaimer({ onAccept }: MedicalDisclaimerProps) {
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(0,0,0,0.6)',
      }}
    >
      <div
        style={{
          background: '#fff',
          borderRadius: 12,
          padding: 32,
          maxWidth: 420,
          width: '90%',
          textAlign: 'center',
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        <h2 style={{ marginTop: 0, color: '#c0392b' }}>Medical Disclaimer</h2>
        <p style={{ lineHeight: 1.6, color: '#333', fontSize: 14 }}>
          The information provided by this assistant is for general informational
          purposes only and is not a substitute for professional medical advice,
          diagnosis, or treatment. Always seek the advice of your physician or
          other qualified health provider with any questions you may have
          regarding a medical condition.
        </p>
        <p style={{ lineHeight: 1.6, color: '#333', fontSize: 14 }}>
          <strong>If you are in crisis,</strong> please contact your local
          emergency services or a crisis helpline immediately (e.g., 988 in the
          US, 111 in the UK).
        </p>
        <button
          onClick={onAccept}
          style={{
            marginTop: 16,
            padding: '12px 32px',
            border: 'none',
            borderRadius: 8,
            background: '#c0392b',
            color: '#fff',
            fontSize: 16,
            cursor: 'pointer',
          }}
        >
          I Understand
        </button>
      </div>
    </div>
  );
}

// ---- Transparency Notice (5.4) ----

interface TransparencyNoticeProps {
  onAccept: () => void;
  onOptOut: () => void;
}

export function TransparencyNotice({ onAccept, onOptOut }: TransparencyNoticeProps) {
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99998,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(0,0,0,0.6)',
      }}
    >
      <div
        style={{
          background: '#fff',
          borderRadius: 12,
          padding: 32,
          maxWidth: 420,
          width: '90%',
          textAlign: 'center',
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        <h2 style={{ marginTop: 0, color: '#2c3e50' }}>AI Transparency</h2>
        <p style={{ lineHeight: 1.6, color: '#333', fontSize: 14 }}>
          This assistant is powered by <strong>Groq (Llama 3.3)</strong> with a{' '}
          <strong>Google Gemini 2.0 Flash</strong> fallback. Your messages are
          sent to these third-party AI providers to generate responses.
        </p>
        <p style={{ lineHeight: 1.6, color: '#333', fontSize: 14 }}>
          You can opt out of the AI assistant at any time. If you opt out, the
          chat widget will be disabled and no data will be sent to AI providers.
        </p>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 16 }}>
          <button
            onClick={onOptOut}
            style={{
              padding: '12px 24px',
              border: '1px solid #ccc',
              borderRadius: 8,
              background: '#fff',
              color: '#333',
              fontSize: 14,
              cursor: 'pointer',
            }}
          >
            Opt Out
          </button>
          <button
            onClick={onAccept}
            style={{
              padding: '12px 24px',
              border: 'none',
              borderRadius: 8,
              background: '#2c3e50',
              color: '#fff',
              fontSize: 14,
              cursor: 'pointer',
            }}
          >
            I Agree
          </button>
        </div>
      </div>
    </div>
  );
}

// ---- Hook to manage disclosure flow ----

export function useDisclosures() {
  const [state, setState] = useState<DisclosureState>(loadDisclosures);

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

  return {
    state,
    acceptMedicalDisclaimer,
    acceptTransparencyNotice,
    optOut,
  };
}
