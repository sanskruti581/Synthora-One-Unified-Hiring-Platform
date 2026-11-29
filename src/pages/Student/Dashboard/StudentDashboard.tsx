import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  PlayCircle,
  CalendarDays,
  Clock3,
  Building2,
  BriefcaseBusiness,
  CheckCircle2,
  LockKeyhole,
  UploadCloud,
  Github,
  Sparkles,
  Loader2,
} from "lucide-react";
import { motion } from "framer-motion";
import ThemeToggle from "../../../components/ThemeToggle";
import { useCountdown } from "../../../hooks/useCountdown";
import {
  getStudentDashboard,
  getStudentProfile,
  startStudentAssessment,
  updateStudentProfile,
  type StudentDashboardData,
  type StudentProfileData,
} from "../../../services/studentService";
import logo from "../../../../images/logo.png";

export default function StudentDashboard() {
  const navigate = useNavigate();
  const [assessment, setAssessment] = useState<StudentDashboardData | null>(null);
  const [profile, setProfile] = useState<StudentProfileData | null>(null);
  const [skillsInput, setSkillsInput] = useState("");
  const [githubUrl, setGithubUrl] = useState("");
  const [projectsSummary, setProjectsSummary] = useState("");
  const [experienceSummary, setExperienceSummary] = useState("");
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [message, setMessage] = useState("");

  const assessmentStatus = assessment?.assessmentStatus ?? "Pending";
  const examStartAt = assessment?.examStartAt ?? (assessment ? `${assessment.examDate}T${assessment.examTime}:00` : new Date().toISOString());
  const examEndAt = assessment?.examEndAt ?? (assessment ? (
    assessment.examEndTime
      ? `${assessment.examDate}T${assessment.examEndTime}:00`
      : new Date(new Date(examStartAt).getTime() + Math.max(Number(assessment.durationMinutes || 60), 360) * 60 * 1000).toISOString()
  ) : new Date().toISOString());
  const countdown = useCountdown(examStartAt);
  const now = Date.now();
  const isCompleted = assessmentStatus.toLowerCase() === "completed";
  const isStarted = ["started", "in_progress", "in progress", "in-progress"].includes(assessmentStatus.toLowerCase());
  const hasCodingRound = Boolean(assessment?.rounds?.includes("Coding"));
  const isCodingCompleted = assessment?.codingStatus === "Completed";
  const isCodingRound = assessment?.currentRound === "Coding";
  const codingStartsAt = assessment?.codingAccessStartsAt;
  const codingExpiresAt = assessment?.codingAccessExpiresAt;
  const isCodingExpired = Boolean(codingExpiresAt && now > new Date(codingExpiresAt).getTime() && !isCodingCompleted);
  const isWithinCodingWindow = !codingStartsAt || !codingExpiresAt || (
    now >= new Date(codingStartsAt).getTime() && now <= new Date(codingExpiresAt).getTime()
  );
  const canStartCoding = isCodingRound && !isCodingCompleted && !isCodingExpired && isWithinCodingWindow;

  const hasTechnicalRound = Boolean(assessment?.rounds?.includes("Technical Oral"));
  const technicalStatus = assessment?.technicalAssessmentStatus ?? "Not Selected";
  const technicalStartsAt = assessment?.technicalAssessmentAccessStartsAt;
  const technicalExpiresAt = assessment?.technicalAssessmentAccessExpiresAt;
  const isTechnicalCompleted = technicalStatus === "Completed" || assessment?.technicalOralStatus === "Completed";
  const isTechnicalExpired = technicalStatus === "Expired" || Boolean(technicalExpiresAt && now > new Date(technicalExpiresAt).getTime() && !isTechnicalCompleted);
  const isWithinTechnicalWindow = Boolean(
    technicalStartsAt &&
    technicalExpiresAt &&
    now >= new Date(technicalStartsAt).getTime() &&
    now <= new Date(technicalExpiresAt).getTime(),
  );
  const canStartTechnical =
    hasTechnicalRound &&
    !isTechnicalCompleted &&
    !isTechnicalExpired &&
    isWithinTechnicalWindow;

  const hasHRRound = Boolean(assessment?.rounds?.includes("HR"));
  const hrStatus = assessment?.hrStatus ?? "Not Selected";
  const isHRCompleted = hrStatus === "Completed" ||
    Boolean(assessment?.roundResults?.some((result) => result.roundName === "HR" && result.status === "Completed"));
  const isHRExpired = hrStatus === "Expired" || Boolean(assessment?.hrAccessExpiresAt && now > new Date(assessment.hrAccessExpiresAt).getTime() && !isHRCompleted);
  const canStartHR =
    hasHRRound &&
    assessment?.currentRound === "HR" &&
    !isHRCompleted &&
    !isHRExpired;

  const isFinalCompleted =
    (isCompleted &&
      (!hasCodingRound || isCodingCompleted) &&
      (!hasTechnicalRound || isTechnicalCompleted) &&
      (!hasHRRound || isHRCompleted));
  const isClosed = isCodingRound
    ? isCodingExpired
    : Boolean(assessment && !isCompleted && now >= new Date(examEndAt).getTime());
  const canStartNow =
    Boolean(assessment) &&
    assessment?.assessmentStatus === "Logged In" &&
    now >= new Date(examStartAt).getTime() &&
    now < new Date(examEndAt).getTime();
  const heading = useMemo(() => getDashboardHeading(assessmentStatus), [assessmentStatus]);

  useEffect(() => {
    getStudentDashboard()
      .then((response) => setAssessment(response.data))
      .catch(() => setMessage("Unable to load assessment details. Please login again from your invitation."));

    getStudentProfile()
      .then((response) => {
        setProfile(response.data);
        setSkillsInput((response.data.skills || []).join(", "));
        setGithubUrl(response.data.githubUrl || "");
        setProjectsSummary(response.data.projectsSummary || "");
        setExperienceSummary(response.data.experienceSummary || "");
      })
      .catch(() => undefined);
  }, []);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMessage("");
    try {
      const skills = skillsInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await updateStudentProfile({
        skills,
        githubUrl: githubUrl.trim(),
        projectsSummary: projectsSummary.trim(),
        experienceSummary: experienceSummary.trim(),
        resumeFile,
      });
      setProfile(res.data.profile);
      setResumeFile(null);
      setProfileMessage("Profile, resume, and GitHub repositories saved for AI Technical & HR interviews.");
    } catch {
      setProfileMessage("Failed to save profile. Please try again.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleStart = async () => {
    if (assessment?.currentRound === "Technical Oral" && assessment?.technicalOralStatus !== "Completed" && assessment.driveId) {
      if (!canStartTechnical) {
        setMessage(isTechnicalExpired ? "The Technical Assessment access window has expired." : "The Technical Assessment is not available yet.");
        return;
      }
      navigate(`/assessment/${assessment.driveId}/oral`);
      return;
    }

    if (assessment?.currentRound === "Coding" && assessment.driveId) {
      navigate(`/coding/${assessment.driveId}`);
      return;
    }

    if (assessment?.currentRound === "HR" && assessment.driveId) {
      navigate(`/assessment/${assessment.driveId}/hr`);
      return;
    }

    if (assessment?.assessmentStatus === "Started" && assessment.driveId) {
      navigate(`/assessment/${assessment.driveId}`);
      return;
    }

    try {
      await startStudentAssessment();
      const response = await getStudentDashboard();
      setAssessment(response.data);
      if (response.data.currentRound === "Technical Oral") {
        navigate(`/assessment/${response.data.driveId}/oral`);
      } else if (response.data.currentRound === "Coding") {
        navigate(`/coding/${response.data.driveId}`);
      } else if (response.data.currentRound === "HR") {
        navigate(`/assessment/${response.data.driveId}/hr`);
      } else {
        navigate(`/assessment/${response.data.driveId}`);
      }
    } catch {
      setMessage("The assessment can only start during the official exam window.");
    }
  };

  return (
    <main className="min-h-screen bg-synthora-radial px-5 py-6 font-inter text-slate-950 transition dark:bg-none dark:bg-slate-950 dark:text-white sm:px-8">
      <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">
        <a href="/" className="flex items-center gap-3">
          <img src={logo} alt="" className="h-10 w-10" />
          <span className="text-xl font-extrabold">Synthora.AI</span>
        </a>
        <nav aria-label="Student navigation" className="order-3 flex w-full items-center gap-2 sm:order-none sm:w-auto">
          <a
            href="#my-assessment"
            className="rounded-full px-3 py-2 text-sm font-bold text-slate-600 transition hover:bg-white/70 hover:text-sky-700 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-sky-300"
          >
            My Assessment
          </a>
          <a
            href="#interview-profile"
            className="rounded-full px-3 py-2 text-sm font-bold text-slate-600 transition hover:bg-white/70 hover:text-sky-700 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-sky-300"
          >
            Interview Profile
          </a>
        </nav>
        <ThemeToggle />
      </header>

      <section className="mx-auto grid min-h-[calc(100vh-96px)] max-w-6xl items-start gap-8 py-10 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="space-y-6">
          <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }}>
            <p className="mb-4 text-sm font-extrabold uppercase tracking-[0.18em] text-sky-600 dark:text-sky-300">Student dashboard</p>
            <h1 className="text-4xl font-extrabold leading-tight text-slate-950 dark:text-white md:text-5xl">{heading.title}</h1>
            <p className="mt-5 max-w-xl text-base leading-8 text-slate-600 dark:text-slate-300">{heading.subtitle}</p>
          </motion.div>

          {/* Candidate Profile Card for Personalized AI Technical & HR Interviews */}
          <form
            id="interview-profile"
            onSubmit={handleSaveProfile}
            className="scroll-mt-24 rounded-3xl border border-white/70 bg-white/[0.88] p-5 shadow-glass backdrop-blur-2xl dark:border-white/10 dark:bg-white/10 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-sky-500" />
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-800 dark:text-white">
                  Interview Profile (Resume & GitHub)
                </h2>
              </div>
              {profile?.hasResume && (
                <span className="rounded-full bg-emerald-100 dark:bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  Resume Uploaded
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-300">
              AI Technical & HR interviewers personalize questions from your resume, skills, projects, and GitHub repos.
            </p>

            <div className="grid gap-3">
              <label className="grid gap-1">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">Key Skills (comma-separated)</span>
                <input
                  type="text"
                  value={skillsInput}
                  onChange={(e) => setSkillsInput(e.target.value)}
                  placeholder="React, TypeScript, Node.js, MongoDB, Python"
                  className="h-10 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-900/60 px-3 text-xs font-semibold outline-none focus:border-sky-500"
                />
              </label>

              <label className="grid gap-1">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <Github className="h-3.5 w-3.5" /> GitHub Profile URL or Username
                </span>
                <input
                  type="text"
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  placeholder="https://github.com/username"
                  className="h-10 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-900/60 px-3 text-xs font-semibold outline-none focus:border-sky-500"
                />
                {profile?.githubProjects && profile.githubProjects.length > 0 && (
                  <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    Synced {profile.githubProjects.length} GitHub repo(s): {profile.githubProjects.map((r) => r.name).join(", ")}
                  </p>
                )}
              </label>

              <label className="grid gap-1">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">Key Projects / Experience Summary</span>
                <textarea
                  rows={2}
                  value={projectsSummary}
                  onChange={(e) => setProjectsSummary(e.target.value)}
                  placeholder="Briefly describe your major projects or internships..."
                  className="rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-900/60 p-2.5 text-xs outline-none focus:border-sky-500"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-dashed border-slate-300 dark:border-white/20 bg-slate-50/80 dark:bg-slate-900/40 px-3 py-2.5 text-xs font-bold">
                <span className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                  <UploadCloud className="h-4 w-4 text-sky-500" />
                  {resumeFile?.name || profile?.resumeFileName || "Upload Resume (PDF, DOCX, TXT)"}
                </span>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.txt"
                  className="sr-only"
                  onChange={(e) => setResumeFile(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>

            {profileMessage && (
              <p className="text-xs font-bold text-sky-600 dark:text-sky-400">{profileMessage}</p>
            )}

            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-sky-400 text-xs font-extrabold text-white dark:text-slate-950 transition hover:opacity-90 disabled:opacity-60"
            >
              {savingProfile ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {savingProfile ? "Saving Profile..." : "Save Interview Profile"}
            </button>
          </form>
        </div>

        <motion.div
          id="my-assessment"
          initial={{ opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.5 }}
          className="scroll-mt-24 rounded-3xl border border-white/70 bg-white/[0.88] p-5 shadow-glass backdrop-blur-2xl dark:border-white/10 dark:bg-white/10 sm:p-7"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <InfoTile icon={Building2} label="Company Name" value={assessment?.companyName ?? "-"} />
            <InfoTile icon={BriefcaseBusiness} label="Drive Name" value={assessment?.driveName ?? "-"} />
            <InfoTile icon={CalendarDays} label="Exam Date" value={assessment?.examDate ?? "-"} />
            <InfoTile icon={Clock3} label="Window Start" value={assessment?.examTime ?? "-"} />
            <InfoTile icon={LockKeyhole} label="Window Closes" value={assessment?.examEndTime ? assessment.examEndTime : (assessment ? formatTime(examEndAt) : "-")} />
            <InfoTile icon={CheckCircle2} label="Active Round" value={assessment?.currentRound ?? "Aptitude"} />
          </div>

          {hasTechnicalRound && (assessment?.currentRound === "Technical Oral" || technicalStatus !== "Not Selected") ? (
            <div className={`mt-5 rounded-2xl border p-4 ${
              isTechnicalCompleted
                ? "border-emerald-200 bg-emerald-50 dark:border-emerald-400/20 dark:bg-emerald-400/10"
                : isTechnicalExpired
                  ? "border-rose-200 bg-rose-50 dark:border-rose-400/20 dark:bg-rose-400/10"
                  : canStartTechnical
                    ? "border-sky-200 bg-sky-50 dark:border-sky-400/20 dark:bg-sky-400/10"
                    : "border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-white/5"
            }`}>
              <p className="text-xs font-bold uppercase text-slate-500 dark:text-slate-400">Technical Oral Assessment</p>
              <p className="mt-1 text-xl font-extrabold text-slate-950 dark:text-white">{getTechnicalStatusLabel(technicalStatus, canStartTechnical, isTechnicalExpired)}</p>
              {technicalExpiresAt && !isTechnicalCompleted ? (
                <p className="mt-2 text-sm font-semibold text-slate-600 dark:text-slate-300">Available until {formatTime(technicalExpiresAt)}</p>
              ) : null}
            </div>
          ) : null}

          <div className="mt-6 rounded-2xl bg-slate-950 p-5 text-white dark:bg-white dark:text-slate-950">
            <p className="text-sm font-extrabold uppercase tracking-[0.14em] text-sky-300 dark:text-sky-700">Countdown Timer</p>
            <div className="mt-4 grid grid-cols-4 gap-3">
              <CountdownBlock label="Days" value={countdown.days} />
              <CountdownBlock label="Hours" value={countdown.hours} />
              <CountdownBlock label="Minutes" value={countdown.minutes} />
              <CountdownBlock label="Seconds" value={countdown.seconds} />
            </div>
          </div>

          {assessment?.rounds && assessment.rounds.length > 0 && (
            <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-5 dark:border-white/10 dark:bg-white/5">
              <p className="text-sm font-semibold text-slate-500 dark:text-slate-400 mb-4">Assessment Pipeline</p>
              <div className="flex flex-col gap-3">
                {assessment.rounds.map((round) => {
                  const result = assessment.roundResults?.find((r) => r.roundName === round);
                  const isCurrent = assessment.currentRound === round;
                  const roundCompleted = result?.status === "Completed" ||
                    (round === "Coding" && isCodingCompleted) ||
                    (round === "Technical Oral" && isTechnicalCompleted) ||
                    (round === "HR" && isHRCompleted);

                  return (
                    <div key={round} className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-3">
                        {roundCompleted ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                        ) : isCurrent ? (
                          <PlayCircle className="w-5 h-5 text-sky-500" />
                        ) : (
                          <LockKeyhole className="w-5 h-5 text-slate-400" />
                        )}
                        <span className={`font-bold ${
                          roundCompleted ? "text-emerald-700 dark:text-emerald-400" :
                          isCurrent ? "text-sky-700 dark:text-sky-400" :
                          "text-slate-500 dark:text-slate-400"
                        }`}>
                          {round}
                        </span>
                      </div>
                      <div className="text-slate-500 dark:text-slate-400">
                        {roundCompleted ? "Completed" :
                         isCurrent ? "In progress" :
                         "Awaiting invitation"}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className={`mt-6 flex flex-col justify-between gap-4 rounded-2xl border p-5 sm:flex-row sm:items-center ${
            isFinalCompleted
              ? "border-emerald-200 bg-emerald-50 dark:border-emerald-400/20 dark:bg-emerald-400/10"
              : isClosed
                ? "border-rose-200 bg-rose-50 dark:border-rose-400/20 dark:bg-rose-400/10"
                : "border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-white/5"
          }`}>
            <div>
              <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">Assessment Status</p>
              <p className="mt-1 text-2xl font-extrabold text-slate-950 dark:text-white">
                {isClosed ? "Closed" : assessment?.assessmentStatus ?? "Pending"}
              </p>
              {isFinalCompleted ? (
                <p className="mt-2 text-sm font-bold text-emerald-700 dark:text-emerald-200">
                  "All configured assessment rounds have been submitted. Please check your registered email for recruitment updates."
                </p>
              ) : canStartHR ? (
                <p className="mt-2 text-sm font-bold text-sky-700 dark:text-sky-200">
                  Congratulations! You qualified for the AI HR Interview (8 questions). Click below to begin.
                </p>
              ) : canStartTechnical ? (
                <p className="mt-2 text-sm font-bold text-sky-700 dark:text-sky-200">
                  Congratulations! You qualified for the Technical Oral Interview. Click below to begin.
                </p>
              ) : canStartCoding ? (
                <p className="mt-2 text-sm font-bold text-sky-700 dark:text-sky-200">
                  Congratulations! You qualified for the Coding Round. Click below to begin.
                </p>
              ) : null}
              {isClosed && !isFinalCompleted ? (
                <p className="mt-2 text-sm font-bold text-rose-700 dark:text-rose-200">
                  {isCodingRound ? "The Coding round access window has expired." : `The assessment window closed at ${formatTime(examEndAt)}.`}
                </p>
              ) : null}
              {message ? <p className="mt-2 text-sm font-semibold text-rose-600">{message}</p> : null}
            </div>

            {canStartHR && assessment?.driveId ? (
              <button
                type="button"
                onClick={() => navigate(`/assessment/${assessment.driveId}/hr`)}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-sky-500 px-5 text-sm font-extrabold text-white shadow-lg shadow-sky-500/20 transition hover:bg-sky-600"
              >
                <PlayCircle className="h-5 w-5" />
                {hrStatus === "In Progress" ? "Continue HR Interview" : "Start HR Interview"}
              </button>
            ) : canStartTechnical && assessment?.driveId ? (
              <button
                type="button"
                onClick={() => navigate(`/assessment/${assessment.driveId}/oral`)}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-sky-500 px-5 text-sm font-extrabold text-white shadow-lg shadow-sky-500/20 transition hover:bg-sky-600"
              >
                <PlayCircle className="h-5 w-5" />
                {assessment?.technicalOralStatus === "In Progress" ? "Continue Technical Viva" : "Start Technical Interview"}
              </button>
            ) : canStartCoding ? (
              <button
                type="button"
                onClick={handleStart}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-sky-500 px-5 text-sm font-extrabold text-white shadow-lg shadow-sky-500/20 transition hover:-translate-y-0.5 hover:bg-sky-600"
              >
                <PlayCircle className="h-5 w-5" />
                {assessment?.codingStatus === "In Progress" ? "Continue Coding Round" : "Start Coding Round"}
              </button>
            ) : isFinalCompleted ? (
              <div className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-extrabold text-white">
                <CheckCircle2 className="h-5 w-5" />
                Completed
              </div>
            ) : isClosed ? (
              <div className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 text-sm font-extrabold text-white">
                <LockKeyhole className="h-5 w-5" />
                Window Closed
              </div>
            ) : (
              <button
                type="button"
                onClick={handleStart}
                disabled={!assessment || (!isStarted && !canStartNow)}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-sky-500 px-5 text-sm font-extrabold text-white shadow-lg shadow-sky-500/20 transition hover:-translate-y-0.5 hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <PlayCircle className="h-5 w-5" />
                {isStarted
                  ? "Continue Assessment"
                  : canStartNow
                    ? "Start Assessment"
                    : `Starts in ${formatCountdown(countdown)}`}
              </button>
            )}
          </div>
        </motion.div>
      </section>
    </main>
  );
}

function getDashboardHeading(status: string) {
  const normalized = status?.trim().toLowerCase();

  if (normalized === "completed") {
    return {
      title: "Your invited assessment is completed.",
      subtitle: "You have successfully submitted your assessment.",
    };
  }

  if (["started", "in_progress", "in progress", "in-progress"].includes(normalized)) {
    return {
      title: "Your assessment is in progress.",
      subtitle: "Your assessment is currently running. Continue from where you left off.",
    };
  }

  return {
    title: "Your invited assessment is ready.",
    subtitle: "Review the drive details, keep your resume/GitHub profile updated for interviews, and start when the window opens.",
  };
}

function getTechnicalStatusLabel(status: string, canStart: boolean, isExpired: boolean) {
  if (isExpired) return "Technical Assessment Expired";
  if (status === "Completed") return "Technical Assessment Completed";
  if (canStart) return "Technical Assessment Active";
  if (status === "Shortlisted") return "Shortlisted / Waiting";
  if (status === "In Progress") return "Technical Assessment In Progress";
  return "Upcoming";
}

function formatTime(value: string) {
  return new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function InfoTile({ icon: Icon, label, value }: { icon: typeof Building2; label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/10">
      <Icon className="h-5 w-5 text-sky-500" />
      <p className="mt-4 text-sm font-semibold text-slate-500 dark:text-slate-400">{label}</p>
      <p className="mt-1 text-base font-extrabold text-slate-950 dark:text-white">{value}</p>
    </div>
  );
}

function CountdownBlock({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-white/10 p-3 text-center dark:bg-slate-950/10">
      <p className="text-2xl font-extrabold tabular-nums">{String(value).padStart(2, "0")}</p>
      <p className="mt-1 text-[11px] font-bold uppercase tracking-normal opacity-70">{label}</p>
    </div>
  );
}

function formatCountdown(value: { days: number; hours: number; minutes: number; seconds: number }) {
  if (value.days > 0) {
    return `${String(value.days).padStart(2, "0")}:${String(value.hours).padStart(2, "0")}:${String(value.minutes).padStart(2, "0")}:${String(value.seconds).padStart(2, "0")}`;
  }

  return `${String(value.hours).padStart(2, "0")}:${String(value.minutes).padStart(2, "0")}:${String(value.seconds).padStart(2, "0")}`;
}
