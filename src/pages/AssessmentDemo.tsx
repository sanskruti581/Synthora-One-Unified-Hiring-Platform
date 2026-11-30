import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

type Question = {
  id: number;
  question: string;
  options: string[];
  answer: string;
};

const questions: Question[] = [
  {
    id: 1,
    question: "A shopkeeper sold an item for INR 1,200 at a 20% profit. What was the cost price?",
    options: ["INR 900", "INR 950", "INR 1,000", "INR 1,050"],
    answer: "INR 1,000",
  },
  {
    id: 2,
    question: "If 3 workers complete a task in 8 hours, how many hours will 4 workers take at the same rate?",
    options: ["4 hours", "5 hours", "6 hours", "7 hours"],
    answer: "6 hours",
  },
  {
    id: 3,
    question: "Which of the following is an operating system?",
    options: ["MS Word", "Excel", "Linux", "PowerPoint"],
    answer: "Linux",
  },
  {
    id: 4,
    question: "Choose the correct sentence:",
    options: ["She do not like tea.", "She does not like tea.", "She does not likes tea.", "She not does like tea."],
    answer: "She does not like tea.",
  },
  {
    id: 5,
    question: "Find the next number in the series: 2, 6, 12, 20, 30, ?",
    options: ["36", "40", "42", "48"],
    answer: "42",
  },
];

export default function AssessmentDemo() {
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const currentQuestion = questions[currentIndex];

  const score = useMemo(() => {
    return questions.reduce((count, question) => {
      return answers[question.id] === question.answer ? count + 1 : count;
    }, 0);
  }, [answers]);

  const handleSelect = (questionId: number, option: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: option }));
  };

  const handleSubmit = () => {
    if (submitted) {
      setAnswers({});
      setSubmitted(false);
      setCurrentIndex(0);
      return;
    }

    setSubmitted(true);
  };

  return (
    <main className="min-h-screen bg-synthora-radial px-5 py-10 text-slate-900 sm:px-8 lg:px-16">
      <div className="mx-auto max-w-5xl rounded-3xl border border-slate-200 bg-white/95 p-6 shadow-xl shadow-slate-900/10 backdrop-blur-xl sm:p-8 lg:p-10">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-extrabold uppercase tracking-[0.2em] text-sky-700">Aptitude Demo</p>
            <h1 className="mt-2 text-3xl font-black sm:text-4xl">Try a sample aptitude round</h1>
            <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-600 sm:text-base">
              This is a lightweight preview of the assessment experience for Synthora.One. You can test the flow and
              see how the interface works.
            </p>
          </div>
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-sky-400 hover:text-sky-700"
          >
            Back to Home
          </Link>
          <Link
            to="/technical-oral-demo"
            className="inline-flex items-center justify-center rounded-xl bg-sky-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-sky-700"
          >
            Technical Oral Demo
          </Link>
        </div>

        <div className="mt-8 grid gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-6">
          {submitted ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
              <p className="text-sm font-extrabold uppercase tracking-wider text-emerald-700">Sample complete</p>
              <p className="mt-2 text-3xl font-black text-slate-900">{score} / {questions.length}</p>
              <p className="mt-2 text-sm text-slate-600">Your sample results are ready. Retake the demo to try again.</p>
            </div>
          ) : (
          <>
            <div className="mb-1 flex items-center justify-between gap-3 px-1">
              <p className="text-sm font-bold text-slate-700">Question {currentIndex + 1} of {questions.length}</p>
              <div className="flex gap-1.5" aria-label="Question progress">
                {questions.map((question, index) => <span key={question.id} className={`h-2 w-7 rounded-full ${index === currentIndex ? "bg-sky-600" : answers[question.id] ? "bg-emerald-500" : "bg-slate-200"}`} />)}
              </div>
            </div>
          {questions.slice(currentIndex, currentIndex + 1).map((question, index) => (
            <div key={question.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">
                  {currentIndex + 1}. {question.question}
                </h2>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.15em] text-slate-600">
                  {answers[question.id] ? "Answered" : "Choose one"}
                </span>
              </div>
              <div className="grid gap-3">
                {question.options.map((option) => {
                  const selected = answers[question.id] === option;

                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => handleSelect(question.id, option)}
                      className={`rounded-2xl border px-4 py-3 text-left text-sm font-medium transition ${
                        selected
                          ? "border-sky-500 bg-sky-50 text-sky-900 ring-1 ring-sky-500/30"
                          : "border-slate-200 bg-white text-slate-700 hover:border-sky-300 hover:bg-sky-50"
                      }`}
                    >
                      {option}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <button type="button" onClick={() => setCurrentIndex((index) => Math.max(0, index - 1))} disabled={currentIndex === 0} className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-sky-400 disabled:cursor-not-allowed disabled:opacity-50">Previous</button>
            {currentIndex < questions.length - 1 ? (
              <button type="button" onClick={() => setCurrentIndex((index) => Math.min(questions.length - 1, index + 1))} disabled={!answers[currentQuestion.id]} className="rounded-xl bg-sky-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50">Next question</button>
            ) : (
              <button type="button" onClick={handleSubmit} disabled={!answers[currentQuestion.id]} className="rounded-xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50">Submit demo</button>
            )}
          </div>
          </>
          )}
          {submitted && <button type="button" onClick={handleSubmit} className="mt-5 w-full rounded-xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white transition hover:bg-slate-700">Retake Demo</button>}
        </div>
      </div>
    </main>
  );
}
