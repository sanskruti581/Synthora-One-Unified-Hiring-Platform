import assert from "node:assert/strict";
import test from "node:test";
import { sendStudentInvitationEmail } from "./mailer.js";

const emailEnvironmentKeys = ["EMAIL_PROVIDER", "BREVO_API_KEY", "MAIL_FROM", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS"];

async function withBrevoEnvironment(run) {
  const previousEnvironment = Object.fromEntries(emailEnvironmentKeys.map((key) => [key, process.env[key]]));
  const previousFetch = globalThis.fetch;
  Object.assign(process.env, {
    EMAIL_PROVIDER: "brevo",
    BREVO_API_KEY: "test-api-key",
    MAIL_FROM: "verified@example.com",
  });
  delete process.env.SMTP_HOST;
  delete process.env.SMTP_USER;
  delete process.env.SMTP_PASS;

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

test("sends a separate invitation email to each valid recipient", async () => {
  await withBrevoEnvironment(async () => {
    const sentMessages = [];
    globalThis.fetch = async (_url, options) => {
      sentMessages.push(JSON.parse(options.body));
      return { ok: true, status: 201, text: async () => '{"messageId":"accepted"}' };
    };

    for (const to of ["alex@example.com", "taylor@example.com"]) {
      const result = await sendStudentInvitationEmail({
        to,
        studentName: "Candidate",
        companyName: "Synthora",
        driveName: "Test Drive",
        jobRole: "Engineer",
        examDate: "2026-12-01",
        examTime: "10:00",
        durationMinutes: 60,
        activationLink: "https://example.com/invite/test",
      });
      assert.equal(result.status, "sent");
    }

    assert.deepEqual(sentMessages.map(({ to }) => to[0].email), [
      "alex@example.com",
      "taylor@example.com",
    ]);
  });
});

test("rejects a recipient when the email provider rejects delivery", async () => {
  await withBrevoEnvironment(async () => {
    globalThis.fetch = async () => ({
      ok: false,
      status: 401,
      text: async () => "Unauthorized",
    });

    await assert.rejects(
      sendStudentInvitationEmail({
        to: "alex@example.com",
        studentName: "Candidate",
        companyName: "Synthora",
        driveName: "Test Drive",
        jobRole: "Engineer",
        examDate: "2026-12-01",
        examTime: "10:00",
        durationMinutes: 60,
        activationLink: "https://example.com/invite/test",
      }),
      /Brevo API returned HTTP 401/,
    );
  });
});

test("retries Brevo pre-header overflow and reports acceptance after recovery", async () => {
  await withBrevoEnvironment(async () => {
    let attempts = 0;
    globalThis.fetch = async () => {
      attempts += 1;
      if (attempts === 1) {
        return {
          ok: false,
          status: 503,
          text: async () => "upstream connect error or disconnect/reset before headers. reset reason: overflow",
        };
      }
      return { ok: true, status: 201, text: async () => '{"messageId":"accepted"}' };
    };

    const result = await sendStudentInvitationEmail({
      to: "alex@example.com",
      studentName: "Candidate",
      companyName: "Synthora",
      driveName: "Test Drive",
      jobRole: "Engineer",
      examDate: "2026-12-01",
      examTime: "10:00",
      durationMinutes: 60,
      activationLink: "https://example.com/invite/test",
    });

    assert.equal(result.status, "sent");
    assert.equal(attempts, 2);
  });
});

test("does not claim delivery when email configuration is missing", async () => {
  await withBrevoEnvironment(async () => {
    delete process.env.BREVO_API_KEY;
    await assert.rejects(
      sendStudentInvitationEmail({
        to: "alex@example.com",
        studentName: "Candidate",
        companyName: "Synthora",
        driveName: "Test Drive",
        jobRole: "Engineer",
        examDate: "2026-12-01",
        examTime: "10:00",
        durationMinutes: 60,
        activationLink: "https://example.com/invite/test",
      }),
      /BREVO_API_KEY is missing/,
    );
  });
});

test("rejects malformed recipient addresses before contacting the provider", async () => {
  await withBrevoEnvironment(async () => {
    let contactedProvider = false;
    globalThis.fetch = async () => {
      contactedProvider = true;
      return { ok: true, status: 201, text: async () => "{}" };
    };

    await assert.rejects(
      sendStudentInvitationEmail({
        to: "not-an-email",
        studentName: "Candidate",
        companyName: "Synthora",
        driveName: "Test Drive",
        jobRole: "Engineer",
        examDate: "2026-12-01",
        examTime: "10:00",
        durationMinutes: 60,
        activationLink: "https://example.com/invite/test",
      }),
      /valid email address/,
    );
    assert.equal(contactedProvider, false);
  });
});
