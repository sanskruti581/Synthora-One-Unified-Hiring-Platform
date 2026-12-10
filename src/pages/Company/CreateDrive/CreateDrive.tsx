import { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { AlertCircle, CalendarDays, CheckCircle2, Clock3, FileText, Loader2, Sparkles, Timer, UploadCloud, X } from "lucide-react";
import DashboardLayout from "../../../layouts/DashboardLayout";
import FormField from "../../../components/FormField";
import CodingConfigEditor, { createEmptyCodingQuestion } from "../../../components/CodingConfigEditor";
import {
  createHiringDrive,
  type CodingQuestionInput,
  type HRInterviewConfigPayload,
  type InvitationEmailReport,
} from "../../../services/driveService";

const rounds = ["Aptitude", "Coding", "Technical Oral", "HR"];
const hrQuestionCategories = [
  "Technical Questions",
  "Behavioural Questions",
  "Situational Questions",
  "Communication Skills",
  "Problem-Solving Questions",
  "Teamwork and Collaboration",
  "Leadership and Decision-Making",
  "Project-Based Questions",
  "General HR Questions",
];
const defaultHrQuestionCategories = [
  "Behavioural Questions",
  "Situational Questions",
  "Communication Skills",
  "Teamwork and Collaboration",
  "General HR Questions",
];

const initialDrive = {
  driveName: "",
  jobRole: "",
  requiredSkillsText: "",
  jobDescription: null as File | null,
  studentFile: null as File | null,
  examDate: "",
  examTime: "",
  examEndTime: "",
  durationMinutes: "",
  rounds: ["Aptitude", "Coding", "Technical Oral", "HR"],
  aptitudeCutoff: "",
  technicalOralCutoff: "60",
  hrCutoff: "60",
  hrInterviewConfig: {
    questionCategories: defaultHrQuestionCategories,
    numberOfQuestions: "8",
    difficulty: "Medium" as HRInterviewConfigPayload["difficulty"],
    includeTechnicalQuestions: false,
    includeBehaviouralQuestions: true,
  },
};

export default function CreateDrive() {
  const navigate = useNavigate();
  const browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
  const [drive, setDrive] = useState(initialDrive);
  const [codingTimeLimitMinutes, setCodingTimeLimitMinutes] = useState("45");
  const [codingCutoff, setCodingCutoff] = useState("0");
  const [allowedLanguages, setAllowedLanguages] = useState<string[]>(["c", "cpp", "java", "python", "javascript"]);
  const [codingQuestions, setCodingQuestions] = useState<CodingQuestionInput[]>([createEmptyCodingQuestion()]);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdDrive, setCreatedDrive] = useState<{
    id: string;
    driveName: string;
    jobRole: string;
    studentsInvited: number;
    emailReport: InvitationEmailReport;
  } | null>(null);

  const codingEnabled = drive.rounds.includes("Coding");
  const failedInvitations = createdDrive?.emailReport.invitations.filter((invitation) => invitation.status === "failed") ?? [];

  const updateDrive = <TKey extends keyof typeof drive>(field: TKey, value: (typeof drive)[TKey]) => {
    setDrive((current) => ({ ...current, [field]: value }));
  };

  const toggleRound = (round: string) => {
    setDrive((current) => ({
      ...current,
      rounds: current.rounds.includes(round) ? current.rounds.filter((item) => item !== round) : [...current.rounds, round],
    }));
  };

  const setCodingEnabled = (enabled: boolean) => {
    setDrive((current) => {
      const hasCoding = current.rounds.includes("Coding");
      if (enabled && !hasCoding) {
        return { ...current, rounds: [...current.rounds, "Coding"] };
      }
      if (!enabled && hasCoding) {
        return { ...current, rounds: current.rounds.filter((r) => r !== "Coding") };
      }
      return current;
    });
  };

  const validateBeforePublish = (): string | null => {
    if (!drive.driveName.trim() || !drive.jobRole.trim()) {
      return "Drive name and job role are required.";
    }
    if (!drive.jobDescription) {
      return "Please upload the Job Description document.";
    }
    if (!drive.studentFile) {
      return "Please upload the Student Excel/CSV file.";
    }
    if (drive.rounds.length === 0) {
      return "Please select at least one interview round.";
    }
    if (drive.rounds.includes("HR")) {
      const questionCount = Number(drive.hrInterviewConfig.numberOfQuestions);
      if (drive.hrInterviewConfig.questionCategories.length === 0) {
        return "Select at least one HR interview question category.";
      }
      if (!Number.isInteger(questionCount) || questionCount < 1 || questionCount > 20) {
        return "HR interview question count must be between 1 and 20.";
      }
    }
    if (codingEnabled) {
      if (allowedLanguages.length === 0) {
        return "Select at least one allowed programming language for the Coding Round.";
      }
      if (Number(codingTimeLimitMinutes) < 5) {
        return "Coding time limit must be at least 5 minutes.";
      }
      if (codingQuestions.length === 0) {
        return "Add at least one coding question when Coding Round is enabled.";
      }
      for (let i = 0; i < codingQuestions.length; i++) {
        const q = codingQuestions[i];
        const prefix = `Coding Question ${i + 1}`;
        if (!q.title.trim()) return `${prefix}: Title is required.`;
        if (!q.problemStatement.trim()) return `${prefix}: Problem statement is required.`;
        if (!q.inputFormat.trim()) return `${prefix}: Input format is required.`;
        if (!q.outputFormat.trim()) return `${prefix}: Output format is required.`;
        if (!q.constraints.trim()) return `${prefix}: Constraints are required.`;
        if (!q.sampleOutput.trim()) return `${prefix}: Sample output is required.`;
        if (!q.allowedLanguages.length) return `${prefix}: Select at least one allowed language.`;
        if (!q.marks || q.marks <= 0) return `${prefix}: Maximum marks must be greater than 0.`;
        if (!q.testCases.length) return `${prefix}: Add at least one test case.`;
        for (let j = 0; j < q.testCases.length; j++) {
          if (!q.testCases[j].expectedOutput.trim()) {
            return `${prefix}, Test Case ${j + 1}: Expected output is required.`;
          }
        }
      }
    }
    return null;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSuccess(false);
    setError("");

    const validationError = validateBeforePublish();
    if (validationError) {
      setError(validationError);
      return;
    }

    try {
      setIsSubmitting(true);
      const requiredSkills = drive.requiredSkillsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const maxMarks = codingQuestions.reduce((sum, q) => sum + (Number(q.marks) || 0), 0);

      const res = await createHiringDrive({
        driveName: drive.driveName,
        jobRole: drive.jobRole,
        jobDescription: drive.jobDescription,
        studentFile: drive.studentFile,
        examDate: drive.examDate,
        examTime: drive.examTime,
        examEndTime: drive.examEndTime,
        durationMinutes: drive.durationMinutes,
        rounds: drive.rounds,
        aptitudeCutoff: drive.aptitudeCutoff,
        technicalOralCutoff: drive.technicalOralCutoff,
        hrCutoff: drive.hrCutoff,
        hrInterviewConfig: {
          ...drive.hrInterviewConfig,
          numberOfQuestions: Number(drive.hrInterviewConfig.numberOfQuestions),
        },
        requiredSkills,
        codingConfig: {
          enabled: codingEnabled,
          allowedLanguages,
          timeLimitMinutes: Number(codingTimeLimitMinutes) || 45,
          codingCutoff: Number(codingCutoff) || 0,
          maxMarks,
        },
        codingQuestions: codingEnabled ? codingQuestions : [],
        timeZone: browserTimeZone,
      });
      const created = res.data?.drive;
      setCreatedDrive({
        id: created?._id || "",
        driveName: created?.driveName || drive.driveName,
        jobRole: created?.jobRole || drive.jobRole,
        studentsInvited: res.data?.studentsInvited ?? 0,
        emailReport: res.data.emailReport,
      });
      setSuccess(true);
    } catch (err: unknown) {
      const responseData = axios.isAxiosError<{
        message?: string;
        drive?: { _id?: string; driveName?: string; jobRole?: string };
        studentsInvited?: number;
        emailReport?: InvitationEmailReport;
      }>(err)
        ? err.response?.data
        : undefined;

      if (responseData?.drive && responseData.emailReport) {
        setCreatedDrive({
          id: responseData.drive._id || "",
          driveName: responseData.drive.driveName || drive.driveName,
          jobRole: responseData.drive.jobRole || drive.jobRole,
          studentsInvited: responseData.studentsInvited ?? 0,
          emailReport: responseData.emailReport,
        });
        setSuccess(true);
        return;
      }

      const invalidRecipients = responseData?.emailReport?.invitations
        .filter((invitation) => invitation.status === "failed")
        .map((invitation) => `${invitation.email}: ${invitation.error || invitation.reason || "Invalid email"}`) ?? [];
      setError([
        responseData?.message || "Could not schedule the drive. Please login as a company and make sure the backend is running.",
        ...invalidRecipients,
      ].join(" "));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <DashboardLayout
      title="Create Hiring Drive"
      subtitle="Configure role requirements, student invitations, aptitude, coding problems & test cases, technical oral, and HR interview rounds."
    >
      {/* Prominent Success Modal */}
      {success && createdDrive && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md animate-in fade-in duration-200">
          <div className="relative w-full max-w-lg rounded-3xl border border-emerald-500/30 bg-white p-6 shadow-2xl dark:bg-slate-900 sm:p-8 text-center">
            <button
              type="button"
              onClick={() => {
                setSuccess(false);
                setCreatedDrive(null);
                setDrive(initialDrive);
                setCodingQuestions([createEmptyCodingQuestion()]);
              }}
              className="absolute top-5 right-5 rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
            >
              <X className="h-5 w-5" />
            </button>

            <div className={`mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl ${failedInvitations.length ? "bg-amber-500/10 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400" : "bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400"}`}>
              {failedInvitations.length
                ? <AlertCircle className="h-10 w-10" />
                : <CheckCircle2 className="h-10 w-10 animate-bounce" />}
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-black uppercase tracking-wider text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" /> Confirmation
            </span>

            <h2 className="mt-3 text-2xl font-black text-slate-950 dark:text-white">
              {failedInvitations.length ? "Drive Created — Invitation Issues" : "Hiring Drive Created Successfully!"}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {failedInvitations.length
                ? "The drive was saved, but some invitation emails were not accepted. Review the failed addresses below and correct the email configuration or candidate data before resending."
                : "The drive and its configurations were saved. All invitation emails were accepted by the configured email provider."}
            </p>

            <div className="my-5 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left dark:border-white/10 dark:bg-white/5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Drive Details</p>
              <p className="mt-1 text-base font-extrabold text-slate-950 dark:text-white">{createdDrive.driveName}</p>
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                Job Role: <span className="font-bold text-sky-600 dark:text-sky-400">{createdDrive.jobRole}</span>
              </p>
              <p className={`mt-2 text-xs font-bold ${failedInvitations.length ? "text-amber-700 dark:text-amber-300" : "text-emerald-600 dark:text-emerald-400"} flex items-center gap-1.5`}>
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {createdDrive.emailReport.sent} invitation emails accepted; {createdDrive.emailReport.failed} failed or invalid
              </p>
              {createdDrive.emailReport.invitations.length > 0 ? (
                <ul className="mt-3 max-h-36 space-y-1 overflow-y-auto border-t border-slate-200 pt-2 text-xs">
                  {createdDrive.emailReport.invitations.map((invitation, index) => (
                    <li
                      key={`${invitation.email}-${index}`}
                      className={invitation.status === "sent" ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}
                    >
                      <span className="font-bold">{invitation.email}</span>: {invitation.status === "sent"
                        ? "accepted by email provider"
                        : invitation.error || invitation.reason || "Email could not be sent"}
                    </li>
                  ))}
                </ul>
              ) : null}
              {createdDrive.studentsInvited > 0 ? (
                <p className="mt-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {createdDrive.studentsInvited} candidate record(s) processed
                </p>
              ) : null}
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              {createdDrive.id ? (
                <button
                  type="button"
                  onClick={() => navigate(`/company/drives/${createdDrive.id}`)}
                  className="flex-1 inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-sky-600 px-5 text-sm font-extrabold text-white transition hover:bg-sky-500 shadow-lg shadow-sky-600/25"
                >
                  View Drive Details
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setSuccess(false);
                  setCreatedDrive(null);
                  setDrive(initialDrive);
                  setCodingQuestions([createEmptyCodingQuestion()]);
                }}
                className="flex-1 inline-flex h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-bold text-slate-700 transition hover:bg-slate-100 dark:border-white/15 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/20"
              >
                Create Another Drive
              </button>
            </div>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="create-drive-form grid gap-6 rounded-2xl border border-synthora-border bg-white/95 p-5 shadow-[0_18px_50px_rgba(15,23,42,.07)] backdrop-blur sm:p-7">
        {error ? (
          <div className="flex items-start gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-sm font-extrabold text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 shadow-sm">
            <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="font-black">Validation / Drive Creation Error</p>
              <p className="font-medium text-xs mt-0.5">{error}</p>
            </div>
            <button type="button" onClick={() => setError("")} className="text-rose-500 hover:text-rose-700">
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : null}

        <div className="grid gap-5 lg:grid-cols-2">
          <FormField label="Drive Name" value={drive.driveName} onChange={(event) => updateDrive("driveName", event.target.value)} placeholder="Campus Hiring 2026" required />
          <FormField label="Job Role" value={drive.jobRole} onChange={(event) => updateDrive("jobRole", event.target.value)} placeholder="MERN Stack Developer" required />
          <div className="lg:col-span-2">
            <FormField
              label="Required Technical Skills (comma-separated, used for AI Technical & HR Interviews)"
              value={drive.requiredSkillsText}
              onChange={(event) => updateDrive("requiredSkillsText", event.target.value)}
              placeholder="React, Node.js, MongoDB, TypeScript, REST APIs, Data Structures"
            />
          </div>

          <label className="grid gap-2">
            <span className="text-sm font-semibold text-synthora-text">Job Description Upload (PDF/DOCX/TXT)</span>
            <span className="flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-synthora-border bg-blue-50/60 px-4 py-5 text-center transition hover:border-synthora-cyan hover:bg-blue-50">
              <UploadCloud className="h-7 w-7 text-synthora-cyan" />
              <span className="mt-2 text-sm font-bold text-synthora-text">{drive.jobDescription?.name ?? "Upload job description"}</span>
              <input type="file" accept=".pdf,.doc,.docx,.txt" className="sr-only" onChange={(event) => updateDrive("jobDescription", event.target.files?.[0] ?? null)} required />
            </span>
          </label>

          <label className="grid gap-2">
            <span className="text-sm font-semibold text-synthora-text">Student Excel Upload (.xlsx or .csv)</span>
            <span className="flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-synthora-border bg-blue-50/60 px-4 py-5 text-center transition hover:border-synthora-cyan hover:bg-blue-50">
              <FileText className="h-7 w-7 text-synthora-blue" />
              <span className="mt-2 text-sm font-bold text-synthora-text">{drive.studentFile?.name ?? "Upload student sheet"}</span>
              <input type="file" accept=".xlsx,.csv" className="sr-only" onChange={(event) => updateDrive("studentFile", event.target.files?.[0] ?? null)} required />
            </span>
          </label>

          <FormField label="Exam Date" type="date" value={drive.examDate} onChange={(event) => updateDrive("examDate", event.target.value)} icon={<CalendarDays className="h-5 w-5" />} required />
          <FormField label={`Start Window Time (${browserTimeZone})`} type="time" value={drive.examTime} onChange={(event) => updateDrive("examTime", event.target.value)} icon={<Clock3 className="h-5 w-5" />} required />
          <FormField label={`End Window Time (${browserTimeZone})`} type="time" value={drive.examEndTime} onChange={(event) => updateDrive("examEndTime", event.target.value)} icon={<Clock3 className="h-5 w-5" />} required />
          <FormField label="Aptitude Duration (Minutes)" type="number" min="1" value={drive.durationMinutes} onChange={(event) => updateDrive("durationMinutes", event.target.value)} icon={<Timer className="h-5 w-5" />} required />
          <FormField label="Aptitude Cutoff (%)" type="number" min="0" max="100" value={drive.aptitudeCutoff} onChange={(event) => updateDrive("aptitudeCutoff", event.target.value)} required />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Technical Oral Cutoff (%)" type="number" min="0" max="100" value={drive.technicalOralCutoff} onChange={(event) => updateDrive("technicalOralCutoff", event.target.value)} required />
            <FormField label="HR Interview Cutoff (%)" type="number" min="0" max="100" value={drive.hrCutoff} onChange={(event) => updateDrive("hrCutoff", event.target.value)} required />
          </div>
        </div>

        <fieldset className="rounded-xl border border-synthora-border bg-blue-50/60 p-4">
          <legend className="px-2 text-sm font-extrabold text-synthora-text">Interview Rounds</legend>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 md:grid-cols-4">
            {rounds.map((round) => (
              <label key={round} className="flex items-center gap-3 rounded-xl border border-synthora-border bg-white p-4 text-sm font-bold text-synthora-text transition hover:border-synthora-cyan">
                <input type="checkbox" checked={drive.rounds.includes(round)} onChange={() => toggleRound(round)} className="h-4 w-4 rounded border-synthora-border text-synthora-blue focus:ring-synthora-blue" />
                {round}
              </label>
            ))}
          </div>
        </fieldset>

        {drive.rounds.includes("HR") ? (
          <fieldset className="rounded-xl border border-synthora-border bg-indigo-50/60 p-4">
            <legend className="px-2 text-sm font-extrabold text-synthora-text">HR Interview Configuration</legend>
            <p className="mt-1 text-xs text-synthora-muted">Choose the question categories and interview preferences for candidates invited to the HR round.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {hrQuestionCategories.map((category) => (
                <label key={category} className="flex items-center gap-3 rounded-xl border border-synthora-border bg-white p-3 text-sm font-semibold text-synthora-text">
                  <input
                    type="checkbox"
                    checked={drive.hrInterviewConfig.questionCategories.includes(category)}
                    onChange={(event) => {
                      const selected = event.target.checked;
                      const questionCategories = selected
                        ? [...drive.hrInterviewConfig.questionCategories, category]
                        : drive.hrInterviewConfig.questionCategories.filter((item) => item !== category);
                      setDrive((current) => ({
                        ...current,
                        hrInterviewConfig: {
                          ...current.hrInterviewConfig,
                          questionCategories,
                          includeTechnicalQuestions: category === "Technical Questions"
                            ? selected
                            : current.hrInterviewConfig.includeTechnicalQuestions,
                          includeBehaviouralQuestions: category === "Behavioural Questions"
                            ? selected
                            : current.hrInterviewConfig.includeBehaviouralQuestions,
                        },
                      }));
                    }}
                    className="h-4 w-4 rounded border-synthora-border text-synthora-blue focus:ring-synthora-blue"
                  />
                  {category}
                </label>
              ))}
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <FormField
                label="Number of Questions"
                type="number"
                min="1"
                max="20"
                value={drive.hrInterviewConfig.numberOfQuestions}
                onChange={(event) => setDrive((current) => ({
                  ...current,
                  hrInterviewConfig: { ...current.hrInterviewConfig, numberOfQuestions: event.target.value },
                }))}
                required
              />
              <label className="grid gap-2">
                <span className="text-sm font-semibold text-synthora-text">Difficulty</span>
                <select
                  value={drive.hrInterviewConfig.difficulty}
                  onChange={(event) => setDrive((current) => ({
                    ...current,
                    hrInterviewConfig: {
                      ...current.hrInterviewConfig,
                      difficulty: event.target.value as HRInterviewConfigPayload["difficulty"],
                    },
                  }))}
                  className="h-11 rounded-xl border border-synthora-border bg-white px-3 text-sm text-synthora-text"
                >
                  {["Easy", "Medium", "Hard"].map((difficulty) => <option key={difficulty}>{difficulty}</option>)}
                </select>
              </label>
              <label className="flex items-center gap-3 rounded-xl border border-synthora-border bg-white px-3 py-2 text-sm font-semibold text-synthora-text">
                <input
                  type="checkbox"
                  checked={drive.hrInterviewConfig.includeTechnicalQuestions}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    setDrive((current) => ({
                      ...current,
                      hrInterviewConfig: {
                        ...current.hrInterviewConfig,
                        includeTechnicalQuestions: checked,
                        questionCategories: checked
                          ? Array.from(new Set([...current.hrInterviewConfig.questionCategories, "Technical Questions"]))
                          : current.hrInterviewConfig.questionCategories.filter((category) => category !== "Technical Questions"),
                      },
                    }));
                  }}
                  className="h-4 w-4 rounded border-synthora-border text-synthora-blue focus:ring-synthora-blue"
                />
                Include technical questions
              </label>
              <label className="flex items-center gap-3 rounded-xl border border-synthora-border bg-white px-3 py-2 text-sm font-semibold text-synthora-text">
                <input
                  type="checkbox"
                  checked={drive.hrInterviewConfig.includeBehaviouralQuestions}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    setDrive((current) => ({
                      ...current,
                      hrInterviewConfig: {
                        ...current.hrInterviewConfig,
                        includeBehaviouralQuestions: checked,
                        questionCategories: checked
                          ? Array.from(new Set([...current.hrInterviewConfig.questionCategories, "Behavioural Questions"]))
                          : current.hrInterviewConfig.questionCategories.filter((category) => category !== "Behavioural Questions"),
                      },
                    }));
                  }}
                  className="h-4 w-4 rounded border-synthora-border text-synthora-blue focus:ring-synthora-blue"
                />
                Include behavioural questions
              </label>
            </div>
          </fieldset>
        ) : null}

        <CodingConfigEditor
          codingEnabled={codingEnabled}
          onToggleCoding={setCodingEnabled}
          codingTimeLimitMinutes={codingTimeLimitMinutes}
          onChangeTimeLimit={setCodingTimeLimitMinutes}
          codingCutoff={codingCutoff}
          onChangeCutoff={setCodingCutoff}
          allowedLanguages={allowedLanguages}
          onChangeAllowedLanguages={setAllowedLanguages}
          questions={codingQuestions}
          onChangeQuestions={setCodingQuestions}
        />

        <button
          type="submit"
          disabled={isSubmitting}
          className="h-12 inline-flex items-center justify-center gap-2 rounded-xl bg-synthora-blue px-6 text-sm font-extrabold text-white shadow-[0_14px_30px_rgba(37,99,235,.24)] transition hover:-translate-y-0.5 hover:bg-synthora-blue-hover disabled:cursor-not-allowed disabled:opacity-70"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              Scheduling Hiring Drive...
            </>
          ) : (
            "Schedule Hiring Drive"
          )}
        </button>
      </form>
    </DashboardLayout>
  );
}
