import nodemailer from "nodemailer";

function cleanEnv(val) {
  return String(val || "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .trim()
    .replace(/^["']+|["']+$/g, "")
    .trim();
}

function getApiKey(name) {
  return cleanEnv(process.env[name])
    .replace(/^(?:RESEND_API_KEY|BREVO_API_KEY)\s*=\s*/i, "")
    .replace(/^["']+|["']+$/g, "")
    .trim();
}

export function normalizeFromHeader(rawFrom, fallback = "LifeFlow Blood Network <onboarding@resend.dev>") {
  let s = cleanEnv(rawFrom)
    .replace(/^(?:MAIL_FROM|SMTP_FROM_EMAIL)\s*=\s*/i, "")
    .replace(/[\r\n\t]+/g, " ")
    .trim();
  s = s.replace(/^["']+|["']+$/g, "").trim();
  s = s.replace(/mailto:/gi, "");

  const emailMatch = s.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  if (!emailMatch) {
    return fallback;
  }
  const email = emailMatch[0].trim();
  const beforeEmail = s.slice(0, emailMatch.index);
  const displayName = beforeEmail
    .replace(/[<>\[\]()"'`=]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return displayName ? `${displayName} <${email}>` : email;
}

function isPlaceholder(val) {
  const s = cleanEnv(val).toLowerCase();
  return !s || s.includes("your_gmail") || s.includes("your_google_app_password") || s.includes("replace_with");
}

export function isSmtpConfigured() {
  if (getApiKey("BREVO_API_KEY") || getApiKey("RESEND_API_KEY")) return true;
  return Boolean(
    cleanEnv(process.env.SMTP_HOST) &&
    !isPlaceholder(process.env.SMTP_USER) &&
    !isPlaceholder(process.env.SMTP_PASS)
  );
}

export function getSmtpStatus() {
  const brevoKey = getApiKey("BREVO_API_KEY");
  const resendKey = getApiKey("RESEND_API_KEY");
  const configured = isSmtpConfigured();
  const user = cleanEnv(process.env.SMTP_USER);
  const maskedUser = user.includes("@")
    ? `${user.slice(0, 2)}***@${user.split("@")[1]}`
    : "";
  const rawMailFrom = cleanEnv(process.env.MAIL_FROM);
  const normalizedFrom = rawMailFrom
    ? normalizeFromHeader(rawMailFrom, maskedUser || "LifeFlow Blood Network <onboarding@resend.dev>")
    : maskedUser;
  const effectiveFrom = resendKey && /@(gmail|yahoo|outlook|hotmail)\.com\b|no-reply@lifeflow\.app/i.test(normalizedFrom)
    ? "LifeFlow Blood Network <onboarding@resend.dev>"
    : normalizedFrom;
  return {
    configured,
    transport: brevoKey ? "brevo-https" : resendKey ? "resend-https" : "smtp",
    host: configured ? (brevoKey ? "api.brevo.com" : resendKey ? "api.resend.com" : cleanEnv(process.env.SMTP_HOST)) : "",
    port: configured ? (brevoKey || resendKey ? 443 : Number(process.env.SMTP_PORT || 587)) : null,
    from: configured ? effectiveFrom : ""
  };
}

function createTransporter() {
  const host = cleanEnv(process.env.SMTP_HOST);
  const user = cleanEnv(process.env.SMTP_USER);
  const pass = cleanEnv(process.env.SMTP_PASS).replace(/\s+/g, "");
  return nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE || "false") === "true",
    auth: { user, pass },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000
  });
}

export async function verifySmtpConnection() {
  if (!isSmtpConfigured()) {
    return { ok: false, code: "NOT_CONFIGURED", message: "Email credentials not configured." };
  }
  if (getApiKey("BREVO_API_KEY")) {
    return { ok: true, code: "BREVO_HTTPS", message: "Brevo HTTPS API key configured (port 443)." };
  }
  if (getApiKey("RESEND_API_KEY")) {
    return { ok: true, code: "RESEND_HTTPS", message: "Resend HTTPS API key configured (port 443)." };
  }
  const transporter = createTransporter();
  try {
    await transporter.verify();
    return { ok: true, code: "OK", message: `Connected to ${cleanEnv(process.env.SMTP_HOST)}:${Number(process.env.SMTP_PORT || 587)}` };
  } catch (err) {
    return { ok: false, code: err.code || "SMTP_ERROR", message: err.message };
  }
}

function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function sendRawEmail({ to, toName = "", subject, text, html, transporter = null }) {
  const brevoKey = getApiKey("BREVO_API_KEY");
  const resendKey = getApiKey("RESEND_API_KEY");
  const smtpFallback = normalizeFromHeader(process.env.SMTP_USER, "LifeFlow Blood Network <onboarding@resend.dev>");
  const from = normalizeFromHeader(process.env.MAIL_FROM, smtpFallback);

  if (brevoKey) {
    const fromEmailMatch = from.match(/<([^>]+)>/);
    const senderEmail = fromEmailMatch ? fromEmailMatch[1] : (cleanEnv(process.env.SMTP_USER) || from);
    const senderDisplay = from.replace(/<[^>]+>/, "").trim() || "LifeFlow Blood Network";
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "Content-Type": "application/json", "api-key": brevoKey },
      body: JSON.stringify({
        sender: { name: senderDisplay, email: senderEmail },
        to: [{ email: to, name: toName || to }],
        subject,
        htmlContent: html,
        textContent: text
      })
    });
    if (!r.ok) throw new Error(`Brevo ${r.status}: ${await r.text()}`);
    return;
  }

  if (resendKey) {
    const resendFrom = /@(gmail|yahoo|outlook|hotmail)\.com\b|no-reply@lifeflow\.app/i.test(from)
      ? "LifeFlow Blood Network <onboarding@resend.dev>"
      : from;
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${resendKey}` },
      body: JSON.stringify({ from: resendFrom, to: [to], subject, html, text })
    });
    if (!r.ok) throw new Error(`Resend ${r.status}: ${await r.text()}`);
    return;
  }

  const smtp = transporter || createTransporter();
  await smtp.sendMail({ from, to, subject, text, html });
}

export async function sendOtpEmail({ to, otp, purpose }) {
  if (!isSmtpConfigured()) {
    throw new Error("Email delivery is not configured. Set SMTP_HOST, SMTP_USER and SMTP_PASS.");
  }
  const isReset = purpose === "password_reset";
  const safeOtp = escapeHtml(otp);
  await sendRawEmail({
    to,
    subject: isReset ? "LifeFlow password reset token" : "Verify your LifeFlow email",
    text: `Your one-time LifeFlow ${isReset ? "password reset" : "email verification"} security token is:\n\n${otp}\n\nIt expires in 5 minutes and can only be used once. If you did not request this, ignore this email.`,
    html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:28px;border:1px solid #e2e8f0;border-radius:16px"><h2 style="color:#790B13">LifeFlow Security</h2><p>Your one-time ${isReset ? "password reset" : "email verification"} token is:</p><div style="font-family:monospace;font-size:13px;word-break:break-all;font-weight:bold;padding:14px;background:#FFF7EC;border:1px solid #e2c5a8;border-radius:10px;text-align:center;color:#790B13">${safeOtp}</div><p style="margin-top:14px">This token expires in <b>5 minutes</b> and is deleted immediately after one use.</p></div>`
  });
}

export async function sendNotificationEmails({
  recipients = [],
  subject,
  title,
  message,
  senderName = "LifeFlow Network",
  senderRole = "system",
  severity = "info",
  metaLine = ""
}) {
  const seenEmails = new Set();
  const realRecipients = [];
  let demoSkippedCount = 0;

  for (const r of recipients) {
    const email = String(r?.email || "").trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) continue;
    if (seenEmails.has(email)) continue;
    seenEmails.add(email);
    if (/@lifeflow\.org$/i.test(email)) {
      demoSkippedCount += 1;
      continue;
    }
    realRecipients.push({ ...r, email });
  }

  if (!realRecipients.length) {
    return {
      requested: true,
      configured: isSmtpConfigured(),
      sentCount: 0,
      failedCount: 0,
      note: demoSkippedCount > 0
        ? `Delivered live in-app (${demoSkippedCount} seeded @lifeflow.org demo address(es) skipped from external SMTP).`
        : "No external email addresses in selected audience; delivered live in-app."
    };
  }

  if (!isSmtpConfigured()) {
    return {
      requested: true,
      configured: false,
      sentCount: 0,
      failedCount: 0,
      note: "SMTP credentials not configured in server/.env (SMTP_HOST, SMTP_USER, SMTP_PASS). Notification saved & delivered live in dashboards."
    };
  }

  const transporter = (!getApiKey("BREVO_API_KEY") && !getApiKey("RESEND_API_KEY"))
    ? createTransporter()
    : null;
  const mailSubject = subject || `[LifeFlow ${severity.toUpperCase()}] ${title}`;
  const mailText = `${title}\nFrom: ${senderName} (${senderRole})\n\n${message}\n\n${metaLine || ""}`;
  const severityBadgeColor =
    severity === "critical" ? "#D71927" : severity === "warning" ? "#D97706" : severity === "success" ? "#10B981" : "#0284C7";

  const html = `
    <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:580px;margin:auto;background:#160406;color:#FFF0DC;border-radius:18px;overflow:hidden;border:1px solid #790B13">
      <div style="background:linear-gradient(135deg,#A3121E,#790B13);padding:20px 24px;border-bottom:1px solid rgba(255,240,220,0.18)">
        <span style="display:inline-block;background:${severityBadgeColor};color:#FFF0DC;font-size:11px;font-weight:700;letter-spacing:0.8px;padding:4px 10px;border-radius:999px;text-transform:uppercase">${escapeHtml(severity)} ALERT</span>
        <h2 style="margin:10px 0 4px;font-size:20px;color:#FFF0DC">${escapeHtml(title)}</h2>
        <p style="margin:0;font-size:12px;color:#D4B5A0">From: ${escapeHtml(senderName)} (${escapeHtml(senderRole.toUpperCase())})</p>
      </div>
      <div style="padding:22px 24px;background:#220407">
        <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#FFF0DC;white-space:pre-line">${escapeHtml(message)}</p>
        ${metaLine ? `<div style="padding:10px 12px;border-radius:10px;background:rgba(255,240,220,0.08);border:1px solid rgba(255,240,220,0.16);font-size:12px;color:#D4B5A0">${escapeHtml(metaLine)}</div>` : ""}
        <p style="margin:18px 0 0;font-size:12px;color:#D4B5A0">Sign in to your LifeFlow dashboard to reply or take live action.</p>
      </div>
    </div>
  `;

  let sentCount = 0;
  let failedCount = 0;
  let lastError = "";
  const BATCH_SIZE = 15;
  for (let i = 0; i < realRecipients.length; i += BATCH_SIZE) {
    const batch = realRecipients.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map((recipient) =>
        sendRawEmail({
          to: recipient.email,
          toName: recipient.name || recipient.hospitalName || "",
          subject: mailSubject,
          text: mailText,
          html,
          transporter
        })
      )
    );
    for (const r of results) {
      if (r.status === "fulfilled") {
        sentCount += 1;
      } else {
        failedCount += 1;
        lastError = r.reason?.code || r.reason?.message || "Email delivery failed";
        console.error("Email delivery failed:", r.reason?.code, r.reason?.message);
      }
    }
  }

  return {
    requested: true,
    configured: true,
    sentCount,
    failedCount,
    note: `Email delivered: ${sentCount}${failedCount ? `, ${failedCount} failed (${lastError})` : ""}${demoSkippedCount ? ` (${demoSkippedCount} demo @lifeflow.org skipped)` : ""}.`
  };
}
