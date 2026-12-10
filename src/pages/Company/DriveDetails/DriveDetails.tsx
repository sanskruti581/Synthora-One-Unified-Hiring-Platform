import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { Download, Mail, RefreshCw, MessageSquare, UserCheck, CalendarClock, Code2, X, ClipboardList, type LucideIcon } from "lucide-react";
import DashboardLayout from "../../../layouts/DashboardLayout";
import OralInterviewModal from "../../../components/OralInterviewModal";
import HRInterviewModal from "../../../components/HRInterviewModal";
import ProctoringTimeline from "../../../components/ProctoringTimeline";
import CodingConfigEditor, { createEmptyCodingQuestion } from "../../../components/CodingConfigEditor";
import {
  downloadDriveFile,
  getHiringDriveDetails,
  sendReminderEmails,
  selectForTechnicalAssessment,
  inviteForHRInterview,
  resendCodingInvitation,
  setCandidateFinalDecision,
  verifyDriveStudentResult,
  getDriveStudentHistory,
  downloadDriveStudentReport,
  getDriveSimulationPreview,
  updateDriveSchedule,
  updateDriveCodingConfig,
  type CodingQuestionInput,
  type DriveStats,
  type DriveStudent,
  type HiringDrive,
} from "../../../services/driveService";

const filters = ["All Students", "Pending", "In Progress", "Aptitude Completed", "Coding Completed", "Completed", "Qualified", "Rejected"] as const;

const emptyStats: DriveStats = {
  studentsInvited: 0,
  studentsLoggedIn: 0,
  studentsStarted: 0,
  studentsCompleted: 0,
  averageScore: 0,
  highestScore: 0,
  lowestScore: 0,
  qualifiedStudents: 0,
  rejectedStudents: 0,
};

export default function DriveDetails() {
  const { driveId = "" } = useParams();
  const [drive, setDrive] = useState<HiringDrive | null>(null);
  const [stats, setStats] = useState<DriveStats>(emptyStats);
  const [students, setStudents] = useState<DriveStudent[]>([]);
  const [simulationPreview, setSimulationPreview] = useState<Awaited<ReturnType<typeof getDriveSimulationPreview>>["data"] | null>(null);
  const [filter, setFilter] = useState<(typeof filters)[number]>("All Students");
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [selectedStudentForOral, setSelectedStudentForOral] = useState<{ id: string; name: string } | null>(null);
  const [selectedStudentForHR, setSelectedStudentForHR] = useState<{ id: string; name: string } | null>(null);
  const [resultStudent, setResultStudent] = useState<{ id: string; name: string } | null>(null);
  const [resultRound, setResultRound] = useState("Aptitude");
  const [resultScore, setResultScore] = useState("");
  const [resultError, setResultError] = useState("");
  const [studentHistory, setStudentHistory] = useState<Awaited<ReturnType<typeof getDriveStudentHistory>>["data"] | null>(null);
  const [invitingStudentId, setInvitingStudentId] = useState<string | null>(null);
  const [codingQuestions, setCodingQuestions] = useState<CodingQuestionInput[]>([]);

  // Coding Config Edit Modal States
  const [showCodingModal, setShowCodingModal] = useState(false);
  const [editCodingEnabled, setEditCodingEnabled] = useState(false);
  const [editCodingTimeLimit, setEditCodingTimeLimit] = useState("45");
  const [editCodingCutoff, setEditCodingCutoff] = useState("0");
  const [editAllowedLanguages, setEditAllowedLanguages] = useState<string[]>(["c", "cpp", "java", "python", "javascript"]);
  const [editCodingQuestions, setEditCodingQuestions] = useState<CodingQuestionInput[]>([]);
  const [isSavingCoding, setIsSavingCoding] = useState(false);
  const [codingEditError, setCodingEditError] = useState("");

  // Schedule Modification States
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [editExamDate, setEditExamDate] = useState("");
  const [editExamTime, setEditExamTime] = useState("");
  const [editExamEndTime, setEditExamEndTime] = useState("");
  const [editDurationMinutes, setEditDurationMinutes] = useState("");
  const [notifyStudents, setNotifyStudents] = useState(true);
  const [isUpdatingSchedule, setIsUpdatingSchedule] = useState(false);
  const [scheduleError, setScheduleError] = useState("");

  const loadDetails = async () => {
    const response = await getHiringDriveDetails(driveId);
    setDrive(response.data.drive);
    setStats(response.data.stats);
    setStudents(response.data.students);
    setCodingQuestions(response.data.codingQuestions || []);
    getDriveSimulationPreview(driveId).then((preview) => setSimulationPreview(preview.data)).catch(() => setSimulationPreview(null));
  };

  useEffect(() => {
    setIsLoading(true);
    loadDetails()
      .catch(() => setMessage("Unable to load hiring drive details."))
      .finally(() => setIsLoading(false));

    const interval = window.setInterval(() => {
      loadDetails().catch(() => undefined);
    }, 10000);

    return () => window.clearInterval(interval);
  }, [driveId]);

  const visibleStudents = useMemo(() => {
    if (filter === "All Students") return students;
    if (filter === "Pending") return students.filter((student) => student.assessmentStatus !== "Completed");
    if (filter === "In Progress") return students.filter((student) => student.assessmentStatus === "Started" || student.assessmentStatus === "In Progress");
    if (filter === "Aptitude Completed") return students.filter(s => s.roundResults?.some(r => r.roundName === "Aptitude" && r.status === "Completed") || (s.aptitudeScore !== null && s.aptitudeScore !== undefined));
    if (filter === "Coding Completed") return students.filter(s => s.roundResults?.some(r => r.roundName === "Coding" && r.status === "Completed") || (s.codingScore !== null && s.codingScore !== undefined));
    if (filter === "Completed") return students.filter((student) => student.assessmentStatus === "Completed");
    return students.filter((student) => student.result === filter);
  }, [filter, students]);

  const loggedInStudents = useMemo(() => students.filter((student) => student.assessmentStatus === "Logged In").length, [students]);
  const startedStudents = useMemo(() => students.filter((student) => student.assessmentStatus === "Started").length, [students]);
  const waitingStudents = loggedInStudents;
  const rejectedStudents = useMemo(() => students.filter((student) => student.result === "Rejected").length, [students]);
  const aptitudeStats = stats.roundStatistics?.Aptitude;

  const handleReminder = async () => {
    setMessage("");
    const response = await sendReminderEmails(driveId);
    setMessage(`${response.data.message}. Accepted by provider: ${response.data.sent}, failed: ${response.data.failed}, total: ${response.data.total}.`);
    await loadDetails();
  };

  const handleDownload = async (type: "jd" | "students-file" | "qualified" | "results" | "excel" | "report") => {
    const fallbackName = `${drive?.driveName ?? "drive"}-${type}`;
    const filename =
      type === "jd"
        ? drive?.jobDescriptionFile?.originalName ?? "job-description"
        : type === "students-file"
          ? drive?.studentFile?.originalName ?? "students"
            : type === "report"
            ? `${fallbackName}.pdf`
            : type === "excel"
              ? `${fallbackName}.xls`
            : `${fallbackName}.csv`;

    await downloadDriveFile(driveId, type, filename);
  };

  const handleTechnicalInvite = async (student: DriveStudent, forceResend = false) => {
    setMessage("");
    setInvitingStudentId(student._id);

    try {
      const response = await selectForTechnicalAssessment(driveId, student._id, forceResend);
      setMessage(`${student.studentName || student.email}: ${response.data.message || `Technical invitation email status: ${response.data.technicalAssessmentEmailStatus}.`}`);
      await loadDetails();
    } catch {
      setMessage("Unable to send the Technical Assessment invitation.");
    } finally {
      setInvitingStudentId(null);
    }
  };

  const handleHRInvite = async (student: DriveStudent, forceResend = false) => {
    setMessage("");
    setInvitingStudentId(student._id);
    try {
      const response = await inviteForHRInterview(driveId, student._id, forceResend);
      setMessage(response.data.message || `${student.studentName || student.email} invited to HR Interview.`);
      await loadDetails();
    } catch {
      setMessage("Unable to send the HR Interview invitation.");
    } finally {
      setInvitingStudentId(null);
    }
  };

  const handleCodingInviteRetry = async (student: DriveStudent) => {
    setMessage("");
    setInvitingStudentId(student._id);
    try {
      const response = await resendCodingInvitation(driveId, student._id);
      setMessage(response.data.message);
      await loadDetails();
    } catch (error: unknown) {
      const errorMessage = (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setMessage(errorMessage || "Unable to resend the Coding invitation.");
      await loadDetails();
    } finally {
      setInvitingStudentId(null);
    }
  };

  const handleFinalDecision = async (student: DriveStudent, decision: "Selected" | "Not Selected") => {
    const retryEmail = decision === "Selected"
      ? student.finalSelectionEmailStatus === "failed"
      : student.notSelectedEmailStatus === "failed";
    const candidateName = student.studentName || student.email;
    const action = retryEmail
      ? `retry the decision email to ${candidateName}`
      : `mark ${candidateName} as ${decision}`;
    if (!window.confirm(`Are you sure you want to ${action}?`)) return;

    setMessage("");
    setInvitingStudentId(student._id);
    try {
      const response = await setCandidateFinalDecision(driveId, student._id, decision, retryEmail);
      setMessage(response.data.message);
      await loadDetails();
    } catch (error: unknown) {
      const errorMessage = (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setMessage(errorMessage || `Unable to record the ${decision.toLowerCase()} decision.`);
      await loadDetails();
    } finally {
      setInvitingStudentId(null);
    }
  };

  const handleVerifyResult = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!resultStudent || !drive) return;
    const maxScore = drive.roundDefinitions?.find((round) => round.name === resultRound)?.maxMarks
      ?? (resultRound === "Aptitude" ? 30 : resultRound === "Coding" ? 50 : 10);
    try {
      setResultError("");
      await verifyDriveStudentResult(driveId, resultStudent.id, resultRound, Number(resultScore), maxScore);
      setMessage(`Verified ${resultRound} result for ${resultStudent.name}.`);
      setResultStudent(null);
      await loadDetails();
    } catch (error: unknown) {
      const errorMessage = (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setResultError(errorMessage || "Unable to save this verified score.");
    }
  };

  const openStudentHistory = async (student: DriveStudent) => {
    try {
      const response = await getDriveStudentHistory(driveId, student._id);
      setStudentHistory(response.data);
    } catch {
      setMessage("Unable to load this student's assessment history.");
    }
  };

  const openCodingModal = () => {
    if (!drive) return;
    setEditCodingEnabled(Boolean(drive.codingConfig?.enabled || drive.rounds.includes("Coding")));
    setEditCodingTimeLimit(String(drive.codingConfig?.timeLimitMinutes ?? drive.codingDurationMinutes ?? 45));
    setEditCodingCutoff(String(drive.codingCutoff ?? 0));
    setEditAllowedLanguages(
      drive.codingConfig?.allowedLanguages?.length
        ? drive.codingConfig.allowedLanguages
        : ["c", "cpp", "java", "python", "javascript"]
    );
    const mappedQuestions: CodingQuestionInput[] = codingQuestions.length > 0
      ? codingQuestions.map((q) => ({
          ...q,
          constraints: Array.isArray(q.constraints) ? (q.constraints as unknown as string[]).join("\n") : String(q.constraints || ""),
          problemStatement: q.problemStatement || q.description || "",
          instructions: q.instructions || q.description || "",
          sampleInput: q.sampleInput || "",
          sampleOutput: q.sampleOutput || "",
          sampleExplanation: q.sampleExplanation || "",
          allowedLanguages: q.allowedLanguages?.length ? q.allowedLanguages : ["c", "cpp", "java", "python", "javascript"],
          testCases: (q.testCases || []).map((tc) => ({
            input: tc.input || "",
            expectedOutput: tc.expectedOutput || "",
            isHidden: Boolean(tc.isHidden),
            weightage: Number(tc.weightage || 0),
          })),
        }))
      : [createEmptyCodingQuestion()];
    setEditCodingQuestions(mappedQuestions);
    setCodingEditError("");
    setShowCodingModal(true);
  };

  const handleSaveCodingConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingCoding(true);
    setCodingEditError("");
    try {
      await updateDriveCodingConfig(driveId, {
        codingConfig: {
          enabled: editCodingEnabled,
          allowedLanguages: editAllowedLanguages,
          timeLimitMinutes: Number(editCodingTimeLimit) || 45,
          codingCutoff: Number(editCodingCutoff) || 0,
        },
        codingQuestions: editCodingEnabled ? editCodingQuestions : [],
      });
      setMessage("Coding Round configuration and test cases updated in MongoDB!");
      setShowCodingModal(false);
      await loadDetails();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Failed to update coding configuration.";
      setCodingEditError(msg);
    } finally {
      setIsSavingCoding(false);
    }
  };

  const openScheduleModal = () => {
    if (!drive) return;
    setEditExamDate(drive.examDate || "");
    setEditExamTime(drive.examTime || "");
    setEditExamEndTime(drive.examEndTime || "");
    setEditDurationMinutes(String(drive.durationMinutes || 60));
    setNotifyStudents(true);
    setScheduleError("");
    setShowScheduleModal(true);
  };

  const handleUpdateSchedule = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!editExamTime) {
      setScheduleError("Please specify a valid start window time.");
      return;
    }
    if (!editExamDate) {
      setScheduleError("Please specify a valid exam date.");
      return;
    }

    setIsUpdatingSchedule(true);
    setScheduleError("");

    try {
      const res = await updateDriveSchedule(driveId, {
        examDate: editExamDate,
        examTime: editExamTime,
        timeZone: drive?.timeZone || "Asia/Kolkata",
        examEndTime: editExamEndTime,
        durationMinutes: Number(editDurationMinutes) || drive?.durationMinutes || 60,
        notifyStudents,
      });

      const notificationFailures = res.data.notificationFailures || [];
      const notificationSummary = notifyStudents
        ? ` Invitation emails accepted: ${res.data.notifiedStudents ?? 0}; failed: ${notificationFailures.length}.${notificationFailures.length
          ? ` Failed: ${notificationFailures.map(({ email, error }) => `${email} (${error})`).join("; ")}.`
          : ""}`
        : "";
      setMessage(`Exam schedule saved to ${editExamDate} (${editExamTime}${editExamEndTime ? ` - ${editExamEndTime}` : ""}).${notificationSummary}`);
      setShowScheduleModal(false);
      await loadDetails();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Failed to update exam schedule.";
      setScheduleError(msg);
    } finally {
      setIsUpdatingSchedule(false);
    }
  };

  if (isLoading) {
    return (
      <DashboardLayout title="Hiring Drive Details" subtitle="Loading live hiring drive information.">
        <div className="rounded-xl border border-synthora-border bg-white/95 p-6 text-sm font-semibold text-synthora-muted shadow-[0_18px_50px_rgba(15,23,42,.07)]">
          Loading drive details...
        </div>
      </DashboardLayout>
    );
  }

  if (!drive) {
    return (
      <DashboardLayout title="Hiring Drive Details" subtitle="The requested drive could not be found.">
        <Link to="/company/dashboard" className="text-sm font-bold text-synthora-blue">
          Back to dashboard
        </Link>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout title={drive.driveName} subtitle="Monitor invitations, assessment progress, scores, and final result downloads.">
      <div className="grid min-w-0 gap-6">
        {message ? (
          <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm font-bold text-sky-700 dark:border-sky-400/20 dark:bg-sky-400/10 dark:text-sky-200">
            {message}
          </div>
        ) : null}

        <section className="min-w-0 rounded-xl border border-synthora-border bg-white/95 p-5 shadow-[0_18px_50px_rgba(15,23,42,.07)] backdrop-blur dark:border-white/10 dark:bg-slate-900/90">
          <div className="grid gap-4 lg:grid-cols-3">
            <Detail label="Job Role" value={drive.jobRole} />
            {drive.driveType ? <Detail label="Drive Type" value={drive.driveType} /> : null}
            {drive.collegeName ? <Detail label="College" value={drive.collegeName} /> : null}
            {drive.location ? <Detail label="Location" value={drive.location} /> : null}
            <Detail label="Registered Students" value={String(drive.totalStudents ?? students.length)} />
            <Detail label="Status" value={drive.status} />
            <div className="rounded-xl bg-blue-50/70 p-4 relative group">
              <div className="flex items-center justify-between">
                <p className="text-xs font-extrabold uppercase text-synthora-muted">Exam Window</p>
                <button
                  type="button"
                  onClick={openScheduleModal}
                  className="inline-flex items-center gap-1 text-xs font-extrabold text-synthora-blue hover:text-synthora-blue-hover hover:underline"
                  title="Modify exam date or window times"
                >
                  <CalendarClock className="h-3.5 w-3.5" />
                  Modify Time
                </button>
              </div>
              <p className="mt-1 break-words text-sm font-bold text-synthora-text">
                {drive.examDate} | {drive.examTime} {drive.examEndTime ? `– ${drive.examEndTime}` : "(Open Window)"}
              </p>
            </div>
            <Detail label="Duration" value={`${drive.durationMinutes} minutes`} />
            <Detail label="Interview Rounds" value={drive.rounds.join(", ")} />
            <Detail label="Aptitude Cutoff" value={`${drive.aptitudeCutoff}%`} />
            {drive.rounds.includes("Coding") && (
              <Detail
                label="Coding Configuration"
                value={`${codingQuestions.length} Question(s) | ${drive.codingConfig?.timeLimitMinutes ?? drive.codingDurationMinutes ?? 45} min | Cutoff: ${drive.codingCutoff ?? 0}`}
              />
            )}
            {drive.requiredSkills && drive.requiredSkills.length > 0 && (
              <Detail label="Required Skills" value={drive.requiredSkills.join(", ")} />
            )}
            {drive.lastRegistrationDate ? <Detail label="Registration Deadline" value={drive.lastRegistrationDate} /> : null}
            <Detail label="Job Description" value={drive.jobDescriptionFile?.originalName ?? "Not uploaded"} />
            <Detail label="Uploaded Excel" value={drive.studentFile?.originalName ?? "Not uploaded"} />
          </div>

          <div className="mt-5 flex flex-wrap gap-3">
            <ActionButton label="Modify Exam Time" icon={CalendarClock} onClick={openScheduleModal} />
            <ActionButton label="Edit Coding Config" icon={Code2} onClick={openCodingModal} />
            <ActionButton label="Download JD" icon={Download} onClick={() => handleDownload("jd")} />
            <ActionButton label="Download Uploaded Excel" icon={Download} onClick={() => handleDownload("students-file")} />
            <ActionButton label="Send Reminder Email" icon={Mail} onClick={handleReminder} />
            <ActionButton label="Download Final Qualified Students" icon={Download} onClick={() => handleDownload("qualified")} />
            <ActionButton label="Download Results CSV" icon={Download} onClick={() => handleDownload("results")} />
            <ActionButton label="Download Result Excel" icon={Download} onClick={() => handleDownload("excel")} />
            <ActionButton label="Download PDF Report" icon={Download} onClick={() => handleDownload("report")} />
            <ActionButton label="View Results" icon={RefreshCw} onClick={loadDetails} />
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Stat label="Total Students" value={stats.studentsInvited} />
          <Stat label="Candidate Records" value={stats.studentsInvited} />
          {loggedInStudents > 0 ? <Stat label="Candidates with Activity" value={loggedInStudents} /> : null}
          {waitingStudents > 0 ? <Stat label="Waiting" value={waitingStudents} /> : null}
          {startedStudents > 0 ? <Stat label="Assessment Started" value={startedStudents} /> : null}
          {aptitudeStats?.passed ? <Stat label="Aptitude Passed" value={aptitudeStats.passed} /> : null}
          {aptitudeStats?.failed ? <Stat label="Aptitude Failed" value={aptitudeStats.failed} /> : null}
          {aptitudeStats && aptitudeStats.passed + aptitudeStats.failed > 0 ? <Stat label="Aptitude Scores Recorded" value={aptitudeStats.passed + aptitudeStats.failed} /> : null}
          {rejectedStudents > 0 ? <Stat label="Rejected Students" value={rejectedStudents} /> : null}
          {stats.averageScore > 0 ? <Stat label="Average Score" value={stats.averageScore} /> : null}
          {stats.highestScore > 0 ? <Stat label="Highest Score" value={stats.highestScore} /> : null}
          {stats.lowestScore > 0 ? <Stat label="Lowest Score" value={stats.lowestScore} /> : null}
        </section>

        {simulationPreview?.students.length ? <section className="rounded-xl border-2 border-amber-300 bg-amber-50/80 p-5 shadow-sm">
          <div className="mt-4 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div><h2 className="text-lg font-extrabold text-synthora-text">Simulated Round Results</h2><p className="text-sm text-synthora-muted">All 25 records show attempts in three rounds; 17 pass and 8 fail.</p></div>
            <span className="text-xs font-bold text-amber-800">Simulated</span>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <Stat label="Simulated Attempts" value={simulationPreview.stats.attempted} />
            <Stat label="Simulated Pass" value={simulationPreview.stats.passed} />
            <Stat label="Simulated Fail" value={simulationPreview.stats.failed} />
            <Stat label="Average Round Score" value={simulationPreview.stats.averageRoundScore} />
            <Stat label="Highest / Lowest" value={`${simulationPreview.stats.highestRoundScore} / ${simulationPreview.stats.lowestRoundScore}`} />
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            {drive.rounds.map((roundName) => {
              const result = simulationPreview.stats.roundStatistics[roundName];
              const title = drive.roundDefinitions?.find((round) => round.name === roundName)?.displayName || roundName;
              return <article key={roundName} className="rounded-xl border border-amber-200 bg-white p-4 dark:border-amber-400/20 dark:bg-slate-900">
                <h3 className="font-extrabold text-slate-800 dark:text-white">{title}</h3>
                <p className="mt-2 text-sm text-emerald-700">Passed: {result?.passed ?? 0} ({result?.passPercentage ?? 0}%)</p>
                <p className="text-sm text-rose-700">Failed: {result?.failed ?? 0} ({result?.failurePercentage ?? 0}%)</p>
                <p className="text-sm text-slate-600">Attempted: {result?.attempted ?? 0}</p>
              </article>;
            })}
          </div>
          <div className="mt-4 max-w-full overflow-x-auto rounded-xl border border-amber-200 bg-white dark:border-amber-400/20 dark:bg-slate-900">
            <table className="min-w-[950px] w-full text-left text-sm">
              <thead className="bg-amber-100/70 text-xs uppercase text-slate-600"><tr><th className="px-3 py-2">Student</th><th className="px-3 py-2">Aptitude (cutoff 15/30)</th><th className="px-3 py-2">Coding (cutoff 25/50)</th><th className="px-3 py-2">Interview (cutoff 5/10)</th><th className="px-3 py-2">Simulated Final</th><th className="px-3 py-2">Answers</th></tr></thead>
              <tbody className="divide-y divide-amber-100">
                {simulationPreview.students.map((student, index) => (
                  <tr key={`${student.email}-${index}`} className="align-top">
                    <td className="px-3 py-3"><b>{student.name}</b><div className="text-xs text-slate-500">{student.email}</div></td>
                    {(["Aptitude", "Coding", "Technical Oral"] as const).map((roundName) => {
                      const round = student.rounds.find((item) => item.roundName === roundName);
                      return <td key={roundName} className="px-3 py-3"><span className="font-bold">{round?.score ?? "-"}/{round?.maxScore ?? "-"}</span><div className={round?.passed ? "text-xs font-bold text-emerald-700" : "text-xs font-bold text-rose-700"}>{round?.passed ? "Pass" : "Fail"} · cutoff {round?.cutoff}</div></td>;
                    })}
                    <td className="px-3 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-extrabold ${student.finalStatus === "Pass" ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>Simulated {student.finalStatus}</span></td>
                    <td className="px-3 py-3"><details><summary className="cursor-pointer font-bold text-synthora-blue">View sample answers</summary><div className="mt-2 max-h-96 min-w-[500px] space-y-3 overflow-auto text-xs">
                      {student.rounds.map((round) => <section key={round.roundName} className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800"><h4 className="mb-2 font-extrabold">{round.roundName} — simulated answers</h4>{round.answers.map((answer, answerIndex) => <article key={answerIndex} className="mb-2 border-b border-slate-200 pb-2 last:border-0 dark:border-white/10">
                        {typeof answer.questionNumber === "number" ? <><p><b>Q{String(answer.questionNumber)}.</b> {String(answer.question || "")}</p><p>Chosen: {String(answer.selectedAnswer || "")} · Key: {String(answer.correctAnswer || "")} · {answer.isCorrect ? "Correct" : "Incorrect"}</p></> : <><p><b>{String(answer.question || "")}</b></p><pre className="mt-1 whitespace-pre-wrap">{String(answer.sourceCode || answer.submittedAnswer || "")}</pre>{answer.executionStatus ? <p>{String(answer.executionStatus)}</p> : null}</>}
                      </article>)}</section>)}
                    </div></details></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section> : null}

        <section className="rounded-xl border border-synthora-border bg-white/95 p-5 shadow-sm dark:border-white/10 dark:bg-slate-900/90">
          <h2 className="text-lg font-extrabold text-synthora-text">Round Results</h2>
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            {drive.rounds.map((roundName) => {
              const result = stats.roundStatistics?.[roundName] || { passed: 0, failed: 0, pending: students.length, passPercentage: 0, failurePercentage: 0 };
              const evaluated = result.passed + result.failed;
              const label = drive.roundDefinitions?.find((round) => round.name === roundName)?.displayName || roundName;
              return <article key={roundName} className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-slate-800">
                <h3 className="font-extrabold text-slate-800 dark:text-white">{label}</h3>
                {evaluated ? <><p className="mt-2 text-sm text-emerald-700">Passed: {result.passed} ({result.passPercentage}%)</p><p className="text-sm text-rose-700">Failed: {result.failed} ({result.failurePercentage}%)</p></> : <p className="mt-2 text-sm font-semibold text-slate-600">Not submitted</p>}
                {result.pending > 0 ? <p className="text-sm text-slate-500">Awaiting scores: {result.pending}</p> : null}
              </article>;
            })}
          </div>
        </section>

        <ProctoringTimeline assessmentId={driveId} />

        <section className="min-w-0 rounded-xl border border-synthora-border bg-white/95 p-5 shadow-[0_18px_50px_rgba(15,23,42,.07)] backdrop-blur dark:border-white/10 dark:bg-slate-900/90">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div>
              <h2 className="text-lg font-extrabold text-synthora-text">Students</h2>
              <p className="mt-1 text-sm text-synthora-muted">Live status is refreshed from MongoDB every 10 seconds.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {filters.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setFilter(item)}
                  className={`h-10 rounded-xl px-3 text-xs font-extrabold transition ${
                    filter === item
                      ? "bg-synthora-blue text-white shadow-[0_10px_22px_rgba(37,99,235,.18)]"
                      : "bg-blue-50 text-synthora-muted hover:bg-blue-100 hover:text-synthora-blue"
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 overflow-x-auto rounded-xl border border-synthora-border">
            <p className="border-b border-synthora-border bg-blue-50/70 px-4 py-2 text-xs font-semibold text-synthora-muted dark:bg-white/5 dark:text-slate-300 lg:hidden">
              Swipe horizontally to view all scores and recruiter actions.
            </p>
            <table className="min-w-[1650px] w-full text-left text-sm">
              <thead className="bg-blue-50/80 text-xs uppercase text-synthora-muted">
                <tr>
                  <th className="px-4 py-3 font-extrabold">Student</th>
                  <th className="px-4 py-3 font-extrabold">Submission</th>
                  <th className="px-4 py-3 font-extrabold">Recruitment Stage</th>
                  <th className="px-4 py-3 font-extrabold">Started At</th>
                  <th className="px-4 py-3 font-extrabold">Submitted At</th>
                  <th className="px-4 py-3 font-extrabold">Time Spent</th>
                  <th className="px-4 py-3 font-extrabold">Aptitude Score</th>
                  <th className="px-4 py-3 font-extrabold">Aptitude %</th>
                  <th className="px-4 py-3 font-extrabold">Cutoff</th>
                  <th className="px-4 py-3 font-extrabold">Apt. Result</th>
                  <th className="px-4 py-3 font-extrabold">Coding Score</th>
                  <th className="px-4 py-3 font-extrabold">Oral Score</th>
                  <th className="px-4 py-3 font-extrabold">HR Score</th>
                  <th className="px-4 py-3 font-extrabold">Violations</th>
                  <th className="px-4 py-3 font-extrabold">Final Decision</th>
                  <th className="px-4 py-3 font-extrabold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-synthora-border bg-white dark:divide-white/10 dark:bg-slate-900">
                {visibleStudents.map((student) => (
                  <tr key={student._id} className="transition hover:bg-blue-50/50 dark:hover:bg-white/5">
                    {/* Student info */}
                    <td className="px-4 py-3">
                      <p className="font-bold text-synthora-text">{student.studentName || "Student"}</p>
                      <p className="text-xs text-synthora-muted mt-0.5">{student.email}</p>
                      {!student.emailSent && student.emailError ? (
                        <p className="mt-1 max-w-xs text-[10px] font-semibold text-rose-600" title={student.emailError}>
                          Invitation email failed: {student.emailError}
                        </p>
                      ) : null}
                      <span className="inline-block mt-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-extrabold text-synthora-blue">
                        {student.currentRound ?? "Aptitude"}
                      </span>
                    </td>

                    {/* Submission status */}
                    <td className="px-4 py-3">
                      <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                        student.submissionStatus === "Submitted" ? "bg-emerald-50 text-emerald-700" :
                        student.submissionStatus === "In Progress" ? "bg-amber-50 text-amber-700" :
                        "bg-slate-100 text-slate-500"
                      }`}>
                        {student.submissionStatus ?? student.assessmentStatus}
                      </span>
                    </td>

                    <td className="px-4 py-3">
                      <span className="inline-block rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-extrabold text-indigo-700">
                        {student.recruitmentStage || student.currentRound || "Invited"}
                      </span>
                    </td>

                    {/* Started at */}
                    <td className="px-4 py-3 text-xs text-synthora-muted">
                      {student.startedAt ? formatDateTime(student.startedAt) : "-"}
                    </td>

                    {/* Submitted at */}
                    <td className="px-4 py-3 text-xs text-synthora-muted">
                      {student.completedAt ? formatDateTime(student.completedAt) : "-"}
                    </td>

                    {/* Time spent */}
                    <td className="px-4 py-3 text-xs font-semibold text-synthora-text">
                      {student.timeSpentMinutes != null ? `${student.timeSpentMinutes} min` : "-"}
                    </td>

                    {/* Aptitude score: marks obtained / total */}
                    <td className="px-4 py-3">
                      {student.aptitudeScore != null ? (
                        <span className="font-bold text-synthora-text">
                          {student.aptitudeScore}
                          {student.aptitudeMaxScore != null ? <span className="text-synthora-muted font-normal">/{student.aptitudeMaxScore}</span> : null}
                        </span>
                      ) : student.assessmentStatus === "Completed" ? (
                        <span className="text-synthora-muted">—</span>
                      ) : "-"}
                    </td>

                    {/* Aptitude percentage */}
                    <td className="px-4 py-3">
                      {student.aptitudePercentage != null ? (
                        <span className={`font-extrabold ${
                          student.aptitudePassed ? "text-emerald-600" : "text-rose-600"
                        }`}>
                          {student.aptitudePercentage}%
                        </span>
                      ) : "-"}
                    </td>

                    {/* Cutoff threshold */}
                    <td className="px-4 py-3 text-xs font-semibold text-synthora-muted">
                      {student.aptitudeCutoff != null ? `${student.aptitudeCutoff}` : drive?.aptitudeCutoff ?? "-"}
                    </td>

                    {/* Aptitude pass/fail */}
                    <td className="px-4 py-3">
                      {student.aptitudePassed === true ? (
                        <span className="inline-block rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-extrabold text-emerald-700">Passed</span>
                      ) : student.aptitudePassed === false ? (
                        <span className="inline-block rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-extrabold text-rose-700">Failed</span>
                      ) : "-"}
                    </td>

                    {/* Coding score */}
                    <td className="px-4 py-3 font-bold text-indigo-600">
                      {student.codingScore != null ? (
                        <div>
                          <span>{student.codingScore}</span>
                          <span className="ml-1.5 text-[10px] font-extrabold text-slate-500">{student.codingRoundStatus || ""}</span>
                        </div>
                      ) : "Not submitted"}
                    </td>

                    {/* Technical oral score */}
                    <td className="px-4 py-3">
                      {student.technicalOralScore != null ? (
                        <div>
                          <span className="font-bold text-sky-600">{student.technicalOralScore}/{drive.roundDefinitions?.find((round) => round.name === "Technical Oral")?.maxMarks ?? 100}</span>
                          <span className={`ml-1.5 text-[10px] font-extrabold ${
                            student.technicalOralPassed ? "text-emerald-600" : "text-rose-600"
                          }`}>
                            {student.technicalOralPassed ? "✓ Pass" : "✗ Fail"}
                          </span>
                        </div>
                      ) : "Not submitted"}
                    </td>

                    {/* HR score */}
                    <td className="px-4 py-3">
                      {student.hrScore != null ? (
                        <div>
                          <span className="font-bold text-emerald-600">{student.hrScore}/100</span>
                          <span className={`ml-1.5 text-[10px] font-extrabold ${
                            student.hrPassed ? "text-emerald-600" : "text-rose-600"
                          }`}>
                            {student.hrPassed ? "✓ Pass" : "✗ Fail"}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">{drive.rounds.includes("HR") ? "Not submitted" : "Not configured"}</span>
                      )}
                    </td>

                    {/* Round Violations */}
                    <td className="px-4 py-3 text-xs">
                      {student.roundViolations && Object.keys(student.roundViolations).length > 0 ? (
                        <div className="space-y-0.5">
                          {Object.entries(student.roundViolations).map(([roundKey, count]) => (
                            <div key={roundKey} className="font-semibold text-amber-700">
                              {roundKey}: {count}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    {/* Final result */}
                    <td className="px-4 py-3">
                      <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                        (student.finalSelectionStatus || student.result) === "Selected" ? "bg-emerald-50 text-emerald-600" :
                        (student.finalSelectionStatus || student.result) === "Not Selected" ||
                        student.result === "Rejected" ? "bg-rose-50 text-rose-600" :
                        "bg-slate-100 text-slate-600"
                      }`}>
                        {(student.finalSelectionStatus || student.result) === "Pending" ? "Not final" : student.finalSelectionStatus || student.result}
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1.5">
                        <button type="button" onClick={() => void openStudentHistory(student)} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700 transition hover:bg-slate-200">Assessment History</button>
                        <button
                          type="button"
                          onClick={() => {
                            const firstRound = drive?.rounds.find((round) => ["Aptitude", "Coding", "Technical Oral"].includes(round)) || "Aptitude";
                            setResultRound(firstRound);
                            setResultScore("");
                            setResultError("");
                            setResultStudent({ id: student._id, name: student.studentName || student.email });
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-violet-50 px-2.5 py-1 text-xs font-bold text-violet-700 transition hover:bg-violet-100"
                        >
                          Enter / Verify Score
                        </button>
                        {["failed", "sending"].includes(student.codingEmailStatus || "") && student.codingRoundStatus !== "Qualified" && student.codingStatus !== "Completed" ? (
                          <button
                            type="button"
                            onClick={() => handleCodingInviteRetry(student)}
                            disabled={invitingStudentId === student._id}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700 transition hover:bg-amber-100 disabled:opacity-60"
                          >
                            {student.codingEmailStatus === "sending" ? "Check Coding Invitation" : "Retry Coding Invitation"}
                          </button>
                        ) : null}
                        {student.codingEmailError ? (
                          <span className="max-w-56 text-xs text-rose-600" role="status">{student.codingEmailError}</span>
                        ) : null}
                        {student.technicalAssessmentEmailStatus === "failed" && student.technicalAssessmentStatus !== "Completed" ? (
                          <button
                            type="button"
                            onClick={() => handleTechnicalInvite(student, true)}
                            disabled={invitingStudentId === student._id}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700 transition hover:bg-amber-100 disabled:opacity-60"
                          >
                            Retry Technical Invitation
                          </button>
                        ) : null}
                        {canSelectForTechnical(student, drive?.rounds) && student.technicalAssessmentEmailStatus !== "failed" ? (
                          <button
                            type="button"
                            onClick={() => handleTechnicalInvite(student)}
                            disabled={invitingStudentId === student._id}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-60"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            {invitingStudentId === student._id ? "Selecting..." : "Select for Technical"}
                          </button>
                        ) : null}
                        {student.technicalOralScore !== null && student.technicalOralScore !== undefined ? (
                          <button
                            type="button"
                            onClick={() => setSelectedStudentForOral({ id: student._id, name: student.studentName || student.email })}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-50 px-2.5 py-1 text-xs font-bold text-sky-700 hover:bg-sky-100 transition shadow-sm"
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                            View Viva
                          </button>
                        ) : !canSelectForTechnical(student, drive?.rounds) ? (
                          <span className="text-xs text-slate-400">{getTechnicalActionText(student, drive?.rounds)}</span>
                        ) : null}
                        {student.hrScore !== null && student.hrScore !== undefined ? (
                          <button
                            type="button"
                            onClick={() => setSelectedStudentForHR({ id: student._id, name: student.studentName || student.email })}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700 hover:bg-indigo-100 transition shadow-sm"
                          >
                            <ClipboardList className="h-3.5 w-3.5" />
                            View HR Report
                          </button>
                        ) : drive?.rounds?.includes("HR") && canInviteHR(student, drive.rounds) && student.hrStatus === "Not Selected" && student.hrEmailStatus !== "failed" && student.result !== "Rejected" ? (
                          <button
                            type="button"
                            onClick={() => handleHRInvite(student)}
                            disabled={invitingStudentId === student._id}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700 hover:bg-indigo-100 transition"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            Invite to HR
                          </button>
                        ) : null}
                        {student.hrEmailStatus === "failed" && student.hrStatus !== "Completed" ? (
                          <button
                            type="button"
                            onClick={() => handleHRInvite(student, true)}
                            disabled={invitingStudentId === student._id}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700 transition hover:bg-amber-100 disabled:opacity-60"
                          >
                            Retry HR Invitation
                          </button>
                        ) : null}
                        {student.finalSelectionStatus === "Pending" && canFinalizeCandidate(student, drive?.rounds) ? (
                          <button
                            type="button"
                            onClick={() => handleFinalDecision(student, "Selected")}
                            disabled={invitingStudentId === student._id}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-60"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            Select Final
                          </button>
                        ) : null}
                        {student.finalSelectionStatus === "Pending" && hasCompletedAnyRound(student) && student.result !== "Rejected" ? (
                          <button
                            type="button"
                            onClick={() => handleFinalDecision(student, "Not Selected")}
                            disabled={invitingStudentId === student._id}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
                          >
                            <X className="h-3.5 w-3.5" />
                            Not Selected
                          </button>
                        ) : null}
                        {student.finalSelectionStatus === "Selected" && student.finalSelectionEmailStatus === "failed" ? (
                          <button
                            type="button"
                            onClick={() => handleFinalDecision(student, "Selected")}
                            disabled={invitingStudentId === student._id}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700 transition hover:bg-amber-100 disabled:opacity-60"
                          >
                            Retry Selection Email
                          </button>
                        ) : null}
                        {student.finalSelectionStatus === "Not Selected" && student.notSelectedEmailStatus === "failed" ? (
                          <button
                            type="button"
                            onClick={() => handleFinalDecision(student, "Not Selected")}
                            disabled={invitingStudentId === student._id}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700 transition hover:bg-amber-100 disabled:opacity-60"
                          >
                            Retry Update Email
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {studentHistory ? (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <section className="max-h-[90vh] w-full max-w-3xl space-y-4 overflow-y-auto rounded-2xl border border-synthora-border bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-4">
              <div><h3 className="text-lg font-extrabold text-synthora-text">Assessment History</h3><p className="mt-1 text-sm text-synthora-muted">{studentHistory.student.name} · {studentHistory.student.email}</p><p className="text-xs text-synthora-muted">{studentHistory.drive.driveName} · {studentHistory.drive.examDate}</p></div>
              <button type="button" onClick={() => setStudentHistory(null)} aria-label="Close" className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {(studentHistory.student.roundResults || []).map((round) => (
                <article key={round.roundName} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex items-start justify-between gap-2"><h4 className="font-extrabold text-slate-800 dark:text-white">{round.roundName}</h4><span className="text-xs font-bold text-slate-500 dark:text-slate-400">{round.status}</span></div>
                  <p className="mt-2 text-sm">Score: {round.score == null ? "Not submitted" : `${round.score}/${round.maxScore ?? "?"}`}</p>
                  <p className="text-xs text-slate-500">Evaluation: {round.evaluationStatus || "Not evaluated"}{round.verifiedAt ? ` · Verified ${formatDateTime(round.verifiedAt)}` : ""}</p>
                  {round.submission && Object.keys(round.submission as object).length > 0 ? <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-slate-50 p-2 text-[11px] dark:bg-slate-800">{JSON.stringify(round.submission, null, 2)}</pre> : <p className="mt-2 text-xs text-slate-400">No submitted answers recorded.</p>}
                </article>
              ))}
            </div>
            <div className="rounded-xl bg-slate-50 p-4 text-sm dark:bg-slate-800"><p><b>Final selection:</b> {studentHistory.student.finalSelectionStatus === "Pending" ? "Not final" : studentHistory.student.finalSelectionStatus || "Not final"}</p><p><b>Assessment result:</b> {studentHistory.student.result === "Pending" ? "Not determined" : studentHistory.student.result || "Not determined"}</p></div>
            <div className="flex justify-end gap-2"><button type="button" onClick={() => void downloadDriveStudentReport(driveId, studentHistory.student._id, studentHistory.student.name)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700">Download Student PDF</button><button type="button" onClick={() => setStudentHistory(null)} className="rounded-xl bg-synthora-blue px-4 py-2 text-sm font-bold text-white">Close</button></div>
          </section>
        </div>
      ) : null}

      {resultStudent && drive ? (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <form onSubmit={handleVerifyResult} className="w-full max-w-md space-y-4 rounded-2xl border border-synthora-border bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-extrabold text-synthora-text">Record verified result</h3>
                <p className="mt-1 text-sm text-synthora-muted">{resultStudent.name}</p>
              </div>
              <button type="button" onClick={() => setResultStudent(null)} aria-label="Close" className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
            </div>
            <label className="grid gap-1.5 text-sm font-bold text-synthora-text">
              Assessment round
              <select value={resultRound} onChange={(event) => setResultRound(event.target.value)} className="h-11 rounded-xl border border-slate-200 bg-white px-3 dark:border-white/10 dark:bg-slate-800 dark:text-white">
                {drive.rounds.filter((round) => ["Aptitude", "Coding", "Technical Oral"].includes(round)).map((round) => (
                  <option key={round} value={round}>{drive.roundDefinitions?.find((definition) => definition.name === round)?.displayName || round}</option>
                ))}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-bold text-synthora-text">
              Score (out of {drive.roundDefinitions?.find((round) => round.name === resultRound)?.maxMarks ?? (resultRound === "Aptitude" ? 30 : resultRound === "Coding" ? 50 : 10)})
              <input type="number" min="0" max={drive.roundDefinitions?.find((round) => round.name === resultRound)?.maxMarks ?? (resultRound === "Aptitude" ? 30 : resultRound === "Coding" ? 50 : 10)} step="0.01" required value={resultScore} onChange={(event) => setResultScore(event.target.value)} className="h-11 rounded-xl border border-slate-200 px-3" />
            </label>
            <p className="text-xs text-slate-500">Saving marks the score as company verified and records who verified it. Enter scores only from the actual assessment or reviewed submission.</p>
            {resultError ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700">{resultError}</p> : null}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setResultStudent(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-600">Cancel</button>
              <button type="submit" className="rounded-xl bg-synthora-blue px-4 py-2 text-sm font-bold text-white">Save verified score</button>
            </div>
          </form>
        </div>
      ) : null}

      {selectedStudentForOral ? (
        <OralInterviewModal
          driveId={driveId}
          studentId={selectedStudentForOral.id}
          studentName={selectedStudentForOral.name}
          onClose={() => setSelectedStudentForOral(null)}
        />
      ) : null}

      {selectedStudentForHR ? (
        <HRInterviewModal
          driveId={driveId}
          studentId={selectedStudentForHR.id}
          studentName={selectedStudentForHR.name}
          onClose={() => setSelectedStudentForHR(null)}
        />
      ) : null}

      {showCodingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-synthora-border bg-white p-6 shadow-2xl space-y-4 dark:border-white/10 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-synthora-border pb-3">
              <div>
                <h3 className="text-lg font-extrabold text-synthora-text">Edit Coding Round Configuration</h3>
                <p className="text-xs text-synthora-muted">{drive.driveName} • Changes persist directly to MongoDB</p>
              </div>
              <button
                type="button"
                onClick={() => setShowCodingModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {codingEditError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
                {codingEditError}
              </div>
            )}

            <form onSubmit={handleSaveCodingConfig} className="space-y-4">
              <CodingConfigEditor
                codingEnabled={editCodingEnabled}
                onToggleCoding={setEditCodingEnabled}
                codingTimeLimitMinutes={editCodingTimeLimit}
                onChangeTimeLimit={setEditCodingTimeLimit}
                codingCutoff={editCodingCutoff}
                onChangeCutoff={setEditCodingCutoff}
                allowedLanguages={editAllowedLanguages}
                onChangeAllowedLanguages={setEditAllowedLanguages}
                questions={editCodingQuestions}
                onChangeQuestions={setEditCodingQuestions}
              />

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCodingModal(false)}
                  className="h-11 rounded-xl border border-synthora-border px-5 text-xs font-bold text-synthora-muted hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingCoding}
                  className="h-11 rounded-xl bg-synthora-blue px-6 text-xs font-extrabold text-white hover:bg-synthora-blue-hover disabled:opacity-60"
                >
                  {isSavingCoding ? "Saving..." : "Save Coding Configuration"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showScheduleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-2xl border border-synthora-border bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-slate-900">
            <div className="flex items-center justify-between pb-4 border-b border-synthora-border">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-synthora-blue">
                  <CalendarClock className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-synthora-text">Modify Exam Schedule</h3>
                  <p className="text-xs text-synthora-muted">Update time & date for {drive.driveName}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowScheduleModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {scheduleError ? (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700">
                {scheduleError}
              </div>
            ) : null}

            <form onSubmit={handleUpdateSchedule} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-extrabold uppercase text-synthora-muted mb-1.5">
                  Exam Date
                </label>
                <input
                  type="date"
                  value={editExamDate}
                  onChange={(e) => setEditExamDate(e.target.value)}
                  required
                  className="w-full h-11 rounded-xl border border-synthora-border bg-white px-3.5 text-sm font-bold text-synthora-text outline-none focus:border-synthora-blue focus:ring-2 focus:ring-synthora-blue/20 dark:border-white/10 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold uppercase text-synthora-muted mb-1.5">
                  Start Window Time
                </label>
                <input
                  type="time"
                  value={editExamTime}
                  onChange={(e) => setEditExamTime(e.target.value)}
                  required
                  className="w-full h-11 rounded-xl border border-synthora-border bg-white px-3.5 text-sm font-bold text-synthora-text outline-none focus:border-synthora-blue focus:ring-2 focus:ring-synthora-blue/20 dark:border-white/10 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold uppercase text-synthora-muted mb-1.5">
                  End Window Time (Optional)
                </label>
                <input
                  type="time"
                  value={editExamEndTime}
                  onChange={(e) => setEditExamEndTime(e.target.value)}
                  className="w-full h-11 rounded-xl border border-synthora-border bg-white px-3.5 text-sm font-bold text-synthora-text outline-none focus:border-synthora-blue focus:ring-2 focus:ring-synthora-blue/20 dark:border-white/10 dark:bg-slate-800 dark:text-white"
                />
                <span className="text-[11px] text-synthora-muted mt-1 block">
                  Candidates can start anytime between Start and End times.
                </span>
              </div>

              <div>
                <label className="block text-xs font-extrabold uppercase text-synthora-muted mb-1.5">
                  Duration (Minutes)
                </label>
                <input
                  type="number"
                  min="1"
                  value={editDurationMinutes}
                  onChange={(e) => setEditDurationMinutes(e.target.value)}
                  required
                  className="w-full h-11 rounded-xl border border-synthora-border bg-white px-3.5 text-sm font-bold text-synthora-text outline-none focus:border-synthora-blue focus:ring-2 focus:ring-synthora-blue/20 dark:border-white/10 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-3.5">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyStudents}
                    onChange={(e) => setNotifyStudents(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-synthora-blue focus:ring-synthora-blue"
                  />
                  <div className="text-xs">
                    <span className="font-bold text-synthora-text block">Send updated schedule email</span>
                    <span className="text-synthora-muted">
                      Notify invited candidates of the rescheduled exam time immediately.
                    </span>
                  </div>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowScheduleModal(false)}
                  className="h-11 rounded-xl border border-synthora-border px-4 text-xs font-bold text-synthora-muted hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUpdatingSchedule}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-synthora-blue px-5 text-xs font-bold text-white shadow-[0_12px_24px_rgba(37,99,235,.20)] hover:bg-synthora-blue-hover transition disabled:opacity-50"
                >
                  {isUpdatingSchedule ? <RefreshCw className="h-4 w-4 animate-spin" /> : <CalendarClock className="h-4 w-4" />}
                  {isUpdatingSchedule ? "Updating..." : "Save Exam Schedule"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-blue-50/70 p-4 dark:bg-white/5">
      <p className="text-xs font-extrabold uppercase text-synthora-muted dark:text-slate-400">{label}</p>
      <p className="mt-1 break-words text-sm font-bold text-synthora-text dark:text-white">{value}</p>
    </div>
  );
}

function canSelectForTechnical(student: DriveStudent, driveRounds?: string[]) {
  const hasAptitudeResult = student.aptitudeScore !== null && student.aptitudeScore !== undefined;
  const technicalStatus = student.technicalAssessmentStatus ?? "Not Selected";

  if (!hasAptitudeResult || technicalStatus !== "Not Selected" || student.result === "Rejected") {
    return false;
  }

  if (driveRounds && driveRounds.includes("Coding")) {
    const codingCleared = student.roundResults?.some(
      r => r.roundName === "Coding" && (r.status === "Cleared" || r.status === "Completed")
    ) || student.currentRound === "Technical Oral" || (student.codingScore !== null && student.codingScore !== undefined);

    return Boolean(codingCleared);
  }

  return true;
}

function roundHasPassed(student: DriveStudent, round: string) {
  const normalized = round.toLowerCase().replace(/[^a-z]/g, "");
  if (normalized.includes("aptitude")) return student.aptitudePassed === true;
  if (normalized.includes("coding")) return student.codingPassed === true;
  if (normalized.includes("technical") || normalized.includes("oral") || normalized.includes("viva")) {
    return student.technicalOralPassed === true;
  }
  if (normalized.includes("hr")) return student.hrPassed === true;
  return false;
}

function canFinalizeCandidate(student: DriveStudent, driveRounds?: string[]) {
  return Boolean(driveRounds?.length && driveRounds.every((round) => roundHasPassed(student, round)));
}

function canInviteHR(student: DriveStudent, driveRounds: string[]) {
  const hrIndex = driveRounds.findIndex((round) => {
    const normalized = round.toLowerCase().replace(/[^a-z]/g, "");
    return normalized.includes("hr");
  });
  return hrIndex >= 0 && driveRounds.slice(0, hrIndex).every((round) => roundHasPassed(student, round));
}

function hasCompletedAnyRound(student: DriveStudent) {
  return Boolean(
    student.aptitudePassed !== null && student.aptitudePassed !== undefined ||
    student.codingScore !== null && student.codingScore !== undefined ||
    student.technicalOralScore !== null && student.technicalOralScore !== undefined ||
    student.hrScore !== null && student.hrScore !== undefined
  );
}

function getTechnicalActionText(student: DriveStudent, driveRounds?: string[]) {
  if (student.technicalAssessmentStatus === "Completed") {
    return "Completed";
  }

  if (student.technicalAssessmentStatus === "Expired") {
    return "Expired";
  }

  if (student.technicalAssessmentStatus && student.technicalAssessmentStatus !== "Not Selected") {
    return "Invited";
  }

  if (student.result === "Rejected") {
    return "Not eligible";
  }

  const hasAptitudeResult = student.aptitudeScore !== null && student.aptitudeScore !== undefined;
  if (!hasAptitudeResult) {
    return "Awaiting aptitude";
  }

  if (driveRounds && driveRounds.includes("Coding")) {
    const codingCleared = student.roundResults?.some(
      r => r.roundName === "Coding" && (r.status === "Cleared" || r.status === "Completed")
    ) || student.currentRound === "Technical Oral" || (student.codingScore !== null && student.codingScore !== undefined);

    if (!codingCleared) {
      return "Awaiting coding";
    }
  }

  return "Eligible";
}

function getTechnicalStatusClass(status?: string) {
  if (status === "Completed") {
    return "bg-emerald-50 text-emerald-600";
  }

  if (status === "Active" || status === "In Progress") {
    return "bg-sky-50 text-sky-600";
  }

  if (status === "Shortlisted") {
    return "bg-amber-50 text-amber-600";
  }

  if (status === "Expired") {
    return "bg-rose-50 text-rose-600";
  }

  return "bg-slate-100 text-slate-600";
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-synthora-border bg-white/95 p-5 shadow-[0_14px_35px_rgba(15,23,42,.06)] dark:border-white/10 dark:bg-slate-900/90">
      <p className="text-2xl font-extrabold text-synthora-text dark:text-white">{value}</p>
      <p className="mt-1 text-sm font-semibold text-synthora-muted dark:text-slate-300">{label}</p>
    </div>
  );
}

function ActionButton({ label, icon: Icon, onClick }: { label: string; icon: LucideIcon; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-synthora-blue px-4 text-sm font-bold text-white shadow-[0_12px_24px_rgba(37,99,235,.20)] transition hover:bg-synthora-blue-hover"
    >
      <Icon className="h-4 w-4" />
      {label}
    </button>
  );
}

function formatDate(value?: string) {
  return value ? new Date(value).toLocaleString() : "-";
}

function formatDateTime(value?: string) {
  if (!value) return "-";
  const d = new Date(value);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) +
    " " +
    d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
}
