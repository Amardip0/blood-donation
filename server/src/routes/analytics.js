import { Router } from "express";
import User from "../models/User.js";
import BloodRequest from "../models/BloodRequest.js";
import Inventory from "../models/Inventory.js";
import Appointment from "../models/Appointment.js";
import { BLOOD_GROUPS } from "../utils/blood.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = Router();

router.get("/overview", asyncHandler(async (_req, res) => {
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setHours(0, 0, 0, 0);
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);

  const [
    totalDonors,
    availableDonors,
    verifiedDonors,
    totalHospitals,
    activeRequests,
    criticalRequests,
    fulfilledRequests,
    inventoryAgg,
    statusAgg,
    recentRequests,
    recentCompletedAppts
  ] = await Promise.all([
    User.countDocuments({ role: "donor", suspended: false }),
    User.countDocuments({ role: "donor", available: true, suspended: false }),
    User.countDocuments({ role: "donor", verified: true, suspended: false }),
    User.countDocuments({ role: "hospital", suspended: false }),
    BloodRequest.countDocuments({ status: { $in: ["pending", "partially_matched", "matched", "donor_en_route"] } }),
    BloodRequest.countDocuments({ urgency: "critical", status: { $in: ["pending", "partially_matched", "matched", "donor_en_route"] } }),
    BloodRequest.countDocuments({ status: "fulfilled" }),
    Inventory.aggregate([{ $group: { _id: "$bloodGroup", units: { $sum: "$units" } } }]),
    BloodRequest.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    BloodRequest.find({ createdAt: { $gte: sevenDaysAgo } }).select("createdAt status fulfilledAt"),
    Appointment.find({ status: "completed", completedAt: { $gte: sevenDaysAgo } }).select("completedAt")
  ]);

  const invMap = Object.fromEntries(inventoryAgg.map((x) => [x._id, x.units]));
  const inventoryByGroup = BLOOD_GROUPS.map((group) => ({ group, units: invMap[group] || 0 }));
  const totalUnits = inventoryByGroup.reduce((sum, item) => sum + item.units, 0);

  const dayFormatter = new Intl.DateTimeFormat("en-US", { weekday: "short" });
  const buckets = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(sevenDaysAgo);
    d.setDate(sevenDaysAgo.getDate() + i);
    const key = d.toISOString().slice(0, 10);
    buckets.push({ key, day: dayFormatter.format(d), requests: 0, donations: 0 });
  }
  const bucketMap = Object.fromEntries(buckets.map((b) => [b.key, b]));

  for (const r of recentRequests) {
    const createdKey = new Date(r.createdAt).toISOString().slice(0, 10);
    if (bucketMap[createdKey]) bucketMap[createdKey].requests += 1;
    if (r.status === "fulfilled" && r.fulfilledAt) {
      const fKey = new Date(r.fulfilledAt).toISOString().slice(0, 10);
      if (bucketMap[fKey]) bucketMap[fKey].donations += 1;
    }
  }
  for (const a of recentCompletedAppts) {
    const aKey = new Date(a.completedAt).toISOString().slice(0, 10);
    if (bucketMap[aKey]) bucketMap[aKey].donations += 1;
  }

  const statusBreakdown = Object.fromEntries(statusAgg.map((s) => [s._id, s.count]));

  res.json({
    totalDonors,
    availableDonors,
    verifiedDonors,
    totalHospitals,
    activeRequests,
    criticalRequests,
    fulfilledRequests,
    totalUnits,
    inventoryByGroup,
    statusBreakdown,
    weeklyActivity: buckets.map(({ day, requests, donations }) => ({ day, requests, donations }))
  });
}));

export default router;
