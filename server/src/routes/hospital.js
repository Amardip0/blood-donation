import { Router } from "express";
import { body, validationResult } from "express-validator";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import User from "../models/User.js";
import { requireHospital } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { extractMobile10, isValidMobile10, isValidPersonName, isValidPincode6, sanitizeText } from "../utils/blood.js";
import { createAndDispatchNotification } from "./notifications.js";
import {
  clearCookieOptions,
  getCookieOptions,
  issueHospitalAccess,
  serializeUser
} from "../utils/authTokens.js";

const router = Router();

const hospitalAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many hospital authentication attempts. Please wait 15 minutes." }
});

// New Hospital Partner Application (starts as pending until Admin approves!)
router.post("/register", hospitalAuthLimiter, [
  body("hospitalName").trim().isLength({ min: 3, max: 150 }).withMessage("Hospital / Blood bank name must be 3–150 characters"),
  body("hospitalLicenseNo").trim().isLength({ min: 4, max: 80 }).withMessage("Valid blood bank / clinical license number is required"),
  body("name").optional({ checkFalsy: true }).trim().custom((v) => isValidPersonName(v)).withMessage("Contact person name must contain letters only"),
  body("email").isEmail().normalizeEmail().withMessage("Enter a valid official hospital email"),
  body("password").isLength({ min: 10, max: 128 }).withMessage("Password must be at least 10 characters"),
  body("phone").trim().custom((v) => isValidMobile10(v)).withMessage("Official contact mobile must be exactly 10 digits (starting with 6–9)"),
  body("address").trim().isLength({ min: 5, max: 300 }).withMessage("Hospital street address is required"),
  body("city").trim().isLength({ min: 2, max: 100 }).withMessage("City is required"),
  body("pincode").trim().custom((v) => isValidPincode6(v)).withMessage("Pincode must be a valid 6-digit Indian postal code")
], asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ message: errors.array()[0]?.msg || "Invalid hospital application fields", errors: errors.array() });
  }

  const {
    hospitalName,
    hospitalLicenseNo,
    name,
    email,
    password,
    phone,
    address,
    city,
    pincode
  } = req.body;

  if (await User.exists({ email })) {
    return res.status(409).json({ message: "An account with this email already exists." });
  }

  const cleanHospitalName = sanitizeText(hospitalName, 150);
  const cleanLicense = sanitizeText(hospitalLicenseNo, 80);
  const created = await User.create({
    name: name ? sanitizeText(name, 100) : cleanHospitalName,
    hospitalName: cleanHospitalName,
    hospitalLicenseNo: cleanLicense,
    hospitalApprovalStatus: "pending",
    email,
    phone: extractMobile10(phone),
    address: sanitizeText(address, 300),
    city: sanitizeText(city, 100),
    pincode: String(pincode || "").trim(),
    role: "hospital",
    verified: false,
    emailVerified: false,
    passwordHash: await bcrypt.hash(password, 12)
  });

  await createAndDispatchNotification({
    io: req.app.get("io"),
    senderUser: created,
    category: "approval_update",
    severity: "warning",
    title: `New Hospital Application: ${hospitalName}`,
    message: `${hospitalName} (License: ${hospitalLicenseNo}, City: ${city} - ${pincode}) applied for partner blood bank approval.`,
    audience: { targetType: "admins" },
    sendEmail: true
  });

  res.status(201).json({
    status: "pending",
    hospitalId: created.id,
    message: "Application submitted! Your blood bank is awaiting administrator verification and approval before login is enabled."
  });
}));

// Dedicated Hospital Partner Login
router.post("/login", hospitalAuthLimiter, [
  body("email").isEmail().normalizeEmail().withMessage("Enter a valid hospital email"),
  body("password").isString().isLength({ min: 1, max: 128 }).withMessage("Password is required")
], asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ message: errors.array()[0]?.msg || "Invalid credentials" });
  }

  const user = await User.findOne({ email: req.body.email }).select("+passwordHash");
  if (!user || !(await bcrypt.compare(req.body.password, user.passwordHash))) {
    return res.status(401).json({ message: "Invalid hospital credentials" });
  }
  if (user.role !== "hospital") {
    return res.status(403).json({ message: "This portal is restricted to approved Hospital / Blood Bank partners." });
  }
  if (user.suspended) {
    return res.status(403).json({ message: "Hospital account suspended. Contact system administration." });
  }
  if (user.hospitalApprovalStatus === "pending") {
    return res.status(403).json({
      code: "APPROVAL_PENDING",
      message: "Approval Pending: Your blood bank registration has not yet been approved by an administrator."
    });
  }
  if (user.hospitalApprovalStatus === "rejected") {
    return res.status(403).json({
      code: "APPROVAL_REJECTED",
      message: `Application Rejected: ${user.hospitalRejectionReason || "Contact administration for details."}`
    });
  }

  const hospitalToken = issueHospitalAccess(user);
  res.clearCookie("lf_access", clearCookieOptions);
  res.clearCookie("lf_refresh", clearCookieOptions);
  res.clearCookie("lf_admin_access", clearCookieOptions);
  res.cookie("lf_hospital_access", hospitalToken, getCookieOptions(2 * 60 * 60 * 1000));

  res.json({ user: serializeUser(user), hospitalToken });
}));

router.post("/logout", (_req, res) => {
  res.clearCookie("lf_hospital_access", clearCookieOptions);
  res.clearCookie("lf_access", clearCookieOptions);
  res.clearCookie("lf_refresh", clearCookieOptions);
  res.json({ ok: true });
});

router.get("/me", requireHospital, (req, res) => {
  res.json({ user: serializeUser(req.user) });
});

export default router;
