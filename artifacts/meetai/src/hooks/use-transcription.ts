import { useState, useRef, useCallback } from 'react';

export interface Note {
  id: string;
  text: string;
  timestamp: Date;
}

export function useTranscription() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const recognitionRef = useRef<any>(null);
  const isRecordingRef = useRef(false);

  // Keep ref in sync
  const setRecording = (val: boolean) => {
    isRecordingRef.current = val;
    setIsRecording(val);
  };

  const createRecognition = useCallback(() => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return null;

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    recognition.onresult = (event: any) => {
      let finalTranscript = '';
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        }
      }
      if (finalTranscript.trim()) {
        setNotes((prev) => [
          ...prev,
          {
            id: Math.random().toString(36).substring(2, 9),
            text: finalTranscript.trim(),
            timestamp: new Date(),
          },
        ]);
      }
    };

    recognition.onerror = (event: any) => {
      // Don't stop on network errors — just restart
      if (event.error === 'no-speech' || event.error === 'network') return;
      if (event.error === 'not-allowed') {
        setRecording(false);
      }
    };

    // Auto-restart to keep continuous recording going
    recognition.onend = () => {
      if (isRecordingRef.current) {
        try {
          recognition.start();
        } catch {
          // already started
        }
      }
    };

    return recognition;
  }, []);

  const start = useCallback(() => {
    if (isRecordingRef.current) return;

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      alert('Speech recognition is not supported in this browser. Please use Chrome or Edge.');
      return;
    }

    recognitionRef.current = createRecognition();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.start();
        setRecording(true);
      } catch (e) {
        // already started
      }
    }
  }, [createRecognition]);

  const stop = useCallback(() => {
    setRecording(false);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
  }, []);

  const clear = useCallback(() => {
    setNotes([]);
  }, []);

  const transcript = notes.map((n) => n.text).join('\n');

  return { notes, transcript, isRecording, start, stop, clear };
}
