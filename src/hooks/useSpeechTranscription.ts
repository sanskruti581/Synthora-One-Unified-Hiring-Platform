import { useCallback, useEffect, useRef, useState } from "react";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  [index: number]: SpeechRecognitionAlternativeLike;
  isFinal?: boolean;
}

interface SpeechRecognitionEventLike {
  resultIndex?: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const anyWindow = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return anyWindow.SpeechRecognition || anyWindow.webkitSpeechRecognition || null;
}

/**
 * Shared Speech-to-Text + Text-to-Speech hook with strict index-based deduplication
 * so Web Speech API restarts or repeated final events never duplicate transcript phrases.
 */
export function useSpeechTranscription() {
  const [transcript, setTranscript] = useState("");
  const [interimText, setInterimText] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [isSpeakingAi, setIsSpeakingAi] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [speechApiSupported, setSpeechApiSupported] = useState(true);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const committedTextRef = useRef("");
  const sessionFinalByIndexRef = useRef<Map<number, string>>(new Map());
  const isListeningRef = useRef(false);
  const isExplicitlyStoppedRef = useRef(false);

  const buildCombinedTranscript = useCallback(() => {
    const sessionFinals = Array.from(sessionFinalByIndexRef.current.entries())
      .sort(([a], [b]) => a - b)
      .map(([, value]) => value)
      .filter(Boolean)
      .join(" ")
      .trim();

    return [committedTextRef.current, sessionFinals].filter(Boolean).join(" ").trim();
  }, []);

  const commitSessionFinals = useCallback(() => {
    const combined = buildCombinedTranscript();
    committedTextRef.current = combined;
    sessionFinalByIndexRef.current.clear();
    setTranscript(combined);
    setInterimText("");
  }, [buildCombinedTranscript]);

  useEffect(() => {
    const RecognitionClass = getSpeechRecognitionConstructor();
    if (!RecognitionClass) {
      setSpeechApiSupported(false);
      return;
    }

    try {
      const recognition = new RecognitionClass();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = "en-US";

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        const startIdx = Math.max(0, Number(event.resultIndex || 0));
        let currentInterim = "";

        for (let i = startIdx; i < event.results.length; i++) {
          const item = event.results[i];
          const text = item?.[0]?.transcript?.trim() || "";
          if (!text) continue;

          if (item.isFinal) {
            // Store strictly by result index so identical result events never append twice
            sessionFinalByIndexRef.current.set(i, text);
          } else {
            currentInterim += `${text} `;
          }
        }

        const combined = buildCombinedTranscript();
        setTranscript(combined);
        setInterimText(currentInterim.trim());
      };

      recognition.onerror = (event: { error: string }) => {
        if (event.error === "no-speech" || event.error === "aborted") {
          return;
        }
        if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          setMicError("Microphone access is denied. Please allow microphone permission in your browser settings.");
          isExplicitlyStoppedRef.current = true;
          isListeningRef.current = false;
          setIsListening(false);
          return;
        }
        if (event.error === "audio-capture") {
          setMicError("No working microphone was detected. You may connect a mic or type your answer below.");
          isExplicitlyStoppedRef.current = true;
          isListeningRef.current = false;
          setIsListening(false);
          return;
        }
        setMicError(`Speech recognition notice: ${event.error}`);
      };

      recognition.onend = () => {
        commitSessionFinals();
        if (isListeningRef.current && !isExplicitlyStoppedRef.current) {
          try {
            recognition.start();
          } catch {
            isListeningRef.current = false;
            setIsListening(false);
          }
        } else {
          isListeningRef.current = false;
          setIsListening(false);
        }
      };

      recognitionRef.current = recognition;
    } catch {
      setSpeechApiSupported(false);
    }

    return () => {
      isExplicitlyStoppedRef.current = true;
      isListeningRef.current = false;
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [buildCombinedTranscript, commitSessionFinals]);

  const stopListening = useCallback(() => {
    isExplicitlyStoppedRef.current = true;
    isListeningRef.current = false;
    setIsListening(false);
    commitSessionFinals();
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore
    }
  }, [commitSessionFinals]);

  const startListening = useCallback(() => {
    if (!recognitionRef.current) return;
    setMicError(null);
    sessionFinalByIndexRef.current.clear();
    isExplicitlyStoppedRef.current = false;
    isListeningRef.current = true;
    setIsListening(true);
    try {
      recognitionRef.current.start();
    } catch {
      isListeningRef.current = false;
      setIsListening(false);
    }
  }, []);

  const toggleListening = useCallback(() => {
    if (isListeningRef.current) {
      stopListening();
    } else {
      startListening();
    }
  }, [startListening, stopListening]);

  const resetTranscript = useCallback(() => {
    committedTextRef.current = "";
    sessionFinalByIndexRef.current.clear();
    setTranscript("");
    setInterimText("");
  }, []);

  const speakText = useCallback((text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window) || !text) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 0.95;
      utterance.pitch = 1.0;
      utterance.onstart = () => setIsSpeakingAi(true);
      utterance.onend = () => setIsSpeakingAi(false);
      utterance.onerror = () => setIsSpeakingAi(false);
      window.speechSynthesis.speak(utterance);
    } catch {
      setIsSpeakingAi(false);
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeakingAi(false);
  }, []);

  return {
    transcript,
    interimText,
    isListening,
    isSpeakingAi,
    micError,
    setMicError,
    speechApiSupported,
    toggleListening,
    stopListening,
    resetTranscript,
    speakText,
    stopSpeaking,
  };
}

