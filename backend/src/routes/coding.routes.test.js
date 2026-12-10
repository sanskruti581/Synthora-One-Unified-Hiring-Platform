import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import test from "node:test";
import jwt from "jsonwebtoken";
import Company from "../models/Company.js";
import HiringDrive from "../models/HiringDrive.js";
import Invitation from "../models/Invitation.js";
import Student from "../models/Student.js";
import router from "./coding.routes.js";

const DRIVE_ID = "64a000000000000000000001";
const STUDENT_ID = "64a000000000000000000002";
const COMPANY_ID = "64a000000000000000000003";
const accessStartsAt = new Date(Date.now() - 60_000);
const accessExpiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000);

test("coding timer begins only on the explicit start request and remains stable on retry", async (context) => {
  const student = {
    _id: STUDENT_ID,
    drive: DRIVE_ID,
    currentRound: "Coding",
    result: "Qualified",
    codingStatus: "Not Started",
    codingEmailSent: true,
    codingAccessStartsAt: accessStartsAt,
    codingAccessExpiresAt: accessExpiresAt,
    roundResults: [],
    saveCount: 0,
    save: async function save() {
      this.saveCount += 1;
    },
  };
  const invitation = {
    codingEmailSent: true,
    currentRound: "Coding",
    codingAccessStartsAt: accessStartsAt,
    codingAccessExpiresAt: accessExpiresAt,
  };
  const drive = {
    _id: DRIVE_ID,
    company: COMPANY_ID,
    driveName: "Engineering drive",
    examDate: "2026-01-01",
    examTime: "09:00",
    durationMinutes: 60,
    rounds: ["Coding"],
    codingConfig: { enabled: true, timeLimitMinutes: 30, allowedLanguages: ["javascript"] },
  };

  context.mock.method(jwt, "verify", () => ({ userType: "student", id: STUDENT_ID }));
  context.mock.method(Student, "findById", async () => student);
  context.mock.method(HiringDrive, "findById", async () => drive);
  context.mock.method(Invitation, "findOne", async () => invitation);
  context.mock.method(Company, "findById", async () => ({ companyName: "Synthora" }));

  const app = express();
  app.use(express.json(), router);
  const server = app.listen(0);
  await once(server, "listening");
  context.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const headers = { Authorization: "Bearer test-token" };

  const loadedResponse = await fetch(`${baseUrl}/assessment/${DRIVE_ID}`, { headers });
  assert.equal(loadedResponse.status, 200);
  const loaded = await loadedResponse.json();
  assert.equal(loaded.startedAt, undefined);
  assert.equal(student.saveCount, 0);
  assert.equal(student.roundResults.length, 0);

  const startResponse = await fetch(`${baseUrl}/assessment/${DRIVE_ID}/start`, {
    method: "POST",
    headers,
  });
  assert.equal(startResponse.status, 200);
  const started = await startResponse.json();
  assert.ok(started.startedAt);
  assert.equal(student.codingStatus, "In Progress");
  assert.equal(student.saveCount, 1);

  const retryResponse = await fetch(`${baseUrl}/assessment/${DRIVE_ID}/start`, {
    method: "POST",
    headers,
  });
  assert.equal(retryResponse.status, 200);
  const retried = await retryResponse.json();
  assert.equal(retried.startedAt, started.startedAt);
  assert.equal(retried.codingExpiresAt, started.codingExpiresAt);
  assert.equal(student.saveCount, 2);
});
