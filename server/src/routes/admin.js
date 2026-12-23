import { Router } from "express";
import { body, validationResult } from "express-validator";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import rateLimit from "express-rate-limit";
import User from "../models/User.js";
import BloodRequest from "../models/BloodRequest.js";
import Inventory from "../models/Inventory.js";
import { requireAdmin } from "../middleware/auth.js";
import { asyncHandler, assertValidObjectId } from "../utils/asyncHandler.js";
import { extractMobile10, isValidMobile10, isValidPincode6, sanitizeSearchQuery, sanitizeText } from "../utils/blood.js";
import { createAndDispatchNotification } from "./notifications.js";
import {
  clearCookieOptions,
  getCookieOptions,
  issueAdminAccess,
  serializeUser
} from "../utils/authTokens.js";

const router = Router();

// Strict brute-force protection: max 5 gate attempts / 15m, max 10 admin login attempts / 15m
const adminGateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many security passkey attempts. Try again in 15 minutes." }
});

const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many administrator login attempts. Try again in 15 minutes." }
});

// Secret security gate endpoint triggered by double-click / Ctrl+Shift+A shortcut
router.post("/verify-gate", adminGateLimiter, (req, res) => {
  const supplied = String(req.body?.passkey || "");
  const expected = process.env.ADMIN_PORTAL_KEY || (process.env.NODE_ENV === "production" ? "" : "LifeFlow@Admin91");
  if (!expected) {
    return res.status(503).json({ message: "Administrator portal passkey is not configured on this server." });
  }
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(403).json({ message: "Invalid security passkey" });
  }
  return res.json({ ok: true });
});

router.post("/login", adminLoginLimiter, [
  body("email").isEmail().normalizeEmail().withMessage("Enter a valid administrator email"),
  body("password").isString().isLength({ min: 1, max: 128 }).withMessage("Password is required")
], asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ message: errors.array()[0]?.msg || "Invalid credentials" });
  }

  const user = await User.findOne({ email: req.body.email }).select("+passwordHash");
  if (!user || !(await bcrypt.compare(req.body.password, user.passwordHash))) {
    return res.status(401).json({ message: "Invalid administrator credentials" });
  }
  if (user.role !== "admin") {
    return res.status(403).json({ message: "Access denied. Administrator role required." });
  }
  if (user.suspended) {
    return res.status(403).json({ message: "Administrator account suspended." });
  }

  const adminToken = issueAdminAccess(user);
  res.clearCookie("lf_access", clearCookieOptions);
  res.clearCookie("lf_refresh", clearCookieOptions);
  res.clearCookie("lf_hospital_access", clearCookieOptions);
  res.cookie("lf_admin_access", adminToken, getCookieOptions(30 * 60 * 1000));

  res.json({ user: serializeUser(user), adminToken });
}));

router.post("/logout", (_req, res) => {
  res.clearCookie("lf_admin_access", clearCookieOptions);
  res.clearCookie("lf_access", clearCookieOptions);
  res.clearCookie("lf_refresh", clearCookieOptions);
  res.json({ ok: true });
});

// Strict requireAdmin guard for all administrative routes below
router.use(requireAdmin);

router.get("/me", (req, res) => {
  res.json({ user: serializeUser(req.user) });
});

router.get("/overview", asyncHandler(async (_req, res) => {
  const [totalDonors, pendingHospitals, activeRequests, inventory, successfulMatches] = await Promise.all([
    User.countDocuments({ role: "donor" }),
    User.countDocuments({ role: "hospital", hospitalApprovalStatus: "pending" }),
    BloodRequest.countDocuments({ status: { $in: ["pending", "partially_matched", "matched", "donor_en_route"] } }),
    Inventory.aggregate([{ $group: { _id: "$bloodGroup", units: { $sum: "$units" } } }]),
    BloodRequest.countDocuments({ status: "fulfilled" })
  ]);
  res.json({ totalDonors, pendingHospitals, activeRequests, inventory, successfulMatches });
}));

// Hospital partner approval queue & direct hospital onboarding
router.get("/hospitals", asyncHandler(async (req, res) => {
  const filter = { role: "hospital" };
  if (["pending", "approved", "rejected"].includes(req.query.status)) {
    filter.hospitalApprovalStatus = req.query.status;
  }
  const hospitals = await User.find(filter)
    .select("-passwordHash -medicalHistory -donationRecords")
    .sort({ createdAt: -1 })
    .limit(500);
  // Put pending hospitals at the top
  const order = { pending: 0, approved: 1, rejected: 2 };
  hospitals.sort((a, b) => (order[a.hospitalApprovalStatus] ?? 1) - (order[b.hospitalApprovalStatus] ?? 1));
  res.json({ hospitals });
}));

router.post("/hospitals", [
  body("hospitalName").trim().isLength({ min: 3, max: 150 }).withMessage("Hospital name required"),
  body("hospitalLicenseNo").trim().isLength({ min: 3, max: 80 }).withMessage("License number required"),
  body("email").isEmail().normalizeEmail().withMessage("Valid email required"),
  body("password").isLength({ min: 10, max: 128 }).withMessage("Password must be at least 10 characters"),
  body("phone").trim().custom((v) => isValidMobile10(v)).withMessage("Hospital mobile must be exactly 10 digits (starting with 6–9)"),
  body("address").trim().isLength({ min: 4, max: 300 }).withMessage("Address required"),
  body("city").trim().isLength({ min: 2, max: 100 }).withMessage("City required"),
  body("pincode").trim().custom((v) => isValidPincode6(v)).withMessage("Valid 6-digit pincode required")
], asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ message: errors.array()[0]?.msg || "Invalid hospital fields" });
  }
  const { hospitalName, hospitalLicenseNo, email, password, phone, address, city, pincode } = req.body;
  if (await User.exists({ email })) {
    return res.status(409).json({ message: "Email already registered" });
  }
  const created = await User.create({
    name: sanitizeText(hospitalName, 150),
    hospitalName: sanitizeText(hospitalName, 150),
    hospitalLicenseNo: sanitizeText(hospitalLicenseNo, 80),
    hospitalApprovalStatus: "approved",
    email,
    phone: extractMobile10(phone),
    address: sanitizeText(address, 300),
    city: sanitizeText(city, 100),
    pincode: String(pincode || "").trim(),
    role: "hospital",
    verified: true,
    emailVerified: true,
    passwordHash: await bcrypt.hash(password, 12)
  });
  res.status(201).json({ hospital: serializeUser(created), message: `${hospitalName} added and pre-approved.` });
}));

router.patch("/hospitals/:id/approval", [
  body("status").isIn(["approved", "rejected", "pending"]).withMessage("Invalid approval status")
], asyncHandler(async (req, res) => {
  assertValidObjectId(req.params.id, "hospital ID");
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ message: errors.array()[0]?.msg || "Invalid approval payload" });
  }
  const { status, reason = "" } = req.body;
  const hospital = await User.findOne({ _id: req.params.id, role: "hospital" });
  if (!hospital) return res.status(404).json({ message: "Hospital not found" });

  hospital.hospitalApprovalStatus = status;
  hospital.verified = status === "approved";
  hospital.hospitalRejectionReason = status === "rejected" ? sanitizeText(reason, 300) : "";
  await hospital.save();

  await createAndDispatchNotification({
    io: req.app.get("io"),
    senderUser: req.user,
    category: "approval_update",
    severity: status === "approved" ? "success" : "warning",
    title: status === "approved"
      ? "Hospital Partner Account Approved"
      : status === "rejected"
        ? "Hospital Application Rejected"
        : "Hospital Verification Status Updated",
    message: status === "approved"
      ? `${hospital.hospitalName || hospital.name} is now approved! You can sign in to the Hospital Command Shell to manage stock and donor screening.`
      : `Your partner application status was updated to "${status}".${hospital.hospitalRejectionReason ? ` Reason: ${hospital.hospitalRejectionReason}` : ""}`,
    audience: { targetType: "specific_hospitals", hospitalIds: [hospital._id] },
    sendEmail: true
  });

  res.json({
    hospital: serializeUser(hospital),
    message: status === "approved" ? `${hospital.hospitalName || hospital.name} approved!` : `Hospital status set to ${status}.`
  });
}));

router.get("/users", asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.role && ["donor", "seeker", "hospital", "admin"].includes(req.query.role)) {
    filter.role = req.query.role;
  }
  const cleanSearch = sanitizeSearchQuery(req.query.search, 100);
  if (cleanSearch) {
    const q = cleanSearch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(q, "i");
    filter.$or = [{ name: regex }, { email: regex }, { hospitalName: regex }, { city: regex }, { pincode: regex }];
  }
  const users = await User.find(filter)
    .select("-passwordHash -medicalHistory -donationRecords")
    .sort({ createdAt: -1 })
    .limit(500);
  res.json({ users });
}));

router.patch("/users/:id", asyncHandler(async (req, res) => {
  assertValidObjectId(req.params.id, "user ID");
  const allowed = {};
  let revokeSessions = false;
  if (typeof req.body.suspended === "boolean") {
    if (String(req.params.id) === String(req.user._id) && req.body.suspended) {
      return res.status(400).json({ message: "You cannot suspend your own admin account." });
    }
    allowed.suspended = req.body.suspended;
    if (req.body.suspended) revokeSessions = true;
  }
  if (typeof req.body.verified === "boolean") allowed.verified = req.body.verified;
  if (["donor", "seeker", "hospital", "admin"].includes(req.body.role)) {
    if (String(req.params.id) === String(req.user._id) && req.body.role !== "admin") {
      return res.status(400).json({ message: "You cannot demote your own active admin account." });
    }
    allowed.role = req.body.role;
    revokeSessions = true;
  }
  if (!Object.keys(allowed).length) return res.status(400).json({ message: "No valid changes supplied" });

  const updateOp = revokeSessions
    ? { $set: allowed, $inc: { refreshTokenVersion: 1 } }
    : { $set: allowed };
  const user = await User.findByIdAndUpdate(req.params.id, updateOp, { new: true })
    .select("-passwordHash -medicalHistory -donationRecords");
  if (!user) return res.status(404).json({ message: "User not found" });
  res.json({ user });
}));

export default router;
