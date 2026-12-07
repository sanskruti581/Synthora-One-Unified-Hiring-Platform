import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Image, RefreshCw, ShieldCheck } from "lucide-react";
import {
  getProctoringReport,
  getProctoringSnapshot,
  reviewProctoringEvent,
  type ProctoringEvent,
  type ProctoringReviewStatus,
} from "../services/proctoringService";

interface ProctoringTimelineProps {
  assessmentId: string;
}

function formatTime(value: string) {
  return new Date(value).toLocaleString();
}

export default function ProctoringTimeline({ assessmentId }: ProctoringTimelineProps) {
  const [events, setEvents] = useState<ProctoringEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [snapshotUrls, setSnapshotUrls] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [savingEventId, setSavingEventId] = useState<string | null>(null);
  const snapshotUrlsRef = useRef<string[]>([]);

  const loadReport = async () => {
    setError("");
    try {
      const { data } = await getProctoringReport(assessmentId);
      setEvents(data.events);
      setNotes(Object.fromEntries(data.events.map((event) => [event._id, event.reviewNotes || ""])));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load integrity flags.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadReport();
    return () => {
      snapshotUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      snapshotUrlsRef.current = [];
    };
  }, [assessmentId]);

  const loadSnapshot = async (event: ProctoringEvent) => {
    if (!event.snapshotUrl || snapshotUrls[event._id]) return;
    try {
      const { data } = await getProctoringSnapshot(event.snapshotUrl);
      const objectUrl = URL.createObjectURL(data);
      snapshotUrlsRef.current.push(objectUrl);
      setSnapshotUrls((current) => ({ ...current, [event._id]: objectUrl }));
    } catch (snapshotError) {
      setError(snapshotError instanceof Error ? snapshotError.message : "Could not load this snapshot.");
    }
  };

  const saveReview = async (event: ProctoringEvent, status: ProctoringReviewStatus) => {
    setSavingEventId(event._id);
    setError("");
    try {
      const { data } = await reviewProctoringEvent({
        eventId: event._id,
        status,
        reviewNotes: notes[event._id] || "",
      });
      setEvents((current) => current.map((item) => item._id === event._id ? { ...item, ...data.event } : item));
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : "Could not save recruiter notes.");
    } finally {
      setSavingEventId(null);
    }
  };

  const highSeverityCount = events.filter((event) => event.severity === "high").length;
  const countFor = (eventType: string) => events.filter((event) => event.eventType === eventType).length;

  return (
    <section className="rounded-xl border border-synthora-border bg-white/95 p-5 shadow-[0_18px_50px_rgba(15,23,42,.07)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-synthora-text">
            <ShieldCheck className="h-5 w-5 text-synthora-blue" />
            Proctoring Timeline
          </h2>
          <p className="mt-1 text-sm text-synthora-muted">Integrity flags are evidence for recruiter review only; they do not make candidate decisions.</p>
        </div>
        <button
          type="button"
          onClick={() => void loadReport()}
          className="inline-flex h-10 items-center gap-2 rounded-xl bg-blue-50 px-3 text-xs font-extrabold text-synthora-blue hover:bg-blue-100"
        >
          <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-xl bg-slate-50 p-3">
          <p className="text-xs font-bold uppercase text-synthora-muted">Total flags</p>
          <p className="mt-1 text-2xl font-extrabold text-synthora-text">{events.length}</p>
        </div>
        <div className="rounded-xl bg-amber-50 p-3">
          <p className="text-xs font-bold uppercase text-amber-700">High severity</p>
          <p className="mt-1 text-2xl font-extrabold text-amber-900">{highSeverityCount}</p>
        </div>
        {[
          ["Face not visible", "FACE_NOT_VISIBLE"],
          ["Looking away", "LOOKING_AWAY"],
          ["Phone detected", "PHONE_DETECTED"],
          ["Multiple people", "MULTIPLE_PERSON_DETECTED"],
        ].map(([label, eventType]) => (
          <div key={eventType} className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs font-bold uppercase text-synthora-muted">{label}</p>
            <p className="mt-1 text-2xl font-extrabold text-synthora-text">{countFor(eventType)}</p>
          </div>
        ))}
      </div>

      {error ? <p role="alert" className="mt-4 rounded-lg bg-rose-50 p-3 text-sm font-semibold text-rose-700">{error}</p> : null}
      {isLoading ? <p className="mt-4 text-sm text-synthora-muted">Loading integrity timeline…</p> : null}
      {!isLoading && !events.length && !error ? (
        <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-synthora-muted">No integrity flags have been recorded for this assessment.</p>
      ) : null}

      <ol className="mt-4 space-y-3">
        {events.map((event) => (
          <li key={event._id} className="rounded-xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-extrabold text-slate-900">{event.eventType.replace(/_/g, " ")}</p>
                <p className="mt-1 text-sm text-slate-600">{event.candidateName || event.candidateEmail || "Candidate"} · {event.round}</p>
                <p className="mt-1 text-xs text-slate-500">{formatTime(event.occurredAt)}</p>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                event.severity === "high" ? "bg-rose-100 text-rose-800" :
                  event.severity === "medium" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700"
              }`}>
                {event.severity} · {event.status}
              </span>
            </div>
            <p className="mt-2 text-sm text-slate-700">{event.message}</p>
            {event.confidence != null ? <p className="mt-1 text-xs text-slate-500">Detection confidence: {Math.round(event.confidence * 100)}%</p> : null}

            {event.snapshotUrl ? (
              <div className="mt-3">
                {snapshotUrls[event._id] ? (
                  <img src={snapshotUrls[event._id]} alt={`Private proctoring snapshot for ${event.eventType}`} className="max-h-64 rounded-lg border border-slate-200" />
                ) : (
                  <button type="button" onClick={() => void loadSnapshot(event)} className="inline-flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200">
                    <Image className="h-4 w-4" /> View private snapshot
                  </button>
                )}
              </div>
            ) : null}

            <label className="mt-3 block text-xs font-bold text-slate-600">
              Recruiter review notes
              <textarea
                value={notes[event._id] || ""}
                onChange={(change) => setNotes((current) => ({ ...current, [event._id]: change.target.value }))}
                maxLength={2000}
                rows={2}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal text-slate-800 outline-none focus:border-synthora-blue"
                placeholder="Add context for the recruiting team; avoid treating a flag as a conclusion."
              />
            </label>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={savingEventId === event._id}
                onClick={() => void saveReview(event, "reviewed")}
                className="rounded-lg bg-synthora-blue px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                {savingEventId === event._id ? "Saving…" : "Mark reviewed"}
              </button>
              <button
                type="button"
                disabled={savingEventId === event._id}
                onClick={() => void saveReview(event, "dismissed")}
                className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-50"
              >
                Dismiss flag
              </button>
              <span className="flex items-center gap-1 text-xs text-slate-500"><AlertTriangle className="h-3.5 w-3.5" /> Human review required</span>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
