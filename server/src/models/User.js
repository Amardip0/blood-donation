import mongoose from "mongoose";

const donationRecordSchema = new mongoose.Schema({
  date: { type: Date, required: true },
  hospitalId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  hospitalName: { type: String, trim: true, maxlength: 150, default: "" },
  hemoglobin: { type: Number, min: 0, max: 25 },
  bloodPressure: { type: String, trim: true, maxlength: 30, default: "" },
  weightKg: { type: Number, min: 30, max: 300 },
  screeningResult: { type: String, enum: ["eligible", "deferred", "passed", "rejected"], default: "passed" },
  units: { type: Number, min: 1, max: 5, default: 1 },
  testingStatus: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" }
}, { _id: true });

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone: { type: String, trim: true, maxlength: 30, default: "" },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ["donor", "seeker", "hospital", "admin"], default: "donor" },
  gender: { type: String, enum: ["male", "female", "other"], default: "male" },
  age: { type: Number, min: 1, max: 120 },
  hospitalName: { type: String, trim: true, maxlength: 150, default: "" },
  hospitalLicenseNo: { type: String, trim: true, maxlength: 80, default: "" },
  hospitalApprovalStatus: { type: String, enum: ["pending", "approved", "rejected"], default: "approved" },
  hospitalRejectionReason: { type: String, trim: true, maxlength: 300, default: "" },
  bloodGroup: { type: String, enum: ["O-", "O+", "A-", "A+", "B-", "B+", "AB-", "AB+"] },
  weightKg: { type: Number, min: 35, max: 300 },
  address: { type: String, maxlength: 300, default: "" },
  state: { type: String, trim: true, maxlength: 100, index: true, default: "" },
  district: { type: String, trim: true, maxlength: 100, index: true, default: "" },
  taluka: { type: String, trim: true, maxlength: 100, index: true, default: "" },
  city: { type: String, trim: true, maxlength: 100, default: "" },
  pincode: { type: String, trim: true, maxlength: 20, default: "" },
  location: { lat: { type: Number, min: -90, max: 90 }, lng: { type: Number, min: -180, max: 180 } },
  available: { type: Boolean, default: false },
  verified: { type: Boolean, default: false },
  emailVerified: { type: Boolean, default: false },
  suspended: { type: Boolean, default: false },
  lastDonationAt: Date,
  medicalHistory: {
    allergies: { type: String, trim: true, maxlength: 300, default: "" },
    medications: { type: String, trim: true, maxlength: 300, default: "" },
    chronicConditions: { type: String, trim: true, maxlength: 300, default: "" },
    recentSurgeryOrTattoo: { type: Boolean, default: false },
    lastUpdatedAt: Date
  },
  donationRecords: [donationRecordSchema],
  refreshTokenVersion: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now }
}, { timestamps: true });

export default mongoose.model("User", userSchema);
