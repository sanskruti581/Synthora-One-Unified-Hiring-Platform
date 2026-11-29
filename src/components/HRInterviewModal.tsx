import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, MessageSquare, Sparkles, X } from "lucide-react";
import { getRecruiterHRDetails, type HRInterviewSession } from "../services/hrInterviewService";

interface HRInterviewModalProps {
  driveId: string;
  studentId: string;
  studentName: string;
  onClose: () => void;
}

export default function HRInterviewModal({
  driveId,
  studentId,
  studentName,
  onClose,
}: HRInterviewModalProps) {
  const [interview, setInterview] = useState<HRInterviewSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setIsLoading(true);
    getRecruiterHRDetails(driveId, studentId)
      .then((res) => setInterview(res.data.interview))
      .catch((err) => setError(err.response?.data?.message || "Failed to load HR interview report."))
      .finally(() => setIsLoading(false));
  }, [driveId, studentId]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="relative max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 p-6 shadow-2xl dark:text-white">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/10 pb-4">
          <div>
            <span className="text-xs font-extrabold uppercase tracking-widest text-sky-600 dark:text-sky-400">
              AI HR Interview Evaluation Report
            </span>
            <h2 className="text-2xl font-black">{studentName}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 dark:bg-white/10 text-slate-500 hover:text-slate-900 dark:hover:text-white transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {isLoading ? (
          <div className="flex min-h-[260px] flex-col items-center justify-center gap-3">
            <Loader2 className="h-8 w-8 animate-spin text-sky-500" />
            <p className="text-sm font-bold text-slate-400">Loading HR interview report...</p>
          </div>
        ) : error ? (
          <div className="flex min-h-[200px] items-center justify-center text-sm font-bold text-rose-500">{error}</div>
        ) : !interview ? (
          <div className="flex min-h-[200px] items-center justify-center text-sm text-slate-400">No HR interview data found.</div>
        ) : (
          <div className="mt-6 flex flex-col gap-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-2xl bg-sky-50 dark:bg-sky-500/10 p-4 border border-sky-200 dark:border-sky-500/20">
                <p className="text-xs font-bold text-sky-600 dark:text-sky-400 uppercase">Overall HR Score</p>
                <p className="mt-1 text-2xl font-black text-sky-700 dark:text-sky-300">
                  {interview.overallScore ?? "-"}<span className="text-sm text-slate-400">/100</span>
                </p>
              </div>
              <MetricCard label="Communication" value={interview.communicationClarityAvg} />
              <MetricCard label="Confidence" value={interview.confidenceAvg} />
              <MetricCard label="Teamwork" value={interview.teamworkAdaptabilityAvg} />
            </div>

            {interview.communicationAssessment && (
              <div className="rounded-2xl border border-indigo-200 dark:border-indigo-500/20 bg-indigo-50/70 dark:bg-indigo-500/5 p-4 text-xs">
                <span className="font-extrabold uppercase text-indigo-700 dark:text-indigo-300">Communication Assessment</span>
                <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-200">{interview.communicationAssessment}</p>
              </div>
            )}

            {interview.overallFeedback && (
              <div className="rounded-2xl border border-sky-400/30 bg-sky-500/5 p-4 text-xs">
                <span className="font-extrabold uppercase text-sky-600 dark:text-sky-400 flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4" />
                  Final HR Evaluation Summary
                </span>
                <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-200">{interview.overallFeedback}</p>
              </div>
            )}

            {(interview.strengths?.length || interview.areasForImprovement?.length) ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/20 bg-emerald-50/70 dark:bg-emerald-500/5 p-4">
                  <p className="text-xs font-extrabold uppercase text-emerald-700 dark:text-emerald-400 mb-2">Strengths</p>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700 dark:text-slate-200">
                    {(interview.strengths || []).map((s, i) => <li key={i}>{s}</li>)}
                  </ul>
                </div>
                <div className="rounded-2xl border border-amber-200 dark:border-amber-500/20 bg-amber-50/70 dark:bg-amber-500/5 p-4">
                  <p className="text-xs font-extrabold uppercase text-amber-700 dark:text-amber-400 mb-2">Areas for Improvement</p>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700 dark:text-slate-200">
                    {(interview.areasForImprovement || []).map((a, i) => <li key={i}>{a}</li>)}
                  </ul>
                </div>
              </div>
            ) : null}

            <div className="flex flex-col gap-3">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Question-Wise Responses ({interview.questions?.length || 0} / 8)
              </h3>
              {interview.questions?.map((q, idx) => (
                <div key={idx} className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 p-4">
                  <div className="flex items-center justify-between border-b border-slate-200/60 dark:border-white/5 pb-2">
                    <span className="text-xs font-black uppercase text-sky-600 dark:text-sky-400">
                      Q{q.questionNumber} • {q.competencyArea}
                    </span>
                    <span className="rounded-full bg-sky-500/10 px-2.5 py-0.5 text-xs font-extrabold text-sky-600 dark:text-sky-400">
                      Score: {q.score ?? 0}/10
                    </span>
                  </div>
                  <p className="mt-2.5 text-sm font-extrabold text-slate-900 dark:text-white">Q: {q.question}</p>
                  <div className="mt-2.5 rounded-xl bg-white dark:bg-slate-950/60 p-3 border border-slate-200/60 dark:border-white/5">
                    <p className="text-xs font-bold text-slate-400 uppercase flex items-center gap-1">
                      <MessageSquare className="h-3 w-3 text-sky-500" />
                      Candidate Response:
                    </p>
                    <p className="mt-1 text-sm text-slate-800 dark:text-slate-200 italic">
                      "{q.spokenAnswer || "(No response recorded)"}"
                    </p>
                  </div>
                  {q.feedback && (
                    <div className="mt-2.5 flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500 mt-0.5" />
                      <span><strong>AI Feedback:</strong> {q.feedback}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-6 flex justify-end border-t border-slate-100 dark:border-white/10 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-extrabold text-white dark:bg-white dark:text-slate-950 transition hover:opacity-90"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function MetricCard({ label, value }: { label: string; value?: number | null }) {
  return (
    <div className="rounded-2xl bg-slate-50 dark:bg-white/5 p-4 border border-slate-200 dark:border-white/10">
      <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase">{label}</p>
      <p className="mt-1 text-2xl font-black text-slate-900 dark:text-white">
        {value ?? "-"}<span className="text-sm text-slate-400 font-bold">/10</span>
      </p>
    </div>
  );
}

