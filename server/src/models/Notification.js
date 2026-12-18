import mongoose from "mongoose";

const replySchema = new mongoose.Schema({
  sender: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  senderName: { type: String, required: true, trim: true, maxlength: 150 },
  senderRole: { type: String, enum: ["admin", "hospital", "donor", "seeker"], required: true },
  message: { type: String, required: true, trim: true, maxlength: 1000 },
  emailDispatched: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now }
}, { _id: true });

const notificationSchema = new mongoose.Schema({
  sender: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  senderName: { type: String, required: true, trim: true, maxlength: 150 },
  senderRole: { type: String, enum: ["admin", "hospital", "system"], default: "system" },
  category: {
    type: String,
    enum: ["admin_directive", "hospital_alert", "emergency_broadcast", "stock_transfer", "approval_update", "general"],
    default: "general"
  },
  severity: { type: String, enum: ["info", "warning", "critical", "success"], default: "info" },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  message: { type: String, required: true, trim: true, maxlength: 2000 },
  audience: {
    targetType: {
      type: String,
      enum: ["all_hospitals", "specific_hospitals", "filtered_hospitals", "eligible_donors", "admins", "all_staff_and_donors"],
      required: true
    },
    hospitalIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    state: { type: String, trim: true, default: "" },
    district: { type: String, trim: true, default: "" },
    taluka: { type: String, trim: true, default: "" },
    bloodGroup: { type: String, trim: true, default: "" },
    onlyVerified: { type: Boolean, default: false },
    onlyAvailableEligible: { type: Boolean, default: true }
  },
  recipientIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "User", index: true }],
  excludedCount: { type: Number, default: 0 },
  readBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  emailStats: {
    requested: { type: Boolean, default: false },
    configured: { type: Boolean, default: false },
    sentCount: { type: Number, default: 0 },
    failedCount: { type: Number, default: 0 },
    note: { type: String, default: "" }
  },
  replies: [replySchema]
}, { timestamps: true });

notificationSchema.index({ recipientIds: 1, updatedAt: -1 });
notificationSchema.index({ sender: 1, updatedAt: -1 });

export default mongoose.model("Notification", notificationSchema);
