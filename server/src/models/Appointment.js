import mongoose from "mongoose";

const schema = new mongoose.Schema({
  donor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  hospital: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  bloodGroup: { type: String, enum: ["O-", "O+", "A-", "A+", "B-", "B+", "AB-", "AB+"], required: true },
  scheduledFor: { type: Date, required: true },
  status: {
    type: String,
    enum: ["scheduled", "checked_in", "quarantine_pending", "completed", "rejected", "cancelled"],
    default: "scheduled"
  },
  testingStatus: {
    type: String,
    enum: ["pending", "approved", "rejected"],
    default: "pending"
  },
  screening: {
    hemoglobin: { type: Number, min: 0, max: 25 },
    bloodPressure: { type: String, trim: true, maxlength: 30, default: "" },
    weightKg: { type: Number, min: 30, max: 300 },
    passed: { type: Boolean },
    screenedAt: Date,
    screenedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    notes: { type: String, trim: true, maxlength: 300, default: "" }
  },
  ttiResults: {
    hiv: { type: String, enum: ["pending", "negative", "positive"], default: "pending" },
    hepB: { type: String, enum: ["pending", "negative", "positive"], default: "pending" },
    hepC: { type: String, enum: ["pending", "negative", "positive"], default: "pending" },
    malaria: { type: String, enum: ["pending", "negative", "positive"], default: "pending" },
    testedAt: Date,
    testedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    notes: { type: String, trim: true, maxlength: 300, default: "" }
  },
  notes: { type: String, trim: true, maxlength: 300, default: "" },
  completedAt: Date
}, { timestamps: true });

schema.index({ donor: 1, scheduledFor: -1 });
schema.index({ hospital: 1, scheduledFor: 1 });
export default mongoose.model("Appointment", schema);
