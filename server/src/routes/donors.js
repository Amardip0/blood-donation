import { Router } from "express";
import User from "../models/User.js";
import Appointment from "../models/Appointment.js";
import BloodRequest from "../models/BloodRequest.js";
import { requireAuth, optionalAuth } from "../middleware/auth.js";
import {
  BLOOD_GROUPS,
  canDonateTo,
  evaluateDonorEligibility,
  maskPhone,
  MIN_DONOR_WEIGHT_KG,
  sanitizeSearchQuery
} from "../utils/blood.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = Router();
const escapeRx = (v) => String(v).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Guest-First Donor Discovery with State -> District -> Taluka cascading filters & strict privacy
router.get("/", optionalAuth, asyncHandler(async (req, res) => {
  const { bloodGroup, compatibleFor, available, state, district, taluka, location, search } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(60, Math.max(12, Number(req.query.limit) || 24));

  const filter = { role: "donor", suspended: false };
  if (bloodGroup && BLOOD_GROUPS.includes(bloodGroup)) filter.bloodGroup = bloodGroup;
  if (available === "true") {
    filter.available = true;
    filter.weightKg = { $gte: MIN_DONOR_WEIGHT_KG };
    filter["medicalHistory.recentSurgeryOrTattoo"] = { $ne: true };
  }
  if (state && String(state).trim()) filter.state = new RegExp(`^${escapeRx(state)}$`, "i");
  if (district && String(district).trim()) filter.district = new RegExp(`^${escapeRx(district)}$`, "i");
  if (taluka && String(taluka).trim()) {
    const tRx = new RegExp(escapeRx(taluka), "i");
    filter.$or = [{ taluka: tRx }, { city: tRx }];
  }

  const andFilters = [];
  if (compatibleFor && BLOOD_GROUPS.includes(compatibleFor)) {
    const compatGroups = BLOOD_GROUPS.filter((bg) => canDonateTo(bg, compatibleFor));
    filter.bloodGroup = { $in: compatGroups };
  }
  const cleanLocation = sanitizeSearchQuery(location, 100);
  if (cleanLocation) {
    const locRegex = new RegExp(escapeRx(cleanLocation), "i");
    andFilters.push({ $or: [{ city: locRegex }, { taluka: locRegex }, { district: locRegex }, { state: locRegex }, { address: locRegex }, { pincode: locRegex }] });
  }
  const cleanSearch = sanitizeSearchQuery(search, 100);
  if (cleanSearch) {
    const regex = new RegExp(escapeRx(cleanSearch), "i");
    andFilters.push({ $or: [{ name: regex }, { city: regex }, { taluka: regex }, { district: regex }, { state: regex }, { pincode: regex }, { bloodGroup: regex }] });
  }
  if (andFilters.length) filter.$and = andFilters;

  const [users, totalMatching] = await Promise.all([
    User.find(filter)
      .select("name phone bloodGroup weightKg age address state district taluka city pincode available verified lastDonationAt gender medicalHistory donationRecords.testingStatus donationRecords.screeningResult")
      .sort({ available: -1, verified: -1, name: 1 })
      .skip((page - 1) * limit)
      .limit(limit),
    User.countDocuments(filter)
  ]);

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

  const donors = users.map((u) => {
    const elig = evaluateDonorEligibility(u);
    const connected = isStaff || connectedDonorIds.has(u.id);
    const areaParts = [u.taluka || u.city, u.district, u.state].filter(Boolean);
    const displayLocation = areaParts.length ? [...new Set(areaParts)].join(", ") : (u.address || "Location not specified");

    return {
      id: u.id,
      name: connected ? u.name : `${u.name.split(" ")[0]}${u.name.includes(" ") ? ` ${u.name.split(" ").slice(-1)[0][0]}.` : ""}`,
      bloodGroup: u.bloodGroup || null,
      address: displayLocation,
      state: u.state || "",
      district: u.district || "",
      taluka: u.taluka || "",
      city: u.city || "",
      pincode: u.pincode || "",
      available: Boolean(u.available && elig.eligible),
      verified: Boolean(u.verified),
      eligible: elig.eligible,
      ineligibleHint: elig.eligible ? "" : (elig.daysRemaining > 0 ? `${elig.daysRemaining}d cooldown` : "Criteria not met"),
      daysRemaining: elig.daysRemaining,
      cooldownDays: elig.cooldownDays,
      phone: connected ? (u.phone || "") : maskPhone(u.phone),
      phoneRevealed: Boolean(connected && u.phone)
    };
  });

  res.json({
    donors,
    totalMatching,
    page,
    totalPages: Math.max(1, Math.ceil(totalMatching / limit))
  });
}));

router.get("/eligibility", requireAuth, (req, res) => {
  const result = evaluateDonorEligibility(req.user);
  res.json({
    ...result,
    minWeightKg: MIN_DONOR_WEIGHT_KG,
    available: Boolean(req.user.available),
    verified: Boolean(req.user.verified),
    emailVerified: Boolean(req.user.emailVerified),
    bloodGroup: req.user.bloodGroup || null,
    weightKg: req.user.weightKg ?? null,
    lastDonationAt: req.user.lastDonationAt || null
  });
});

router.get("/medical-history", requireAuth, asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select(
    "gender age bloodGroup weightKg state district taluka city pincode address location lastDonationAt medicalHistory donationRecords"
  );
  const elig = evaluateDonorEligibility(user);
  res.json({
    gender: user.gender || "male",
    age: user.age ?? null,
    bloodGroup: user.bloodGroup || null,
    weightKg: user.weightKg ?? null,
    state: user.state || "",
    district: user.district || "",
    taluka: user.taluka || "",
    city: user.city || "",
    pincode: user.pincode || "",
    address: user.address || "",
    location: user.location || null,
    lastDonationAt: user.lastDonationAt || null,
    eligibility: elig,
    medicalHistory: {
      allergies: user.medicalHistory?.allergies || "",
      medications: user.medicalHistory?.medications || "",
      chronicConditions: user.medicalHistory?.chronicConditions || "",
      recentSurgeryOrTattoo: Boolean(user.medicalHistory?.recentSurgeryOrTattoo),
      lastUpdatedAt: user.medicalHistory?.lastUpdatedAt || null
    },
    donationRecords: [...(user.donationRecords || [])].sort((a, b) => new Date(b.date) - new Date(a.date))
  });
}));

router.get("/donations", requireAuth, asyncHandler(async (req, res) => {
  const [appointments, requests] = await Promise.all([
    Appointment.find({ donor: req.user._id, status: { $in: ["quarantine_pending", "completed", "rejected"] } })
      .populate("hospital", "name hospitalName address city pincode")
      .sort({ completedAt: -1, updatedAt: -1 })
      .limit(50),
    BloodRequest.find({ matchedDonors: req.user._id, status: "fulfilled" })
      .sort({ fulfilledAt: -1, updatedAt: -1 })
      .limit(50)
  ]);

  const donations = [
    ...appointments.map((a) => ({
      id: a.id,
      type: "appointment",
      bloodGroup: a.bloodGroup,
      units: 1,
      location: a.hospital?.hospitalName || a.hospital?.name || "Partner Blood Bank",
      address: a.hospital?.address || "",
      testingStatus: a.testingStatus || "pending",
      status: a.status,
      hemoglobin: a.screening?.hemoglobin ?? null,
      bloodPressure: a.screening?.bloodPressure || "",
      date: a.completedAt || a.updatedAt
    })),
    ...requests.map((r) => ({
      id: r.id,
      type: "emergency_response",
      bloodGroup: r.bloodGroup,
      units: r.unitsRequired || r.units || 1,
      location: r.hospitalName,
      address: r.address,
      testingStatus: "approved",
      status: "completed",
      date: r.fulfilledAt || r.updatedAt
    }))
  ].sort((a, b) => new Date(b.date) - new Date(a.date));

  res.json({ donations });
}));

export default router;
