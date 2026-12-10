import assert from "node:assert/strict";
import test from "node:test";
import Student from "../models/Student.js";
import { isAptitudeScoreQualified } from "./student.routes.js";
import { promoteStudentToCodingAssessment } from "../utils/technicalAssessment.js";

const emailEnvironmentKeys = ["EMAIL_PROVIDER", "BREVO_API_KEY", "MAIL_FROM", "MAIL_REPLY_TO"];

async function withBrevoEnvironment(run) {
  const previousEnvironment = Object.fromEntries(emailEnvironmentKeys.map((key) => [key, process.env[key]]));
  const previousFetch = globalThis.fetch;
  Object.assign(process.env, {
    EMAIL_PROVIDER: "brevo",
    BREVO_API_KEY: "test-api-key",
    MAIL_FROM: "verified@example.com",
  });

  try {
    await run();
  } finally {
    for (const [key, value] of Object.entries(previousEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    globalThis.fetch = previousFetch;
  }
}

function createDocument(values) {
  return {
    ...values,
    save: async () => {},
  };
}

test("a zero aptitude cutoff qualifies a zero score", () => {
  assert.equal(isAptitudeScoreQualified(0, 100, 0), true);
  assert.equal(isAptitudeScoreQualified(0, 100, 1), false);
});

test("coding invitation retry preserves its active window and does not resend after success", async (context) => {
  await withBrevoEnvironment(async () => {
    let deliveryCount = 0;
    globalThis.fetch = async () => {
      deliveryCount += 1;
      return { ok: true, status: 201, text: async () => '{"messageId":"accepted"}' };
    };
    context.mock.method(Student, "findOneAndUpdate", async () => ({ _id: "student-id" }));

    const startsAt = new Date(Date.now() - 60_000);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    const student = createDocument({
      _id: "student-id",
      email: "candidate@example.com",
      name: "Candidate",
      currentRound: "Coding",
      codingStatus: "Active",
      codingEmailSent: false,
      codingEmailStatus: "failed",
      codingAccessStartsAt: startsAt,
      codingAccessExpiresAt: expiresAt,
    });
    const invitation = createDocument({
      _id: "invitation-id",
      token: "invitation-token",
      currentRound: "Coding",
      codingEmailSent: false,
      codingEmailStatus: "failed",
      codingAccessStartsAt: startsAt,
      codingAccessExpiresAt: expiresAt,
    });
    const drive = {
      _id: "drive-id",
      driveName: "Drive",
      jobRole: "Engineer",
      codingWindowDurationHours: 6,
    };

    await promoteStudentToCodingAssessment({ student, drive, company: { companyName: "Company" }, invitation, forceResendEmail: true });
    await promoteStudentToCodingAssessment({ student, drive, company: { companyName: "Company" }, invitation, forceResendEmail: true });

    assert.equal(deliveryCount, 1);
    assert.equal(student.codingEmailStatus, "sent");
    assert.equal(student.codingEmailSent, true);
    assert.equal(student.codingAccessStartsAt.getTime(), startsAt.getTime());
    assert.equal(student.codingAccessExpiresAt.getTime(), expiresAt.getTime());
    assert.equal(invitation.codingAccessExpiresAt.getTime(), expiresAt.getTime());
  });
});

test("a rejected coding invitation is recorded as failed on both records", async (context) => {
  await withBrevoEnvironment(async () => {
    globalThis.fetch = async () => ({
      ok: false,
      status: 401,
      text: async () => "Unauthorized",
    });
    context.mock.method(Student, "findOneAndUpdate", async () => ({ _id: "student-id" }));

    const student = createDocument({
      _id: "student-id",
      email: "candidate@example.com",
      name: "Candidate",
      currentRound: "Coding",
      codingStatus: "Active",
      codingEmailSent: false,
      codingEmailStatus: "sending",
      codingAccessStartsAt: new Date(Date.now() - 60_000),
      codingAccessExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
    });
    const invitation = createDocument({
      _id: "invitation-id",
      token: "invitation-token",
      currentRound: "Coding",
      codingEmailSent: false,
      codingEmailStatus: "sending",
      codingAccessStartsAt: student.codingAccessStartsAt,
      codingAccessExpiresAt: student.codingAccessExpiresAt,
    });

    await promoteStudentToCodingAssessment({
      student,
      drive: { _id: "drive-id", driveName: "Drive", jobRole: "Engineer" },
      company: { companyName: "Company" },
      invitation,
      forceResendEmail: true,
    });

    assert.equal(student.codingEmailSent, false);
    assert.equal(student.codingEmailStatus, "failed");
    assert.match(student.codingEmailError, /Brevo API returned HTTP 401/);
    assert.equal(invitation.codingEmailSent, false);
    assert.equal(invitation.codingEmailStatus, "failed");
    assert.match(invitation.codingEmailError, /Brevo API returned HTTP 401/);
  });
});

test("a recent in-progress coding invitation claim prevents duplicate sends", async (context) => {
  await withBrevoEnvironment(async () => {
    let deliveryCount = 0;
    globalThis.fetch = async () => {
      deliveryCount += 1;
      return { ok: true, status: 201, text: async () => '{"messageId":"accepted"}' };
    };
    context.mock.method(Student, "findOneAndUpdate", async () => null);
    context.mock.method(Student, "findById", () => ({
      select: async () => ({
        codingEmailSent: false,
        codingEmailStatus: "sending",
        codingEmailAttemptedAt: new Date(),
      }),
    }));

    const student = createDocument({
      _id: "student-id",
      email: "candidate@example.com",
      name: "Candidate",
      currentRound: "Coding",
      codingStatus: "Active",
      codingEmailSent: false,
      codingEmailStatus: "sending",
      codingAccessStartsAt: new Date(Date.now() - 60_000),
      codingAccessExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
    });
    const invitation = createDocument({
      _id: "invitation-id",
      token: "invitation-token",
      currentRound: "Coding",
      codingEmailSent: false,
      codingEmailStatus: "sending",
      codingAccessStartsAt: student.codingAccessStartsAt,
      codingAccessExpiresAt: student.codingAccessExpiresAt,
    });

    await promoteStudentToCodingAssessment({
      student,
      drive: { _id: "drive-id", driveName: "Drive", jobRole: "Engineer" },
      company: { companyName: "Company" },
      invitation,
      forceResendEmail: true,
    });

    assert.equal(deliveryCount, 0);
    assert.equal(student.codingEmailStatus, "sending");
  });
});
