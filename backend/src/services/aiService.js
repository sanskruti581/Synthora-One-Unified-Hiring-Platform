import Groq from "groq-sdk";
import { DEFAULT_HR_INTERVIEW_CONFIG, normalizeHRInterviewConfig } from "../utils/hrInterviewConfig.js";

const CATEGORIES = [
  "Fundamental",
  "Conceptual",
  "Practical",
  "Scenario",
  "Adaptive Follow-up",
];

const CANDIDATE_MODELS = [
  process.env.GROQ_MODEL,
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "llama-3.3-70b-versatile",
  "llama-3.1-8b-instant",
].filter(Boolean);

async function callGroqChat(groq, params) {
  let lastError = null;
  const uniqueModels = [...new Set(CANDIDATE_MODELS)];

  for (const model of uniqueModels) {
    try {
      const response = await groq.chat.completions.create({
        ...params,
        model,
      });
      return response;
    } catch (err) {
      lastError = err;
      console.warn(`[Synthora AI] Model '${model}' failed (${err.status || err.message}). Trying fallback model...`);
    }
  }
  throw lastError;
}

function clampMetric(value, fallback = 0) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(Math.max(Math.round(numeric), 0), 10);
}

function getGroqClient() {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    console.warn("[Synthora AI] Warning: GROQ_API_KEY is not configured.");
    return null;
  }
  return new Groq({ apiKey });
}

function formatCandidateProfileContext(candidateProfile = {}) {
  const parts = [];
  if (candidateProfile.name) parts.push(`Candidate Name: ${candidateProfile.name}`);
  if (Array.isArray(candidateProfile.skills) && candidateProfile.skills.length > 0) {
    parts.push(`Resume / Declared Skills: ${candidateProfile.skills.join(", ")}`);
  }
  if (candidateProfile.experienceSummary) {
    parts.push(`Experience Summary: ${candidateProfile.experienceSummary}`);
  }
  if (candidateProfile.projectsSummary) {
    parts.push(`Projects Summary: ${candidateProfile.projectsSummary}`);
  }
  if (Array.isArray(candidateProfile.githubProjects) && candidateProfile.githubProjects.length > 0) {
    const repoText = candidateProfile.githubProjects
      .map((r) => `- ${r.name}${r.language ? ` (${r.language})` : ""}: ${r.description || "No description"}`)
      .join("\n");
    parts.push(`GitHub Repositories:\n${repoText}`);
  }
  if (candidateProfile.resumeText) {
    parts.push(`Resume Excerpt:\n${String(candidateProfile.resumeText).slice(0, 2500)}`);
  }
  if (candidateProfile.previousPerformance) {
    const perf = candidateProfile.previousPerformance;
    const perfParts = [];
    if (typeof perf.aptitudePercentage === "number") perfParts.push(`Aptitude: ${perf.aptitudePercentage}%`);
    if (typeof perf.codingScore === "number") {
      perfParts.push(`Coding Score: ${perf.codingScore}${perf.codingMaxScore ? `/${perf.codingMaxScore}` : ""}`);
    }
    if (Array.isArray(perf.codingLanguages) && perf.codingLanguages.length > 0) {
      perfParts.push(`Coding Languages Used: ${perf.codingLanguages.join(", ")}`);
    }
    if (perfParts.length > 0) {
      parts.push(`Prior Round Performance: ${perfParts.join(" | ")}`);
    }
  }
  return parts.join("\n\n");
}

function buildDynamicFallbackOralQuestion({ jobRole, requiredSkills = [], candidateProfile = {}, questionNumber, previousTurns = [] }) {
  const skills = [...(candidateProfile.skills || []), ...requiredSkills].filter(Boolean);
  const primarySkill = skills[0] || jobRole || "software development";
  const secondarySkill = skills[1] || "backend architecture";
  const topRepo = candidateProfile.githubProjects?.[0]?.name;

  const asked = new Set(previousTurns.map((t) => String(t.question || "").toLowerCase().trim()));
  const pool = [
    { category: "Fundamental", question: `For the ${jobRole} role, how do core concepts of ${primarySkill} impact application reliability and maintainability?` },
    { category: "Conceptual", question: `How would you structure data flow and error handling when building a feature with ${secondarySkill}?` },
    { category: "Practical", question: topRepo ? `In your project "${topRepo}", what was the most challenging technical problem you solved and how did you verify your fix?` : `Walk me through how you would design, validate, and secure a production API for a ${jobRole} application.` },
    { category: "Scenario", question: `If a critical ${primarySkill} workflow begins timing out under heavy user traffic, how would you diagnose and resolve the bottleneck?` },
    { category: "Adaptive Follow-up", question: `Considering the tradeoffs we discussed, how would you add automated testing and observability to prevent regressions in ${secondarySkill}?` },
    { category: "Fundamental", question: `What data structures or indexing strategies would you pick for fast lookups in a ${jobRole} system, and why?` },
    { category: "Conceptual", question: `Explain how authentication, authorization, and input validation work together in a modern web service.` },
    { category: "Practical", question: `How do you debug an intermittent failure that only reproduces in production and not locally?` },
    { category: "Scenario", question: `A database migration needs to run without causing downtime for active users. What approach would you take?` },
    { category: "Adaptive Follow-up", question: `Reflecting on your past projects, what architectural decision would you redesign today for better scalability?` },
  ];

  const category = getQuestionCategory(((questionNumber - 1) % CATEGORIES.length) + 1);
  const unused = pool.find((item) => !asked.has(item.question.toLowerCase().trim()));
  return unused || { category, question: pool[(questionNumber - 1) % pool.length].question };
}

function buildFallbackEvaluation(question, answer, category) {
  const words = (answer || "").trim().split(/\s+/).filter(Boolean);
  const wordCount = words.length;

  if (wordCount < 3) {
    return {
      score: 1,
      technicalAccuracy: 1,
      conceptualKnowledge: 1,
      communicationSkill: 2,
      completeness: 1,
      relevance: 1,
      feedback: "Minimal or no response was recorded for this question.",
      isSatisfactory: false,
    };
  }

  const qWords = new Set(
    question.toLowerCase().replace(/[^a-z0-9\s]/g, "").split(/\s+/).filter((w) => w.length > 3)
  );
  const matchedWords = words.filter((w) => qWords.has(w.toLowerCase().replace(/[^a-z0-9]/g, "")));
  const matchRatio = qWords.size > 0 ? matchedWords.length / qWords.size : 0.3;

  let baseScore = 5;
  if (wordCount > 30) baseScore += 2;
  else if (wordCount > 15) baseScore += 1;
  else if (wordCount < 8) baseScore -= 1;

  if (matchRatio > 0.3) baseScore += 2;
  else if (matchRatio > 0.15) baseScore += 1;

  const score = Math.min(Math.max(baseScore, 2), 9);
  return {
    score,
    technicalAccuracy: score,
    conceptualKnowledge: Math.min(score + (wordCount > 20 ? 1 : 0), 10),
    communicationSkill: Math.min(Math.max(Math.round(wordCount / 5), 4), 9),
    completeness: Math.min(score, 9),
    relevance: Math.min(Math.max(score, 4), 9),
    feedback: `The candidate provided a relevant verbal answer covering key aspects of ${category.toLowerCase()} concepts.`,
    isSatisfactory: score >= 6,
  };
}

export function getQuestionCategory(questionNumber) {
  const index = ((Math.max(questionNumber - 1, 0)) % CATEGORIES.length);
  return CATEGORIES[index];
}

/**
 * Generate a personalized, role- and profile-specific technical oral viva question using Groq.
 */
export async function generateOralQuestion({
  jobRole = "Software Engineer",
  jobDescription = "",
  requiredSkills = [],
  candidateProfile = {},
  questionNumber = 1,
  maxQuestions = 10,
  previousTurns = [],
}) {
  const category = getQuestionCategory(questionNumber);
  const difficultyTier =
    questionNumber <= Math.ceil(maxQuestions * 0.3)
      ? "Basic / Foundational"
      : questionNumber <= Math.ceil(maxQuestions * 0.7)
        ? "Intermediate / Applied"
        : "Advanced / Architecture & Problem-Solving";

  const groq = getGroqClient();
  if (!groq) {
    return buildDynamicFallbackOralQuestion({ jobRole, requiredSkills, candidateProfile, questionNumber, previousTurns });
  }

  const profileContext = formatCandidateProfileContext(candidateProfile);
  const previouslyAsked = previousTurns.map((t, i) => `${i + 1}. ${t.question}`).join("\n");
  const turnsContext = previousTurns
    .map(
      (turn, i) =>
        `Turn ${i + 1} (${turn.category}):\nQ: ${turn.question}\nCandidate Answer: ${turn.spokenAnswer || "(No answer given)"}\nAI Score: ${turn.score ?? "N/A"}/10`
    )
    .join("\n\n");

  const prompt = `You are Synthora AI, a senior technical interviewer conducting question ${questionNumber} of ${maxQuestions} in a spoken technical interview for the role: "${jobRole}".

Company & Role Context:
${jobDescription || "No additional job description text provided."}
${requiredSkills.length > 0 ? `Required Skills Configured by Company: ${requiredSkills.join(", ")}` : ""}

Candidate Profile Context:
${profileContext || "No resume or GitHub repositories uploaded; tailor to the job role and prior answers."}

Target Category: ${category}
Target Difficulty: ${difficultyTier}

${previouslyAsked ? `Previously Asked Questions (DO NOT repeat or closely paraphrase any of these):\n${previouslyAsked}\n` : ""}
${turnsContext ? `Conversation History:\n${turnsContext}\n` : "This is the first question of the interview."}

Instructions:
1. Ask ONE crisp, focused technical question tailored to the candidate's skills/projects/GitHub repos (if available) AND the "${jobRole}" role requirements.
2. Match the difficulty tier "${difficultyTier}" and category "${category}".
3. If the candidate performed weakly or strongly in coding/aptitude or earlier turns, adapt naturally without mentioning raw scores awkwardly.
4. The question must be answerable verbally in 60-90 seconds and be 1-2 sentences long.
5. Output ONLY the question text. No preamble, numbering, quotes, or markdown.`;

  try {
    const response = await callGroqChat(groq, {
      messages: [{ role: "user", content: prompt }],
      temperature: 0.7,
      max_tokens: 180,
    });

    const question = response.choices[0]?.message?.content?.trim().replace(/^["']|["']$/g, "") || "";
    const isDuplicate = previousTurns.some(
      (t) => String(t.question || "").toLowerCase().trim() === question.toLowerCase()
    );
    if (question.length > 12 && !isDuplicate) {
      return { category, question };
    }
  } catch (error) {
    console.error("[Synthora AI] Error generating oral question from Groq:", error.message);
  }

  return buildDynamicFallbackOralQuestion({ jobRole, requiredSkills, candidateProfile, questionNumber, previousTurns });
}

/**
 * Evaluate candidate's spoken technical answer using Groq with structured JSON.
 */
export async function evaluateSpokenAnswer({
  jobRole = "Software Engineer",
  jobDescription = "",
  category = "Conceptual",
  question,
  answer,
}) {
  const trimmedAnswer = (answer || "").trim();

  if (!trimmedAnswer || trimmedAnswer.split(/\s+/).length < 3) {
    return {
      score: 1,
      technicalAccuracy: 1,
      conceptualKnowledge: 1,
      communicationSkill: 2,
      completeness: 1,
      relevance: 1,
      feedback: "Minimal or no response was recorded for this question.",
      isSatisfactory: false,
    };
  }

  const groq = getGroqClient();
  if (!groq) {
    return buildFallbackEvaluation(question, trimmedAnswer, category);
  }

  const systemPrompt = `You are Synthora AI, a senior technical interviewer and objective evaluator. Assess the candidate's spoken answer fairly.

Role: ${jobRole}
Hiring Context: ${jobDescription || "Software engineering role."}
Question Category: ${category}
Question Asked: ${question}

SCORING RUBRIC (integers 0-10):
- technicalAccuracy (0-10): Correctness of technical facts and reasoning.
- conceptualKnowledge (0-10): Depth of underlying understanding.
- communicationSkill (0-10): Clarity and structure of explanation (ignore speech-to-text punctuation quirks).
- completeness (0-10): Coverage of key concepts and edge cases.
- relevance (0-10): Direct alignment with the question asked.

Return ONLY valid JSON:
{
  "score": <integer 0-10>,
  "technicalAccuracy": <integer 0-10>,
  "conceptualKnowledge": <integer 0-10>,
  "communicationSkill": <integer 0-10>,
  "completeness": <integer 0-10>,
  "relevance": <integer 0-10>,
  "feedback": "<1-2 sentences of specific, constructive feedback>",
  "isSatisfactory": <true|false>
}`;

  try {
    const response = await callGroqChat(groq, {
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: `Candidate's Answer:\n"${trimmedAnswer}"` },
      ],
      temperature: 0.15,
      response_format: { type: "json_object" },
    });

    const content = response.choices[0]?.message?.content;
    const parsed = JSON.parse(content);
    const tA = clampMetric(parsed.technicalAccuracy);
    const cK = clampMetric(parsed.conceptualKnowledge);
    const cS = clampMetric(parsed.communicationSkill);
    const co = clampMetric(parsed.completeness);
    const re = clampMetric(parsed.relevance);
    const weightedScore = Math.round(tA * 0.3 + cK * 0.25 + cS * 0.15 + co * 0.2 + re * 0.1);
    const rawScore = clampMetric(parsed.score);
    const finalScore = rawScore > 0 ? Math.round((rawScore + weightedScore) / 2) : weightedScore;

    return {
      score: clampMetric(finalScore),
      technicalAccuracy: tA,
      conceptualKnowledge: cK,
      communicationSkill: cS,
      completeness: co,
      relevance: re,
      feedback: typeof parsed.feedback === "string" ? parsed.feedback : "Answer evaluated.",
      isSatisfactory: tA >= 5 && re >= 5 && finalScore >= 6,
    };
  } catch (error) {
    console.error("[Synthora AI] Groq evaluation error:", error.message);
    return buildFallbackEvaluation(question, trimmedAnswer, category);
  }
}

/**
 * Generate final overall summary, strengths, and areas for improvement for the completed technical oral interview.
 */
export async function generateFinalOralSummary({ jobRole, jobDescription = "", turns = [] }) {
  const scores = turns.map((t) => (typeof t.score === "number" ? t.score : 0));
  const avg = scores.length ? scores.reduce((sum, s) => sum + s, 0) / scores.length : 0;
  const overallScore = Math.round(avg * 10);

  const avgOf = (key) =>
    turns.length ? Math.round((turns.reduce((sum, t) => sum + (t[key] || 0), 0) / turns.length) * 10) / 10 : 0;

  const accuracyAvg = avgOf("technicalAccuracy");
  const conceptualAvg = avgOf("conceptualKnowledge");
  const communicationAvg = avgOf("communicationSkill");
  const completenessAvg = avgOf("completeness");
  const relevanceAvg = avgOf("relevance");

  let feedback = `The candidate achieved an overall technical interview score of ${overallScore}/100 for the ${jobRole} role.`;
  let strengths = turns.filter((t) => (t.score || 0) >= 7).slice(0, 3).map((t) => `Strong understanding in ${t.category}: ${t.feedback}`);
  let areasForImprovement = turns.filter((t) => (t.score || 0) < 6).slice(0, 3).map((t) => `Needs deeper clarity in ${t.category}: ${t.feedback}`);

  const groq = getGroqClient();
  if (groq && turns.length > 0) {
    try {
      const summaryPrompt = `Review this ${turns.length}-question technical oral interview for "${jobRole}":
Hiring context: ${jobDescription || "Standard technical role."}
${turns.map((t, i) => `Q${i + 1} (${t.category}): "${t.question}"\nAnswer: "${t.spokenAnswer || "(none)"}"\nScore: ${t.score}/10 | Feedback: ${t.feedback}`).join("\n\n")}

Return ONLY valid JSON:
{
  "overallFeedback": "<2-3 sentence executive summary of technical proficiency>",
  "strengths": ["<strength 1>", "<strength 2>", "<strength 3>"],
  "areasForImprovement": ["<area 1>", "<area 2>", "<area 3>"]
}`;

      const response = await callGroqChat(groq, {
        messages: [{ role: "user", content: summaryPrompt }],
        temperature: 0.2,
        response_format: { type: "json_object" },
      });

      const parsed = JSON.parse(response.choices[0]?.message?.content || "{}");
      if (typeof parsed.overallFeedback === "string" && parsed.overallFeedback.trim()) {
        feedback = parsed.overallFeedback.trim();
      }
      if (Array.isArray(parsed.strengths) && parsed.strengths.length > 0) {
        strengths = parsed.strengths.map((s) => String(s).trim()).filter(Boolean);
      }
      if (Array.isArray(parsed.areasForImprovement) && parsed.areasForImprovement.length > 0) {
        areasForImprovement = parsed.areasForImprovement.map((s) => String(s).trim()).filter(Boolean);
      }
    } catch {
      // Keep deterministic fallback
    }
  }

  return {
    overallScore,
    technicalAccuracyAvg: accuracyAvg,
    conceptualKnowledgeAvg: conceptualAvg,
    communicationSkillAvg: communicationAvg,
    completenessAvg,
    relevanceAvg,
    overallFeedback: feedback,
    strengths,
    areasForImprovement,
  };
}

// ============================================================
// HR INTERVIEW AI MODULE (Exactly 8 dynamically generated questions)
// ============================================================

function buildFallbackHRQuestions(jobRole = "Software Engineer", candidateProfile = {}, config = DEFAULT_HR_INTERVIEW_CONFIG) {
  const topProject = candidateProfile.githubProjects?.[0]?.name;
  const skillText = candidateProfile.skills?.slice(0, 2).join(" and ") || "the role's core skills";
  const templates = {
    "Technical Questions": [
      `Describe how you would evaluate a technical tradeoff relevant to the ${jobRole} role, and what information would guide your decision.`,
      `Walk me through a technical problem you solved using ${skillText}, including how you validated the result.`,
    ],
    "Behavioural Questions": [
      "Describe a challenging professional or academic situation and the actions you took to move it forward.",
      "Tell me about a time you received constructive feedback and how you applied it.",
    ],
    "Situational Questions": [
      "How would you prioritize competing deadlines when several stakeholders need an update?",
      "What steps would you take if you disagreed with a proposed approach shortly before a delivery deadline?",
    ],
    "Communication Skills": [
      "How would you explain a complex project decision to someone without a technical background?",
      "How do you check that your message has been understood when working with different stakeholders?",
    ],
    "Problem-Solving Questions": [
      "Describe your process for breaking an unfamiliar problem into manageable steps.",
      "How do you decide whether to investigate a problem further or ask a teammate for input?",
    ],
    "Teamwork and Collaboration": [
      "Tell me about a time you helped a team work through a disagreement or blocked task.",
      "How do you keep collaborators informed when your part of a shared project changes?",
    ],
    "Leadership and Decision-Making": [
      "Describe a time you took ownership of a decision or helped others make progress.",
      "How do you make a decision when the available information is incomplete?",
    ],
    "Project-Based Questions": [
      topProject
        ? `What was your contribution to "${topProject}", and what would you improve if you revisited it?`
        : "Tell me about a project you worked on, your contribution, and one decision you would revisit.",
      "How did you handle a change in scope or an unexpected obstacle on a project?",
    ],
    "General HR Questions": [
      `What interests you about this ${jobRole} opportunity and the kind of work you hope to take on?`,
      "What working environment helps you do your best work, and how do you contribute to it?",
    ],
  };
  const categories = config.questionCategories.length > 0
    ? config.questionCategories
    : DEFAULT_HR_INTERVIEW_CONFIG.questionCategories;
  const count = config.numberOfQuestions;

  return Array.from({ length: count }, (_unused, idx) => {
    const competencyArea = categories[idx % categories.length];
    const categoryQuestions = templates[competencyArea] || templates["General HR Questions"];
    return {
      questionNumber: idx + 1,
      competencyArea,
      question: categoryQuestions[Math.floor(idx / categories.length) % categoryQuestions.length],
    };
  });
}

export async function generateHRQuestions({
  jobRole = "Software Engineer",
  jobDescription = "",
  requiredSkills = [],
  candidateProfile = {},
  hrInterviewConfig = DEFAULT_HR_INTERVIEW_CONFIG,
}) {
  const config = normalizeHRInterviewConfig(hrInterviewConfig);
  const groq = getGroqClient();
  if (!groq) {
    return buildFallbackHRQuestions(jobRole, candidateProfile, config);
  }

  const profileContext = formatCandidateProfileContext(candidateProfile);
  const categoryList = config.questionCategories.map((category, idx) => `${idx + 1}. ${category}`).join("\n");

  const prompt = `You are Synthora AI, a fair, professional interviewer. Generate EXACTLY ${config.numberOfQuestions} personalized interview questions for a candidate applying for "${jobRole}".

Role & Company Context:
${jobDescription || "No additional job description text provided."}
${requiredSkills.length > 0 ? `Role Skills: ${requiredSkills.join(", ")}` : ""}

Candidate Background:
${profileContext || "Candidate background details were not uploaded; tailor questions thoughtfully to the job role."}

Company-selected question categories:
${categoryList}

Difficulty: ${config.difficulty}
Technical questions: ${config.includeTechnicalQuestions ? "include only within the selected categories" : "do not include"}
Behavioural questions: ${config.includeBehaviouralQuestions ? "include within the selected categories" : "do not include"}

Guidelines:
- Personalize questions to the candidate's projects, skills, or background where available, without inventing facts not in the context.
- Use only the selected categories above; do not turn general HR, communication, behavioural, teamwork, or situational questions into technical quizzes.
- Keep each question clear, respectful, unbiased, appropriate to the requested difficulty, and answerable verbally in 60-90 seconds.
- Do NOT ask discriminatory or personal questions (age, gender, appearance, accent, marital status, etc.).
- Return ONLY valid JSON with an array of exactly ${config.numberOfQuestions} objects:
{
  "questions": [
    { "questionNumber": 1, "competencyArea": "${config.questionCategories[0]}", "question": "..." },
    ...
  ]
}`;

  try {
    const response = await callGroqChat(groq, {
      messages: [{ role: "user", content: prompt }],
      temperature: 0.65,
      response_format: { type: "json_object" },
      max_tokens: Math.max(1400, config.numberOfQuestions * 180),
    });

    const parsed = JSON.parse(response.choices[0]?.message?.content || "{}");
    const list = Array.isArray(parsed.questions) ? parsed.questions : [];
    const cleaned = list
      .filter((item) => item && typeof item.question === "string" && item.question.trim().length > 10)
      .slice(0, config.numberOfQuestions)
      .map((item, idx) => ({
        questionNumber: idx + 1,
        competencyArea: config.questionCategories.includes(item.competencyArea)
          ? item.competencyArea
          : config.questionCategories[idx % config.questionCategories.length],
        question: item.question.trim(),
      }));

    if (cleaned.length === config.numberOfQuestions) {
      return cleaned;
    }

    const fallback = buildFallbackHRQuestions(jobRole, candidateProfile, config);
    while (cleaned.length < config.numberOfQuestions) {
      cleaned.push(fallback[cleaned.length]);
    }
    return cleaned;
  } catch (error) {
    console.error("[Synthora AI] Failed to generate HR questions via Groq:", error.message);
  }

  return buildFallbackHRQuestions(jobRole, candidateProfile, config);
}

function buildFallbackHREvaluation(question, answer, competencyArea) {
  const words = (answer || "").trim().split(/\s+/).filter(Boolean);
  const wordCount = words.length;

  if (wordCount < 4) {
    return {
      score: 1,
      relevance: 1,
      communicationClarity: 2,
      confidence: 2,
      professionalAttitude: 3,
      problemSolving: 1,
      teamworkAdaptability: 1,
      roleAlignment: 1,
      feedback: "Very brief or empty response recorded.",
      isSatisfactory: false,
    };
  }

  const base = wordCount >= 35 ? 8 : wordCount >= 18 ? 7 : 5;
  return {
    score: base,
    relevance: base,
    communicationClarity: base,
    confidence: Math.min(base, 8),
    professionalAttitude: 8,
    problemSolving: base,
    teamworkAdaptability: base,
    roleAlignment: base,
    feedback: `Candidate addressed the ${competencyArea.toLowerCase()} question clearly and professionally.`,
    isSatisfactory: base >= 6,
  };
}

/**
 * Evaluate candidate's HR response strictly on professional behavioral criteria (no bias).
 */
export async function evaluateHRAnswer({
  jobRole = "Software Engineer",
  competencyArea = "General HR",
  question,
  answer,
}) {
  const trimmedAnswer = (answer || "").trim();
  if (!trimmedAnswer || trimmedAnswer.split(/\s+/).length < 4) {
    return buildFallbackHREvaluation(question, trimmedAnswer, competencyArea);
  }

  const groq = getGroqClient();
  if (!groq) {
    return buildFallbackHREvaluation(question, trimmedAnswer, competencyArea);
  }

  const systemPrompt = `You are Synthora AI, an objective HR interviewer evaluating a candidate's response for the "${jobRole}" role.

Competency Area: ${competencyArea}
Question: ${question}

FAIRNESS REQUIREMENT:
Evaluate ONLY the substance, clarity, professionalism, problem-solving, teamwork, adaptability, and role alignment reflected in the text response. NEVER judge or penalize based on accent, grammar imperfections from speech-to-text, gender, appearance, or personal characteristics.

Score each metric as an integer from 0 to 10:
- relevance: Directly addresses the question asked
- communicationClarity: Logical flow and clarity of thought
- confidence: Ownership and assurance reflected in the explanation
- professionalAttitude: Constructive, respectful, and growth-oriented mindset
- problemSolving: Structured approach to handling challenges
- teamworkAdaptability: Collaboration, openness to feedback, and flexibility
- roleAlignment: Fit and motivation toward the "${jobRole}" role

Return ONLY valid JSON:
{
  "score": <integer 0-10>,
  "relevance": <integer 0-10>,
  "communicationClarity": <integer 0-10>,
  "confidence": <integer 0-10>,
  "professionalAttitude": <integer 0-10>,
  "problemSolving": <integer 0-10>,
  "teamworkAdaptability": <integer 0-10>,
  "roleAlignment": <integer 0-10>,
  "feedback": "<1-2 sentences of fair, constructive HR feedback>",
  "isSatisfactory": <true|false>
}`;

  try {
    const response = await callGroqChat(groq, {
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: `Candidate's HR Response:\n"${trimmedAnswer}"` },
      ],
      temperature: 0.15,
      response_format: { type: "json_object" },
    });

    const parsed = JSON.parse(response.choices[0]?.message?.content || "{}");
    const relevance = clampMetric(parsed.relevance);
    const communicationClarity = clampMetric(parsed.communicationClarity);
    const confidence = clampMetric(parsed.confidence);
    const professionalAttitude = clampMetric(parsed.professionalAttitude);
    const problemSolving = clampMetric(parsed.problemSolving);
    const teamworkAdaptability = clampMetric(parsed.teamworkAdaptability);
    const roleAlignment = clampMetric(parsed.roleAlignment);

    const avg = Math.round(
      (relevance + communicationClarity + confidence + professionalAttitude + problemSolving + teamworkAdaptability + roleAlignment) / 7
    );
    const rawScore = clampMetric(parsed.score);
    const finalScore = rawScore > 0 ? Math.round((rawScore + avg) / 2) : avg;

    return {
      score: clampMetric(finalScore),
      relevance,
      communicationClarity,
      confidence,
      professionalAttitude,
      problemSolving,
      teamworkAdaptability,
      roleAlignment,
      feedback: typeof parsed.feedback === "string" ? parsed.feedback : "Response evaluated.",
      isSatisfactory: finalScore >= 6 && relevance >= 5,
    };
  } catch (error) {
    console.error("[Synthora AI] Groq HR evaluation error:", error.message);
    return buildFallbackHREvaluation(question, trimmedAnswer, competencyArea);
  }
}

/**
 * Generate final HR interview evaluation report with overall score, communication assessment, strengths, and areas for improvement.
 */
export async function generateFinalHRSummary({ jobRole = "Software Engineer", turns = [] }) {
  const scores = turns.map((t) => (typeof t.score === "number" ? t.score : 0));
  const avg = scores.length ? scores.reduce((sum, s) => sum + s, 0) / scores.length : 0;
  const overallScore = Math.round(avg * 10);

  const avgOf = (key) =>
    turns.length ? Math.round((turns.reduce((sum, t) => sum + (t[key] || 0), 0) / turns.length) * 10) / 10 : 0;

  const relevanceAvg = avgOf("relevance");
  const communicationClarityAvg = avgOf("communicationClarity");
  const confidenceAvg = avgOf("confidence");
  const professionalAttitudeAvg = avgOf("professionalAttitude");
  const problemSolvingAvg = avgOf("problemSolving");
  const teamworkAdaptabilityAvg = avgOf("teamworkAdaptability");
  const roleAlignmentAvg = avgOf("roleAlignment");

  let communicationAssessment = `Average communication clarity score is ${communicationClarityAvg}/10 with confidence rated at ${confidenceAvg}/10.`;
  let overallFeedback = `The candidate achieved an overall HR evaluation score of ${overallScore}/100 for the ${jobRole} role.`;
  let strengths = turns.filter((t) => (t.score || 0) >= 7).slice(0, 3).map((t) => `${t.competencyArea}: ${t.feedback}`);
  let areasForImprovement = turns.filter((t) => (t.score || 0) < 6).slice(0, 3).map((t) => `${t.competencyArea}: ${t.feedback}`);

  const groq = getGroqClient();
  if (groq && turns.length > 0) {
    try {
      const prompt = `Summarize this 8-question HR interview for a "${jobRole}" candidate objectively (evaluating only content, communication clarity, attitude, teamwork, and role alignment):
${turns.map((t, i) => `Q${i + 1} (${t.competencyArea}): "${t.question}"\nAnswer: "${t.spokenAnswer || "(none)"}"\nScore: ${t.score}/10 | Feedback: ${t.feedback}`).join("\n\n")}

Return ONLY valid JSON:
{
  "communicationAssessment": "<1-2 sentences evaluating clarity, structure, and confidence>",
  "overallFeedback": "<2-3 sentence final HR evaluation summary>",
  "strengths": ["<strength 1>", "<strength 2>", "<strength 3>"],
  "areasForImprovement": ["<area 1>", "<area 2>", "<area 3>"]
}`;

      const response = await callGroqChat(groq, {
        messages: [{ role: "user", content: prompt }],
        temperature: 0.2,
        response_format: { type: "json_object" },
      });

      const parsed = JSON.parse(response.choices[0]?.message?.content || "{}");
      if (typeof parsed.communicationAssessment === "string" && parsed.communicationAssessment.trim()) {
        communicationAssessment = parsed.communicationAssessment.trim();
      }
      if (typeof parsed.overallFeedback === "string" && parsed.overallFeedback.trim()) {
        overallFeedback = parsed.overallFeedback.trim();
      }
      if (Array.isArray(parsed.strengths) && parsed.strengths.length > 0) {
        strengths = parsed.strengths.map((s) => String(s).trim()).filter(Boolean);
      }
      if (Array.isArray(parsed.areasForImprovement) && parsed.areasForImprovement.length > 0) {
        areasForImprovement = parsed.areasForImprovement.map((s) => String(s).trim()).filter(Boolean);
      }
    } catch {
      // Keep fallback summary
    }
  }

  return {
    overallScore,
    relevanceAvg,
    communicationClarityAvg,
    confidenceAvg,
    professionalAttitudeAvg,
    problemSolvingAvg,
    teamworkAdaptabilityAvg,
    roleAlignmentAvg,
    communicationAssessment,
    overallFeedback,
    strengths,
    areasForImprovement,
  };
}
