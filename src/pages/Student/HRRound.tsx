import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  startHRInterview,
  submitHRAnswer,
  type HRInterviewSession,
  type HRQuestionTurn,
} from "../../services/hrInterviewService";
import logo from "../../../images/logo.png";
import { useParams } from "react-router-dom";

const QUESTION_TIME_LIMIT = 120; // 120 seconds per HR question

export default function HRRound() {
  const { driveId = "" } = useParams();
  const { hasConsent, acceptConsent, declineConsent } = useProctoringConsent(driveId || "hr-round");
  const [session, setSession] = useState<HRInterviewSession | null>(null);
  const [currentQuestion, setCurrentQuestion] = useState<HRQuestionTurn | null>(null);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [maxQuestions, setMaxQuestions] = useState(8);
  const [isInitializing, setIsInitializing] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);
  const [isSubmittingAnswer, setIsSubmittingAnswer] = useState(false);
  const [isFinished, setIsFinished] = useState(false);
  const [completionError, setCompletionError] = useState<string | null>(null);

  // Editable answer review box (synced with speech transcript so user can review & edit before submitting)
  const [reviewedAnswer, setReviewedAnswer] = useState("");
  const lastTranscriptSyncRef = useRef("");
  const [timeLeft, setTimeLeft] = useState(QUESTION_TIME_LIMIT);

  // Camera & Proctoring
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState("");
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));
  const [hasEnteredFullscreen, setHasEnteredFullscreen] = useState(Boolean(document.fullscreenElement));
  const [isProctorArmed, setIsProctorArmed] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const isSubmittingRef = useRef(false);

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

  // Keep editable review textarea automatically updated as live speech arrives
  useEffect(() => {
    if (spokenTranscript !== lastTranscriptSyncRef.current) {
      const prevSynced = lastTranscriptSyncRef.current;
      lastTranscriptSyncRef.current = spokenTranscript;
      setReviewedAnswer((current) => {
        if (!current || current === prevSynced) {
          return spokenTranscript;
        }
        // Append only the newly spoken suffix if the candidate already manually edited earlier text
        if (spokenTranscript.startsWith(prevSynced)) {
          const added = spokenTranscript.slice(prevSynced.length).trim();
          return added ? `${current.trim()} ${added}`.trim() : current;
        }
        return spokenTranscript;
      });
    }
  }, [spokenTranscript]);

  // Start or resume HR interview session (8 AI-generated questions)
  useEffect(() => {
    let isMounted = true;

    async function initHR() {
      setIsInitializing(true);
      setInitError(null);
      try {
        const res = await startHRInterview();
        if (!isMounted) return;

        setSession(res.data);
        setMaxQuestions(res.data.maxQuestions || 8);

        if (res.data.status === "Completed" || res.data.status === "Terminated" || res.data.isFinished) {
          setIsFinished(true);
          return;
        }

        const activeQ = res.data.currentQuestion || null;
        setCurrentQuestion(activeQ);
        setCurrentQuestionIndex(res.data.currentQuestionIndex || 0);
        if (activeQ?.question && document.fullscreenElement) {
          speakText(activeQ.question);
        }
      } catch (err: unknown) {
        const errMsg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
        if (isMounted) {
          setInitError(errMsg || "Unable to start HR Interview. Please ensure previous rounds are qualified.");
        }
      } finally {
        if (isMounted) setIsInitializing(false);
      }
    }

    void initHR();
    return () => {
      isMounted = false;
      stopSpeaking();
    };
  }, [speakText, stopSpeaking]);

  // Camera Setup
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
        const name = (err as { name?: string })?.name;
        setCameraError(name === "NotAllowedError" || name === "PermissionDeniedError"
          ? "Camera permission is blocked. Allow camera access in browser settings, then retry."
          : name === "NotFoundError" ? "No camera was found. Connect a camera and retry."
          : "Camera could not start. Check that another app is not using it, then retry.");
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
    const handler = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (active) setHasEnteredFullscreen(true);
    };
    document.addEventListener("fullscreenchange", handler);
    return () => document.removeEventListener("fullscreenchange", handler);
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
    round: "HR",
    isActive: !isInitializing && !initError && !isFinished && hasEnteredFullscreen && isProctorArmed,
    stream: cameraStream,
  });

  const { warning: faceWarning, isDetectionReady } = useFaceDetection({
    stream: cameraStream,
    isEnabled: !isFinished && isFullscreen && isProctorArmed,
    onFlag: (eventType, metadata) => {
      void recordViolation(eventType, `${eventType.replace(/_/g, " ").toLowerCase()} detected during HR Interview.`, metadata);
    },
  });
  const combinedProctorWarning = [proctorWarning, faceWarning].filter(Boolean).join(" ") || null;

  useTabFocusMonitor({
    isActive: !isInitializing && !initError && !isFinished && hasEnteredFullscreen && isProctorArmed,
    onViolation: (reason, details) => {
      void recordViolation(details?.eventType ?? "tab-switch", reason, {
        source: "hr-tab-focus",
        ...details?.metadata,
      });
    },
  });

  useEffect(() => {
    const handleFullscreenExit = () => {
      if (!document.fullscreenElement && hasEnteredFullscreen && isProctorArmed && !isFinished) {
        void recordViolation("fullscreen", "Fullscreen mode was exited during the HR Round.");
      }
    };
    document.addEventListener("fullscreenchange", handleFullscreenExit);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenExit);
  }, [hasEnteredFullscreen, isFinished, isProctorArmed, recordViolation]);

  const handleAnswerSubmit = useCallback(async () => {
    if (isSubmittingRef.current || !session?.sessionId) return;
    isSubmittingRef.current = true;
    setIsSubmittingAnswer(true);

    stopListening();
    stopSpeaking();

    const finalAnswer = (`${reviewedAnswer} ${interimText}`.trim() || spokenTranscript.trim());

    try {
      const response = await submitHRAnswer(session.sessionId, finalAnswer);
      const data = response.data;
      if (data.isFinished) {
        if (data.interview) setSession(data.interview);
        setIsFinished(true);
      } else if (data.nextQuestion) {
        setCurrentQuestion(data.nextQuestion);
        setCurrentQuestionIndex(data.currentQuestionIndex ?? currentQuestionIndex + 1);
        resetTranscript();
        lastTranscriptSyncRef.current = "";
        setReviewedAnswer("");
        setTimeLeft(QUESTION_TIME_LIMIT);
        speakText(data.nextQuestion.question);
      }
    } catch {
      setMicError("Failed to submit HR response. Please try again.");
    } finally {
      setIsSubmittingAnswer(false);
      isSubmittingRef.current = false;
    }
  }, [
    currentQuestionIndex,
    interimText,
    resetTranscript,
    reviewedAnswer,
    session?.sessionId,
    setMicError,
    speakText,
    spokenTranscript,
    stopListening,
    stopSpeaking,
  ]);

  // Question Timer
  useEffect(() => {
    if (isInitializing || initError || isSubmittingAnswer || isFinished || !isFullscreen) return;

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
  }, [currentQuestionIndex, handleAnswerSubmit, initError, isSubmittingAnswer, isFinished, isInitializing, isFullscreen]);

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
    if (timeLeft > 45) return "text-emerald-500";
    if (timeLeft > 20) return "text-amber-500";
    return "text-rose-500";
  }, [timeLeft]);

  if (initError) {
    return (
      <main className="min-h-screen bg-slate-950 px-5 py-10 font-inter text-white flex items-center justify-center">
        <div className="w-full max-w-md rounded-3xl border border-rose-500/30 bg-slate-900 p-8 text-center">
          <AlertTriangle className="mx-auto h-10 w-10 text-rose-400" />
          <h2 className="mt-4 text-xl font-extrabold">HR Interview Unavailable</h2>
          <p className="mt-2 text-sm text-slate-300">{initError}</p>
          <p className="mt-6 text-sm text-slate-400">Please open the secure link in your invitation or contact the hiring company for assistance.</p>
        </div>
      </main>
    );
  }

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
              HR Interview Round (AI Powered) • {session?.jobRole || "Candidate Evaluation"}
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
              Integrity flags (HR):{" "}
              <span className={violationCount > 0 ? "text-amber-500" : "text-emerald-500"}>
                {violationCount}
              </span>
            </p>
          </div>

          <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 p-5 text-xs text-slate-600 dark:text-slate-300">
            <h3 className="font-extrabold uppercase text-slate-900 dark:text-white tracking-wider flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-sky-500" />
              HR Interview Guidelines
            </h3>
            <ul className="mt-3 list-disc space-y-2 pl-4">
              <li>This round has <strong>8 personalized AI questions</strong> tailored to your resume, projects, and role.</li>
              <li>Click <strong>Start Speaking</strong> to answer via voice, then review or edit your transcript before submitting.</li>
              <li>Answers are evaluated fairly on clarity, professionalism, teamwork, problem-solving, and role alignment.</li>
              <li>Integrity flags are logged for recruiter review and do not terminate your assessment.</li>
            </ul>
          </div>
        </section>

        {/* Right Column: AI HR Interviewer & Voice Workspace */}
        <section className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 p-5 shadow-sm">
            <div>
              <span className="text-xs font-extrabold uppercase tracking-widest text-sky-600 dark:text-sky-400">
                HR Question Progress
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
                  <h3 className="text-sm font-extrabold">Synthora AI HR Interviewer</h3>
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Focus Area: <span className="text-sky-500 font-bold">{currentQuestion?.competencyArea || "Behavioral"}</span>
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
                  Generating 8 personalized HR interview questions...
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
                Your Answer (Speak & Review Before Submitting)
              </span>
              <span role="status" className={`ml-auto mr-3 inline-flex items-center gap-1.5 text-xs font-bold ${isListening ? "text-rose-500" : spokenTranscript.trim() ? "text-emerald-600 dark:text-emerald-400" : "text-slate-500"}`}>
                <span className={`h-2 w-2 rounded-full ${isListening ? "animate-pulse bg-rose-500" : spokenTranscript.trim() ? "bg-emerald-500" : "bg-slate-400"}`} />
                {isListening ? "Microphone listening" : spokenTranscript.trim() ? "Transcript captured" : "Microphone off"}
              </span>

              {(reviewedAnswer || spokenTranscript || interimText) ? (
                <button
                  type="button"
                  onClick={() => {
                    resetTranscript();
                    lastTranscriptSyncRef.current = "";
                    setReviewedAnswer("");
                  }}
                  className="flex items-center gap-1 text-xs font-bold text-slate-400 hover:text-rose-400 transition"
                >
                  <RotateCcw className="h-3 w-3" />
                  Clear
                </button>
              ) : null}
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-900/40 p-4 text-sm">
              {interimText && (
                <p className="mb-2 text-xs italic text-sky-500">Listening: {interimText}</p>
              )}

              <textarea
                value={reviewedAnswer}
                onChange={(e) => setReviewedAnswer(e.target.value)}
                placeholder={
                  speechApiSupported
                    ? "Click 'Start Speaking' to transcribe your voice response, or type/review your answer here before submitting..."
                    : "Speech recognition is unsupported in this browser. Type your HR response here..."
                }
                aria-label="Review your HR answer"
                className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-slate-950/60 p-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                rows={5}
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
                    {currentQuestionIndex >= maxQuestions - 1 ? "Submit & Finish HR Round" : "Submit & Next Question"}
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
            <p className="mt-3 text-sm leading-6 text-slate-300">The HR interview is paused while fullscreen is off. Your current question and answer remain saved.</p>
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
