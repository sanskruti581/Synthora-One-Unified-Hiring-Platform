import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeHRInterviewConfig,
  validateHRInterviewConfig,
} from "./hrInterviewConfig.js";

test("normalizes selected HR categories, count, and difficulty", () => {
  const config = normalizeHRInterviewConfig({
    questionCategories: ["Behavioural Questions", "Technical Questions"],
    numberOfQuestions: "5",
    difficulty: "Hard",
    includeTechnicalQuestions: true,
    includeBehaviouralQuestions: true,
  });

  assert.deepEqual(config.questionCategories, ["Technical Questions", "Behavioural Questions"]);
  assert.equal(config.numberOfQuestions, 5);
  assert.equal(config.difficulty, "Hard");
});

test("rejects empty categories and unsupported question preferences", () => {
  assert.match(validateHRInterviewConfig({
    questionCategories: [],
    numberOfQuestions: 5,
    difficulty: "Medium",
    includeTechnicalQuestions: false,
    includeBehaviouralQuestions: true,
  }), /at least one/);

  assert.match(validateHRInterviewConfig({
    questionCategories: ["Technical Questions"],
    numberOfQuestions: 21,
    difficulty: "Expert",
    includeTechnicalQuestions: false,
    includeBehaviouralQuestions: true,
  }), /question count must be between 1 and 20/);
});
