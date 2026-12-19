import { Router } from "express";
import { body, validationResult } from "express-validator";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import rateLimit from "express-rate-limit";
import User from "../models/User.js";
import EmailOtp from "../models/EmailOtp.js";
import { requireAuth } from "../middleware/auth.js";
import { sendOtpEmail } from "../services/email.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { BLOOD_GROUPS, evaluateDonorEligibility, extractMobile10, isValidMobile10, isValidPersonName, isValidPincode6 } from "../utils/blood.js";
import {
  clearCookieOptions,
  getCookieOptions,
  getRefreshSecret,
  issueAccess,
  issueRefresh,
  serializeUser
} from "../utils/authTokens.js";

const router = Router();

function setSessionCookies(res, user) {
  const accessToken = issueAccess(user);
  const refreshToken = issueRefresh(user);
  res.cookie("lf_access", accessToken, getCookieOptions(15 * 60 * 1000));
  res.cookie("lf_refresh", refreshToken, getCookieOptions(7 * 24 * 60 * 60 * 1000));
  return accessToken;
}

function firstValidationError(req, res) {
  const errors = validationResult(req);
  if (errors.isEmpty()) return false;
  const list = errors.array();
  const first = list[0];
  res.status(400).json({
    message: first?.msg && first.msg !== "Invalid value" ? first.msg : `Invalid value for ${first?.path || "input"}`,
    errors: list
  });
  return true;
}

const hashOtp = (otp) => crypto.createHash("sha256").update(otp).digest("hex");
const makeOtp = () => crypto.randomInt(100000, 1000000).toString();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many authentication attempts. Please try again shortly." }
});

router.post("/register", authLimiter, [
  body("name").trim().custom((v) => isValidPersonName(v)).withMessage("Name must contain letters only (no numbers or special characters, 2–100 chars)"),
  body("email").isEmail().normalizeEmail().withMessage("Enter a valid email address"),
  body("password").isLength({ min: 10, max: 128 }).withMessage("Password must be at least 10 characters"),
  body("role").optional().isIn(["donor", "seeker"]).withMessage("Public signup supports donor or seeker accounts only"),
  body("gender").optional().isIn(["male", "female", "other"]).withMessage("Invalid gender"),
  body("age").optional({ nullable: true, checkFalsy: true }).isInt({ min: 12, max: 100 }).withMessage("Age must be between 12 and 100 years"),
  body("bloodGroup").optional({ nullable: true }).isIn(BLOOD_GROUPS).withMessage("Select a valid blood group"),
  body("phone").trim().custom((v) => isValidMobile10(v)).withMessage("Mobile number must be exactly 10 digits (starting with 6–9)"),
  body("address").optional({ checkFalsy: true }).trim().isLength({ max: 300 }).withMessage("Address is too long"),
  body("state").optional({ checkFalsy: true }).trim().isLength({ max: 100 }),
  body("district").optional({ checkFalsy: true }).trim().isLength({ max: 100 }),
  body("taluka").optional({ checkFalsy: true }).trim().isLength({ max: 100 }),
  body("city").optional({ checkFalsy: true }).trim().isLength({ max: 100 }).withMessage("City is too long"),
  body("pincode").optional({ checkFalsy: true }).trim().custom((v) => isValidPincode6(v)).withMessage("Pincode must be a valid 6-digit postal code"),
  body("hospitalName").optional({ checkFalsy: true }).trim().isLength({ max: 150 }).withMessage("Hospital name is too long"),
  body("weightKg").optional({ nullable: true, checkFalsy: true }).isFloat({ min: 30, max: 300 }).withMessage("Weight must be 30–300 kg")
], asyncHandler(async (req, res) => {
  if (firstValidationError(req, res)) return;
  const {
    name,
    email,
    password,
    role = "donor",
    gender = "male",
    age,
    bloodGroup,
    phone = "",
    address = "",
    state = "",
    district = "",
    taluka = "",
    city = "",
    pincode = "",
    hospitalName = "",
    weightKg
  } = req.body;

  if (await User.exists({ email })) {
    return res.status(409).json({ message: "Email already registered" });
  }

  const candidatePayload = {
    role,
    gender,
    age: age ? Number(age) : undefined,
    bloodGroup: bloodGroup || undefined,
    weightKg: weightKg ? Number(weightKg) : undefined,
    suspended: false
  };
  const elig = role === "donor" ? evaluateDonorEligibility(candidatePayload) : { eligible: false };

  const user = await User.create({
    name: String(name).trim(),
    email,
    phone: extractMobile10(phone),
    address,
    state,
    district,
    taluka,
    city,
    pincode,
    gender,
    age: age ? Number(age) : undefined,
    hospitalName: role === "hospital" ? (hospitalName || name) : "",
    role,
    bloodGroup: bloodGroup || undefined,
    weightKg: weightKg ? Number(weightKg) : undefined,
    available: role === "donor" && elig.eligible,
    passwordHash: await bcrypt.hash(password, 12),
    emailVerified: false
  });

  const accessToken = setSessionCookies(res, user);
  res.status(201).json({ user: serializeUser(user), accessToken });
}));

router.post("/login", authLimiter, [
  body("email").isEmail().normalizeEmail().withMessage("Enter a valid email address"),
  body("password").isString().isLength({ min: 1, max: 128 }).withMessage("Password is required")
], asyncHandler(async (req, res) => {
  if (firstValidationError(req, res)) return;
  const user = await User.findOne({ email: req.body.email }).select("+passwordHash");
  if (!user || !(await bcrypt.compare(req.body.password, user.passwordHash))) {
    return res.status(401).json({ message: "Invalid email or password" });
  }
  if (user.role === "admin") {
    return res.status(403).json({ message: "Administrators must sign in through the Admin Console." });
  }
  if (user.role === "hospital") {
    return res.status(403).json({ message: "Hospitals must sign in through the dedicated Hospital Partner Portal." });
  }
  if (user.suspended) return res.status(403).json({ message: "Account suspended. Contact an administrator." });
  const accessToken = setSessionCookies(res, user);
  res.json({ user: serializeUser(user), accessToken });
}));

router.post("/refresh", asyncHandler(async (req, res) => {
  const token = req.cookies?.lf_refresh;
  if (!token) return res.status(401).json({ message: "No refresh session" });
  try {
    const payload = jwt.verify(token, getRefreshSecret());
    const user = await User.findById(payload.sub);
    if (!user || user.suspended || user.role === "admin" || user.role === "hospital" || (user.refreshTokenVersion || 0) !== (payload.ver || 0)) {
      res.clearCookie("lf_access", clearCookieOptions);
      res.clearCookie("lf_refresh", clearCookieOptions);
      return res.status(401).json({ message: "Session expired" });
    }
    const accessToken = setSessionCookies(res, user);
    return res.json({ user: serializeUser(user), accessToken });
  } catch {
    res.clearCookie("lf_access", clearCookieOptions);
    res.clearCookie("lf_refresh", clearCookieOptions);
    return res.status(401).json({ message: "Invalid refresh session" });
  }
}));

router.post("/logout", (_req, res) => {
  res.clearCookie("lf_access", clearCookieOptions);
  res.clearCookie("lf_refresh", clearCookieOptions);
  res.clearCookie("lf_hospital_access", clearCookieOptions);
  res.clearCookie("lf_admin_access", clearCookieOptions);
  res.json({ ok: true });
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ user: serializeUser(req.user) });
});

// Silent session check for initial app boot (returns 200 { user: null } for guests without 401 console noise)
router.get("/session", asyncHandler(async (req, res) => {
  const token =
    req.cookies?.lf_admin_access ||
    req.cookies?.lf_hospital_access ||
    req.cookies?.lf_access ||
    (req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice(7).trim() : null);

  if (token) {
    try {
      const payload = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
      const user = await User.findById(payload.sub);
      if (user && !user.suspended && !(user.role === "hospital" && user.hospitalApprovalStatus !== "approved")) {
        return res.json({ user: serializeUser(user) });
      }
    } catch {
      // Fall through to refresh check
    }
  }

  const refreshToken = req.cookies?.lf_refresh;
  if (refreshToken) {
    try {
      const payload = jwt.verify(refreshToken, getRefreshSecret());
      const user = await User.findById(payload.sub);
      if (user && !user.suspended && user.role !== "admin" && user.role !== "hospital" && (user.refreshTokenVersion || 0) === (payload.ver || 0)) {
        const accessToken = setSessionCookies(res, user);
        return res.json({ user: serializeUser(user), accessToken });
      }
    } catch {
      res.clearCookie("lf_access", clearCookieOptions);
      res.clearCookie("lf_refresh", clearCookieOptions);
    }
  }

  return res.json({ user: null });
}));

router.patch("/profile", requireAuth, [
  body("name").optional().trim().custom((v, { req }) => req.user?.role === "hospital" ? v.length >= 2 && v.length <= 100 : isValidPersonName(v)).withMessage("Name must contain letters only (no numbers or special characters, 2–100 chars)"),
  body("phone").optional({ checkFalsy: true }).trim().custom((v) => isValidMobile10(v)).withMessage("Mobile number must be exactly 10 digits (starting with 6–9)"),
  body("address").optional().trim().isLength({ max: 300 }).withMessage("Address is too long"),
  body("state").optional().trim().isLength({ max: 100 }),
  body("district").optional().trim().isLength({ max: 100 }),
  body("taluka").optional().trim().isLength({ max: 100 }),
  body("city").optional().trim().isLength({ max: 100 }).withMessage("City is too long"),
  body("pincode").optional({ checkFalsy: true }).trim().custom((v) => isValidPincode6(v)).withMessage("Pincode must be a valid 6-digit postal code"),
  body("gender").optional().isIn(["male", "female", "other"]).withMessage("Invalid gender"),
  body("age").optional({ nullable: true, checkFalsy: true }).isInt({ min: 12, max: 100 }).withMessage("Age must be between 12 and 100 years"),
  body("hospitalName").optional().trim().isLength({ max: 150 }).withMessage("Hospital name is too long"),
  body("bloodGroup").optional({ nullable: true }).isIn(BLOOD_GROUPS).withMessage("Invalid blood group"),
  body("weightKg").optional({ nullable: true, checkFalsy: true }).isFloat({ min: 30, max: 300 }).withMessage("Weight must be 30–300 kg"),
  body("available").optional().isBoolean().withMessage("Available must be true or false"),
  body("lastDonationAt").optional({ nullable: true, checkFalsy: true }).isISO8601().withMessage("Enter a valid donation date")
], asyncHandler(async (req, res) => {
  if (firstValidationError(req, res)) return;
  const user = req.user;

  if (typeof req.body.name === "string") user.name = req.body.name.trim();
  if (typeof req.body.phone === "string" && req.body.phone.trim()) user.phone = extractMobile10(req.body.phone);
  if (typeof req.body.address === "string") user.address = req.body.address;
  if (typeof req.body.state === "string") user.state = req.body.state;
  if (typeof req.body.district === "string") user.district = req.body.district;
  if (typeof req.body.taluka === "string") user.taluka = req.body.taluka;
  if (typeof req.body.city === "string") user.city = req.body.city;
  if (typeof req.body.pincode === "string") user.pincode = req.body.pincode;
  if (["male", "female", "other"].includes(req.body.gender)) user.gender = req.body.gender;
  if (req.body.age !== undefined) user.age = req.body.age ? Number(req.body.age) : undefined;
  if (typeof req.body.hospitalName === "string" && user.role === "hospital") user.hospitalName = req.body.hospitalName;
  if (req.body.bloodGroup !== undefined) user.bloodGroup = req.body.bloodGroup || undefined;
  if (req.body.weightKg !== undefined) user.weightKg = req.body.weightKg ? Number(req.body.weightKg) : undefined;
  if (req.body.lastDonationAt !== undefined) {
    user.lastDonationAt = req.body.lastDonationAt ? new Date(req.body.lastDonationAt) : undefined;
  }

  if (req.body.location && typeof req.body.location === "object") {
    const lat = Number(req.body.location.lat);
    const lng = Number(req.body.location.lng);
    if (!Number.isNaN(lat) && !Number.isNaN(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      user.location = { lat, lng };
    }
  }

  if (req.body.medicalHistory && typeof req.body.medicalHistory === "object" && user.role === "donor") {
    const mh = req.body.medicalHistory;
    user.medicalHistory = {
      allergies: String(mh.allergies ?? user.medicalHistory?.allergies ?? "").trim().slice(0, 300),
      medications: String(mh.medications ?? user.medicalHistory?.medications ?? "").trim().slice(0, 300),
      chronicConditions: String(mh.chronicConditions ?? user.medicalHistory?.chronicConditions ?? "").trim().slice(0, 300),
      recentSurgeryOrTattoo: Boolean(mh.recentSurgeryOrTattoo),
      lastUpdatedAt: new Date()
    };
  }

  if (user.role === "donor") {
    const elig = evaluateDonorEligibility(user);
    if (!elig.eligible) {
      user.available = false;
      if (req.body.available === true) {
        return res.status(400).json({
          message: elig.ineligibleReasons[0] || "You do not meet donor eligibility criteria yet.",
          reasons: elig.ineligibleReasons
        });
      }
    } else if (typeof req.body.available === "boolean") {
      user.available = req.body.available;
    }
  }

  await user.save();
  res.json({ user: serializeUser(user), message: "Profile updated." });
}));

async function issueOtp(req, res, purpose) {
  const email = String(req.body.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ message: "Enter a valid email address" });
  }
  const user = await User.findOne({ email });
  if (purpose === "password_reset" && !user) {
    return res.json({ message: "If the account exists, an OTP email has been sent." });
  }
  if (purpose === "email_verification" && (!req.user || req.user.email !== email)) {
    return res.status(403).json({ message: "You can verify only your signed-in account email" });
  }
  if (purpose === "email_verification" && user?.emailVerified) {
    return res.json({ message: "Email is already verified." });
  }

  const recent = await EmailOtp.findOne({ email, purpose, createdAt: { $gt: new Date(Date.now() - 60_000) } });
  if (recent) return res.status(429).json({ message: "Please wait 60 seconds before requesting another code." });

  const otp = makeOtp();
  await EmailOtp.deleteMany({ email, purpose, consumedAt: { $exists: false } });
  await EmailOtp.create({ email, purpose, otpHash: hashOtp(otp), expiresAt: new Date(Date.now() + 5 * 60_000) });
  try {
    await sendOtpEmail({ to: email, otp, purpose });
    return res.json({ message: "If eligible, an OTP email has been sent. It expires in 5 minutes." });
  } catch (err) {
    await EmailOtp.deleteMany({ email, purpose, otpHash: hashOtp(otp) });
    console.error("OTP email delivery failed:", err.message);
    return res.status(503).json({ message: "Email delivery is not configured or is temporarily unavailable." });
  }
}

router.post("/forgot-password", authLimiter, [
  body("email").isEmail().normalizeEmail().withMessage("Enter a valid email address")
], asyncHandler(async (req, res) => {
  if (firstValidationError(req, res)) return;
  return issueOtp(req, res, "password_reset");
}));

router.post("/reset-password", authLimiter, [
  body("email").isEmail().normalizeEmail().withMessage("Enter a valid email address"),
  body("otp").matches(/^\d{6}$/).withMessage("OTP must be 6 digits"),
  body("password").isLength({ min: 10, max: 128 }).withMessage("Password must be at least 10 characters")
], asyncHandler(async (req, res) => {
  if (firstValidationError(req, res)) return;
  const email = req.body.email.toLowerCase();
  const record = await EmailOtp.findOne({
    email,
    purpose: "password_reset",
    consumedAt: { $exists: false },
    expiresAt: { $gt: new Date() }
  }).sort({ createdAt: -1 });
  if (!record) return res.status(400).json({ message: "OTP expired or not found. Request a new code." });
  if (record.attempts >= 5) return res.status(429).json({ message: "Too many attempts. Request a new code." });

  record.attempts += 1;
  if (record.otpHash !== hashOtp(req.body.otp)) {
    await record.save();
    return res.status(400).json({ message: "Incorrect OTP." });
  }

  const user = await User.findOne({ email });
  if (!user) return res.status(400).json({ message: "OTP expired or not found. Request a new code." });
  user.passwordHash = await bcrypt.hash(req.body.password, 12);
  user.refreshTokenVersion = (user.refreshTokenVersion || 0) + 1;
  await user.save();

  record.consumedAt = new Date();
  await record.save();
  await EmailOtp.deleteMany({ email, purpose: "password_reset", _id: { $ne: record._id } });

  res.clearCookie("lf_access", clearCookieOptions);
  res.clearCookie("lf_refresh", clearCookieOptions);
  res.clearCookie("lf_admin_access", clearCookieOptions);
  res.json({ message: "Password reset successful. Please sign in with your new password." });
}));

router.post("/send-verification-otp", requireAuth, asyncHandler(async (req, res) => {
  req.body = { ...req.body, email: req.user.email };
  return issueOtp(req, res, "email_verification");
}));

router.post("/verify-email", requireAuth, [
  body("otp").matches(/^\d{6}$/).withMessage("Enter the six-digit OTP.")
], asyncHandler(async (req, res) => {
  if (firstValidationError(req, res)) return;
  const email = req.user.email;
  const record = await EmailOtp.findOne({
    email,
    purpose: "email_verification",
    consumedAt: { $exists: false },
    expiresAt: { $gt: new Date() }
  }).sort({ createdAt: -1 });
  if (!record) return res.status(400).json({ message: "OTP expired or not found. Request a new code." });
  if (record.attempts >= 5) return res.status(429).json({ message: "Too many attempts. Request a new code." });

  record.attempts += 1;
  if (record.otpHash !== hashOtp(req.body.otp)) {
    await record.save();
    return res.status(400).json({ message: "Incorrect OTP." });
  }

  req.user.emailVerified = true;
  await req.user.save();
  record.consumedAt = new Date();
  await record.save();
  res.json({ message: "Email verified successfully.", emailVerified: true, user: serializeUser(req.user) });
}));

export default router;
