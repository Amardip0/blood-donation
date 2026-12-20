import nodemailer from "nodemailer";

function isPlaceholder(val) {
  const s = String(val || "").trim().toLowerCase();
  return !s || s.includes("your_gmail") || s.includes("your_google_app_password") || s.includes("replace_with");
}

export function isSmtpConfigured() {
  return Boolean(
    process.env.SMTP_HOST &&
    !isPlaceholder(process.env.SMTP_USER) &&
    !isPlaceholder(process.env.SMTP_PASS)
  );
}

export function getSmtpStatus() {
  const configured = isSmtpConfigured();
  const user = process.env.SMTP_USER || "";
  const maskedUser = user.includes("@")
    ? `${user.slice(0, 2)}***@${user.split("@")[1]}`
    : "";
  return {
    configured,
    host: configured ? process.env.SMTP_HOST : "",
    port: configured ? Number(process.env.SMTP_PORT || 587) : null,
    from: configured ? (process.env.MAIL_FROM || maskedUser) : ""
  };
}

function createTransporter() {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE || "false") === "true",
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
  });
}

function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function sendOtpEmail({ to, otp, purpose }) {
  if (!isSmtpConfigured()) {
    throw new Error("Email delivery is not configured. Set SMTP_HOST, SMTP_USER and SMTP_PASS.");
  }
  const transporter = createTransporter();
  const isReset = purpose === "password_reset";
  const safeOtp = escapeHtml(otp);
  await transporter.sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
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

  const transporter = createTransporter();
  const from = process.env.MAIL_FROM || process.env.SMTP_USER;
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
  const BATCH_SIZE = 15;
  for (let i = 0; i < realRecipients.length; i += BATCH_SIZE) {
    const batch = realRecipients.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map((recipient) =>
        transporter.sendMail({
          from,
          to: recipient.email,
          subject: subject || `[LifeFlow ${severity.toUpperCase()}] ${title}`,
          text: `${title}\nFrom: ${senderName} (${senderRole})\n\n${message}\n\n${metaLine || ""}`,
          html
        })
      )
    );
    for (const r of results) {
      if (r.status === "fulfilled") sentCount += 1;
      else failedCount += 1;
    }
  }

  return {
    requested: true,
    configured: true,
    sentCount,
    failedCount,
    note: `SMTP emailed ${sentCount} recipient(s)${failedCount ? `, ${failedCount} failed` : ""}${demoSkippedCount ? ` (${demoSkippedCount} demo @lifeflow.org skipped)` : ""}.`
  };
}
