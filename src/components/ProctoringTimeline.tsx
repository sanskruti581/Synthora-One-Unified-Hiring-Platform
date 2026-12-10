import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Download, Image, Printer, RefreshCw, ShieldCheck } from "lucide-react";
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

type ReviewFilter = "all" | ProctoringReviewStatus;

function formatTime(value: string) {
  return new Date(value).toLocaleString();
}

function escapeCsv(value: string) {
  const safeValue = /^[\u0000-\u0020]*[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safeValue.replace(/"/g, '""')}"`;
}

export default function ProctoringTimeline({ assessmentId }: ProctoringTimelineProps) {
  const [events, setEvents] = useState<ProctoringEvent[]>([]);
  const [driveName, setDriveName] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>("all");
  const [snapshotUrls, setSnapshotUrls] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [savingEventId, setSavingEventId] = useState<string | null>(null);
  const snapshotUrlsRef = useRef<string[]>([]);

  const loadReport = async () => {
    setIsLoading(true);
    setError("");
    try {
      const { data } = await getProctoringReport(assessmentId);
      setEvents(data.events);
      setDriveName(data.driveName);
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
      const status = (snapshotError as { response?: { status?: number } })?.response?.status;
      if (status === 404) {
        setError("This private snapshot is missing or has expired.");
      } else if (status === 403) {
        setError("You are not authorized to view this private snapshot.");
      } else {
        setError(snapshotError instanceof Error ? snapshotError.message : "Could not load this snapshot.");
      }
    }
  };

  const saveReview = async (event: ProctoringEvent, status: ProctoringReviewStatus) => {
    setSavingEventId(event._id);
    setError("");
    setSuccessMessage("");
    try {
      const { data } = await reviewProctoringEvent({
        eventId: event._id,
        status,
        reviewNotes: notes[event._id] || "",
      });
      setEvents((current) => current.map((item) => item._id === event._id ? { ...item, ...data.event } : item));
      setSuccessMessage("Recruiter review saved.");
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : "Could not save recruiter notes.");
    } finally {
      setSavingEventId(null);
    }
  };

  const highSeverityCount = events.filter((event) => event.severity === "high").length;
  const pendingCount = events.filter((event) => event.status === "pending").length;
  const reviewedCount = events.filter((event) => event.status === "reviewed").length;
  const countFor = (eventType: string) => events.filter((event) => event.eventType === eventType).length;
  const visibleEvents = events.filter((event) => reviewFilter === "all" || event.status === reviewFilter);

  const downloadReport = () => {
    const rows = [
      ["Report", driveName || "Proctoring integrity report"],
      ["Assessment ID", assessmentId],
      ["Generated at", new Date().toISOString()],
      [],
      ["Occurred at", "Candidate", "Email", "Round", "Event", "Severity", "Review status", "Confidence", "Description", "Recruiter notes", "Reviewed by"],
      ...events.map((event) => [
        event.occurredAt,
        event.candidateName || "Candidate",
        event.candidateEmail || "",
        event.round,
        event.eventType,
        event.severity,
        event.status,
        event.confidence == null ? "" : `${Math.round(event.confidence * 100)}%`,
        event.message,
        event.reviewNotes || "",
        typeof event.reviewedBy === "object" && event.reviewedBy
          ? event.reviewedBy.hrName || event.reviewedBy.companyName || event.reviewedBy.email || ""
          : "",
      ]),
    ];
    const content = rows.map((row) => row.map((value) => escapeCsv(String(value ?? ""))).join(",")).join("\r\n");
    const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(driveName || "assessment").replace(/[<>:"/\\|?*]+/g, "-")}-integrity-report.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section id="integrity-report" className="rounded-xl border border-synthora-border bg-white/95 p-5 shadow-[0_18px_50px_rgba(15,23,42,.07)] dark:border-white/10 dark:bg-slate-900/90">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-synthora-text">
            <ShieldCheck className="h-5 w-5 text-synthora-blue" />
            Integrity review report
          </h2>
          <p className="mt-1 text-sm text-synthora-muted">{driveName || "Hiring drive"} · Historical integrity events only; new event capture is disabled.</p>
        </div>
        <div className="print-hide flex flex-wrap gap-2">
          <button type="button" onClick={downloadReport} disabled={!events.length} className="inline-flex h-10 items-center gap-2 rounded-xl bg-synthora-blue px-3 text-xs font-extrabold text-white hover:bg-synthora-blue-hover disabled:cursor-not-allowed disabled:opacity-50">
            <Download className="h-4 w-4" /> Download report
          </button>
          <button type="button" onClick={() => window.print()} className="inline-flex h-10 items-center gap-2 rounded-xl bg-slate-100 px-3 text-xs font-extrabold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200">
            <Printer className="h-4 w-4" /> Print report
          </button>
          <button
            type="button"
            onClick={() => void loadReport()}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-blue-50 px-3 text-xs font-extrabold text-synthora-blue hover:bg-blue-100"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
          <p className="text-xs font-bold uppercase text-synthora-muted">Historical flags</p>
          <p className="mt-1 text-2xl font-extrabold text-synthora-text">{events.length}</p>
        </div>
        <div className="rounded-xl bg-amber-50 p-3">
          <p className="text-xs font-bold uppercase text-amber-700">High severity</p>
          <p className="mt-1 text-2xl font-extrabold text-amber-900">{highSeverityCount}</p>
        </div>
        <div className="rounded-xl bg-rose-50 p-3">
          <p className="text-xs font-bold uppercase text-rose-700">Awaiting review</p>
          <p className="mt-1 text-2xl font-extrabold text-rose-900">{pendingCount}</p>
        </div>
        <div className="rounded-xl bg-emerald-50 p-3">
          <p className="text-xs font-bold uppercase text-emerald-700">Reviewed</p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-900">{reviewedCount}</p>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Face not visible", "FACE_NOT_VISIBLE"],
          ["Looking away", "LOOKING_AWAY"],
          ["Phone detected", "PHONE_DETECTED"],
          ["Multiple people", "MULTIPLE_PERSON_DETECTED"],
        ].map(([label, eventType]) => (
          <div key={eventType} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
            <p className="text-xs font-bold uppercase text-synthora-muted">{label}</p>
            <p className="mt-1 text-2xl font-extrabold text-synthora-text">{countFor(eventType)}</p>
          </div>
        ))}
      </div>

      {error ? <p role="alert" className="mt-4 rounded-lg bg-rose-50 p-3 text-sm font-semibold text-rose-700">{error}</p> : null}
      {successMessage ? <p role="status" className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-700">{successMessage}</p> : null}
      {isLoading ? <p className="mt-4 text-sm text-synthora-muted">Loading integrity timeline…</p> : null}
      {!isLoading && !events.length && !error ? (
        <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-synthora-muted dark:bg-slate-800 dark:text-slate-300">No historical integrity events are available. New event capture is disabled.</p>
      ) : null}

      <div className="print-hide mt-5 flex flex-wrap items-center gap-2" aria-label="Filter integrity flags by review status">
        {([
          ["all", "All flags"],
          ["pending", "Awaiting review"],
          ["reviewed", "Reviewed"],
          ["dismissed", "Dismissed"],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={reviewFilter === value}
            onClick={() => setReviewFilter(value)}
            className={`rounded-lg px-3 py-2 text-xs font-bold ${reviewFilter === value ? "bg-synthora-blue text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"}`}
          >
            {label}
          </button>
        ))}
      </div>

      <ol className="mt-4 space-y-3">
        {visibleEvents.map((event) => (
          <li key={event._id} className="rounded-xl border border-slate-200 p-4 dark:border-white/10">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-extrabold text-slate-900 dark:text-white">{event.eventType.replace(/_/g, " ")}</p>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{event.candidateName || event.candidateEmail || "Candidate"} · {event.round}</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{formatTime(event.occurredAt)}</p>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                event.severity === "high" ? "bg-rose-100 text-rose-800" :
                  event.severity === "medium" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700"
              }`}>
                {event.severity} · {event.status}
              </span>
            </div>
            <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">{event.message}</p>
            {event.confidence != null ? <p className="mt-1 text-xs text-slate-500">Detection confidence: {Math.round(event.confidence * 100)}%</p> : null}
            {typeof event.reviewedBy === "object" && event.reviewedBy ? (
              <p className="mt-1 text-xs text-slate-500">
                Reviewed by {event.reviewedBy.hrName || event.reviewedBy.companyName || event.reviewedBy.email || "Recruiter"}
              </p>
            ) : null}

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

            <label className="print-hide mt-3 block text-xs font-bold text-slate-600 dark:text-slate-300">
              Recruiter review notes
              <textarea
                value={notes[event._id] || ""}
                onChange={(change) => setNotes((current) => ({ ...current, [event._id]: change.target.value }))}
                maxLength={2000}
                rows={2}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-800 outline-none focus:border-synthora-blue dark:border-white/10 dark:bg-slate-800 dark:text-white"
                placeholder="Add context for the recruiting team; avoid treating a flag as a conclusion."
              />
            </label>
            <div className="print-hide mt-2 flex flex-wrap items-center gap-2">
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
                className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-50 dark:bg-slate-800 dark:text-slate-200"
              >
                Dismiss flag
              </button>
              <button
                type="button"
                disabled={savingEventId === event._id}
                onClick={() => void saveReview(event, "pending")}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-50 dark:border-white/10 dark:text-slate-200"
              >
                Reopen review
              </button>
              <button
                type="button"
                disabled={savingEventId === event._id}
                onClick={() => void saveReview(event, event.status)}
                className="rounded-lg border border-synthora-blue/20 px-3 py-2 text-xs font-bold text-synthora-blue disabled:opacity-50 dark:text-sky-300"
              >
                Save notes
              </button>
              <span className="flex items-center gap-1 text-xs text-slate-500"><AlertTriangle className="h-3.5 w-3.5" /> Human review required</span>
            </div>
          </li>
        ))}
      </ol>
      {!isLoading && events.length > 0 && visibleEvents.length === 0 ? (
        <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-synthora-muted">No flags match this review status.</p>
      ) : null}
    </section>
  );
}
