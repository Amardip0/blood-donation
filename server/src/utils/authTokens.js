import jwt from "jsonwebtoken";
import { evaluateDonorEligibility } from "./blood.js";

const isProd = process.env.NODE_ENV === "production";
const crossSiteCookies = isProd || process.env.COOKIE_SAMESITE === "none";

export function getCookieOptions(maxAge) {
  return {
    httpOnly: true,
    sameSite: crossSiteCookies ? "none" : "lax",
    secure: crossSiteCookies,
    maxAge,
    path: "/"
  };
}

export const clearCookieOptions = {
  httpOnly: true,
  sameSite: crossSiteCookies ? "none" : "lax",
  secure: crossSiteCookies,
  path: "/"
};

export const getRefreshSecret = () => {
  const secret = String(process.env.JWT_REFRESH_SECRET || "").trim();
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_REFRESH_SECRET is required in production");
  }
  return process.env.JWT_ACCESS_SECRET;
};

export const issueAccess = (user) =>
  jwt.sign(
    { sub: user.id, role: user.role, tokenType: user.role === "admin" ? "admin" : user.role === "hospital" ? "hospital" : "user" },
    process.env.JWT_ACCESS_SECRET,
    { algorithm: "HS256", expiresIn: "15m" }
  );

export const issueHospitalAccess = (user) =>
  jwt.sign({ sub: user.id, role: "hospital", tokenType: "hospital" }, process.env.JWT_ACCESS_SECRET, {
    algorithm: "HS256",
    expiresIn: "2h"
  });

export const issueAdminAccess = (user) =>
  jwt.sign({ sub: user.id, role: "admin", tokenType: "admin" }, process.env.JWT_ACCESS_SECRET, {
    algorithm: "HS256",
    expiresIn: "30m"
  });

export const issueRefresh = (user) =>
  jwt.sign(
    { sub: user.id, ver: user.refreshTokenVersion || 0 },
    getRefreshSecret(),
    { algorithm: "HS256", expiresIn: "7d" }
  );

export function serializeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone || "",
    role: user.role,
    gender: user.gender || "male",
    age: user.age ?? null,
    hospitalName: user.hospitalName || "",
    hospitalLicenseNo: user.hospitalLicenseNo || "",
    hospitalApprovalStatus: user.hospitalApprovalStatus || "approved",
    hospitalRejectionReason: user.hospitalRejectionReason || "",
    bloodGroup: user.bloodGroup || null,
    weightKg: user.weightKg ?? null,
    address: user.address || "",
    state: user.state || "",
    district: user.district || "",
    taluka: user.taluka || "",
    city: user.city || "",
    pincode: user.pincode || "",
    location: user.location || null,
    available: Boolean(user.available),
    verified: Boolean(user.verified),
    emailVerified: Boolean(user.emailVerified),
    lastDonationAt: user.lastDonationAt || null,
    medicalHistory: user.role === "donor" ? {
      allergies: user.medicalHistory?.allergies || "",
      medications: user.medicalHistory?.medications || "",
      chronicConditions: user.medicalHistory?.chronicConditions || "",
      recentSurgeryOrTattoo: Boolean(user.medicalHistory?.recentSurgeryOrTattoo),
      lastUpdatedAt: user.medicalHistory?.lastUpdatedAt || null
    } : undefined,
    eligibility: user.role === "donor" ? evaluateDonorEligibility(user) : undefined,
    createdAt: user.createdAt
  };
}
