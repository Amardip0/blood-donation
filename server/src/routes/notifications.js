import { Router } from "express";
import { body, validationResult } from "express-validator";
import Notification from "../models/Notification.js";
import User from "../models/User.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";
import { asyncHandler, assertValidObjectId } from "../utils/asyncHandler.js";
import { BLOOD_GROUPS, canDonateTo, evaluateDonorEligibility } from "../utils/blood.js";
import { getSmtpStatus, sendNotificationEmails, verifySmtpConnection } from "../services/email.js";

const router = Router();
const escapeRx = (v) => String(v || "").trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function formatNotification(doc, viewerId) {
  const obj = doc.toObject ? doc.toObject() : doc;
  const readByIds = Array.isArray(obj.readBy) ? obj.readBy.map((id) => String(id)) : [];
  const viewerStr = viewerId ? String(viewerId) : "";
  const isSender = viewerStr && String(obj.sender?._id || obj.sender) === viewerStr;
  return {
    ...obj,
    recipientCount: Array.isArray(obj.recipientIds) ? obj.recipientIds.length : 0,
    isRead: isSender ? true : readByIds.includes(viewerStr)
  };
}

export async function resolveAudienceRecipients(audience = {}) {
  const {
    targetType = "all_hospitals",
    hospitalIds = [],
    state = "",
    district = "",
    taluka = "",
    bloodGroup = "",
    onlyVerified = false,
    onlyAvailableEligible = true
  } = audience;

  const locationFilter = {};
  if (state && String(state).trim()) locationFilter.state = new RegExp(`^${escapeRx(state)}$`, "i");
  if (district && String(district).trim()) locationFilter.district = new RegExp(`^${escapeRx(district)}$`, "i");
  if (taluka && String(taluka).trim()) {
    const tRx = new RegExp(escapeRx(taluka), "i");
    locationFilter.$or = [{ taluka: tRx }, { city: tRx }];
  }

  let recipients = [];
  let excludedUnfitCount = 0;

  if (targetType === "admins") {
    recipients = await User.find({ role: "admin", suspended: false })
      .select("_id name email role");
  } else if (targetType === "specific_hospitals") {
    const cleanIds = Array.isArray(hospitalIds) ? hospitalIds.filter(Boolean) : [];
    if (cleanIds.length) {
      recipients = await User.find({
        _id: { $in: cleanIds },
        role: "hospital",
        suspended: false,
        hospitalApprovalStatus: "approved"
      }).select("_id name hospitalName email role state district taluka city");
    }
  } else if (targetType === "filtered_hospitals" || targetType === "all_hospitals") {
    const hFilter = {
      role: "hospital",
      suspended: false,
      hospitalApprovalStatus: "approved",
      ...(targetType === "filtered_hospitals" ? locationFilter : {})
    };
    if (onlyVerified) hFilter.verified = true;
    recipients = await User.find(hFilter)
      .select("_id name hospitalName email role state district taluka city")
      .limit(1000);
  } else if (targetType === "eligible_donors") {
    const dFilter = { role: "donor", suspended: false, ...locationFilter };
    if (onlyAvailableEligible) dFilter.available = true;
    const rawDonors = await User.find(dFilter)
      .select("_id name email role bloodGroup weightKg age gender lastDonationAt suspended medicalHistory donationRecords state district taluka city")
      .limit(2000);

    for (const d of rawDonors) {
      if (bloodGroup && BLOOD_GROUPS.includes(bloodGroup) && !canDonateTo(d.bloodGroup, bloodGroup)) {
        continue;
      }
      if (!evaluateDonorEligibility(d).eligible) {
        excludedUnfitCount += 1;
        continue;
      }
      recipients.push(d);
    }
  } else if (targetType === "all_staff_and_donors") {
    const [hospitals, rawDonors] = await Promise.all([
      User.find({
        role: "hospital",
        suspended: false,
        hospitalApprovalStatus: "approved",
        ...locationFilter
      }).select("_id name hospitalName email role state district taluka city").limit(1000),
      User.find({
        role: "donor",
        suspended: false,
        available: true,
        ...locationFilter
      }).select("_id name email role bloodGroup weightKg age gender lastDonationAt suspended medicalHistory donationRecords state district taluka city").limit(2000)
    ]);
    recipients.push(...hospitals);
    for (const d of rawDonors) {
      if (bloodGroup && BLOOD_GROUPS.includes(bloodGroup) && !canDonateTo(d.bloodGroup, bloodGroup)) {
        continue;
      }
      if (!evaluateDonorEligibility(d).eligible) {
        excludedUnfitCount += 1;
        continue;
      }
      recipients.push(d);
    }
  }

  return { recipients, excludedUnfitCount };
}

export async function createAndDispatchNotification({
  io,
  senderUser,
  category = "general",
  severity = "info",
  title,
  message,
  audience = { targetType: "all_hospitals" },
  sendEmail = false
}) {
  const { recipients, excludedUnfitCount } = await resolveAudienceRecipients(audience);
  const recipientIds = recipients.map((r) => r._id);

  let emailStats = {
    requested: Boolean(sendEmail),
    configured: getSmtpStatus().configured,
    sentCount: 0,
    failedCount: 0,
    note: sendEmail ? "" : "In-app & Socket.IO delivery only (SMTP email toggle off)."
  };

  if (sendEmail && recipients.length > 0) {
    const locParts = [audience.taluka, audience.district, audience.state].filter(Boolean);
    const metaLine = [
      audience.bloodGroup ? `Compatible Blood Target: ${audience.bloodGroup}` : "",
      locParts.length ? `Area Filter: ${locParts.join(", ")}` : ""
    ].filter(Boolean).join(" · ");

    const emailRecipients = [...recipients];
    if (audience.targetType === "admins" && process.env.ADMIN_NOTIFY_EMAIL) {
      emailRecipients.push({ email: process.env.ADMIN_NOTIFY_EMAIL, name: "LifeFlow Administrator" });
    }

    emailStats = await sendNotificationEmails({
      recipients: emailRecipients,
      title,
      message,
      senderName: senderUser?.hospitalName || senderUser?.name || "LifeFlow System",
      senderRole: senderUser?.role || "system",
      severity,
      metaLine
    });
  }

  const doc = await Notification.create({
    sender: senderUser?._id || undefined,
    senderName: senderUser?.hospitalName || senderUser?.name || "LifeFlow Network",
    senderRole: senderUser?.role && ["admin", "hospital"].includes(senderUser.role) ? senderUser.role : "system",
    category,
    severity,
    title: String(title).trim(),
    message: String(message).trim(),
    audience: {
      targetType: audience.targetType || "all_hospitals",
      hospitalIds: Array.isArray(audience.hospitalIds) ? audience.hospitalIds : [],
      state: String(audience.state || "").trim(),
      district: String(audience.district || "").trim(),
      taluka: String(audience.taluka || "").trim(),
      bloodGroup: String(audience.bloodGroup || "").trim(),
      onlyVerified: Boolean(audience.onlyVerified),
      onlyAvailableEligible: audience.onlyAvailableEligible !== false
    },
    recipientIds,
    excludedCount: excludedUnfitCount,
    readBy: senderUser?._id ? [senderUser._id] : [],
    emailStats
  });

  if (io) {
    io.emit("notification:new", {
      notificationId: doc.id,
      senderId: senderUser?.id || null,
      senderName: doc.senderName,
      senderRole: doc.senderRole,
      category: doc.category,
      severity: doc.severity,
      title: doc.title,
      targetType: doc.audience.targetType,
      recipientIds: recipientIds.map((id) => String(id)),
      createdAt: doc.createdAt
    });
  }

  return { notification: doc, recipientCount: recipients.length, excludedUnfitCount, emailStats };
}

router.use(requireAuth);

router.get("/status", (req, res) => {
  res.json({ smtp: getSmtpStatus() });
});

router.get("/verify-smtp", allowRoles("admin", "hospital"), asyncHandler(async (_req, res) => {
  const result = await verifySmtpConnection();
  res.status(result.ok ? 200 : 502).json(result);
}));

router.get("/hospitals-list", allowRoles("admin"), asyncHandler(async (_req, res) => {
  const hospitals = await User.find({
    role: "hospital",
    suspended: false,
    hospitalApprovalStatus: "approved"
  })
    .select("_id name hospitalName email state district taluka city pincode verified")
    .sort({ hospitalName: 1, name: 1 })
    .limit(500);

  res.json({
    hospitals: hospitals.map((h) => ({
      id: h.id,
      name: h.hospitalName || h.name,
      email: h.email,
      state: h.state || "",
      district: h.district || "",
      taluka: h.taluka || "",
      city: h.city || "",
      pincode: h.pincode || "",
      verified: Boolean(h.verified)
    }))
  });
}));

router.get("/", asyncHandler(async (req, res) => {
  const filter = req.user.role === "admin"
    ? {
        $or: [
          { recipientIds: req.user._id },
          { sender: req.user._id },
          { "audience.targetType": "admins" }
        ]
      }
    : {
        $or: [
          { recipientIds: req.user._id },
          { sender: req.user._id }
        ]
      };

  const docs = await Notification.find(filter)
    .sort({ updatedAt: -1, createdAt: -1 })
    .limit(80);

  const notifications = docs.map((d) => formatNotification(d, req.user._id));
  const unreadCount = notifications.filter((n) => !n.isRead).length;
  res.json({ notifications, unreadCount });
}));

router.post("/preview-recipients", allowRoles("admin", "hospital"), asyncHandler(async (req, res) => {
  const audience = req.body?.audience || req.body || {};
  if (req.user.role === "hospital" && !["admins", "eligible_donors"].includes(audience.targetType)) {
    return res.status(403).json({ message: "Hospitals can only notify Administrators or Eligible Compatible Donors." });
  }

  const { recipients, excludedUnfitCount } = await resolveAudienceRecipients(audience);
  const emailEligibleCount = recipients.filter((r) => Boolean(r.email)).length;

  res.json({
    matchedCount: recipients.length,
    emailEligibleCount,
    excludedUnfitCount,
    smtpConfigured: getSmtpStatus().configured,
    sampleRecipients: recipients.slice(0, 10).map((r) => ({
      id: r.id,
      name: r.hospitalName || r.name,
      role: r.role,
      bloodGroup: r.bloodGroup || null,
      location: [r.taluka || r.city, r.district, r.state].filter(Boolean).join(", ")
    }))
  });
}));

router.post("/", allowRoles("admin", "hospital"), [
  body("title").trim().isLength({ min: 3, max: 160 }).withMessage("Title must be 3–160 characters"),
  body("message").trim().isLength({ min: 5, max: 2000 }).withMessage("Message must be 5–2000 characters"),
  body("severity").optional().isIn(["info", "warning", "critical", "success"]).withMessage("Invalid severity"),
  body("category").optional().isIn(["admin_directive", "hospital_alert", "emergency_broadcast", "stock_transfer", "approval_update", "general"]).withMessage("Invalid category")
], asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ message: errors.array()[0]?.msg || "Invalid notification payload" });
  }

  const audience = req.body.audience || {};
  const targetType = audience.targetType || (req.user.role === "hospital" ? "admins" : "all_hospitals");

  if (req.user.role === "hospital" && !["admins", "eligible_donors"].includes(targetType)) {
    return res.status(403).json({ message: "Hospitals can target Administrators or Eligible Compatible Donors only." });
  }

  const result = await createAndDispatchNotification({
    io: req.app.get("io"),
    senderUser: req.user,
    category: req.body.category || (req.user.role === "admin" ? "admin_directive" : "hospital_alert"),
    severity: req.body.severity || "info",
    title: req.body.title,
    message: req.body.message,
    audience: { ...audience, targetType },
    sendEmail: Boolean(req.body.sendEmail)
  });

  if (result.recipientCount === 0) {
    return res.status(400).json({
      message: "No eligible recipients matched your current filters. Adjust filters before sending."
    });
  }

  res.status(201).json({
    notification: formatNotification(result.notification, req.user._id),
    recipientCount: result.recipientCount,
    excludedUnfitCount: result.excludedUnfitCount,
    emailStats: result.emailStats,
    message: `Sent to ${result.recipientCount} recipient(s). ${result.emailStats.note}`
  });
}));

router.post("/:id/reply", allowRoles("admin", "hospital"), [
  body("message").trim().isLength({ min: 2, max: 1000 }).withMessage("Reply must be 2–1000 characters")
], asyncHandler(async (req, res) => {
  assertValidObjectId(req.params.id, "notification ID");
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ message: errors.array()[0]?.msg || "Invalid reply" });
  }

  const doc = await Notification.findById(req.params.id);
  if (!doc) return res.status(404).json({ message: "Notification thread not found" });

  const isParticipant =
    req.user.role === "admin" ||
    String(doc.sender) === req.user.id ||
    doc.recipientIds.some((id) => String(id) === req.user.id);

  if (!isParticipant) {
    return res.status(403).json({ message: "You do not have access to reply to this thread." });
  }

  const replyText = String(req.body.message).trim();
  let emailDispatched = false;

  if (req.body.sendEmail) {
    const emailTargets = new Set();
    if (doc.sender && String(doc.sender) !== req.user.id) emailTargets.add(String(doc.sender));
    if (req.user.role === "hospital") {
      const admins = await User.find({ role: "admin", suspended: false }).select("_id");
      admins.forEach((a) => emailTargets.add(a.id));
    } else if (req.user.role === "admin") {
      doc.recipientIds.forEach((id) => {
        if (String(id) !== req.user.id) emailTargets.add(String(id));
      });
    }
    if (emailTargets.size > 0 || (req.user.role === "hospital" && process.env.ADMIN_NOTIFY_EMAIL)) {
      const users = emailTargets.size > 0
        ? await User.find({ _id: { $in: Array.from(emailTargets) }, suspended: false }).select("email name hospitalName")
        : [];
      const mailRecipients = [...users];
      if (req.user.role === "hospital" && process.env.ADMIN_NOTIFY_EMAIL) {
        mailRecipients.push({ email: process.env.ADMIN_NOTIFY_EMAIL, name: "LifeFlow Administrator" });
      }
      const mailRes = await sendNotificationEmails({
        recipients: mailRecipients,
        subject: `Re: [LifeFlow] ${doc.title}`,
        title: `New Reply: ${doc.title}`,
        message: replyText,
        senderName: req.user.hospitalName || req.user.name,
        senderRole: req.user.role,
        severity: doc.severity
      });
      emailDispatched = mailRes.sentCount > 0;
    }
  }

  doc.replies.push({
    sender: req.user._id,
    senderName: req.user.hospitalName || req.user.name,
    senderRole: req.user.role,
    message: replyText,
    emailDispatched
  });
  if (!doc.recipientIds.some((id) => String(id) === req.user.id)) {
    doc.recipientIds.push(req.user._id);
  }
  // Reset readBy to only the replier so the other party sees an unread indicator
  doc.readBy = [req.user._id];
  await doc.save();

  req.app.get("io").emit("notification:reply", {
    notificationId: doc.id,
    senderId: req.user.id,
    senderName: req.user.hospitalName || req.user.name,
    senderRole: req.user.role,
    title: doc.title,
    recipientIds: doc.recipientIds.map((id) => String(id))
  });

  res.json({
    notification: formatNotification(doc, req.user._id),
    message: emailDispatched ? "Reply sent live & via SMTP email." : "Reply sent live."
  });
}));

router.patch("/:id/read", asyncHandler(async (req, res) => {
  assertValidObjectId(req.params.id, "notification ID");
  const filter = req.user.role === "admin"
    ? { _id: req.params.id }
    : { _id: req.params.id, $or: [{ recipientIds: req.user._id }, { sender: req.user._id }] };
  const updated = await Notification.findOneAndUpdate(
    filter,
    { $addToSet: { readBy: req.user._id } },
    { new: true }
  );
  if (!updated) return res.status(404).json({ message: "Notification not found or access denied" });
  res.json({ notification: formatNotification(updated, req.user._id) });
}));

router.patch("/read-all", asyncHandler(async (req, res) => {
  const filter = req.user.role === "admin"
    ? { $or: [{ recipientIds: req.user._id }, { "audience.targetType": "admins" }] }
    : { recipientIds: req.user._id };
  await Notification.updateMany(filter, { $addToSet: { readBy: req.user._id } });
  res.json({ ok: true });
}));

export default router;
