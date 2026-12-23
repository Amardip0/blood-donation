import { Router } from "express";
import { body, validationResult } from "express-validator";
import crypto from "node:crypto";
import rateLimit from "express-rate-limit";
import BloodRequest from "../models/BloodRequest.js";
import User from "../models/User.js";
import { requireAuth, optionalAuth, allowRoles } from "../middleware/auth.js";
import {
  BLOOD_GROUPS,
  canDonateTo,
  evaluateDonorEligibility,
  extractMobile10,
  isValidMobile10,
  isValidPersonName,
  sanitizeSearchQuery,
  sanitizeText,
  validateRequisitionSlipUpload
} from "../utils/blood.js";
import { createAndDispatchNotification } from "./notifications.js";
import { asyncHandler, assertValidObjectId } from "../utils/asyncHandler.js";

const router = Router();

const guestRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many blood requests from this network. Please wait 15 minutes." }
});

const cancelRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many cancellation attempts. Please try again later." }
});

async function generateTrackingCode() {
  for (let i = 0; i < 8; i++) {
    const code = `LF-${crypto.randomInt(10000, 100000)}`;
    const exists = await BloodRequest.exists({ trackingCode: code });
    if (!exists) return code;
  }
  return `LF-${Date.now().toString().slice(-6)}`;
}

function formatPledge(p, revealContact) {
  return {
    _id: p._id,
    donor: p.donor?._id || p.donor,
    donorName: p.donorName || p.donor?.name || "Verified Donor",
    donorBloodGroup: p.donorBloodGroup || p.donor?.bloodGroup || null,
    donorPhone: revealContact ? (p.donorPhone || p.donor?.phone || "") : "",
    units: p.units || 1,
    status: p.status || "pledged",
    pledgedAt: p.pledgedAt
  };
}

function formatRequestForUser(doc, viewer, { byTrackingLink = false } = {}) {
  const obj = doc.toObject ? doc.toObject() : doc;
  const isStaff = Boolean(viewer && ["admin", "hospital"].includes(viewer.role));
  const isOwner = Boolean(viewer && obj.requester && String(obj.requester?._id || obj.requester) === String(viewer._id));
  const matchedList = Array.isArray(obj.matchedDonors) ? obj.matchedDonors : [];
  const pledgesList = Array.isArray(obj.pledges) ? obj.pledges : [];
  const viewerMatched = Boolean(
    viewer && (
      matchedList.some((d) => String(d._id || d) === String(viewer._id)) ||
      pledgesList.some((p) => String(p.donor?._id || p.donor) === String(viewer._id))
    )
  );
  const revealContacts = isStaff || isOwner || byTrackingLink;
  const unitsRequired = obj.unitsRequired || obj.units || 1;
  const unitsPledged = obj.unitsPledged ?? pledgesList.filter((p) => p.status !== "cancelled").reduce((s, p) => s + (p.units || 1), 0);
  const unitsFulfilled = obj.unitsFulfilled ?? (obj.status === "fulfilled" ? unitsRequired : 0);

  return {
    _id: obj._id,
    isGuestRequest: Boolean(obj.isGuestRequest),
    trackingCode: revealContacts ? obj.trackingCode : undefined,
    patientName: revealContacts || viewer ? obj.patientName : `${String(obj.patientName || "Patient").split(" ")[0]} ***`,
    bloodGroup: obj.bloodGroup,
    units: unitsRequired,
    unitsRequired,
    unitsPledged,
    unitsFulfilled,
    urgency: obj.urgency,
    hospitalName: obj.hospitalName,
    address: obj.address,
    contactPhone: revealContacts || viewerMatched ? (obj.contactPhone || "") : "",
    notes: obj.notes || "",
    requisitionSlip: revealContacts ? (obj.requisitionSlip || "") : "",
    hasRequisitionSlip: Boolean(obj.requisitionSlip),
    status: obj.status,
    requester: obj.requester && obj.requester.name ? { _id: obj.requester._id, name: obj.requester.name, role: obj.requester.role } : obj.requester || null,
    matchedCount: Math.max(matchedList.length, pledgesList.filter((p) => p.status !== "cancelled").length),
    viewerHasResponded: viewerMatched,
    pledges: pledgesList.map((p) => formatPledge(p, revealContacts)),
    matchedDonors: revealContacts
      ? matchedList.map((d) => (d.name ? { _id: d._id, name: d.name, bloodGroup: d.bloodGroup, phone: d.phone || "", verified: Boolean(d.verified) } : d))
      : [],
    fulfilledAt: obj.fulfilledAt || null,
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt
  };
}

// Public/community active requests feed (optionalAuth enriches details)
router.get("/", optionalAuth, asyncHandler(async (req, res) => {
  const { status, bloodGroup, urgency, search } = req.query;
  const filter = {};
  if (status && ["pending", "partially_matched", "matched", "donor_en_route", "fulfilled", "cancelled"].includes(status)) {
    filter.status = status;
  } else if (req.query.includeClosed !== "true") {
    filter.status = { $in: ["pending", "partially_matched", "matched", "donor_en_route", "fulfilled"] };
  }
  if (bloodGroup && BLOOD_GROUPS.includes(bloodGroup)) filter.bloodGroup = bloodGroup;
  if (urgency && ["normal", "urgent", "critical"].includes(urgency)) filter.urgency = urgency;
  const cleanSearch = sanitizeSearchQuery(search, 100);
  if (cleanSearch) {
    const q = cleanSearch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(q, "i");
    filter.$or = [{ hospitalName: regex }, { patientName: regex }, { address: regex }, { bloodGroup: regex }, { trackingCode: regex }];
  }

  const items = await BloodRequest.find(filter)
    .populate("requester", "name role")
    .populate("matchedDonors", "name bloodGroup phone verified")
    .sort({ createdAt: -1 })
    .limit(100);

  res.json({ requests: items.map((doc) => formatRequestForUser(doc, req.user)) });
}));

// Public tracking lookup by unique trackingCode (e.g. LF-84920)
router.get("/track/:trackingCode", optionalAuth, asyncHandler(async (req, res) => {
  const code = String(req.params.trackingCode || "").trim().toUpperCase();
  if (!/^LF-\d{4,8}$/.test(code)) {
    return res.status(400).json({ message: "Enter a valid tracking code (e.g. LF-84920)." });
  }
  const item = await BloodRequest.findOne({ trackingCode: code })
    .populate("requester", "name role")
    .populate("matchedDonors", "name bloodGroup phone verified");

  if (!item) return res.status(404).json({ message: `No blood request found for code ${code}.` });
  res.json({ request: formatRequestForUser(item, req.user, { byTrackingLink: true }) });
}));

// Guest/Seeker cancel by tracking code + strict authorization or full contact phone verification
router.post("/track/:trackingCode/cancel", optionalAuth, cancelRequestLimiter, asyncHandler(async (req, res) => {
  const code = String(req.params.trackingCode || "").trim().toUpperCase();
  if (!/^LF-\d{4,8}$/.test(code)) {
    return res.status(400).json({ message: "Invalid tracking code." });
  }
  const item = await BloodRequest.findOne({ trackingCode: code });
  if (!item) return res.status(404).json({ message: "Request not found" });
  if (item.status === "fulfilled") return res.status(400).json({ message: "Fulfilled requests cannot be cancelled." });

  const isStaff = Boolean(req.user && ["admin", "hospital"].includes(req.user.role));
  const isOwner = Boolean(req.user && item.requester && String(item.requester) === String(req.user._id));
  const suppliedPhone = extractMobile10(req.body?.contactPhone || "");
  const phoneMatches = Boolean(item.normalizedPhone && suppliedPhone.length === 10 && item.normalizedPhone === suppliedPhone);

  if (!isStaff && !isOwner && !phoneMatches) {
    return res.status(403).json({ message: "Valid 10-digit contact mobile matching this tracking code is required to cancel." });
  }

  item.status = "cancelled";
  await item.save();

  const populated = await BloodRequest.findById(item._id)
    .populate("requester", "name role")
    .populate("matchedDonors", "name bloodGroup phone verified");

  const io = req.app.get("io");
  io.emit("request-status", { requestId: item.id, trackingCode: item.trackingCode, status: item.status, unitsPledged: item.unitsPledged, unitsRequired: item.unitsRequired });
  io.emit("request-updated", formatRequestForUser(populated, null));

  res.json({ request: formatRequestForUser(populated, null, { byTrackingLink: true }), message: "Request cancelled." });
}));

// Role-aware personal / operational queue (must precede /:id route)
router.get("/mine", requireAuth, asyncHandler(async (req, res) => {
  let filter = { requester: req.user._id };
  if (["admin", "hospital"].includes(req.user.role)) {
    filter = {};
  } else if (req.user.role === "donor") {
    const compatNeedGroups = req.user.bloodGroup
      ? BLOOD_GROUPS.filter((recipientGroup) => canDonateTo(req.user.bloodGroup, recipientGroup))
      : BLOOD_GROUPS;
    filter = {
      $or: [
        { matchedDonors: req.user._id },
        {
          status: { $in: ["pending", "partially_matched", "matched", "donor_en_route"] },
          bloodGroup: { $in: compatNeedGroups }
        }
      ]
    };
  }
  const items = await BloodRequest.find(filter)
    .populate("requester", "name role")
    .populate("matchedDonors", "name bloodGroup phone verified")
    .sort({ createdAt: -1 })
    .limit(200);

  res.json({ requests: items.map((doc) => formatRequestForUser(doc, req.user)) });
}));

// Frictionless emergency request creation (works both authenticated AND guest!)
router.post("/", optionalAuth, guestRequestLimiter, [
  body("patientName").trim().custom((v) => isValidPersonName(v)).withMessage("Patient name must contain letters only (no numbers or symbols, 2–100 chars)"),
  body("bloodGroup").isIn(BLOOD_GROUPS).withMessage("Select a valid blood group"),
  body("units").optional().isInt({ min: 1, max: 20 }).withMessage("Units must be between 1 and 20"),
  body("unitsRequired").optional().isInt({ min: 1, max: 20 }).withMessage("Units required must be between 1 and 20"),
  body("urgency").optional().isIn(["normal", "urgent", "critical"]).withMessage("Invalid urgency level"),
  body("hospitalName").trim().isLength({ min: 2, max: 150 }).withMessage("Hospital name must be 2–150 characters"),
  body("address").trim().isLength({ min: 4, max: 300 }).withMessage("Hospital address must be at least 4 characters"),
  body("contactPhone").optional({ checkFalsy: true }).trim().custom((v) => isValidMobile10(v)).withMessage("Contact mobile must be exactly 10 digits (starting with 6–9)"),
  body("notes").optional({ checkFalsy: true }).trim().isLength({ max: 500 }).withMessage("Notes must be under 500 characters")
], asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const first = errors.array()[0];
    return res.status(400).json({ message: first?.msg || "Invalid request fields", errors: errors.array() });
  }

  const unitsNeeded = Number(req.body.unitsRequired ?? req.body.units);
  if (!Number.isInteger(unitsNeeded) || unitsNeeded < 1 || unitsNeeded > 20) {
    return res.status(400).json({ message: "Units needed must be between 1 and 20." });
  }

  const isGuest = !req.user;
  const rawPhone = String(req.body.contactPhone || req.user?.phone || "").trim();
  const normalizedPhone = extractMobile10(rawPhone);

  if (!isValidMobile10(normalizedPhone)) {
    return res.status(400).json({ message: "A valid 10-digit mobile number (starting with 6–9) is required." });
  }
  const contactPhone = normalizedPhone;

  const slipCheck = validateRequisitionSlipUpload(req.body.requisitionSlip, req.body.requisitionSlipName);
  if (!slipCheck.valid) {
    return res.status(400).json({ message: slipCheck.message });
  }

  // Enforce max 2 active requests per phone number to prevent spam
  if (normalizedPhone) {
    const activeForPhone = await BloodRequest.countDocuments({
      normalizedPhone,
      status: { $in: ["pending", "partially_matched", "matched", "donor_en_route"] }
    });
    if (activeForPhone >= 2) {
      return res.status(429).json({
        message: "Rate limit: maximum 2 active requests allowed per contact phone number."
      });
    }
  }

  const trackingCode = await generateTrackingCode();
  const {
    patientName,
    bloodGroup,
    urgency = "urgent",
    hospitalName,
    address,
    notes = "",
    requisitionSlip = ""
  } = req.body;

  const item = await BloodRequest.create({
    requester: req.user?._id || undefined,
    isGuestRequest: isGuest,
    trackingCode,
    patientName: sanitizeText(patientName, 100),
    bloodGroup,
    units: unitsNeeded,
    unitsRequired: unitsNeeded,
    unitsPledged: 0,
    unitsFulfilled: 0,
    urgency,
    hospitalName: sanitizeText(hospitalName, 150),
    address: sanitizeText(address, 300),
    contactPhone,
    normalizedPhone,
    notes: sanitizeText(notes, 500),
    requisitionSlip,
    status: "pending"
  });

  if (item.urgency === "critical" || item.urgency === "urgent") {
    const donors = await User.find({ role: "donor", available: true, suspended: false })
      .select("bloodGroup weightKg age lastDonationAt gender medicalHistory donationRecords suspended");
    const matches = donors.filter(
      (d) => canDonateTo(d.bloodGroup, item.bloodGroup) && evaluateDonorEligibility(d).eligible
    );

    if (item.urgency === "critical") {
      req.app.get("io").emit("critical-request", {
        requestId: item.id,
        trackingCode: item.trackingCode,
        bloodGroup: item.bloodGroup,
        units: item.unitsRequired,
        urgency: item.urgency,
        hospitalName: item.hospitalName,
        donorIds: matches.map((d) => d.id)
      });
    }
  }

  const populated = await BloodRequest.findById(item._id)
    .populate("requester", "name role")
    .populate("matchedDonors", "name bloodGroup phone verified");

  const publicPayload = formatRequestForUser(populated, req.user);
  const creatorPayload = formatRequestForUser(populated, req.user, { byTrackingLink: true });
  req.app.get("io").emit("request-created", publicPayload);

  res.status(201).json({
    request: creatorPayload,
    trackingCode,
    trackingUrl: `/track/${trackingCode}`
  });
}));

// Donor pledges / responds to a blood request (supports partial multi-unit pledges!)
router.post("/:id/respond", requireAuth, allowRoles("donor", "admin"), asyncHandler(async (req, res) => {
  assertValidObjectId(req.params.id, "request ID");
  const item = await BloodRequest.findById(req.params.id);
  if (!item) return res.status(404).json({ message: "Request not found" });
  if (["fulfilled", "cancelled"].includes(item.status)) {
    return res.status(400).json({ message: "This request is already closed." });
  }

  if (req.user.role === "donor") {
    if (!req.user.bloodGroup) {
      return res.status(400).json({ message: "Add your blood group in your profile before responding." });
    }
    if (!canDonateTo(req.user.bloodGroup, item.bloodGroup)) {
      return res.status(400).json({
        message: `Blood group ${req.user.bloodGroup} is not red-cell compatible with ${item.bloodGroup}.`
      });
    }
    const elig = evaluateDonorEligibility(req.user);
    if (!elig.eligible) {
      return res.status(403).json({
        message: elig.ineligibleReasons[0] || "You do not currently meet donor medical eligibility criteria.",
        reasons: elig.ineligibleReasons
      });
    }
  }

  const unitsRequired = item.unitsRequired || item.units || 1;
  const existingPledge = item.pledges.find((p) => String(p.donor) === String(req.user._id) && p.status !== "cancelled");

  if (existingPledge) {
    if (req.body?.enRoute) {
      existingPledge.status = "en_route";
      if (item.unitsPledged >= unitsRequired || item.status === "matched" || item.status === "partially_matched") {
        item.status = "donor_en_route";
      }
      await item.save();
    } else {
      return res.status(409).json({ message: "You have already pledged to this blood request." });
    }
  } else {
    const remaining = Math.max(0, unitsRequired - (item.unitsPledged || 0));
    if (remaining <= 0) {
      return res.status(400).json({ message: "All required units for this request have already been pledged." });
    }
    const pledgeUnits = Math.min(remaining, Math.max(1, Math.min(5, Number(req.body?.units) || 1)));

    if (!item.matchedDonors.some((d) => String(d) === String(req.user._id))) {
      item.matchedDonors.push(req.user._id);
    }

    item.pledges.push({
      donor: req.user._id,
      donorName: req.user.name,
      donorBloodGroup: req.user.bloodGroup || item.bloodGroup,
      donorPhone: req.user.phone || "",
      units: pledgeUnits,
      status: req.body?.enRoute ? "en_route" : "pledged"
    });

    item.unitsPledged = item.pledges
      .filter((p) => p.status !== "cancelled")
      .reduce((sum, p) => sum + (p.units || 1), 0);

    if (req.body?.enRoute && item.unitsPledged >= unitsRequired) {
      item.status = "donor_en_route";
    } else if (item.unitsPledged >= unitsRequired) {
      item.status = "matched";
    } else {
      item.status = "partially_matched";
    }
    await item.save();
  }

  const populated = await BloodRequest.findById(item._id)
    .populate("requester", "name role")
    .populate("matchedDonors", "name bloodGroup phone verified");

  const io = req.app.get("io");
  io.emit("request-status", {
    requestId: item.id,
    trackingCode: item.trackingCode,
    status: item.status,
    unitsPledged: item.unitsPledged,
    unitsRequired,
    unitsFulfilled: item.unitsFulfilled,
    matchedCount: item.matchedDonors.length
  });
  io.emit("request-updated", formatRequestForUser(populated, null));

  res.json({
    message: req.body?.enRoute
      ? "Marked as donor en route."
      : `Thank you! Pledged (${item.unitsPledged}/${unitsRequired} units matched).`,
    request: formatRequestForUser(populated, req.user)
  });
}));

// Hospital / Admin triggers live targeted emergency broadcast for an active request
router.post("/:id/broadcast", requireAuth, allowRoles("hospital", "admin"), asyncHandler(async (req, res) => {
  assertValidObjectId(req.params.id, "request ID");
  const item = await BloodRequest.findById(req.params.id);
  if (!item) return res.status(404).json({ message: "Request not found" });
  if (["fulfilled", "cancelled"].includes(item.status)) {
    return res.status(400).json({ message: "Cannot broadcast a closed request." });
  }

  const state = String(req.body?.state || "").trim();
  const district = String(req.body?.district || "").trim();
  const taluka = String(req.body?.taluka || "").trim();
  const customNote = String(req.body?.message || "").trim().slice(0, 200);
  const sendEmail = Boolean(req.body?.sendEmail);

  item.urgency = "critical";
  await item.save();

  const dispatchRes = await createAndDispatchNotification({
    io: req.app.get("io"),
    senderUser: req.user,
    category: "emergency_broadcast",
    severity: "critical",
    title: `CRITICAL ${item.bloodGroup} Blood Needed (${item.unitsRequired} unit${item.unitsRequired > 1 ? "s" : ""})`,
    message: `${item.hospitalName} (${item.address}) needs ${item.unitsRequired} unit(s) of ${item.bloodGroup} blood urgently (Code: ${item.trackingCode}).${customNote ? ` Note: ${customNote}` : ""}`,
    audience: {
      targetType: "eligible_donors",
      state,
      district,
      taluka,
      bloodGroup: item.bloodGroup,
      onlyAvailableEligible: true
    },
    sendEmail
  });

  req.app.get("io").emit("critical-request", {
    requestId: item.id,
    trackingCode: item.trackingCode,
    bloodGroup: item.bloodGroup,
    units: item.unitsRequired,
    urgency: "critical",
    hospitalName: item.hospitalName,
    donorIds: dispatchRes.notification.recipientIds.map((id) => String(id)),
    broadcast: true,
    customMessage: customNote
  });

  const populated = await BloodRequest.findById(item._id)
    .populate("requester", "name role")
    .populate("matchedDonors", "name bloodGroup phone verified");

  res.json({
    notifiedCount: dispatchRes.recipientCount,
    excludedUnfitCount: dispatchRes.excludedUnfitCount,
    emailStats: dispatchRes.emailStats,
    message: `Emergency broadcast sent to ${dispatchRes.recipientCount} fit compatible donor(s) (${dispatchRes.excludedUnfitCount} unfit donor(s) excluded). ${dispatchRes.emailStats.note}`,
    request: formatRequestForUser(populated, req.user)
  });
}));

router.patch("/:id/status", requireAuth, asyncHandler(async (req, res) => {
  assertValidObjectId(req.params.id, "request ID");
  const nextStatus = req.body.status;
  if (!["pending", "partially_matched", "matched", "donor_en_route", "fulfilled", "cancelled"].includes(nextStatus)) {
    return res.status(400).json({ message: "Invalid status" });
  }

  const item = await BloodRequest.findById(req.params.id);
  if (!item) return res.status(404).json({ message: "Request not found" });

  const isStaff = ["admin", "hospital"].includes(req.user.role);
  const isOwner = item.requester && String(item.requester) === String(req.user._id);
  const isMatchedDonor = item.matchedDonors.some((d) => String(d) === String(req.user._id));

  if (!isStaff) {
    if (isOwner && nextStatus === "cancelled" && item.status !== "fulfilled") {
      // Requester can cancel their own unfulfilled request
    } else if (isMatchedDonor && nextStatus === "donor_en_route" && ["pending", "partially_matched", "matched"].includes(item.status)) {
      // Matched donor can mark en route
    } else {
      return res.status(403).json({ message: "Insufficient permissions for this status transition" });
    }
  }

  item.status = nextStatus;
  if (nextStatus === "fulfilled") {
    item.unitsFulfilled = item.unitsRequired || item.units || 1;
    item.fulfilledAt = new Date();
    item.fulfilledBy = req.user._id;
    item.pledges.forEach((p) => {
      if (p.status !== "cancelled") p.status = "fulfilled";
    });
  }
  await item.save();

  const populated = await BloodRequest.findById(item._id)
    .populate("requester", "name role")
    .populate("matchedDonors", "name bloodGroup phone verified");

  const io = req.app.get("io");
  io.emit("request-status", {
    requestId: item.id,
    trackingCode: item.trackingCode,
    status: item.status,
    unitsPledged: item.unitsPledged,
    unitsRequired: item.unitsRequired,
    unitsFulfilled: item.unitsFulfilled,
    matchedCount: item.matchedDonors.length
  });
  io.emit("request-updated", formatRequestForUser(populated, null));

  res.json({ request: formatRequestForUser(populated, req.user) });
}));

// Single request lookup with strict field projection (IDOR-safe, after named routes)
router.get("/:id", optionalAuth, asyncHandler(async (req, res) => {
  assertValidObjectId(req.params.id, "request ID");
  const item = await BloodRequest.findById(req.params.id)
    .populate("requester", "name role")
    .populate("matchedDonors", "name bloodGroup phone verified");
  if (!item) return res.status(404).json({ message: "Request not found" });
  res.json({ request: formatRequestForUser(item, req.user) });
}));

export default router;
