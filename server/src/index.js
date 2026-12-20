import "dotenv/config";
import express from "express";
import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import cors from "cors";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";
import { Server } from "socket.io";
import { connectDB } from "./config/db.js";
import authRoutes from "./routes/auth.js";
import hospitalRoutes from "./routes/hospital.js";
import requestRoutes from "./routes/requests.js";
import inventoryRoutes from "./routes/inventory.js";
import donorRoutes from "./routes/donors.js";
import appointmentRoutes from "./routes/appointments.js";
import analyticsRoutes from "./routes/analytics.js";
import adminRoutes from "./routes/admin.js";
import mapRoutes from "./routes/map.js";
import locationRoutes from "./routes/locations.js";
import notificationRoutes from "./routes/notifications.js";
import User from "./models/User.js";
import { seedDatabase } from "./seed.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

function sanitizeValue(val) {
  if (Array.isArray(val)) return val.map(sanitizeValue);
  if (!val || typeof val !== "object") return val;
  const clean = {};
  for (const [key, v] of Object.entries(val)) {
    if (
      key.startsWith("$") ||
      key.includes(".") ||
      key === "__proto__" ||
      key === "constructor" ||
      key === "prototype"
    ) {
      continue;
    }
    clean[key] = sanitizeValue(v);
  }
  return clean;
}

const DEFAULT_FRONTEND_ORIGINS = [
  "https://adlifeflow.vercel.app",
  "https://raktlink.vercel.app",
  "https://sangulink.vercel.app",
  "https://lifeflow.amardip.me",
];

const allowedOrigins = Array.from(
  new Set([
    ...(process.env.CLIENT_URL || "http://localhost:5173")
      .split(",")
      .map((s) => s.trim().replace(/\/+$/, ""))
      .filter(Boolean),
    ...DEFAULT_FRONTEND_ORIGINS,
  ]),
);

if (process.env.NODE_ENV !== "production") {
  for (const devOrigin of ["http://localhost:5173", "http://127.0.0.1:5173"]) {
    if (!allowedOrigins.includes(devOrigin)) allowedOrigins.push(devOrigin);
  }
}

function matchesAllowedOrigin(origin, pattern) {
  if (pattern === "*" || origin === pattern) return true;
  if (!pattern.includes("*")) return false;
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, "[^.]+");
  return new RegExp(`^${escaped}$`, "i").test(origin);
}

function corsOrigin(origin, callback) {
  if (!origin) return callback(null, true);
  const clean = origin.replace(/\/+$/, "");
  if (allowedOrigins.some((pattern) => matchesAllowedOrigin(clean, pattern))) {
    return callback(null, true);
  }
  return callback(new Error(`CORS origin denied: ${origin}`));
}

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: corsOrigin, credentials: true },
});
app.set("io", io);

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
  res.setHeader(
    "Permissions-Policy",
    "geolocation=(self), camera=(), microphone=()",
  );
  if (process.env.NODE_ENV === "production") {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains",
    );
  }
  next();
});

app.use(cors({ origin: corsOrigin, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use((req, _res, next) => {
  if (req.body && typeof req.body === "object")
    req.body = sanitizeValue(req.body);
  if (req.query && typeof req.query === "object")
    req.query = sanitizeValue(req.query);
  if (req.params && typeof req.params === "object")
    req.params = sanitizeValue(req.params);
  next();
});
app.use(
  "/api",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 400,
    standardHeaders: true,
    legacyHeaders: false,
  }),
);

app.get("/api/health", async (_req, res) => {
  const readyState = mongoose.connection.readyState;
  let dbConnected = false;
  if (readyState === 1 && mongoose.connection.db) {
    try {
      await mongoose.connection.db.admin().ping();
      dbConnected = true;
    } catch {
      dbConnected = false;
    }
  }
  res.status(dbConnected ? 200 : 503).json({
    status: dbConnected ? "ok" : "degraded",
    service: "LifeFlow API",
    db: dbConnected ? "connected" : "disconnected",
    timestamp: new Date().toISOString(),
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/hospital", hospitalRoutes);
app.use("/api/requests", requestRoutes);
app.use("/api/inventory", inventoryRoutes);
app.use("/api/donors", donorRoutes);
app.use("/api/appointments", appointmentRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/map", mapRoutes);
app.use("/api/locations", locationRoutes);
app.use("/api/notifications", notificationRoutes);

app.use("/api", (_req, res) => {
  res.status(404).json({ message: "API route not found" });
});

// Optional single-service static hosting when client/dist is built
const clientDist = path.resolve(__dirname, "../../client/dist");
const clientIndex = path.join(clientDist, "index.html");
if (
  (process.env.SERVE_CLIENT === "true" ||
    process.env.NODE_ENV === "production") &&
  fs.existsSync(clientIndex)
) {
  app.use(express.static(clientDist));
  app.get("*", (_req, res) => {
    res.sendFile(clientIndex);
  });
}

app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({
    message: status >= 500 ? "Unexpected server error" : err.message,
  });
});

io.on("connection", (socket) => {
  socket.emit("connected", { ok: true });
});

const port = process.env.PORT || 5000;
const jwtSecret = String(process.env.JWT_ACCESS_SECRET || "").trim();
if (
  !jwtSecret ||
  jwtSecret.startsWith("replace_with_") ||
  jwtSecret.length < 16
) {
  console.error(
    "FATAL: JWT_ACCESS_SECRET must be configured with at least 16 characters.",
  );
  process.exit(1);
}

connectDB()
  .then(async () => {
    if (
      process.env.AUTO_SEED === "true" &&
      (await User.countDocuments()) === 0
    ) {
      await seedDatabase();
    }
    server.listen(port, () => console.log(`LifeFlow API listening on ${port}`));
  })
  .catch((err) => {
    console.error("Failed to start LifeFlow API:", err.message);
    process.exit(1);
  });
