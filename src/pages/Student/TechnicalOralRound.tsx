import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Camera,
  CheckCircle2,
  Clock,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  RotateCcw,
  ShieldCheck,
  Volume2,
} from "lucide-react";
import ThemeToggle from "../../components/ThemeToggle";
import { useFaceDetection } from "../../hooks/useFaceDetection";
import { useTabFocusMonitor } from "../../hooks/useTabFocusMonitor";
import { useRoundProctoring } from "../../hooks/useRoundProctoring";
import { useProctoringConsent } from "../../hooks/useProctoringConsent";
import { useSpeechTranscription } from "../../hooks/useSpeechTranscription";
import ProctoringConsentDialog from "../../components/ProctoringConsentDialog";
import {
  startOralInterview,
  submitOralAnswer,
  type OralInterviewSession,
  type OralQuestionTurn,
} from "../../services/oralInterviewService";
import logo from "../../../images/logo.png";

const QUESTION_TIME_LIMIT = 90;
const DEMO_DRIVE_ID = "demo";

const DEMO_QUESTIONS: OralQuestionTurn[] = [
  { questionNumber: 1, category: "Fundamental", question: "Can you explain the difference between synchronous and asynchronous execution in JavaScript?" },
  { questionNumber: 2, category: "Conceptual", question: "How does React state management work, and when would you move state into a shared store?" },
  { questionNumber: 3, category: "Practical", question: "Walk me through how you would design and secure a REST API endpoint for user login." },
  { questionNumber: 4, category: "Scenario", question: "An API is slow during peak traffic. What steps would you take to diagnose and improve it?" },
  { questionNumber: 5, category: "Adaptive Follow-up", question: "Based on your previous answers, how would you use caching and indexing to improve scalability?" },
  { questionNumber: 6, category: "Fundamental", question: "What is the difference between a stack and a queue, and when would you use each?" },
  { questionNumber: 7, category: "Conceptual", question: "Explain how an index can improve a database query and describe one tradeoff." },
  { questionNumber: 8, category: "Practical", question: "How would you validate user input before storing it in an application?" },
  { questionNumber: 9, category: "Scenario", question: "A service starts returning intermittent errors under load. How would you investigate the cause?" },
  { questionNumber: 10, category: "Adaptive Follow-up", question: "Describe a technical decision you made in a project and what you would improve now." },
];

function buildDemoSession(): OralInterviewSession {
  return {
    sessionId: "demo-technical-oral",
    jobRole: "MERN Stack Developer",
    status: "In Progress",
    currentQuestionIndex: 0,
    maxQuestions: DEMO_QUESTIONS.length,
    currentQuestion: DEMO_QUESTIONS[0],
    answeredCount: 0,
    questions: [DEMO_QUESTIONS[0]],
  };
}

export default function TechnicalOralRound() {
  const { driveId = "" } = useParams();
  const isDemoMode = driveId === DEMO_DRIVE_ID;
  const { hasConsent, acceptConsent, declineConsent } = useProctoringConsent(driveId || "technical-oral");

  // Interview state
  const [session, setSession] = useState<OralInterviewSession | null>(null);
  const [currentQuestion, setCurrentQuestion] = useState<OralQuestionTurn | null>(null);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [maxQuestions, setMaxQuestions] = useState(10);
  const [isInitializing, setIsInitializing] = useState(true);
  const [isSubmittingAnswer, setIsSubmittingAnswer] = useState(false);
  const [isFinished, setIsFinished] = useState(false);
  const [completionError, setCompletionError] = useState<string | null>(null);

  // Manual editable answer state (combined with live speech transcript)
  const [manualAnswer, setManualAnswer] = useState("");
  const [timeLeft, setTimeLeft] = useState(QUESTION_TIME_LIMIT);

  // Camera & Proctoring state
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState("");
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));
  const [hasEnteredFullscreen, setHasEnteredFullscreen] = useState(Boolean(document.fullscreenElement));
  const [isProctorArmed, setIsProctorArmed] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const isSubmittingRef = useRef(false);
  const currentQuestionIndexRef = useRef(0);
  currentQuestionIndexRef.current = currentQuestionIndex;

  const {
    transcript: spokenTranscript,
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
  } = useSpeechTranscription();

  // Initialize Oral Interview Session
  useEffect(() => {
    let isMounted = true;

    async function initSession() {
      setIsInitializing(true);
      try {
        if (isDemoMode) {
          const demoSession = buildDemoSession();
          if (!isMounted) return;
          setSession(demoSession);
          setMaxQuestions(demoSession.maxQuestions);
          setCurrentQuestion(demoSession.currentQuestion || null);
          setCurrentQuestionIndex(0);
          return;
        }

        const response = await startOralInterview();
        if (!isMounted) return;

        setSession(response.data);
        setMaxQuestions(response.data.maxQuestions || 10);

        if (response.data.status === "Completed" || response.data.isFinished) {
          setIsFinished(true);
          return;
        }

        const activeQ = response.data.currentQuestion || null;
        setCurrentQuestion(activeQ);
        setCurrentQuestionIndex(response.data.currentQuestionIndex || 0);

        if (activeQ?.question && document.fullscreenElement) {
          speakText(activeQ.question);
        }
      } catch (err: unknown) {
        const errMsg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
        setMicError(errMsg || "Failed to initialize Technical Oral Round. Please ensure you are logged in and qualified.");
      } finally {
        if (isMounted) setIsInitializing(false);
      }
    }

    void initSession();

    return () => {
      isMounted = false;
      stopSpeaking();
    };
  }, [isDemoMode, setMicError, speakText, stopSpeaking]);

  // Setup Camera for Proctoring
  useEffect(() => {
    if (!hasConsent) return;
    let stream: MediaStream | null = null;
    let cancelled = false;
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera access requires a supported browser and a secure connection (HTTPS or localhost).");
      return;
    }
    navigator.mediaDevices
      ?.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 } }, audio: false })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = s;
        setCameraError("");
        setCameraStream(s);
      })
      .catch((err) => {
        console.warn("Could not start video for proctoring:", err);
        const name = (err as { name?: string })?.name;
        setCameraError(name === "NotAllowedError" || name === "PermissionDeniedError"
          ? "Camera permission is blocked. Allow camera access in your browser’s site settings, then retry."
          : name === "NotFoundError"
            ? "No camera was found. Connect a camera and retry."
            : "Camera could not start. Check that it is not in use by another app, then retry.");
      });

    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [hasConsent]);

  const retryCamera = async () => {
    setCameraError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      setCameraStream(stream);
    } catch {
      setCameraError("Camera permission is still unavailable. Check browser permissions and close other apps using the camera.");
    }
  };

  useEffect(() => {
    if (videoRef.current && cameraStream && videoRef.current.srcObject !== cameraStream) {
      videoRef.current.srcObject = cameraStream;
      videoRef.current.play().catch(() => undefined);
    }
  }, [cameraStream]);

  useEffect(() => () => {
    cameraStream?.getTracks().forEach((track) => track.stop());
  }, [cameraStream]);

  useEffect(() => {
    const handleFullscreenState = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (active) setHasEnteredFullscreen(true);
    };
    document.addEventListener("fullscreenchange", handleFullscreenState);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenState);
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => setIsProctorArmed(true), 2500);
    return () => window.clearTimeout(timeout);
  }, []);

  // Integrity events are recorded for recruiter review only.
  const {
    violationCount,
    isConnected: isProctoringConnected,
    warningMessage: proctorWarning,
    recordViolation,
  } = useRoundProctoring({
    round: "Technical Oral",
    isActive: !isInitializing && !isFinished && hasEnteredFullscreen && isProctorArmed,
    isDemoMode,
    stream: cameraStream,
  });

  const { warning: faceWarning, isDetectionReady } = useFaceDetection({
    stream: cameraStream,
    isEnabled: !isFinished && isFullscreen && isProctorArmed,
    onFlag: (eventType, metadata) => {
      void recordViolation(eventType, `${eventType.replace(/_/g, " ").toLowerCase()} detected during Technical Oral.`, metadata);
    },
  });
  const combinedProctorWarning = [proctorWarning, faceWarning].filter(Boolean).join(" ") || null;

  useTabFocusMonitor({
    isActive: !isInitializing && !isFinished && hasEnteredFullscreen && isProctorArmed,
    onViolation: (reason, details) => {
      void recordViolation(details?.eventType ?? "tab-switch", reason, {
        source: "oral-tab-focus",
        ...details?.metadata,
      });
    },
  });

  useEffect(() => {
    const handleFullscreenExit = () => {
      if (!document.fullscreenElement && hasEnteredFullscreen && isProctorArmed && !isFinished) {
        void recordViolation("fullscreen", "Fullscreen mode was exited during the Technical Oral Round.");
      }
    };
    document.addEventListener("fullscreenchange", handleFullscreenExit);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenExit);
  }, [hasEnteredFullscreen, isFinished, isProctorArmed, recordViolation]);

  // Submit Answer
  const handleAnswerSubmit = useCallback(async () => {
    if (isSubmittingRef.current || !session?.sessionId) return;
    isSubmittingRef.current = true;
    setIsSubmittingAnswer(true);

    stopListening();
    stopSpeaking();

    const voiceText = `${spokenTranscript} ${interimText}`.trim();
    const typedText = manualAnswer.trim();
    const fullSpokenAnswer =
      typedText && voiceText && !typedText.includes(voiceText)
        ? `${voiceText}\n${typedText}`
        : typedText || voiceText;

    try {
      if (isDemoMode) {
        if (currentQuestionIndexRef.current >= DEMO_QUESTIONS.length - 1) {
          const completedQuestions = [
            ...(session.questions || []),
            {
              ...DEMO_QUESTIONS[currentQuestionIndexRef.current],
              spokenAnswer: fullSpokenAnswer,
              answeredAt: new Date().toISOString(),
            },
          ];

          setSession((current) =>
            current
              ? {
                  ...current,
                  status: "Completed",
                  questions: completedQuestions,
                  answeredCount: DEMO_QUESTIONS.length,
                  isFinished: true,
                }
              : current
          );
          setIsFinished(true);
          return;
        }

        const nextIndex = currentQuestionIndexRef.current + 1;
        const nextQuestion = DEMO_QUESTIONS[nextIndex];
        setSession((current) =>
          current
            ? {
                ...current,
                currentQuestionIndex: nextIndex,
                currentQuestion: nextQuestion,
                answeredCount: nextIndex,
                questions: [
                  ...(current.questions || []),
                  {
                    ...DEMO_QUESTIONS[currentQuestionIndexRef.current],
                    spokenAnswer: fullSpokenAnswer,
                    answeredAt: new Date().toISOString(),
                  },
                  nextQuestion,
                ],
              }
            : current
        );
        setCurrentQuestion(nextQuestion);
        setCurrentQuestionIndex(nextIndex);
        resetTranscript();
        setManualAnswer("");
        setTimeLeft(QUESTION_TIME_LIMIT);
        speakText(nextQuestion.question);
        return;
      }

      const response = await submitOralAnswer(session.sessionId, fullSpokenAnswer);
      const data = response.data;

      if (data.isFinished) {
        if (data.interview) setSession(data.interview);
        setIsFinished(true);
      } else if (data.nextQuestion) {
        setCurrentQuestion(data.nextQuestion);
        setCurrentQuestionIndex(data.currentQuestionIndex || currentQuestionIndexRef.current + 1);
        resetTranscript();
        setManualAnswer("");
        setTimeLeft(QUESTION_TIME_LIMIT);
        speakText(data.nextQuestion.question);
      }
    } catch {
      setMicError("Failed to submit your response. Please try again.");
    } finally {
      setIsSubmittingAnswer(false);
      isSubmittingRef.current = false;
    }
  }, [
    interimText,
    isDemoMode,
    manualAnswer,
    resetTranscript,
    session,
    setMicError,
    speakText,
    spokenTranscript,
    stopListening,
    stopSpeaking,
  ]);

  // Question Timer
  useEffect(() => {
    if (isInitializing || isSubmittingAnswer || isFinished || !isFullscreen) return;

    timerRef.current = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          if (timerRef.current) clearInterval(timerRef.current);
          void handleAnswerSubmit();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [handleAnswerSubmit, isSubmittingAnswer, isFinished, isInitializing, isFullscreen, currentQuestionIndex]);

  const requestFullscreen = async () => {
    try {
      await document.documentElement.requestFullscreen();
      setIsFullscreen(true);
      if (currentQuestion?.question) speakText(currentQuestion.question);
    } catch {
      setMicError("Fullscreen permission is required for the interview. Please allow it and try again.");
    }
  };

  const timerColor = useMemo(() => {
    if (timeLeft > 40) return "text-emerald-500";
    if (timeLeft > 15) return "text-amber-500";
    return "text-rose-500";
  }, [timeLeft]);


  // Keep the completion screen limited to a submission confirmation.
  if (isFinished) {
    return (
      <main className="min-h-screen bg-slate-950 px-5 py-10 font-inter text-white flex items-center justify-center">
        <div className="w-full max-w-2xl rounded-3xl border border-sky-400/20 bg-slate-900/90 p-8 text-center shadow-2xl backdrop-blur">
          <div className="text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-sky-500/10 text-sky-400">
              <CheckCircle2 className="h-10 w-10 text-sky-400" />
            </div>
            <p className="mt-4 text-xs font-extrabold uppercase tracking-[0.2em] text-sky-400">
              Assessment Submitted
            </p>
            <h1 className="mt-2 text-2xl font-extrabold sm:text-3xl">
              {completionError ? "Submission could not be confirmed" : "Your assessment has been submitted successfully."}
            </h1>
            <p className="mt-4 text-sm leading-7 text-slate-300">
              {completionError || "Your responses are under review. Please check your registered email for updates regarding the next round."}
            </p>
          </div>
          <p className="mt-5 text-xs text-slate-400">You may now close this window.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-5 font-inter text-slate-950 dark:bg-slate-950 dark:text-white sm:px-8">
      <ProctoringConsentDialog open={!hasConsent} onAccept={acceptConsent} onDecline={declineConsent} />
      <header className="mx-auto flex max-w-7xl items-center justify-between pb-4 border-b border-slate-200 dark:border-white/10">
        <div className="flex items-center gap-3">
          <img src={logo} alt="Synthora Logo" className="h-10 w-10" />
          <div>
            <h1 className="text-lg font-extrabold">Synthora.AI</h1>
            <p className="text-xs text-sky-600 dark:text-sky-400 font-bold">
              Technical Oral Round (AI Viva) • {session?.jobRole || "Technical Role"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          {!isFullscreen ? (
            <button
              type="button"
              onClick={requestFullscreen}
              className="hidden sm:inline-flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-xs font-extrabold text-amber-500 hover:bg-amber-500/20 transition"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              Enable Fullscreen
            </button>
          ) : null}
          <ThemeToggle />
        </div>
      </header>

      <div className="mx-auto mt-6 grid max-w-7xl gap-6 lg:grid-cols-[380px_1fr]">
        {/* Left Column: Proctoring & Candidate Camera */}
        <section className="flex flex-col gap-4">
          <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 p-4 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <span className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <Camera className="h-4 w-4 text-sky-500" />
                Live Proctoring Feed
              </span>
              <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                isDetectionReady && isFullscreen && isProctorArmed
                  ? "bg-emerald-500/10 text-emerald-500"
                  : "bg-slate-500/10 text-slate-500"
              }`}>
                <span className={`h-2 w-2 rounded-full ${isDetectionReady && isFullscreen && isProctorArmed ? "animate-pulse bg-emerald-500" : "bg-slate-500"}`} />
                {isDetectionReady && isFullscreen && isProctorArmed ? "Live analysis · no video recording" : "Analysis starting or unavailable"}
              </span>
            </div>

            <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-slate-900 border border-slate-800">
              <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover -scale-x-100" />
              {!cameraStream ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center text-xs text-slate-300">
                  <span>{cameraError || "Requesting camera permission…"}</span>
                  {cameraError ? <button type="button" onClick={() => void retryCamera()} className="cursor-pointer rounded-lg bg-sky-500 px-3 py-2 font-bold text-slate-950 hover:bg-sky-400">Retry camera</button> : null}
                </div>
              ) : null}

              <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full bg-slate-950/80 px-3 py-1 text-xs backdrop-blur">
                {isListening ? (
                  <>
                    <span className="h-2 w-2 rounded-full bg-rose-500 animate-ping" />
                    <span className="font-bold text-rose-400">Microphone Active</span>
                  </>
                ) : (
                  <>
                    <span className="h-2 w-2 rounded-full bg-slate-500" />
                    <span className="text-slate-400">Mic Idle</span>
                  </>
                )}
              </div>
            </div>

            <p className="mt-2 text-right text-[11px] font-semibold text-slate-400">
              Event connection: <span className={isProctoringConnected ? "text-emerald-500" : "text-amber-500"}>{isProctoringConnected ? "online" : "unavailable"}</span>
            </p>

            {combinedProctorWarning ? (
              <div role="status" className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/20 bg-amber-500/10 p-2.5 text-xs font-semibold text-amber-500">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{combinedProctorWarning}</span>
              </div>
            ) : null}

            <p className="mt-2 text-right text-[11px] font-bold text-slate-400">
              Integrity flags (Technical):{" "}
              <span className={violationCount > 0 ? "text-amber-500" : "text-emerald-500"}>
                {violationCount}
              </span>
            </p>
          </div>

          <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 p-5 text-xs text-slate-600 dark:text-slate-300">
            <h3 className="font-extrabold uppercase text-slate-900 dark:text-white tracking-wider flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-sky-500" />
              Viva Interview Rules
            </h3>
            <ul className="mt-3 list-disc space-y-2 pl-4">
              <li>Questions adapt dynamically to your resume, skills, projects, and role requirements.</li>
              <li>Each question has a <strong>90-second</strong> timer.</li>
              <li>Click <strong>Start Speaking</strong> for live voice transcription, or review/edit below.</li>
              <li>Integrity flags are logged for recruiter review and do not terminate your assessment.</li>
            </ul>
          </div>
        </section>

        {/* Right Column: AI Interviewer & Voice Workspace */}
        <section className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 p-5 shadow-sm">
            <div>
              <span className="text-xs font-extrabold uppercase tracking-widest text-sky-600 dark:text-sky-400">
                Question Progress
              </span>
              <h2 className="text-2xl font-black">
                Question {currentQuestionIndex + 1} <span className="text-base text-slate-400">of {maxQuestions}</span>
              </h2>
            </div>

            <div className="flex items-center gap-2 rounded-2xl bg-slate-100 dark:bg-white/10 px-4 py-2">
              <Clock className={`h-5 w-5 ${timerColor}`} />
              <span className={`text-xl font-extrabold tabular-nums ${timerColor}`}>
                {String(Math.floor(timeLeft / 60)).padStart(2, "0")}:{String(timeLeft % 60).padStart(2, "0")}
              </span>
            </div>
          </div>

          <div className="relative overflow-hidden rounded-3xl border border-sky-400/30 bg-gradient-to-br from-sky-500/5 to-indigo-500/5 p-6 shadow-sm dark:border-sky-500/20 dark:bg-slate-900/60">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500 text-slate-950 font-bold">
                  <Bot className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold">Synthora AI Technical Interviewer</h3>
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Category: <span className="text-sky-500 font-bold">{currentQuestion?.category || "Technical Viva"}</span>
                  </p>
                </div>
              </div>

              {currentQuestion?.question ? (
                <button
                  type="button"
                  onClick={() => speakText(currentQuestion.question)}
                  className="flex items-center gap-1.5 rounded-xl border border-sky-400/30 bg-sky-500/10 px-3 py-1.5 text-xs font-bold text-sky-600 dark:text-sky-400 transition hover:bg-sky-500/20"
                >
                  <Volume2 className="h-4 w-4" />
                  {isSpeakingAi ? "Speaking..." : "Replay Question"}
                </button>
              ) : null}
            </div>

            <div className="mt-5 min-h-[72px]">
              {isInitializing ? (
                <div className="flex items-center gap-3 text-sm text-slate-500">
                  <Loader2 className="h-5 w-5 animate-spin text-sky-500" />
                  Generating personalized technical question...
                </div>
              ) : (
                <p className="text-lg font-bold leading-relaxed text-slate-900 dark:text-white">
                  "{currentQuestion?.question || "Please wait..."}"
                </p>
              )}
            </div>

            {isSpeakingAi ? (
              <div className="mt-4 flex items-center gap-1">
                {[4, 12, 8, 16, 10, 14, 6, 12, 4].map((h, i) => (
                  <span
                    key={i}
                    className="w-1 rounded-full bg-sky-500 animate-pulse"
                    style={{ height: `${h}px`, animationDelay: `${i * 120}ms` }}
                  />
                ))}
                <span className="ml-2 text-xs font-bold text-sky-400">AI speaking...</span>
              </div>
            ) : null}
          </div>

          <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 p-6 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-2">
                <Mic className="h-4 w-4 text-sky-500" />
                Your Spoken Answer (Live Transcript)
              </span>
              <span role="status" className={`ml-auto mr-3 inline-flex items-center gap-1.5 text-xs font-bold ${isListening ? "text-rose-500" : spokenTranscript.trim() ? "text-emerald-600 dark:text-emerald-400" : "text-slate-500"}`}>
                <span className={`h-2 w-2 rounded-full ${isListening ? "animate-pulse bg-rose-500" : spokenTranscript.trim() ? "bg-emerald-500" : "bg-slate-400"}`} />
                {isListening ? "Microphone listening" : spokenTranscript.trim() ? "Transcript captured" : "Microphone off"}
              </span>

              {(spokenTranscript || interimText || manualAnswer) ? (
                <button
                  type="button"
                  onClick={() => {
                    resetTranscript();
                    setManualAnswer("");
                  }}
                  className="flex items-center gap-1 text-xs font-bold text-slate-400 hover:text-rose-400 transition"
                >
                  <RotateCcw className="h-3 w-3" />
                  Clear
                </button>
              ) : null}
            </div>

            <div className="relative min-h-[140px] rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-900/40 p-4 text-sm leading-relaxed">
              {spokenTranscript || interimText ? (
                <p className="text-slate-900 dark:text-slate-100 font-medium whitespace-pre-wrap">
                  {spokenTranscript}
                  <span className="text-sky-500 italic font-normal"> {interimText}</span>
                </p>
              ) : (
                <p className="text-xs text-slate-400 italic">
                  {isListening
                    ? "Listening... Speak your answer clearly."
                    : speechApiSupported
                      ? "Click 'Start Speaking' below to activate your microphone and answer verbally."
                      : "Speech recognition is unsupported in this browser. Type your answer below."}
                </p>
              )}

              <textarea
                value={manualAnswer}
                onChange={(e) => setManualAnswer(e.target.value)}
                placeholder="Optional: type or refine additional notes here..."
                aria-label="Your answer"
                className="mt-3 w-full rounded-xl border border-slate-300 dark:border-white/10 bg-transparent p-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                rows={3}
              />
            </div>

            {micError ? <p className="mt-2 text-xs font-bold text-rose-500">{micError}</p> : null}

            <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
              {speechApiSupported ? (
                <button
                  type="button"
                  disabled={isSubmittingAnswer}
                  onClick={toggleListening}
                  className={`inline-flex h-12 items-center gap-2 rounded-2xl px-5 text-sm font-extrabold transition shadow-sm ${
                    isListening
                      ? "bg-rose-500 text-white hover:bg-rose-600 shadow-rose-500/20"
                      : "bg-sky-500 text-slate-950 hover:bg-sky-400 shadow-sky-500/20"
                  }`}
                >
                  {isListening ? (
                    <>
                      <MicOff className="h-5 w-5" />
                      Stop Speaking
                    </>
                  ) : (
                    <>
                      <Mic className="h-5 w-5" />
                      Start Speaking
                    </>
                  )}
                </button>
              ) : (
                <div />
              )}

              <button
                type="button"
                disabled={isSubmittingAnswer}
                onClick={handleAnswerSubmit}
                className="inline-flex h-12 cursor-pointer items-center gap-2 rounded-2xl bg-slate-950 px-6 text-sm font-extrabold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200"
              >
                {isSubmittingAnswer ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
                    Submitting response...
                  </>
                ) : (
                  <>
                    Submit Answer
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </div>
          </div>

        </section>
      </div>
      {!isFullscreen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/95 px-5 text-center text-white backdrop-blur-xl">
          <div className="max-w-md rounded-3xl border border-sky-400/20 bg-slate-900 p-8 shadow-2xl">
            <Maximize2 className="mx-auto h-10 w-10 text-sky-400" />
            <h2 className="mt-4 text-2xl font-extrabold">Enter fullscreen to begin</h2>
            <p className="mt-3 text-sm leading-6 text-slate-300">The interview is paused while fullscreen is off. Your current question and answer remain saved.</p>
            {micError && <p role="alert" className="mt-4 text-sm font-semibold text-rose-300">{micError}</p>}
            <button type="button" onClick={requestFullscreen} className="mt-6 inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-sky-500 px-5 text-sm font-extrabold text-slate-950 hover:bg-sky-400">
              <Maximize2 className="h-4 w-4" /> Enter fullscreen
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
