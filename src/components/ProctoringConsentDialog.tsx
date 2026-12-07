import { Camera, ShieldCheck } from "lucide-react";

interface ProctoringConsentDialogProps {
  open: boolean;
  onAccept: () => void;
  onDecline: () => void;
}

export default function ProctoringConsentDialog({ open, onAccept, onDecline }: ProctoringConsentDialogProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 p-4" role="presentation">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="proctoring-consent-title"
        className="w-full max-w-xl rounded-3xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl dark:border-white/10 dark:bg-slate-900 dark:text-white sm:p-8"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
            <Camera className="h-6 w-6" />
          </div>
          <div>
            <h2 id="proctoring-consent-title" className="text-xl font-extrabold">Assessment camera and integrity notice</h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Please review before enabling your camera.</p>
          </div>
        </div>
        <ul className="mt-5 space-y-3 text-sm leading-6 text-slate-700 dark:text-slate-200">
          <li>• Your camera is used only while this assessment is active. Video analysis runs in your browser; continuous video is not uploaded.</li>
          <li>• High-severity flags may include a still image, stored in the platform’s private MongoDB storage for 90 days. Event and recruiter-review records are retained for up to one year.</li>
          <li>• Flags assist recruiter review only. They do not automatically reject candidates or make hiring decisions.</li>
          <li>• The camera and microphone indicators show when device access is active. You can leave instead of consenting.</li>
        </ul>
        <p className="mt-4 flex items-start gap-2 rounded-xl bg-sky-50 p-3 text-xs leading-5 text-sky-900 dark:bg-sky-500/10 dark:text-sky-100">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          Face visibility, additional faces, lighting, head direction, phone/person detections, browser focus, and clipboard activity may be logged for human review. Detector results can be wrong and require human review.
        </p>
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" onClick={onDecline} className="min-h-11 rounded-xl border border-slate-300 px-4 text-sm font-bold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5">
            Leave assessment
          </button>
          <button type="button" onClick={onAccept} className="min-h-11 rounded-xl bg-sky-600 px-5 text-sm font-extrabold text-white hover:bg-sky-500">
            I understand and consent
          </button>
        </div>
      </section>
    </div>
  );
}
