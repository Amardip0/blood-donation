import { Router } from "express";
import { body, validationResult } from "express-validator";
import Inventory from "../models/Inventory.js";
import User from "../models/User.js";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import { BLOOD_GROUPS } from "../utils/blood.js";
import { asyncHandler, assertValidObjectId } from "../utils/asyncHandler.js";

const router = Router();

async function buildInventorySummary() {
  const records = await Inventory.find().populate("hospital", "name hospitalName address verified").sort({ updatedAt: -1 });
  const totalsMap = Object.fromEntries(BLOOD_GROUPS.map((g) => [g, 0]));
  for (const r of records) {
    if (totalsMap[r.bloodGroup] !== undefined) totalsMap[r.bloodGroup] += r.units;
  }
  const byGroup = BLOOD_GROUPS.map((group) => ({ group, units: totalsMap[group] }));
  return { byGroup, records };
}

router.get("/", asyncHandler(async (_req, res) => {
  const { byGroup, records } = await buildInventorySummary();
  res.json({ inventory: records, byGroup });
}));

router.get("/hospitals", asyncHandler(async (req, res) => {
  const esc = (v) => String(v).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const filter = {
    role: "hospital",
    suspended: false,
    hospitalApprovalStatus: { $nin: ["pending", "rejected"] }
  };
  if (req.query.state && String(req.query.state).trim()) filter.state = new RegExp(`^${esc(req.query.state)}$`, "i");
  if (req.query.district && String(req.query.district).trim()) filter.district = new RegExp(`^${esc(req.query.district)}$`, "i");
  if (req.query.taluka && String(req.query.taluka).trim()) {
    const tRx = new RegExp(esc(req.query.taluka), "i");
    filter.$or = [{ taluka: tRx }, { city: tRx }];
  }

  const hospitals = await User.find(filter)
    .select("name hospitalName address state district taluka city pincode phone verified createdAt")
    .sort({ verified: -1, name: 1 });
  const inv = await Inventory.find({ hospital: { $in: hospitals.map((h) => h._id) } });
  const byHospital = new Map();
  for (const row of inv) {
    const key = String(row.hospital);
    if (!byHospital.has(key)) byHospital.set(key, {});
    byHospital.get(key)[row.bloodGroup] = row.units;
  }
  res.json({
    hospitals: hospitals.map((h) => ({
      id: h.id,
      name: h.hospitalName || h.name,
      contactName: h.name,
      address: h.address || "",
      state: h.state || "",
      district: h.district || "",
      taluka: h.taluka || "",
      city: h.city || "",
      pincode: h.pincode || "",
      phone: h.phone || "",
      verified: Boolean(h.verified),
      stock: byHospital.get(h.id) || {}
    }))
  });
}));

router.get("/mine", requireAuth, allowRoles("hospital", "admin"), asyncHandler(async (req, res) => {
  const hospitalId = req.user.role === "admin" && req.query.hospitalId ? req.query.hospitalId : req.user._id;
  assertValidObjectId(hospitalId, "hospital ID");
  const rows = await Inventory.find({ hospital: hospitalId });
  const map = Object.fromEntries(rows.map((r) => [r.bloodGroup, r.units]));
  const stock = BLOOD_GROUPS.map((group) => ({ group, units: map[group] ?? 0 }));
  res.json({ hospitalId: String(hospitalId), stock });
}));

router.put("/:bloodGroup", requireAuth, allowRoles("hospital", "admin"), [
  body("units").isInt({ min: 0, max: 10000 }).withMessage("Units must be between 0 and 10,000")
], asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ message: errors.array()[0]?.msg || "Invalid units", errors: errors.array() });
  if (!BLOOD_GROUPS.includes(req.params.bloodGroup)) return res.status(400).json({ message: "Invalid blood group" });

  if (req.user.role === "hospital" && req.user.hospitalApprovalStatus !== "approved") {
    return res.status(403).json({ message: "Hospital partner must be approved before modifying stock" });
  }
  const hospital = req.user.role === "admin" && req.body.hospitalId ? req.body.hospitalId : req.user._id;
  assertValidObjectId(hospital, "hospital ID");
  if (req.user.role === "admin" && req.body.hospitalId) {
    const exists = await User.exists({ _id: hospital, role: "hospital", suspended: false });
    if (!exists) return res.status(404).json({ message: "Target hospital not found" });
  }

  const item = await Inventory.findOneAndUpdate(
    { hospital, bloodGroup: req.params.bloodGroup },
    { units: Number(req.body.units) },
    { upsert: true, new: true, runValidators: true }
  );

  const { byGroup } = await buildInventorySummary();
  const groupTotal = byGroup.find((g) => g.group === item.bloodGroup)?.units ?? item.units;

  req.app.get("io").emit("inventory-updated", {
    bloodGroup: item.bloodGroup,
    units: item.units,
    totalGroupUnits: groupTotal,
    hospitalId: String(item.hospital),
    byGroup
  });

  res.json({ inventory: item, totalGroupUnits: groupTotal, byGroup });
}));

export default router;
