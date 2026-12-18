import mongoose from "mongoose";

const pledgeSchema = new mongoose.Schema({
  donor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  donorName: { type: String, trim: true, maxlength: 100, default: "" },
  donorBloodGroup: { type: String, enum: ["O-", "O+", "A-", "A+", "B-", "B+", "AB-", "AB+"] },
  donorPhone: { type: String, trim: true, maxlength: 30, default: "" },
  units: { type: Number, min: 1, max: 5, default: 1 },
  status: { type: String, enum: ["pledged", "en_route", "fulfilled", "cancelled"], default: "pledged" },
  pledgedAt: { type: Date, default: Date.now }
}, { _id: true });

const schema = new mongoose.Schema({
  requester: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: false },
  isGuestRequest: { type: Boolean, default: false },
  trackingCode: { type: String, unique: true, sparse: true, index: true },
  patientName: { type: String, required: true, trim: true, maxlength: 100 },
  bloodGroup: { type: String, enum: ["O-", "O+", "A-", "A+", "B-", "B+", "AB-", "AB+"], required: true },
  units: { type: Number, min: 1, max: 20, required: true },
  unitsRequired: { type: Number, min: 1, max: 20, required: true },
  unitsPledged: { type: Number, min: 0, default: 0 },
  unitsFulfilled: { type: Number, min: 0, default: 0 },
  urgency: { type: String, enum: ["normal", "urgent", "critical"], default: "normal" },
  hospitalName: { type: String, required: true, trim: true, maxlength: 150 },
  address: { type: String, required: true, trim: true, maxlength: 300 },
  contactPhone: { type: String, trim: true, maxlength: 30, default: "" },
  normalizedPhone: { type: String, trim: true, maxlength: 20, index: true, default: "" },
  notes: { type: String, trim: true, maxlength: 500, default: "" },
  requisitionSlip: { type: String, default: "" },
  location: { lat: Number, lng: Number },
  status: {
    type: String,
    enum: ["pending", "partially_matched", "matched", "donor_en_route", "fulfilled", "cancelled"],
    default: "pending"
  },
  matchedDonors: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  pledges: [pledgeSchema],
  fulfilledBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  fulfilledAt: Date
}, { timestamps: true });

schema.index({ status: 1, urgency: 1, createdAt: -1 });
export default mongoose.model("BloodRequest", schema);
