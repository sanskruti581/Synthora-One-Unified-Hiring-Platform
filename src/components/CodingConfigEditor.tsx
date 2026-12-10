import { useState } from "react";
import { Code2, Eye, Plus, Trash2, X, CheckCircle2, Lock, Unlock } from "lucide-react";
import type { CodingQuestionInput, CodingTestCaseInput } from "../services/driveService";

export const CODING_LANGUAGE_OPTIONS = [
  { value: "c", label: "C (GCC)" },
  { value: "cpp", label: "C++ (G++)" },
  { value: "java", label: "Java (JDK)" },
  { value: "python", label: "Python 3" },
  { value: "javascript", label: "JavaScript (Node.js)" },
] as const;

export function createEmptyTestCase(isHidden = false): CodingTestCaseInput {
  return {
    input: "",
    expectedOutput: "",
    isHidden,
    weightage: 5,
  };
}

export function createEmptyCodingQuestion(allowedLanguages: string[] = ["javascript", "python", "java", "c", "cpp"]): CodingQuestionInput {
  return {
    title: "",
    difficulty: "Medium",
    problemStatement: "",
    description: "",
    instructions: "",
    inputFormat: "",
    outputFormat: "",
    constraints: "",
    sampleInput: "",
    sampleOutput: "",
    sampleExplanation: "",
    functionSignature: {
      name: "",
      returnType: "",
      parameters: [],
    },
    allowedLanguages: [...allowedLanguages],
    marks: 20,
    timeLimit: 2000,
    testCases: [createEmptyTestCase(false), createEmptyTestCase(true)],
  };
}

interface CodingConfigEditorProps {
  codingEnabled: boolean;
  onToggleCoding: (enabled: boolean) => void;
  codingTimeLimitMinutes: string;
  onChangeTimeLimit: (value: string) => void;
  codingCutoff: string;
  onChangeCutoff: (value: string) => void;
  allowedLanguages: string[];
  onChangeAllowedLanguages: (langs: string[]) => void;
  questions: CodingQuestionInput[];
  onChangeQuestions: (questions: CodingQuestionInput[]) => void;
}

export default function CodingConfigEditor({
  codingEnabled,
  onToggleCoding,
  codingTimeLimitMinutes,
  onChangeTimeLimit,
  codingCutoff,
  onChangeCutoff,
  allowedLanguages,
  onChangeAllowedLanguages,
  questions,
  onChangeQuestions,
}: CodingConfigEditorProps) {
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);

  const totalMaxMarks = questions.reduce((sum, q) => sum + (Number(q.marks) || 0), 0);

  const toggleGlobalLanguage = (lang: string) => {
    const next = allowedLanguages.includes(lang)
      ? allowedLanguages.filter((l) => l !== lang)
      : [...allowedLanguages, lang];
    onChangeAllowedLanguages(next);
  };

  const updateQuestion = (index: number, patch: Partial<CodingQuestionInput>) => {
    onChangeQuestions(questions.map((q, idx) => (idx === index ? { ...q, ...patch } : q)));
  };

  const addQuestion = () => {
    onChangeQuestions([...questions, createEmptyCodingQuestion(allowedLanguages)]);
  };

  const removeQuestion = (index: number) => {
    if (questions.length <= 1) return;
    onChangeQuestions(questions.filter((_, idx) => idx !== index));
  };

  const toggleQuestionLanguage = (qIndex: number, lang: string) => {
    const q = questions[qIndex];
    const current = q.allowedLanguages || [];
    const next = current.includes(lang) ? current.filter((l) => l !== lang) : [...current, lang];
    updateQuestion(qIndex, { allowedLanguages: next });
  };

  const addTestCase = (qIndex: number, isHidden = false) => {
    const q = questions[qIndex];
    updateQuestion(qIndex, { testCases: [...q.testCases, createEmptyTestCase(isHidden)] });
  };

  const updateTestCase = (qIndex: number, tcIndex: number, patch: Partial<CodingTestCaseInput>) => {
    const q = questions[qIndex];
    const nextCases = q.testCases.map((tc, idx) => (idx === tcIndex ? { ...tc, ...patch } : tc));
    updateQuestion(qIndex, { testCases: nextCases });
  };

  const removeTestCase = (qIndex: number, tcIndex: number) => {
    const q = questions[qIndex];
    if (q.testCases.length <= 1) return;
    updateQuestion(qIndex, { testCases: q.testCases.filter((_, idx) => idx !== tcIndex) });
  };

  const previewQuestion = previewIndex !== null ? questions[previewIndex] : null;

  return (
    <section className="rounded-2xl border border-synthora-border bg-slate-50/70 p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
            <Code2 className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-synthora-text">Coding Round Configuration</h3>
            <p className="text-xs text-synthora-muted">
              Configure coding problems, allowed languages, time limit, marks, and public/hidden test cases.
            </p>
          </div>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border border-synthora-border bg-white px-4 py-2 text-xs font-extrabold text-synthora-text shadow-sm">
          <input
            type="checkbox"
            checked={codingEnabled}
            onChange={(e) => onToggleCoding(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-synthora-blue focus:ring-synthora-blue"
          />
          {codingEnabled ? "Coding Round Enabled" : "Enable Coding Round"}
        </label>
      </div>

      {codingEnabled && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3 rounded-xl border border-synthora-border bg-white p-4">
            <label className="grid gap-1.5">
              <span className="text-xs font-extrabold uppercase text-synthora-muted">Coding Time Limit (Minutes)</span>
              <input
                type="number"
                min="5"
                value={codingTimeLimitMinutes}
                onChange={(e) => onChangeTimeLimit(e.target.value)}
                required
                className="h-10 rounded-xl border border-synthora-border bg-white px-3 text-sm font-bold text-synthora-text outline-none focus:border-synthora-blue"
              />
            </label>

            <label className="grid gap-1.5">
              <span className="text-xs font-extrabold uppercase text-synthora-muted">Coding Cutoff (Marks)</span>
              <input
                type="number"
                min="0"
                value={codingCutoff}
                onChange={(e) => onChangeCutoff(e.target.value)}
                className="h-10 rounded-xl border border-synthora-border bg-white px-3 text-sm font-bold text-synthora-text outline-none focus:border-synthora-blue"
              />
            </label>

            <div className="grid gap-1.5">
              <span className="text-xs font-extrabold uppercase text-synthora-muted">Total Coding Max Marks</span>
              <div className="flex h-10 items-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-extrabold text-sky-700">
                {totalMaxMarks} Marks ({questions.length} Question{questions.length === 1 ? "" : "s"})
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-synthora-border bg-white p-4">
            <p className="text-xs font-extrabold uppercase text-synthora-muted mb-2.5">Programming Languages Allowed</p>
            <div className="flex flex-wrap gap-2.5">
              {CODING_LANGUAGE_OPTIONS.map((lang) => {
                const checked = allowedLanguages.includes(lang.value);
                return (
                  <label
                    key={lang.value}
                    className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                      checked
                        ? "border-sky-500 bg-sky-50 text-sky-800"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleGlobalLanguage(lang.value)}
                      className="h-3.5 w-3.5 rounded text-sky-600"
                    />
                    {lang.label}
                  </label>
                );
              })}
            </div>
          </div>

          <div className="space-y-5">
            {questions.map((q, qIdx) => {
              const publicCount = q.testCases.filter((tc) => !tc.isHidden).length;
              const hiddenCount = q.testCases.filter((tc) => tc.isHidden).length;

              return (
                <div key={qIdx} className="rounded-2xl border border-synthora-border bg-white p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <div>
                      <span className="text-xs font-extrabold uppercase tracking-wider text-sky-600">
                        Coding Question {qIdx + 1}
                      </span>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Test cases: {q.testCases.length} ({publicCount} Public, {hiddenCount} Hidden)
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewIndex(qIdx)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-700 hover:bg-sky-100 transition"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Preview
                      </button>
                      {questions.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeQuestion(qIdx)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 transition"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <label className="grid min-w-0 gap-1.5 sm:col-span-2 lg:col-span-2">
                      <span className="text-xs font-bold text-synthora-text">Coding Question Title *</span>
                      <input
                        type="text"
                        value={q.title}
                        onChange={(e) => updateQuestion(qIdx, { title: e.target.value })}
                        placeholder="e.g., Valid Parentheses / Subarray Sum"
                        required
                        className="h-10 w-full min-w-0 rounded-xl border border-synthora-border px-3 text-sm font-semibold text-synthora-text outline-none focus:border-synthora-blue"
                      />
                    </label>

                    <label className="grid min-w-0 gap-1.5">
                      <span className="text-xs font-bold text-synthora-text">Difficulty</span>
                      <select
                        value={q.difficulty}
                        onChange={(e) => updateQuestion(qIdx, { difficulty: e.target.value as "Easy" | "Medium" | "Hard" })}
                        className="h-10 w-full min-w-0 rounded-xl border border-synthora-border bg-white px-3 text-sm font-semibold text-synthora-text outline-none focus:border-synthora-blue"
                      >
                        <option value="Easy">Easy</option>
                        <option value="Medium">Medium</option>
                        <option value="Hard">Hard</option>
                      </select>
                    </label>

                    <div className="grid min-w-0 grid-cols-2 gap-2 sm:col-span-2 lg:col-span-1">
                      <label className="grid min-w-0 gap-1.5">
                        <span className="text-xs font-bold text-synthora-text">Max Marks *</span>
                        <input
                          type="number"
                          min="1"
                          value={q.marks}
                          onChange={(e) => updateQuestion(qIdx, { marks: Number(e.target.value) })}
                          required
                          className="h-10 w-full min-w-0 box-border rounded-xl border border-synthora-border px-2 text-sm font-semibold text-synthora-text outline-none focus:border-synthora-blue"
                        />
                      </label>
                      <label className="grid min-w-0 gap-1.5">
                        <span className="text-xs font-bold text-synthora-text">Time Limit (ms)</span>
                        <input
                          type="number"
                          min="500"
                          step="500"
                          value={q.timeLimit}
                          onChange={(e) => updateQuestion(qIdx, { timeLimit: Number(e.target.value) })}
                          className="h-10 w-full min-w-0 box-border rounded-xl border border-synthora-border px-2 text-sm font-semibold text-synthora-text outline-none focus:border-synthora-blue"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="grid gap-4 lg:grid-cols-2">
                    <label className="grid gap-1.5">
                      <span className="text-xs font-bold text-synthora-text">Problem Statement *</span>
                      <textarea
                        rows={3}
                        value={q.problemStatement}
                        onChange={(e) => updateQuestion(qIdx, { problemStatement: e.target.value })}
                        placeholder="Describe the core coding problem clearly..."
                        required
                        className="rounded-xl border border-synthora-border p-3 text-sm text-synthora-text outline-none focus:border-synthora-blue"
                      />
                    </label>
                    <label className="grid gap-1.5">
                      <span className="text-xs font-bold text-synthora-text">Problem Description & Instructions *</span>
                      <textarea
                        rows={3}
                        value={q.instructions || q.description}
                        onChange={(e) => updateQuestion(qIdx, { instructions: e.target.value, description: e.target.value })}
                        placeholder="Explain stdin/stdout expectations and rules..."
                        required
                        className="rounded-xl border border-synthora-border p-3 text-sm text-synthora-text outline-none focus:border-synthora-blue"
                      />
                    </label>
                  </div>

                  <div className="rounded-xl border border-synthora-border bg-white p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-extrabold uppercase text-synthora-muted">Optional Function Signature</p>
                        <p className="text-xs text-synthora-muted">Leave all fields blank to keep stdin/stdout starter code.</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => updateQuestion(qIdx, {
                          functionSignature: {
                            ...q.functionSignature,
                            parameters: [...(q.functionSignature?.parameters || []), { name: "", type: "" }],
                          },
                        })}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-synthora-border px-3 py-1.5 text-xs font-bold text-synthora-text"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Parameter
                      </button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="grid gap-1.5">
                        <span className="text-xs font-bold text-synthora-text">Function Name</span>
                        <input
                          value={q.functionSignature?.name || ""}
                          onChange={(e) => updateQuestion(qIdx, { functionSignature: { ...q.functionSignature, name: e.target.value } })}
                          placeholder="e.g. twoSum"
                          className="h-10 rounded-xl border border-synthora-border px-3 text-sm text-synthora-text"
                        />
                      </label>
                      <label className="grid gap-1.5">
                        <span className="text-xs font-bold text-synthora-text">Return Type</span>
                        <input
                          value={q.functionSignature?.returnType || ""}
                          onChange={(e) => updateQuestion(qIdx, { functionSignature: { ...q.functionSignature, returnType: e.target.value } })}
                          placeholder="e.g. int[] or int"
                          className="h-10 rounded-xl border border-synthora-border px-3 text-sm font-mono text-synthora-text"
                        />
                      </label>
                    </div>
                    {(q.functionSignature?.parameters || []).map((parameter, parameterIndex) => (
                      <div key={parameterIndex} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] items-end">
                        <label className="grid gap-1.5">
                          <span className="text-xs font-bold text-synthora-text">Parameter Name</span>
                          <input
                            value={parameter.name}
                            onChange={(e) => {
                              const parameters = [...(q.functionSignature?.parameters || [])];
                              parameters[parameterIndex] = { ...parameters[parameterIndex], name: e.target.value };
                              updateQuestion(qIdx, { functionSignature: { ...q.functionSignature, parameters } });
                            }}
                            className="h-10 rounded-xl border border-synthora-border px-3 text-sm"
                          />
                        </label>
                        <label className="grid gap-1.5">
                          <span className="text-xs font-bold text-synthora-text">Parameter Type</span>
                          <input
                            value={parameter.type}
                            onChange={(e) => {
                              const parameters = [...(q.functionSignature?.parameters || [])];
                              parameters[parameterIndex] = { ...parameters[parameterIndex], type: e.target.value };
                              updateQuestion(qIdx, { functionSignature: { ...q.functionSignature, parameters } });
                            }}
                            placeholder="e.g. int[]"
                            className="h-10 rounded-xl border border-synthora-border px-3 text-sm font-mono"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            const parameters = (q.functionSignature?.parameters || []).filter((_, idx) => idx !== parameterIndex);
                            updateQuestion(qIdx, { functionSignature: { ...q.functionSignature, parameters } });
                          }}
                          className="mb-1 inline-flex h-10 w-10 items-center justify-center rounded-lg border border-rose-200 text-rose-600"
                          aria-label="Remove parameter"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="grid gap-4 lg:grid-cols-3">
                    <label className="grid gap-1.5">
                      <span className="text-xs font-bold text-synthora-text">Input Format *</span>
                      <textarea
                        rows={2}
                        value={q.inputFormat}
                        onChange={(e) => updateQuestion(qIdx, { inputFormat: e.target.value })}
                        placeholder="First line contains integer N..."
                        required
                        className="rounded-xl border border-synthora-border p-3 text-xs font-mono text-synthora-text outline-none focus:border-synthora-blue"
                      />
                    </label>
                    <label className="grid gap-1.5">
                      <span className="text-xs font-bold text-synthora-text">Output Format *</span>
                      <textarea
                        rows={2}
                        value={q.outputFormat}
                        onChange={(e) => updateQuestion(qIdx, { outputFormat: e.target.value })}
                        placeholder="Print a single integer..."
                        required
                        className="rounded-xl border border-synthora-border p-3 text-xs font-mono text-synthora-text outline-none focus:border-synthora-blue"
                      />
                    </label>
                    <label className="grid gap-1.5">
                      <span className="text-xs font-bold text-synthora-text">Constraints (one per line) *</span>
                      <textarea
                        rows={2}
                        value={q.constraints}
                        onChange={(e) => updateQuestion(qIdx, { constraints: e.target.value })}
                        placeholder={"1 <= N <= 10^5\n-10^9 <= A[i] <= 10^9"}
                        required
                        className="rounded-xl border border-synthora-border p-3 text-xs font-mono text-synthora-text outline-none focus:border-synthora-blue"
                      />
                    </label>
                  </div>

                  <div className="grid gap-4 lg:grid-cols-3">
                    <label className="grid gap-1.5">
                      <span className="text-xs font-bold text-synthora-text">Sample Input</span>
                      <textarea
                        rows={2}
                        value={q.sampleInput}
                        onChange={(e) => updateQuestion(qIdx, { sampleInput: e.target.value })}
                        placeholder={"5\n1 2 3 4 5"}
                        className="rounded-xl border border-synthora-border p-3 text-xs font-mono text-synthora-text outline-none focus:border-synthora-blue"
                      />
                    </label>
                    <label className="grid gap-1.5">
                      <span className="text-xs font-bold text-synthora-text">Sample Output *</span>
                      <textarea
                        rows={2}
                        value={q.sampleOutput}
                        onChange={(e) => updateQuestion(qIdx, { sampleOutput: e.target.value })}
                        placeholder="15"
                        required
                        className="rounded-xl border border-synthora-border p-3 text-xs font-mono text-synthora-text outline-none focus:border-synthora-blue"
                      />
                    </label>
                    <label className="grid gap-1.5">
                      <span className="text-xs font-bold text-synthora-text">Sample Explanation</span>
                      <textarea
                        rows={2}
                        value={q.sampleExplanation}
                        onChange={(e) => updateQuestion(qIdx, { sampleExplanation: e.target.value })}
                        placeholder="Sum of 1+2+3+4+5 = 15"
                        className="rounded-xl border border-synthora-border p-3 text-xs text-synthora-text outline-none focus:border-synthora-blue"
                      />
                    </label>
                  </div>

                  <div>
                    <p className="text-xs font-bold text-synthora-text mb-2">Languages Allowed for Question {qIdx + 1}</p>
                    <div className="flex flex-wrap gap-2">
                      {CODING_LANGUAGE_OPTIONS.map((lang) => {
                        const active = q.allowedLanguages.includes(lang.value);
                        return (
                          <button
                            key={lang.value}
                            type="button"
                            onClick={() => toggleQuestionLanguage(qIdx, lang.value)}
                            className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                              active ? "border-sky-500 bg-sky-50 text-sky-700" : "border-slate-200 bg-slate-50 text-slate-500"
                            }`}
                          >
                            {lang.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Test Cases Configuration */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                          Test Cases ({q.testCases.length})
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          Public test cases appear when students run code. Hidden test cases are evaluated securely on the backend only.
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => addTestCase(qIdx, false)}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
                        >
                          <Plus className="h-3.5 w-3.5" /> Add Public Case
                        </button>
                        <button
                          type="button"
                          onClick={() => addTestCase(qIdx, true)}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-700 hover:bg-amber-100"
                        >
                          <Plus className="h-3.5 w-3.5" /> Add Hidden Case
                        </button>
                      </div>
                    </div>

                    <div className="space-y-3">
                      {q.testCases.map((tc, tcIdx) => (
                        <div key={tcIdx} className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-extrabold text-slate-700">Case #{tcIdx + 1}</span>
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                  tc.isHidden ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"
                                }`}
                              >
                                {tc.isHidden ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                                {tc.isHidden ? "Hidden" : "Public"}
                              </span>
                            </div>

                            <div className="flex items-center gap-3">
                              <select
                                value={tc.isHidden ? "hidden" : "public"}
                                onChange={(e) => updateTestCase(qIdx, tcIdx, { isHidden: e.target.value === "hidden" })}
                                className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold text-slate-700"
                              >
                                <option value="public">Public</option>
                                <option value="hidden">Hidden</option>
                              </select>

                              <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
                                Weight:
                                <input
                                  type="number"
                                  min="0"
                                  step="0.5"
                                  value={tc.weightage}
                                  onChange={(e) => updateTestCase(qIdx, tcIdx, { weightage: Number(e.target.value) })}
                                  className="h-8 w-16 rounded-lg border border-slate-200 px-2 text-xs font-bold"
                                />
                              </label>

                              {q.testCases.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => removeTestCase(qIdx, tcIdx)}
                                  className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                                  title="Remove test case"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="grid gap-3 sm:grid-cols-2">
                            <label className="grid gap-1">
                              <span className="text-[11px] font-bold uppercase text-slate-500">Test Case Input</span>
                              <textarea
                                rows={2}
                                value={tc.input}
                                onChange={(e) => updateTestCase(qIdx, tcIdx, { input: e.target.value })}
                                placeholder="Input passed to stdin"
                                className="rounded-lg border border-slate-200 p-2 text-xs font-mono"
                              />
                            </label>
                            <label className="grid gap-1">
                              <span className="text-[11px] font-bold uppercase text-slate-500">Expected Output *</span>
                              <textarea
                                rows={2}
                                value={tc.expectedOutput}
                                onChange={(e) => updateTestCase(qIdx, tcIdx, { expectedOutput: e.target.value })}
                                placeholder="Exact expected stdout"
                                required
                                className="rounded-lg border border-slate-200 p-2 text-xs font-mono"
                              />
                            </label>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={addQuestion}
            className="inline-flex items-center gap-2 rounded-xl border border-dashed border-sky-400 bg-sky-50/70 px-4 py-2.5 text-xs font-extrabold text-sky-700 hover:bg-sky-100 transition"
          >
            <Plus className="h-4 w-4" />
            Add Another Coding Question
          </button>
        </div>
      )}

      {/* Question Preview Modal */}
      {previewQuestion && previewIndex !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-xs font-extrabold uppercase tracking-wider text-sky-600">
                  Student View Preview • Question {previewIndex + 1}
                </span>
                <h3 className="text-xl font-black text-slate-900">
                  {previewQuestion.title || "Untitled Coding Question"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewIndex(null)}
                className="rounded-xl bg-slate-100 p-2 text-slate-500 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2 text-xs font-bold">
              <span className="rounded-md bg-sky-100 px-2.5 py-1 text-sky-800">{previewQuestion.difficulty}</span>
              <span className="rounded-md bg-slate-100 px-2.5 py-1 text-slate-700">Max Marks: {previewQuestion.marks}</span>
              <span className="rounded-md bg-slate-100 px-2.5 py-1 text-slate-700">
                Execution Limit: {previewQuestion.timeLimit} ms
              </span>
              <span className="rounded-md bg-emerald-100 px-2.5 py-1 text-emerald-800">
                Languages: {previewQuestion.allowedLanguages.join(", ").toUpperCase()}
              </span>
            </div>

            <div>
              <h4 className="text-xs font-extrabold uppercase text-slate-500 mb-1">Problem Statement</h4>
              <p className="text-sm text-slate-800 whitespace-pre-wrap">
                {previewQuestion.problemStatement || "Not specified"}
              </p>
            </div>

            {(previewQuestion.instructions || previewQuestion.description) && (
              <div>
                <h4 className="text-xs font-extrabold uppercase text-slate-500 mb-1">Instructions</h4>
                <p className="text-sm text-slate-700 whitespace-pre-wrap">
                  {previewQuestion.instructions || previewQuestion.description}
                </p>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-200">
                <h4 className="text-xs font-extrabold uppercase text-slate-500 mb-1">Input Format</h4>
                <p className="text-xs font-mono text-slate-800 whitespace-pre-wrap">{previewQuestion.inputFormat || "-"}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-200">
                <h4 className="text-xs font-extrabold uppercase text-slate-500 mb-1">Output Format</h4>
                <p className="text-xs font-mono text-slate-800 whitespace-pre-wrap">{previewQuestion.outputFormat || "-"}</p>
              </div>
            </div>

            {previewQuestion.constraints && (
              <div className="rounded-xl bg-amber-50 p-3 border border-amber-200">
                <h4 className="text-xs font-extrabold uppercase text-amber-800 mb-1">Constraints</h4>
                <ul className="list-disc pl-4 text-xs font-mono text-amber-900 space-y-0.5">
                  {previewQuestion.constraints.split(/\r?\n/).filter(Boolean).map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="rounded-xl bg-slate-50 p-4 border border-slate-200 space-y-2">
              <h4 className="text-xs font-extrabold uppercase text-slate-500">Sample Case</h4>
              <div className="grid gap-3 sm:grid-cols-2 text-xs font-mono">
                <div>
                  <span className="font-bold text-slate-600 block mb-1">Sample Input</span>
                  <pre className="rounded bg-white p-2 border border-slate-200 whitespace-pre-wrap">{previewQuestion.sampleInput || "(empty)"}</pre>
                </div>
                <div>
                  <span className="font-bold text-slate-600 block mb-1">Sample Output</span>
                  <pre className="rounded bg-white p-2 border border-slate-200 whitespace-pre-wrap">{previewQuestion.sampleOutput || "(empty)"}</pre>
                </div>
              </div>
              {previewQuestion.sampleExplanation && (
                <p className="text-xs text-slate-600">
                  <strong>Explanation:</strong> {previewQuestion.sampleExplanation}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-bold text-emerald-800">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4" />
                {previewQuestion.testCases.filter((t) => !t.isHidden).length} Public Test Case(s) visible to students
              </span>
              <span className="flex items-center gap-1 text-amber-800">
                <Lock className="h-3.5 w-3.5" />
                {previewQuestion.testCases.filter((t) => t.isHidden).length} Hidden Test Case(s) protected on backend
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

