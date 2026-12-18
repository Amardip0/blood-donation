import { Router } from "express";
import { body, validationResult } from "express-validator";
import Appointment from "../models/Appointment.js";
import User from "../models/User.js";
import Inventory from "../models/Inventory.js";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import {
  BLOOD_GROUPS,
  evaluateDonorEligibility,
  isValidBloodPressure,
  MIN_DONOR_WEIGHT_KG,
  MIN_HEMOGLOBIN_GDL
} from "../utils/blood.js";
import { createAndDispatchNotification } from "./notifications.js";
import { asyncHandler, assertValidObjectId } from "../utils/asyncHandler.js";

const router = Router();
router.use(requireAuth);

router.get("/", asyncHandler(async (req, res) => {
  const filter = {};
  const isStaff = ["hospital", "admin"].includes(req.user.role);
  if (req.user.role === "hospital") {
    filter.hospital = req.user._id;
  } else if (req.user.role !== "admin") {
    filter.donor = req.user._id;
  }

  // Only hospitals verifying donors at check-in (or admin) receive donor medicalHistory
  const donorSelect = isStaff
    ? "name email phone bloodGroup verified gender weightKg lastDonationAt medicalHistory"
    : "name email phone bloodGroup verified gender weightKg";

  const appointments = await Appointment.find(filter)
    .populate("donor", donorSelect)
    .populate("hospital", "name hospitalName address phone")
    .sort({ scheduledFor: 1 })
    .limit(200);

  res.json({ appointments });
}));

router.post("/", [
  body("hospitalId").isMongoId().withMessage("Select a valid hospital"),
  body("scheduledFor").isISO8601().withMessage("Select a valid appointment date and time"),
  body("bloodGroup").optional().isIn(BLOOD_GROUPS).withMessage("Invalid blood group"),
  body("notes").optional({ checkFalsy: true }).trim().isLength({ max: 300 }).withMessage("Notes must be under 300 characters")
], asyncHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ message: errors.array()[0]?.msg || "Invalid appointment details", errors: errors.array() });
  }

  const { hospitalId, scheduledFor, notes = "" } = req.body;
  const bloodGroup = req.body.bloodGroup || req.user.bloodGroup;
  if (!bloodGroup || !BLOOD_GROUPS.includes(bloodGroup)) {
    return res.status(400).json({ message: "Select your blood group in your profile or appointment form." });
  }

  const hospital = await User.findOne({ _id: hospitalId, role: "hospital", suspended: false });
  if (!hospital) return res.status(404).json({ message: "Selected hospital not found" });

  const scheduledDate = new Date(scheduledFor);
  if (scheduledDate.getTime() < Date.now() - 5 * 60_000) {
    return res.status(400).json({ message: "Appointment time must be in the future." });
  }

  const elig = evaluateDonorEligibility({ ...req.user.toObject(), bloodGroup });
  if (!elig.eligible) {
    return res.status(403).json({
      message: elig.ineligibleReasons[0] || "You do not currently meet donor eligibility criteria.",
      reasons: elig.ineligibleReasons
    });
  }

  const activeExisting = await Appointment.findOne({
    donor: req.user._id,
    status: { $in: ["scheduled", "checked_in"] }
  });
  if (activeExisting) {
    return res.status(409).json({ message: "You already have an active scheduled appointment." });
  }

  const created = await Appointment.create({
    donor: req.user._id,
    hospital: hospital._id,
    bloodGroup,
    scheduledFor: scheduledDate,
    notes
  });

  const populated = await Appointment.findById(created._id)
    .populate("donor", "name email phone bloodGroup verified gender weightKg")
    .populate("hospital", "name hospitalName address phone");

  req.app.get("io").emit("appointment-updated", { appointmentId: created.id, hospitalId: hospital.id, status: created.status });
  res.status(201).json({ appointment: populated, message: "Donation appointment scheduled." });
}));

// Hospital Check-In Screening Modal endpoint (records Hemoglobin >= 12.5, BP, Weight >= 50)
router.patch("/:id/check-in", allowRoles("hospital", "admin"), [
  body("hemoglobin").isFloat({ min: 4, max: 25 }).withMessage("Enter a valid hemoglobin value (4–25 g/dL)"),
  body("bloodPressure").trim().custom((v) => isValidBloodPressure(v)).withMessage("Enter valid blood pressure as SYS/DIA (e.g. 120/80)"),
  body("weightKg").isFloat({ min: 30, max: 300 }).withMessage("Enter donor weight (30–300 kg)")
], asyncHandler(async (req, res) => {
  assertValidObjectId(req.params.id, "appointment ID");
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ message: errors.array()[0]?.msg || "Invalid screening vitals", errors: errors.array() });
  }

  const appt = await Appointment.findById(req.params.id).populate("hospital", "name hospitalName");
  if (!appt) return res.status(404).json({ message: "Appointment not found" });
  if (req.user.role === "hospital" && String(appt.hospital._id) !== String(req.user._id)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }
  if (appt.status !== "scheduled") {
    return res.status(400).json({ message: "Only scheduled appointments can be checked in." });
  }

  const hemoglobin = Number(req.body.hemoglobin);
  const weightKg = Number(req.body.weightKg);
  const bloodPressure = String(req.body.bloodPressure).trim();
  const notes = String(req.body.notes || "").trim().slice(0, 300);
  const passed = hemoglobin >= MIN_HEMOGLOBIN_GDL && weightKg >= MIN_DONOR_WEIGHT_KG && !req.body.defer;

  appt.screening = {
    hemoglobin,
    bloodPressure,
    weightKg,
    passed,
    screenedAt: new Date(),
    screenedBy: req.user._id,
    notes
  };

  if (!passed) {
    appt.status = "cancelled";
    await appt.save();
    await User.findByIdAndUpdate(appt.donor, {
      weightKg,
      $push: {
        donationRecords: {
          date: new Date(),
          hospitalId: appt.hospital._id,
          hospitalName: appt.hospital.hospitalName || appt.hospital.name,
          hemoglobin,
          bloodPressure,
          weightKg,
          screeningResult: "deferred",
          units: 0,
          testingStatus: "rejected"
        }
      }
    });
    const populated = await Appointment.findById(appt._id)
      .populate("donor", "name email phone bloodGroup verified gender weightKg lastDonationAt medicalHistory")
      .populate("hospital", "name hospitalName address phone");
    req.app.get("io").emit("appointment-updated", { appointmentId: appt.id, hospitalId: String(appt.hospital._id), status: appt.status });
    return res.json({
      appointment: populated,
      deferred: true,
      message: `Donor deferred during screening (Min Hb ${MIN_HEMOGLOBIN_GDL} g/dL, Min Weight ${MIN_DONOR_WEIGHT_KG} kg).`
    });
  }

  appt.status = "checked_in";
  await appt.save();
  await User.findByIdAndUpdate(appt.donor, { weightKg });

  const populated = await Appointment.findById(appt._id)
    .populate("donor", "name email phone bloodGroup verified gender weightKg lastDonationAt medicalHistory")
    .populate("hospital", "name hospitalName address phone");

  req.app.get("io").emit("appointment-updated", { appointmentId: appt.id, hospitalId: String(appt.hospital._id), status: appt.status });
  res.json({ appointment: populated, message: "Screening passed! Donor checked in." });
}));

// Quarantine / Status transition (completing collection puts unit into quarantine_pending without incrementing stock yet)
router.patch("/:id/status", asyncHandler(async (req, res) => {
  assertValidObjectId(req.params.id, "appointment ID");
  const nextStatus = req.body.status;
  if (!["scheduled", "checked_in", "quarantine_pending", "completed", "cancelled"].includes(nextStatus)) {
    return res.status(400).json({ message: "Invalid appointment status" });
  }

  const appt = await Appointment.findById(req.params.id).populate("hospital", "name hospitalName");
  if (!appt) return res.status(404).json({ message: "Appointment not found" });

  const isAdmin = req.user.role === "admin";
  const isTargetHospital = req.user.role === "hospital" && String(appt.hospital._id) === String(req.user._id);
  const isDonorOwner = String(appt.donor) === String(req.user._id);

  if (!isAdmin && !isTargetHospital) {
    if (isDonorOwner && nextStatus === "cancelled" && !["quarantine_pending", "completed", "rejected"].includes(appt.status)) {
      // Donor can cancel before collection
    } else {
      return res.status(403).json({ message: "Insufficient permissions" });
    }
  }

  // Completing donation moves it to quarantine_pending until TTI testing clears!
  if (nextStatus === "completed" || nextStatus === "quarantine_pending") {
    if (!["quarantine_pending", "completed", "rejected"].includes(appt.status)) {
      appt.status = "quarantine_pending";
      appt.testingStatus = "pending";
      appt.completedAt = new Date();
      await User.findByIdAndUpdate(appt.donor, {
        lastDonationAt: appt.completedAt,
        available: false,
        $push: {
          donationRecords: {
            date: appt.completedAt,
            hospitalId: appt.hospital._id,
            hospitalName: appt.hospital.hospitalName || appt.hospital.name,
            hemoglobin: appt.screening?.hemoglobin,
            bloodPressure: appt.screening?.bloodPressure || "",
            weightKg: appt.screening?.weightKg,
            screeningResult: "passed",
            units: 1,
            testingStatus: "pending"
          }
        }
      });
    }
  } else {
    appt.status = nextStatus;
  }

  await appt.save();

  const populated = await Appointment.findById(appt._id)
    .populate("donor", isAdmin || isTargetHospital ? "name email phone bloodGroup verified gender weightKg lastDonationAt medicalHistory" : "name email phone bloodGroup verified")
    .populate("hospital", "name hospitalName address phone");

  req.app.get("io").emit("appointment-updated", {
    appointmentId: appt.id,
    hospitalId: String(appt.hospital._id),
    status: appt.status,
    testingStatus: appt.testingStatus
  });

  res.json({
    appointment: populated,
    message: appt.status === "quarantine_pending"
      ? "Unit collected and placed in quarantine pending TTI lab testing."
      : `Appointment updated to ${appt.status.replaceAll("_", " ")}.`
  });
}));

// Hospital TTI Lab Test Clearance (HIV / Hep-B / Hep-C / Malaria)
router.patch("/:id/tti-test", allowRoles("hospital", "admin"), [
  body("hiv").isIn(["negative", "positive"]).withMessage("Select HIV result"),
  body("hepB").isIn(["negative", "positive"]).withMessage("Select Hepatitis-B result"),
  body("hepC").isIn(["negative", "positive"]).withMessage("Select Hepatitis-C result"),
  body("malaria").isIn(["negative", "positive"]).withMessage("Select Malaria result")
], asyncHandler(async (req, res) => {
  assertValidObjectId(req.params.id, "appointment ID");
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ message: errors.array()[0]?.msg || "Invalid TTI test results", errors: errors.array() });
  }

  const appt = await Appointment.findById(req.params.id);
  if (!appt) return res.status(404).json({ message: "Appointment not found" });
  if (req.user.role === "hospital" && String(appt.hospital) !== String(req.user._id)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }
  if (appt.status !== "quarantine_pending" || appt.testingStatus !== "pending") {
    return res.status(400).json({ message: "Only quarantine-pending units can undergo TTI clearance." });
  }

  const { hiv, hepB, hepC, malaria, notes = "" } = req.body;
  const allNegative = hiv === "negative" && hepB === "negative" && hepC === "negative" && malaria === "negative";

  appt.ttiResults = {
    hiv,
    hepB,
    hepC,
    malaria,
    testedAt: new Date(),
    testedBy: req.user._id,
    notes: String(notes).trim().slice(0, 300)
  };

  if (allNegative) {
    appt.testingStatus = "approved";
    appt.status = "completed";

    const updatedInv = await Inventory.findOneAndUpdate(
      { hospital: appt.hospital, bloodGroup: appt.bloodGroup },
      { $inc: { units: 1 } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    const allRecords = await Inventory.find();
    const totalsMap = Object.fromEntries(BLOOD_GROUPS.map((g) => [g, 0]));
    for (const r of allRecords) {
      if (totalsMap[r.bloodGroup] !== undefined) totalsMap[r.bloodGroup] += r.units;
    }
    const byGroup = BLOOD_GROUPS.map((group) => ({ group, units: totalsMap[group] }));

    req.app.get("io").emit("inventory-updated", {
      bloodGroup: appt.bloodGroup,
      units: updatedInv.units,
      totalGroupUnits: totalsMap[appt.bloodGroup],
      hospitalId: String(appt.hospital),
      byGroup
    });
  } else {
    appt.testingStatus = "rejected";
    appt.status = "rejected";
  }

  await appt.save();

  // Sync latest donor donationRecord testingStatus
  const donorDoc = await User.findById(appt.donor);
  if (donorDoc && Array.isArray(donorDoc.donationRecords) && donorDoc.donationRecords.length > 0) {
    const latest = [...donorDoc.donationRecords].reverse().find((rec) => rec.testingStatus === "pending");
    if (latest) {
      latest.testingStatus = appt.testingStatus;
    }
    if (!allNegative) {
      donorDoc.available = false;
    }
    await donorDoc.save();
  }

  if (!allNegative) {
    await createAndDispatchNotification({
      io: req.app.get("io"),
      senderUser: req.user,
      category: "hospital_alert",
      severity: "critical",
      title: `TTI Lab Quarantine Rejection (${appt.bloodGroup})`,
      message: `A collected ${appt.bloodGroup} unit at ${req.user.hospitalName || req.user.name} tested TTI reactive and was quarantined/rejected.`,
      audience: { targetType: "admins" },
      sendEmail: true
    });
  }

  const populated = await Appointment.findById(appt._id)
    .populate("donor", "name email phone bloodGroup verified gender weightKg lastDonationAt medicalHistory")
    .populate("hospital", "name hospitalName address phone");

  req.app.get("io").emit("appointment-updated", {
    appointmentId: appt.id,
    hospitalId: String(appt.hospital),
    status: appt.status,
    testingStatus: appt.testingStatus
  });

  res.json({
    appointment: populated,
    message: allNegative
      ? `TTI cleared (All Negative)! ${appt.bloodGroup} inventory incremented by +1 unit.`
      : "TTI positive detected. Unit quarantined & rejected (inventory unchanged)."
  });
}));

export default router;
