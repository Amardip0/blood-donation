import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Router } from "express";
import User from "../models/User.js";
import Inventory from "../models/Inventory.js";
import BloodRequest from "../models/BloodRequest.js";
import { optionalAuth } from "../middleware/auth.js";
import { BLOOD_GROUPS, evaluateDonorEligibility, maskPhone } from "../utils/blood.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const router = Router();

const citiesRaw = JSON.parse(fs.readFileSync(path.join(__dirname, "../data/cities.json"), "utf8"));
const CITY_MAP = new Map();
for (const c of citiesRaw) {
  CITY_MAP.set(c.name.toLowerCase(), [c.lat, c.lng]);
}

function deterministicHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function resolveCityName(user) {
  if (user.city && user.city.trim()) return user.city.trim();
  const addr = String(user.address || "").toLowerCase();
  for (const [key] of CITY_MAP) {
    if (addr.includes(key)) return key.replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return "Mumbai";
}

function resolveCityCoords(cityName) {
  const key = String(cityName || "").trim().toLowerCase();
  if (CITY_MAP.has(key)) return CITY_MAP.get(key);
  for (const [k, coords] of CITY_MAP) {
    if (key.includes(k)) return coords;
  }
  return [19.076, 72.8777];
}

// Privacy-safe approximate area coordinates for donors (never exact home lat/lng)
function approxDonorCoords(user, cityName) {
  const [baseLat, baseLng] = user.location?.lat && user.location?.lng
    ? [Math.round(user.location.lat * 50) / 50, Math.round(user.location.lng * 50) / 50]
    : resolveCityCoords(cityName);
  const jLat = (deterministicHash(`${user.id}-lat`) - 0.5) * 0.032;
  const jLng = (deterministicHash(`${user.id}-lng`) - 0.5) * 0.032;
  return {
    lat: Number((baseLat + jLat).toFixed(4)),
    lng: Number((baseLng + jLng).toFixed(4))
  };
}

function exactHospitalCoords(user, cityName) {
  if (user.location?.lat && user.location?.lng) {
    return { lat: user.location.lat, lng: user.location.lng };
  }
  const [baseLat, baseLng] = resolveCityCoords(cityName);
  const jLat = (deterministicHash(`${user.id}-hlat`) - 0.5) * 0.015;
  const jLng = (deterministicHash(`${user.id}-hlng`) - 0.5) * 0.015;
  return {
    lat: Number((baseLat + jLat).toFixed(4)),
    lng: Number((baseLng + jLng).toFixed(4))
  };
}

router.get("/points", optionalAuth, asyncHandler(async (req, res) => {
  const [hospitalsRaw, donorsRaw, inventoryRows] = await Promise.all([
    User.find({ role: "hospital", suspended: false, hospitalApprovalStatus: { $nin: ["pending", "rejected"] } })
      .select("name hospitalName address state district taluka city pincode location phone verified updatedAt"),
    User.find({ role: "donor", suspended: false })
      .select("name phone bloodGroup address state district taluka city pincode location available verified lastDonationAt gender age weightKg updatedAt medicalHistory donationRecords.testingStatus donationRecords.screeningResult"),
    Inventory.find()
  ]);

  const invByHospital = new Map();
  for (const row of inventoryRows) {
    const key = String(row.hospital);
    if (!invByHospital.has(key)) invByHospital.set(key, Object.fromEntries(BLOOD_GROUPS.map((g) => [g, 0])));
    invByHospital.get(key)[row.bloodGroup] = row.units;
  }

  const isStaff = Boolean(req.user && ["admin", "hospital"].includes(req.user.role));
  const connectedDonorIds = new Set();
  if (req.user && !isStaff) {
    const myReqs = await BloodRequest.find({
      requester: req.user._id,
      status: { $ne: "cancelled" }
    }).select("matchedDonors pledges.donor");
    for (const r of myReqs) {
      for (const d of r.matchedDonors || []) connectedDonorIds.add(String(d));
      for (const p of r.pledges || []) connectedDonorIds.add(String(p.donor));
    }
  }

  const cityMap = new Map();
  const ensureCity = (cityName, meta = {}) => {
    const key = cityName.toLowerCase();
    if (!cityMap.has(key)) {
      const [lat, lng] = resolveCityCoords(cityName);
      cityMap.set(key, {
        city: cityName,
        state: meta.state || "",
        district: meta.district || "",
        taluka: meta.taluka || cityName,
        lat,
        lng,
        hospitalCount: 0,
        donorCount: 0,
        availableDonorCount: 0,
        totalUnits: 0
      });
    }
    return cityMap.get(key);
  };

  const hospitals = hospitalsRaw.map((h) => {
    const cityName = resolveCityName(h);
    const coords = exactHospitalCoords(h, cityName);
    const stock = invByHospital.get(h.id) || Object.fromEntries(BLOOD_GROUPS.map((g) => [g, 0]));
    const totalUnits = Object.values(stock).reduce((s, n) => s + n, 0);

    const cluster = ensureCity(cityName, h);
    cluster.hospitalCount += 1;
    cluster.totalUnits += totalUnits;

    return {
      id: h.id,
      type: "hospital",
      name: h.hospitalName || h.name,
      state: h.state || "",
      district: h.district || "",
      taluka: h.taluka || cityName,
      city: cityName,
      pincode: h.pincode || "",
      address: h.address || cityName,
      phone: h.phone || "",
      verified: Boolean(h.verified),
      stock,
      totalUnits,
      lat: coords.lat,
      lng: coords.lng
    };
  });

  const donors = donorsRaw.map((d) => {
    const cityName = resolveCityName(d);
    const coords = approxDonorCoords(d, cityName);
    const elig = evaluateDonorEligibility(d);
    const connected = isStaff || connectedDonorIds.has(d.id);

    const cluster = ensureCity(cityName, d);
    cluster.donorCount += 1;
    const effectiveAvailable = Boolean(d.available && elig.eligible);
    if (effectiveAvailable) cluster.availableDonorCount += 1;

    return {
      id: d.id,
      type: "donor",
      name: connected ? d.name : `${d.name.split(" ")[0]}${d.name.includes(" ") ? ` ${d.name.split(" ").slice(-1)[0][0]}.` : ""}`,
      bloodGroup: d.bloodGroup || null,
      state: d.state || "",
      district: d.district || "",
      taluka: d.taluka || cityName,
      city: cityName,
      pincode: d.pincode || "",
      areaLabel: [d.taluka || cityName, d.district, d.pincode].filter(Boolean).join(" · "),
      available: effectiveAvailable,
      eligible: elig.eligible,
      verified: Boolean(d.verified),
      lastActiveAt: d.updatedAt,
      phone: connected ? (d.phone || "") : maskPhone(d.phone),
      phoneRevealed: Boolean(connected && d.phone),
      lat: coords.lat,
      lng: coords.lng
    };
  });

  const cityClusters = Array.from(cityMap.values()).sort(
    (a, b) => (b.hospitalCount + b.availableDonorCount) - (a.hospitalCount + a.availableDonorCount)
  );

  res.json({
    hospitals,
    donors,
    cityClusters,
    stats: {
      totalCities: cityClusters.length,
      totalHospitals: hospitals.length,
      totalDonors: donors.length,
      availableDonors: donors.filter((d) => d.available).length
    }
  });
}));

export default router;
