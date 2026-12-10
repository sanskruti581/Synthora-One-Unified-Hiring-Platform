import nodemailer from "nodemailer";

function redactSmtpSecrets(value) {
  let text = String(value ?? "");
  const secretName = /(?:PASS|PASSWORD|SECRET|TOKEN|API[_-]?KEY|MONGO_URI|SMTP_USER)/i;
  const secrets = Object.entries(process.env)
    .filter(([name, secret]) => secretName.test(name) && typeof secret === "string" && secret.length >= 4)
    .flatMap(([, secret]) => [secret, secret.replace(/\s+/g, ""), encodeURIComponent(secret)])
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  for (const secret of secrets) {
    text = text.split(secret).join("[REDACTED]");
  }

  return text.slice(0, 1000);
}

function logMailFailure(error) {
  const safeError = {
    message: redactSmtpSecrets(error?.message || "Unknown SMTP error"),
    code: redactSmtpSecrets(error?.code || ""),
    command: redactSmtpSecrets(error?.command || ""),
    responseCode: error?.responseCode,
    response: redactSmtpSecrets(error?.response || ""),
  };

  console.error("[mailer] Email delivery failed", safeError);

  // Pass only sanitized diagnostics to route-level catch handlers and persistence.
  const sanitizedError = new Error(safeError.message);
  Object.assign(sanitizedError, safeError);
  return sanitizedError;
}

function sanitizeSmtpConfig() {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.replace(/\s+/g, "");
  const port = Number(process.env.SMTP_PORT || 587);
  const configuredFrom = process.env.MAIL_FROM?.trim();
  const fromAddress = configuredFrom || user;
  const fromName = process.env.MAIL_FROM_NAME?.trim() || "Synthora Recruitment";
  const from = fromAddress?.includes("<")
    ? fromAddress
    : `"${fromName}" <${fromAddress}>`;

  return {
    host,
    port,
    secure: port === 465,
    auth: {
      user,
      pass,
    },
    from,
    replyTo: process.env.MAIL_REPLY_TO?.trim() || fromAddress,
  };
}

function isBrevoSelected() {
  const provider = process.env.EMAIL_PROVIDER?.trim().toLowerCase();
  return provider ? provider === "brevo" : Boolean(process.env.BREVO_API_KEY?.trim());
}

function parseMailbox(value) {
  if (typeof value !== "string") return value;
  const match = value.trim().match(/^(.*?)\s*<([^<>]+)>$/);
  if (!match) return { email: value.trim() };
  return {
    name: match[1].trim().replace(/^\"|\"$/g, ""),
    email: match[2].trim(),
  };
}

function getEmailConfigError() {
  const configuredProvider = process.env.EMAIL_PROVIDER?.trim().toLowerCase();
  if (configuredProvider && configuredProvider !== "smtp" && configuredProvider !== "brevo") {
    return "EMAIL_PROVIDER must be either smtp or brevo.";
  }

  if (isBrevoSelected()) {
    if (!process.env.BREVO_API_KEY?.trim()) {
      return "Email provider is set to Brevo but BREVO_API_KEY is missing.";
    }
    if (!process.env.MAIL_FROM?.trim()) {
      return "MAIL_FROM must be set to a verified sender address when using Brevo.";
    }
    const sender = parseMailbox(process.env.MAIL_FROM.trim());
    if (!sender?.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sender.email)) {
      return "MAIL_FROM must contain a valid sender email address.";
    }
    return null;
  }

  const { host, port, auth, from } = sanitizeSmtpConfig();
  if (!host || !auth.user || !auth.pass) {
    return "SMTP is not configured. Set SMTP_HOST, SMTP_USER, and SMTP_PASS in the backend environment.";
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return "SMTP_PORT must be a valid port number.";
  }

  const sender = parseMailbox(from);
  if (!sender?.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sender.email)) {
    return "MAIL_FROM or SMTP_USER must contain a valid sender email address.";
  }
  return null;
}

function assertValidRecipient(to) {
  if (typeof to !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to.trim())) {
    throw new Error("Invitation recipient must be a valid email address.");
  }
}

const BREVO_OVERFLOW_RETRIES = 2;

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function sendConfiguredEmail(message) {
  if (isBrevoSelected()) {
    const apiKey = process.env.BREVO_API_KEY?.trim();
    const from = parseMailbox(message.from);
    const replyTo = message.replyTo ? parseMailbox(message.replyTo) : undefined;
    const recipients = (Array.isArray(message.to) ? message.to : [message.to]).map(parseMailbox);
    const payload = {
      sender: from,
      to: recipients,
      subject: message.subject,
      ...(message.html ? { htmlContent: message.html } : {}),
      ...(message.text ? { textContent: message.text } : {}),
      ...(replyTo ? { replyTo } : {}),
      ...(message.headers ? { headers: message.headers } : {}),
    };

    let response;
    let responseBody = "";
    for (let attempt = 0; ; attempt += 1) {
      response = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": apiKey || "",
          "accept": "application/json",
          "content-type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      responseBody = await response.text();

      const isPreHeaderOverflow =
        response.status === 503 &&
        /upstream connect error|disconnect\/reset before headers/i.test(responseBody) &&
        /reset reason:\s*overflow/i.test(responseBody);
      if (!isPreHeaderOverflow || attempt >= BREVO_OVERFLOW_RETRIES) break;

      await delay(500 * (2 ** attempt));
    }

    if (!response.ok) {
      throw new Error(`Brevo API returned HTTP ${response.status}: ${responseBody}`);
    }

    let result = {};
    try {
      result = responseBody ? JSON.parse(responseBody) : {};
    } catch {
      result = {};
    }
    return { messageId: result.messageId || "accepted-by-brevo" };
  }

  const { host, port, secure, auth } = sanitizeSmtpConfig();
  const transporter = nodemailer.createTransport({ host, port, secure, auth });
  const info = await transporter.sendMail(message);
  const recipients = (Array.isArray(message.to) ? message.to : [message.to])
    .map((recipient) => parseMailbox(recipient)?.email?.toLowerCase())
    .filter(Boolean);
  const accepted = (info.accepted || [])
    .map((recipient) => parseMailbox(typeof recipient === "string" ? recipient : recipient?.address)?.email?.toLowerCase())
    .filter(Boolean);
  const rejected = (info.rejected || [])
    .map((recipient) => parseMailbox(typeof recipient === "string" ? recipient : recipient?.address)?.email?.toLowerCase())
    .filter(Boolean);
  const unaccepted = recipients.filter((recipient) => !accepted.includes(recipient) || rejected.includes(recipient));
  if (unaccepted.length > 0) {
    throw new Error(`SMTP did not accept recipient(s): ${unaccepted.join(", ")}`);
  }
  return info;
}

export function formatGreetingName(name) {
  if (!name) return "Candidate";
  const trimmed = String(name).trim();
  const lower = trimmed.toLowerCase();
  const genericTitles = new Set([
    "student records",
    "student record",
    "students",
    "student",
    "candidates",
    "candidate",
    "candidate name",
    "student name",
    "full name",
    "name",
    "records",
    "record",
    "unnamed",
    "column 1",
    "column 2",
    "column 3"
  ]);
  if (genericTitles.has(lower) || /^column \d+$/i.test(lower)) {
    return "Candidate";
  }
  return trimmed;
}

export async function sendStudentInvitationEmail({
  to,
  studentName,
  companyName,
  driveName,
  jobRole,
  examDate,
  examTime,
  timeZone = "Asia/Kolkata",
  examEndTime,
  durationMinutes,
  activationLink,
}) {
  assertValidRecipient(to);
  const configError = getEmailConfigError();
  if (configError) {
    throw logMailFailure(new Error(configError));
  }

  const { from, replyTo } = sanitizeSmtpConfig();

  try {
    const greeting = formatGreetingName(studentName);
    const windowText = examEndTime ? `${examTime} to ${examEndTime}` : `${examTime} onwards`;
    const text = [
      `Dear ${greeting},`,
      "",
      `You have been invited by ${companyName} to participate in the recruitment process.`,
      "",
      `Company: ${companyName}`,
      `Job Role: ${jobRole}`,
      `Hiring Drive: ${driveName}`,
      "Round: Aptitude Assessment",
      `Exam Date: ${examDate}`,
      `Exam Window: ${windowText}`,
      `Time Zone: ${timeZone}`,
      `Duration: ${durationMinutes} minutes (start anytime during the open window)`,
      "",
      "Please open your unique invitation link:",
      activationLink,
      "",
      "This invitation is personal. Do not share this link.",
      "",
      "Regards,",
      "Synthora Recruitment Team",
    ].join("\n");

    const info = await sendConfiguredEmail({
      from,
      replyTo,
      to,
      subject: `Invitation for Aptitude Assessment - ${companyName}`,
      text,
      headers: {
        "X-Auto-Response-Suppress": "OOF, AutoReply",
      },
      html: `
      <div style="font-family:Arial,sans-serif;line-height:1.6;color:#0f172a">
        <p>Dear ${formatGreetingName(studentName)},</p>
        <p>You have been invited by ${companyName} to participate in the recruitment process.</p>
        <p><strong>Company</strong><br/>${companyName}</p>
        <p><strong>Job Role</strong><br/>${jobRole}</p>
        <p><strong>Hiring Drive</strong><br/>${driveName}</p>
        <p><strong>Round</strong><br/>Aptitude Assessment</p>
        <p><strong>Exam Date</strong><br/>${examDate}</p>
        <p><strong>Exam Window</strong><br/>${windowText}</p>
        <p><strong>Time Zone</strong><br/>${timeZone}</p>
        <p><strong>Duration</strong><br/>${durationMinutes} minutes (You can start at any time during this window)</p>
        <p>Please use your unique invitation link below.</p>
        <p><a href="${activationLink}">${activationLink}</a></p>
        <p>This invitation is personal.<br/>Do not share this link.</p>
        <p>Regards<br/>Synthora Recruitment Team</p>
      </div>
    `,
    });

    console.log(`Email accepted for ${to} via ${isBrevoSelected() ? "Brevo API" : "SMTP"}`, { messageId: info.messageId });
    return { status: "sent" };
  } catch (error) {
    throw logMailFailure(error);
  }
}

export async function sendTechnicalAssessmentInvitationEmail({
  to,
  studentName,
  companyName,
  driveName,
  jobRole,
  accessStartsAt,
  accessExpiresAt,
  assessmentLink,
  aptitudeScore,
  codingScore,
}) {
  const configError = getEmailConfigError();
  if (configError) {
    throw logMailFailure(new Error(configError));
  }

  const { from, replyTo } = sanitizeSmtpConfig();

  try {
    const startsAt = new Date(accessStartsAt).toLocaleString();
    const expiresAt = new Date(accessExpiresAt).toLocaleString();
    const hasCoding = typeof codingScore === "number";
    const roundText = hasCoding ? "required assessment rounds" : "Aptitude Assessment round";
    const greeting = formatGreetingName(studentName);

    const text = [
      `Dear ${greeting},`,
      "",
      `Congratulations! You have successfully cleared the ${roundText} for ${companyName}.`,
      "",
      `You are invited to participate in the Technical Oral Round (AI Viva).`,
      "",
      `Company: ${companyName}`,
      `Job Role: ${jobRole}`,
      `Hiring Drive: ${driveName}`,
      "Round: Technical Oral Round (AI Viva)",
      `Available From: ${startsAt}`,
      `Available Until: ${expiresAt}`,
      "Duration: 15 minutes",
      "",
      "Please open your unique invitation link below to begin:",
      assessmentLink,
      "",
      "This invitation is personal. Do not share this link.",
      "",
      "Regards,",
      "Synthora Recruitment Team",
    ].join("\n");

    const info = await sendConfiguredEmail({
      from,
      replyTo,
      to,
      subject: `Invitation for Technical Oral Round (AI Viva) - ${companyName}`,
      text,
      headers: {
        "X-Auto-Response-Suppress": "OOF, AutoReply",
      },
      html: `
      <div style="font-family:Arial,sans-serif;line-height:1.6;color:#0f172a">
        <p>Dear ${formatGreetingName(studentName)},</p>
        <p>Congratulations! You have successfully cleared the <strong>${roundText}</strong> for <strong>${companyName}</strong>.</p>
        <p>You have qualified for the next round and are invited to take the <strong>Technical Oral Round (AI Viva)</strong>.</p>
        <p><strong>Company</strong><br/>${companyName}</p>
        <p><strong>Job Role</strong><br/>${jobRole}</p>
        <p><strong>Hiring Drive</strong><br/>${driveName}</p>
        <p><strong>Round</strong><br/>Technical Oral Round (AI Viva)</p>
        <p><strong>Available From</strong><br/>${startsAt}</p>
        <p><strong>Available Until</strong><br/>${expiresAt}</p>
        <p><strong>Duration</strong><br/>15 minutes</p>
        <p>Please use your unique invitation link below to begin.</p>
        <p><a href="${assessmentLink}" style="display:inline-block;background:#0284c7;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:700">Start Technical Oral Round</a></p>
        <p>If the button does not work, open this link:<br/><a href="${assessmentLink}">${assessmentLink}</a></p>
        <p>This invitation is personal.<br/>Do not share this link.</p>
        <p>Regards<br/>Synthora Recruitment Team</p>
      </div>
    `,
    });

    console.log(`Technical oral invitation email accepted for ${to} via ${isBrevoSelected() ? "Brevo API" : "SMTP"}`, { messageId: info.messageId });
    return { status: "sent" };
  } catch (error) {
    throw logMailFailure(error);
  }
}

export async function sendAptitudeClearedEmail({
  to,
  studentName,
  companyName,
  driveName,
  jobRole,
}) {
  const configError = getEmailConfigError();
  if (configError) {
    throw logMailFailure(new Error(configError));
  }

  const { from, replyTo } = sanitizeSmtpConfig();

  try {
    const greeting = formatGreetingName(studentName);
    const text = [
      `Dear ${greeting},`,
      "",
      `Congratulations! You have successfully cleared the Aptitude Assessment for ${companyName}.`,
      "",
      `Company: ${companyName}`,
      `Job Role: ${jobRole}`,
      `Hiring Drive: ${driveName}`,
      "Round: Aptitude Assessment",
      "Status: Cutoff Cleared",
      "",
      "Our recruitment team will review your application and communicate the next steps to your registered email address.",
      "",
      "Regards,",
      "Synthora Recruitment Team",
    ].join("\n");

    const info = await sendConfiguredEmail({
      from,
      replyTo,
      to,
      subject: `Aptitude Assessment Cleared - ${companyName}`,
      text,
      headers: {
        "X-Auto-Response-Suppress": "OOF, AutoReply",
      },
      html: `
      <div style="font-family:Arial,sans-serif;line-height:1.6;color:#0f172a">
        <p>Dear ${formatGreetingName(studentName)},</p>
        <p>Congratulations! You have successfully cleared the Aptitude Assessment for <strong>${companyName}</strong>.</p>
        <p><strong>Company</strong><br/>${companyName}</p>
        <p><strong>Job Role</strong><br/>${jobRole}</p>
        <p><strong>Hiring Drive</strong><br/>${driveName}</p>
        <p><strong>Round</strong><br/>Aptitude Assessment</p>
        <p><strong>Status</strong><br/>Cutoff Cleared</p>
        <p>Our recruitment team will review your application and communicate the next steps to your registered email address.</p>
        <p>Regards<br/>Synthora Recruitment Team</p>
      </div>
    `,
    });

    console.log(`Aptitude cleared email accepted for ${to} via ${isBrevoSelected() ? "Brevo API" : "SMTP"}`, { messageId: info.messageId });
    return { status: "sent" };
  } catch (error) {
    throw logMailFailure(error);
  }
}

export async function sendHRInterviewInvitationEmail({
  to,
  studentName,
  companyName,
  driveName,
  jobRole,
  accessStartsAt,
  accessExpiresAt,
  assessmentLink,
}) {
  const configError = getEmailConfigError();
  if (configError) {
    throw logMailFailure(new Error(configError));
  }

  const { from, replyTo } = sanitizeSmtpConfig();

  try {
    const startsAt = new Date(accessStartsAt).toLocaleString();
    const expiresAt = new Date(accessExpiresAt).toLocaleString();
    const greeting = formatGreetingName(studentName);
    const text = [
      `Dear ${greeting},`,
      "",
      `You have been selected by ${companyName} to continue to the HR interview stage.`,
      "",
      "You are invited to participate in the AI-Powered HR Interview Round.",
      "",
      `Company: ${companyName}`,
      `Job Role: ${jobRole}`,
      `Hiring Drive: ${driveName}`,
      "Round: HR Interview (8 AI-Generated Questions)",
      `Available From: ${startsAt}`,
      `Available Until: ${expiresAt}`,
      "",
      "Please open your unique invitation link below to begin:",
      assessmentLink,
      "",
      "This invitation is personal. Do not share this link.",
      "",
      "Regards,",
      "Synthora Recruitment Team",
    ].join("\n");

    const info = await sendConfiguredEmail({
      from,
      replyTo,
      to,
      subject: `Invitation for HR Interview Round - ${companyName}`,
      text,
      headers: {
        "X-Auto-Response-Suppress": "OOF, AutoReply",
      },
      html: `
      <div style="font-family:Arial,sans-serif;line-height:1.6;color:#0f172a">
        <p>Dear ${greeting},</p>
        <p>You have been selected by <strong>${companyName}</strong> to continue to the HR interview stage.</p>
        <p>You are invited to take the <strong>HR Interview Round</strong>.</p>
        <p><strong>Company</strong><br/>${companyName}</p>
        <p><strong>Job Role</strong><br/>${jobRole}</p>
        <p><strong>Hiring Drive</strong><br/>${driveName}</p>
        <p><strong>Round</strong><br/>HR Interview (8 AI-Generated Questions)</p>
        <p><strong>Available From</strong><br/>${startsAt}</p>
        <p><strong>Available Until</strong><br/>${expiresAt}</p>
        <p><a href="${assessmentLink}" style="display:inline-block;background:#0284c7;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:700">Start HR Interview</a></p>
        <p>If the button does not work, open this link:<br/><a href="${assessmentLink}">${assessmentLink}</a></p>
        <p>This invitation is personal.<br/>Do not share this link.</p>
        <p>Regards<br/>Synthora Recruitment Team</p>
      </div>
    `,
    });

    console.log(`HR interview invitation email accepted for ${to} via ${isBrevoSelected() ? "Brevo API" : "SMTP"}`, { messageId: info.messageId });
    return { status: "sent" };
  } catch (error) {
    throw logMailFailure(error);
  }
}

export async function sendCodingAssessmentInvitationEmail({
  to,
  studentName,
  companyName,
  driveName,
  jobRole,
  accessStartsAt,
  accessExpiresAt,
  assessmentLink,
}) {
  assertValidRecipient(to);
  const configError = getEmailConfigError();
  if (configError) throw logMailFailure(new Error(configError));

  const { from, replyTo } = sanitizeSmtpConfig();
  try {
    const startsAt = new Date(accessStartsAt).toLocaleString();
    const expiresAt = new Date(accessExpiresAt).toLocaleString();
    const greeting = formatGreetingName(studentName);
    const text = [
      `Dear ${greeting},`,
      "",
      `Congratulations! You have cleared the previous assessment stage(s) for ${companyName}.`,
      `You are invited to complete the Coding Round for ${jobRole}.`,
      "",
      `Hiring Drive: ${driveName}`,
      `Available From: ${startsAt}`,
      `Available Until: ${expiresAt}`,
      "",
      "Open your personal invitation link to begin:",
      assessmentLink,
      "",
      "This invitation is personal. Do not share this link.",
      "",
      "Regards,",
      "Synthora Recruitment Team",
    ].join("\n");
    const info = await sendConfiguredEmail({
      from,
      replyTo,
      to,
      subject: `Invitation for Coding Round - ${companyName}`,
      text,
      headers: { "X-Auto-Response-Suppress": "OOF, AutoReply" },
    });
    console.log(`Coding assessment invitation email accepted for ${to} via ${isBrevoSelected() ? "Brevo API" : "SMTP"}`, { messageId: info.messageId });
    return { status: "sent" };
  } catch (error) {
    throw logMailFailure(error);
  }
}

export async function sendCandidateStatusEmail({
  to,
  studentName,
  companyName,
  driveName,
  jobRole,
  roundName,
  statusMessage,
  selected = false,
}) {
  assertValidRecipient(to);
  const configError = getEmailConfigError();
  if (configError) throw logMailFailure(new Error(configError));

  const { from, replyTo } = sanitizeSmtpConfig();
  try {
    const greeting = formatGreetingName(studentName);
    const selectedMessage = "Congratulations! You have successfully cleared all the required rounds of the recruitment process and have been selected for the position. Further joining and onboarding details will be shared with you by the company.";
    const message = selected ? selectedMessage : statusMessage;
    const text = [
      `Dear ${greeting},`,
      "",
      message,
      "",
      `Company: ${companyName}`,
      `Job Role: ${jobRole}`,
      `Hiring Drive: ${driveName}`,
      ...(roundName ? [`Round: ${roundName}`] : []),
      "",
      "Regards,",
      "Synthora Recruitment Team",
    ].join("\n");
    const info = await sendConfiguredEmail({
      from,
      replyTo,
      to,
      subject: selected ? `Recruitment Update: Selected - ${companyName}` : `Recruitment Update - ${companyName}`,
      text,
      headers: { "X-Auto-Response-Suppress": "OOF, AutoReply" },
    });
    console.log(`Candidate status email accepted for ${to} via ${isBrevoSelected() ? "Brevo API" : "SMTP"}`, { messageId: info.messageId });
    return { status: "sent" };
  } catch (error) {
    throw logMailFailure(error);
  }
}
