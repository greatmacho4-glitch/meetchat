import { useState, useRef, useCallback, useEffect } from 'react';

export type VoiceAIState = 'idle' | 'listening' | 'processing' | 'speaking';

interface UseVoiceAIOptions {
  onSendToAI: (transcript: string) => Promise<string>;
  onAIReply: (text: string, msgId: string) => void;
  onStateChange?: (state: VoiceAIState) => void;
}

export function useVoiceAI({ onSendToAI, onAIReply, onStateChange }: UseVoiceAIOptions) {
  const [state, setState] = useState<VoiceAIState>('idle');
  const [activeTranscript, setActiveTranscript] = useState('');

  const stateRef = useRef<VoiceAIState>('idle');
  const wakeRecognitionRef = useRef<any>(null);
  const activeRecognitionRef = useRef<any>(null);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentTranscriptRef = useRef('');
  const isSpeakingRef = useRef(false);
  const spokenMsgIds = useRef<Set<string>>(new Set());

  const setVoiceState = useCallback((s: VoiceAIState) => {
    stateRef.current = s;
    setState(s);
    onStateChange?.(s);
  }, [onStateChange]);

  const clearSilenceTimer = () => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  };

  // ── Speak AI reply via TTS (deduped by msgId) ─────────────────────────────
  const speakReply = useCallback((text: string, msgId: string) => {
    if (spokenMsgIds.current.has(msgId)) return;
    spokenMsgIds.current.add(msgId);

    isSpeakingRef.current = true;
    setVoiceState('speaking');
    window.speechSynthesis.cancel();

    const utt = new SpeechSynthesisUtterance(text);
    utt.rate = 1.05;
    utt.pitch = 1.0;
    utt.volume = 1.0;

    // Try to pick a natural voice
    const trySpeak = () => {
      const voices = window.speechSynthesis.getVoices();
      const preferred = voices.find(
        (v) => v.lang.startsWith('en') &&
          (v.name.includes('Google') || v.name.includes('Samantha') ||
            v.name.includes('Daniel') || v.name.includes('Ava')),
      );
      if (preferred) utt.voice = preferred;

      utt.onend = () => {
        isSpeakingRef.current = false;
        setVoiceState('idle');
        // Clean up old msgIds to avoid memory leak
        if (spokenMsgIds.current.size > 50) spokenMsgIds.current.clear();
      };
      utt.onerror = () => {
        isSpeakingRef.current = false;
        setVoiceState('idle');
      };
      window.speechSynthesis.speak(utt);
    };

    // Voices may not be loaded yet
    if (window.speechSynthesis.getVoices().length > 0) {
      trySpeak();
    } else {
      window.speechSynthesis.addEventListener('voiceschanged', trySpeak, { once: true });
    }
  }, [setVoiceState]);

  // ── Stop AI speaking ──────────────────────────────────────────────────────
  const stopSpeaking = useCallback(() => {
    window.speechSynthesis.cancel();
    isSpeakingRef.current = false;
    setVoiceState('idle');
  }, [setVoiceState]);

  // ── Send transcript to AI ─────────────────────────────────────────────────
  const submitToAI = useCallback(async () => {
    const t = currentTranscriptRef.current.trim();
    if (!t || stateRef.current === 'processing') return;

    currentTranscriptRef.current = '';
    setActiveTranscript('');
    setVoiceState('processing');

    try {
      const reply = await onSendToAI(t);
      const msgId = `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      onAIReply(reply, msgId);
    } catch {
      setVoiceState('idle');
    }
  }, [onSendToAI, onAIReply, setVoiceState]);

  // ── Active listening (after wake word) ────────────────────────────────────
  const startActiveListening = useCallback(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;

    // Stop any existing active recognition
    if (activeRecognitionRef.current) {
      try { activeRecognitionRef.current.stop(); } catch { /* ignore */ }
      activeRecognitionRef.current = null;
    }

    currentTranscriptRef.current = '';
    setActiveTranscript('');
    setVoiceState('listening');

    const r = new SR();
    r.continuous = true;
    r.interimResults = true;
    r.lang = 'en-US';
    activeRecognitionRef.current = r;

    r.onresult = (e: any) => {
      // If AI is speaking, stop it (user interrupting)
      if (isSpeakingRef.current) {
        stopSpeaking();
      }

      clearSilenceTimer();

      let interim = '';
      let final = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) final += t + ' ';
        else interim += t;
      }
      currentTranscriptRef.current += final;
      setActiveTranscript(currentTranscriptRef.current + interim);

      // Silence timer: 10s after last speech → send to AI
      silenceTimerRef.current = setTimeout(() => {
        if (activeRecognitionRef.current) {
          try { activeRecognitionRef.current.stop(); } catch { /* ignore */ }
          activeRecognitionRef.current = null;
        }
        submitToAI();
      }, 10000);
    };

    r.onerror = (e: any) => {
      if (e.error === 'no-speech') {
        submitToAI();
      }
    };

    r.onend = () => {
      // If still in listening state, restart
      if (stateRef.current === 'listening' && activeRecognitionRef.current === r) {
        try { r.start(); } catch { /* ignore */ }
      }
    };

    r.start();

    // Auto-submit after 60s max (safeguard)
    setTimeout(() => {
      if (stateRef.current === 'listening') submitToAI();
    }, 60000);
  }, [stopSpeaking, submitToAI, setVoiceState]);

  // ── Wake word detection ────────────────────────────────────────────────────
  const startWakeWordDetection = useCallback(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;

    if (wakeRecognitionRef.current) {
      try { wakeRecognitionRef.current.stop(); } catch { /* ignore */ }
    }

    const r = new SR();
    r.continuous = true;
    r.interimResults = true;
    r.lang = 'en-US';
    wakeRecognitionRef.current = r;

    r.onresult = (e: any) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript.toLowerCase().trim();
        const isWake =
          t.includes('wake ai') ||
          t.includes('wake a.i') ||
          t.includes('hey meetai') ||
          t.includes('hey meet ai') ||
          t.includes('activate ai') ||
          t.includes('ok meetai');

        if (isWake && stateRef.current === 'idle') {
          startActiveListening();
          return;
        }
      }
    };

    r.onend = () => {
      // Keep wake detection running
      if (wakeRecognitionRef.current === r && stateRef.current !== 'processing') {
        try { r.start(); } catch { /* ignore */ }
      }
    };

    r.onerror = () => {
      setTimeout(() => {
        if (wakeRecognitionRef.current === r) {
          try { r.start(); } catch { /* ignore */ }
        }
      }, 2000);
    };

    try { r.start(); } catch { /* ignore */ }
  }, [startActiveListening]);

  // ── Manual voice input (hold-to-talk) ─────────────────────────────────────
  const startManualListening = useCallback(() => {
    if (stateRef.current !== 'idle' && stateRef.current !== 'speaking') return;
    stopSpeaking();
    startActiveListening();
  }, [startActiveListening, stopSpeaking]);

  const stopManualListening = useCallback(() => {
    if (stateRef.current !== 'listening') return;
    clearSilenceTimer();
    if (activeRecognitionRef.current) {
      try { activeRecognitionRef.current.stop(); } catch { /* ignore */ }
      activeRecognitionRef.current = null;
    }
    submitToAI();
  }, [submitToAI]);

  // ── Start/stop wake detection ──────────────────────────────────────────────
  useEffect(() => {
    startWakeWordDetection();
    return () => {
      clearSilenceTimer();
      try { wakeRecognitionRef.current?.stop(); } catch { /* ignore */ }
      try { activeRecognitionRef.current?.stop(); } catch { /* ignore */ }
      window.speechSynthesis.cancel();
    };
  }, [startWakeWordDetection]);

  return {
    voiceState: state,
    activeTranscript,
    speakReply,
    stopSpeaking,
    startManualListening,
    stopManualListening,
  };
}
