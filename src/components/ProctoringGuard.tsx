import { AlertTriangle, Mic, ShieldCheck, Video } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

interface ProctoringGuardProps {
  isActive: boolean;
  isMicReady: boolean;
  isCameraReady: boolean;
  isAnalysisActive: boolean;
  hasPermissionError: boolean;
  warningMessage: string | null;
  children: ReactNode;
}

export function ProctoringGuard({
  isActive,
  isMicReady,
  isCameraReady,
  isAnalysisActive,
  hasPermissionError,
  warningMessage,
  children,
}: ProctoringGuardProps) {
  const [visibleWarning, setVisibleWarning] = useState<string | null>(warningMessage);

  useEffect(() => {
    setVisibleWarning(warningMessage);
    if (!warningMessage) return;
    const timeout = window.setTimeout(() => setVisibleWarning(null), 3500);
    return () => window.clearTimeout(timeout);
  }, [warningMessage]);

  if (!isActive) {
    return <>{children}</>;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl border border-sky-200 bg-slate-950 px-4 py-3 text-sm font-semibold text-sky-100 dark:border-sky-400/20 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4" />
          <span>{isAnalysisActive ? "Live camera analysis active" : "Camera analysis starting"}</span>
        </div>
        <div className="text-xs uppercase tracking-[0.12em] text-sky-300">
          <span>Local analysis only</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
        <span className="flex items-center gap-2">
          <Video className="h-4 w-4 text-sky-500" />
          Video is analyzed locally; continuous video is not recorded.
        </span>
        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
          No events or snapshots are sent
        </span>
      </div>

      {(hasPermissionError || visibleWarning) ? (
        <div className="fixed right-4 top-20 z-[80] max-w-md rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-700 shadow-xl dark:border-amber-400/20 dark:bg-slate-900 dark:text-amber-200">
          {hasPermissionError ? (
            <div className="flex items-start gap-2">
              <Mic className="mt-0.5 h-4 w-4" />
              <span>Microphone access is required before the assessment can continue.</span>
            </div>
          ) : null}
          {visibleWarning ? (
            <div className="mt-2 flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4" />
              <span>{warningMessage}</span>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 sm:grid-cols-3">
        <div className="flex items-center gap-2">
          <Mic className={`h-4 w-4 ${isMicReady ? "text-emerald-500" : "text-slate-400"}`} />
          <span>{isMicReady ? "Microphone ready" : "Microphone pending"}</span>
        </div>
        <div className="flex items-center gap-2">
          <Video className={`h-4 w-4 ${isCameraReady ? "text-emerald-500" : "text-slate-400"}`} />
          <span>{isCameraReady ? "Camera ready" : "Camera pending"}</span>
        </div>
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-slate-400" />
          <span>Integrity event logging disabled</span>
        </div>
      </div>

      {children}
    </div>
  );
}
