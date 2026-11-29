export const HR_QUESTION_CATEGORIES = [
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

export const DEFAULT_HR_INTERVIEW_CONFIG = {
  questionCategories: [
    "Behavioural Questions",
    "Situational Questions",
    "Communication Skills",
    "Teamwork and Collaboration",
    "General HR Questions",
  ],
  numberOfQuestions: 8,
  difficulty: "Medium",
  includeTechnicalQuestions: false,
  includeBehaviouralQuestions: true,
};

export function validateHRInterviewConfig(config) {
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    return "HR interview configuration must be an object.";
  }

  if (!Array.isArray(config.questionCategories) || config.questionCategories.length === 0) {
    return "Select at least one HR interview question category.";
  }
  if (config.questionCategories.some((category) => !HR_QUESTION_CATEGORIES.includes(category))) {
    return "HR interview configuration contains an unsupported question category.";
  }

  const count = Number(config.numberOfQuestions);
  if (!Number.isInteger(count) || count < 1 || count > 20) {
    return "HR interview question count must be between 1 and 20.";
  }
  if (!["Easy", "Medium", "Hard"].includes(config.difficulty)) {
    return "HR interview difficulty must be Easy, Medium, or Hard.";
  }
  if (typeof config.includeTechnicalQuestions !== "boolean" || typeof config.includeBehaviouralQuestions !== "boolean") {
    return "Technical and behavioural question preferences must be boolean values.";
  }

  return null;
}

export function normalizeHRInterviewConfig(config = {}) {
  const source = config && typeof config === "object" && !Array.isArray(config) ? config : {};
  const categories = Array.isArray(source.questionCategories)
    ? source.questionCategories.filter((category) => HR_QUESTION_CATEGORIES.includes(category))
    : [...DEFAULT_HR_INTERVIEW_CONFIG.questionCategories];
  const includeTechnicalQuestions = typeof source.includeTechnicalQuestions === "boolean"
    ? source.includeTechnicalQuestions
    : DEFAULT_HR_INTERVIEW_CONFIG.includeTechnicalQuestions;
  const includeBehaviouralQuestions = typeof source.includeBehaviouralQuestions === "boolean"
    ? source.includeBehaviouralQuestions
    : DEFAULT_HR_INTERVIEW_CONFIG.includeBehaviouralQuestions;

  const selectedCategories = new Set(categories);
  if (includeTechnicalQuestions) selectedCategories.add("Technical Questions");
  else selectedCategories.delete("Technical Questions");
  if (includeBehaviouralQuestions) selectedCategories.add("Behavioural Questions");
  else selectedCategories.delete("Behavioural Questions");

  const normalizedCategories = HR_QUESTION_CATEGORIES.filter((category) => selectedCategories.has(category));

  return {
    questionCategories: normalizedCategories.length > 0
      ? normalizedCategories
      : [...DEFAULT_HR_INTERVIEW_CONFIG.questionCategories],
    numberOfQuestions: Number.isInteger(Number(source.numberOfQuestions))
      ? Math.min(20, Math.max(1, Number(source.numberOfQuestions)))
      : DEFAULT_HR_INTERVIEW_CONFIG.numberOfQuestions,
    difficulty: ["Easy", "Medium", "Hard"].includes(source.difficulty)
      ? source.difficulty
      : DEFAULT_HR_INTERVIEW_CONFIG.difficulty,
    includeTechnicalQuestions,
    includeBehaviouralQuestions,
  };
}
