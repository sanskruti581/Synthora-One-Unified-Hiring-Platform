import assert from "node:assert/strict";
import test from "node:test";
import { parseAptitudeCutoff, validateAssessmentWindow } from "./drive.routes.js";

test("accepts an aptitude cutoff of zero and rejects missing or out-of-range values", () => {
  assert.equal(parseAptitudeCutoff(0), 0);
  assert.equal(parseAptitudeCutoff("0"), 0);
  assert.equal(parseAptitudeCutoff(undefined), null);
  assert.equal(parseAptitudeCutoff(""), null);
  assert.equal(parseAptitudeCutoff(-1), null);
  assert.equal(parseAptitudeCutoff(101), null);
});

test("validates optional end time and overnight scheduling in the configured time zone", () => {
  assert.equal(validateAssessmentWindow({
    examDate: "2026-12-01",
    examTime: "09:00",
    durationMinutes: 60,
    timeZone: "Asia/Kolkata",
    requireEndTime: false,
  }), null);

  assert.equal(validateAssessmentWindow({
    examDate: "2026-12-01",
    examTime: "22:00",
    examEndTime: "02:00",
    durationMinutes: 180,
    timeZone: "Asia/Kolkata",
    requireEndTime: false,
  }), null);
});

test("rejects malformed dates, invalid time zones, and windows shorter than the assessment", () => {
  assert.match(validateAssessmentWindow({
    examDate: "12/01/2026",
    examTime: "09:00",
    durationMinutes: 60,
    timeZone: "Asia/Kolkata",
    requireEndTime: false,
  }), /YYYY-MM-DD/);

  assert.match(validateAssessmentWindow({
    examDate: "2026-12-01",
    examTime: "09:00",
    examEndTime: "09:30",
    durationMinutes: 60,
    timeZone: "Asia/Kolkata",
    requireEndTime: false,
  }), /duration must fit/);

  assert.match(validateAssessmentWindow({
    examDate: "2026-12-01",
    examTime: "09:00",
    durationMinutes: 60,
    timeZone: "Not/AZone",
    requireEndTime: false,
  }), /date, start time, or time zone is invalid/);

  assert.match(validateAssessmentWindow({
    examDate: "2026-03-08",
    examTime: "02:30",
    durationMinutes: 60,
    timeZone: "America/New_York",
    requireEndTime: false,
  }), /date, start time, or time zone is invalid/);
});
