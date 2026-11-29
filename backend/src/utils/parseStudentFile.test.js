import assert from "node:assert/strict";
import test from "node:test";
import { parseStudentFileDetailed } from "./parseStudentFile.js";

test("parses valid candidates and reports malformed email fields", async () => {
  const csv = [
    "name,email",
    "Alex One,alex.one@example.com",
    "Taylor Two,taylor@example.org",
    "Invalid Candidate,not-an-email",
  ].join("\n");

  const result = await parseStudentFileDetailed(Buffer.from(csv), "students.csv");

  assert.deepEqual(result.students.map(({ email }) => email), [
    "alex.one@example.com",
    "taylor@example.org",
  ]);
  assert.deepEqual(result.invalidEmails.map(({ email, name }) => ({ email, name })), [
    { email: "not-an-email", name: "Invalid Candidate" },
  ]);
});
