import jwt from "jsonwebtoken";
import User from "../models/User.js";

function extractBearerToken(req) {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith("Bearer ")) return auth.slice(7).trim();
  return null;
}

function extractAnyAccessToken(req) {
  if (req.cookies?.lf_admin_access) return req.cookies.lf_admin_access;
  if (req.cookies?.lf_hospital_access) return req.cookies.lf_hospital_access;
  if (req.cookies?.lf_access) return req.cookies.lf_access;
  return extractBearerToken(req);
}

function expectedTokenTypeForRole(role) {
  if (role === "admin") return "admin";
  if (role === "hospital") return "hospital";
  return "user";
}

export async function requireAuth(req, res, next) {
  try {
    const token = extractAnyAccessToken(req);
    if (!token) return res.status(401).json({ message: "Authentication required" });
    const payload = jwt.verify(token, process.env.JWT_ACCESS_SECRET, { algorithms: ["HS256"] });
    const user = await User.findById(payload.sub);
    if (!user || user.suspended) return res.status(401).json({ message: "Account unavailable" });
    if (payload.role !== user.role || payload.tokenType !== expectedTokenTypeForRole(user.role)) {
      return res.status(401).json({ message: "Invalid session token scope" });
    }
    if (user.role === "hospital" && user.hospitalApprovalStatus !== "approved") {
      return res.status(403).json({ message: "Hospital account is awaiting administrator approval" });
    }
    req.user = user;
    req.authPayload = payload;
    next();
  } catch {
    return res.status(401).json({ message: "Invalid or expired session" });
  }
}

export async function requireHospital(req, res, next) {
  try {
    const hospCookie = req.cookies?.lf_hospital_access;
    const bearer = extractBearerToken(req);
    const token = hospCookie || bearer;

    if (!token) {
      if (req.cookies?.lf_access) {
        return res.status(403).json({ message: "Hospital partner privileges required" });
      }
      return res.status(401).json({ message: "Hospital authentication required" });
    }

    const payload = jwt.verify(token, process.env.JWT_ACCESS_SECRET, { algorithms: ["HS256"] });
    if (payload.role !== "hospital" || payload.tokenType !== "hospital") {
      return res.status(403).json({ message: "Hospital partner privileges required" });
    }

    const user = await User.findById(payload.sub);
    if (!user || user.suspended || user.role !== "hospital") {
      return res.status(403).json({ message: "Hospital access denied" });
    }
    if (user.hospitalApprovalStatus !== "approved") {
      return res.status(403).json({ message: "Hospital registration is pending administrator approval" });
    }
    req.user = user;
    req.authPayload = payload;
    next();
  } catch {
    return res.status(401).json({ message: "Invalid or expired hospital session" });
  }
}

export async function requireAdmin(req, res, next) {
  try {
    const adminCookie = req.cookies?.lf_admin_access;
    const bearer = extractBearerToken(req);
    const token = adminCookie || bearer;

    if (!token) {
      if (req.cookies?.lf_access || req.cookies?.lf_hospital_access) {
        return res.status(403).json({ message: "Administrator privileges required" });
      }
      return res.status(401).json({ message: "Administrator authentication required" });
    }

    const payload = jwt.verify(token, process.env.JWT_ACCESS_SECRET, { algorithms: ["HS256"] });
    if (payload.role !== "admin" || payload.tokenType !== "admin") {
      return res.status(403).json({ message: "Administrator privileges required" });
    }

    const user = await User.findById(payload.sub);
    if (!user || user.suspended || user.role !== "admin") {
      return res.status(403).json({ message: "Administrator access denied" });
    }
    req.user = user;
    req.authPayload = payload;
    next();
  } catch {
    return res.status(401).json({ message: "Invalid or expired administrator session" });
  }
}

export async function optionalAuth(req, _res, next) {
  try {
    const token = extractAnyAccessToken(req);
    if (!token) return next();
    const payload = jwt.verify(token, process.env.JWT_ACCESS_SECRET, { algorithms: ["HS256"] });
    const user = await User.findById(payload.sub);
    if (
      user &&
      !user.suspended &&
      payload.role === user.role &&
      payload.tokenType === expectedTokenTypeForRole(user.role) &&
      !(user.role === "hospital" && user.hospitalApprovalStatus !== "approved")
    ) {
      req.user = user;
      req.authPayload = payload;
    }
  } catch {
    // Ignore invalid/expired token for optional auth routes
  }
  next();
}

export const allowRoles = (...roles) => (req, res, next) =>
  roles.includes(req.user?.role) ? next() : res.status(403).json({ message: "Insufficient permissions" });
