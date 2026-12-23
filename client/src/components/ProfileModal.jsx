import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, MailCheck, Save, ShieldCheck } from "lucide-react";
import ModalDialog from "./ModalDialog";
import { api } from "../lib/api";
import {
  extractMobile10,
  groups,
  isValidMobile10,
  isValidPersonName,
  isValidPincode6,
  sanitizePersonNameInput
} from "../lib/blood";

export default function ProfileModal({ open, user, onClose, onUpdated, onNotice }) {
  const [form, setForm] = useState({
    name: "",
    phone: "",
    address: "",
    city: "",
    pincode: "",
    gender: "male",
    age: "",
    hospitalName: "",
    bloodGroup: "",
    weightKg: "",
    available: false,
    lastDonationAt: ""
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState("");
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    if (open && user) {
      setError("");
      setOtpSent(false);
      setOtp("");
      setForm({
        name: user.name || "",
        phone: extractMobile10(user.phone || ""),
        address: user.address || "",
        city: user.city || "",
        pincode: user.pincode || "",
        gender: user.gender || "male",
        age: user.age ?? "",
        hospitalName: user.hospitalName || "",
        bloodGroup: user.bloodGroup || "",
        weightKg: user.weightKg ?? "",
        available: Boolean(user.available),
        lastDonationAt: user.lastDonationAt ? new Date(user.lastDonationAt).toISOString().slice(0, 10) : ""
      });
    }
  }, [open, user]);

  if (!user) return null;

  async function saveProfile(e) {
    e.preventDefault();
    setError("");
    if (user.role !== "hospital" && !isValidPersonName(form.name)) {
      setError("Full name must contain letters only (no numbers or symbols, min 2 characters).");
      return;
    }
    if (form.phone.trim() && !isValidMobile10(form.phone)) {
      setError("Mobile number must be strictly 10 digits (starting with 6–9).");
      return;
    }
    if (form.pincode.trim() && !isValidPincode6(form.pincode)) {
      setError("Pincode must be a valid 6-digit Indian postal code.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        phone: form.phone.trim() ? extractMobile10(form.phone) : "",
        address: form.address,
        city: form.city,
        pincode: form.pincode.trim(),
        gender: form.gender,
        age: form.age ? Number(form.age) : null,
        bloodGroup: form.bloodGroup || null,
        weightKg: form.weightKg ? Number(form.weightKg) : null,
        lastDonationAt: form.lastDonationAt || null
      };
      if (user.role === "hospital") payload.hospitalName = form.hospitalName;
      if (user.role === "donor") payload.available = form.available;

      const res = await api("/auth/profile", {
        method: "PATCH",
        body: JSON.stringify(payload)
      });
      onUpdated(res.user);
      onNotice("Profile saved.");
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function sendVerificationOtp() {
    setError("");
    setVerifying(true);
    try {
      const res = await api("/auth/send-verification-otp", { method: "POST" });
      setOtpSent(true);
      onNotice(res.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setVerifying(false);
    }
  }

  async function verifyEmailCode() {
    setError("");
    setVerifying(true);
    try {
      const res = await api("/auth/verify-email", {
        method: "POST",
        body: JSON.stringify({ otp: otp.trim() })
      });
      onUpdated(res.user);
      setOtpSent(false);
      setOtp("");
      onNotice("Email verified successfully!");
    } catch (err) {
      setError(err.message);
    } finally {
      setVerifying(false);
    }
  }

  return (
    <ModalDialog open={open} onClose={onClose} title="Profile & verification" eyebrow="ACCOUNT SETTINGS">
      <div className="profile-badges">
        <span className="badge-pill neutral">{user.role.toUpperCase()}</span>
        <span className={`badge-pill ${user.verified ? "ok" : "warn"}`}>
          <ShieldCheck size={13} /> {user.verified ? "Admin verified" : "Pending admin review"}
        </span>
        <span className={`badge-pill ${user.emailVerified ? "ok" : "warn"}`}>
          <CheckCircle2 size={13} /> {user.emailVerified ? "Email verified" : "Email unverified"}
        </span>
      </div>

      {!user.emailVerified && (
        <div className="verify-box">
          <div>
            <strong>Verify your email ({user.email})</strong>
            <p>Receive a 64-character one-time security token to confirm your email address.</p>
          </div>
          {!otpSent ? (
            <button type="button" className="btn-secondary" onClick={sendVerificationOtp} disabled={verifying}>
              {verifying ? <Loader2 size={14} className="spin" /> : <MailCheck size={14} />} Send Token
            </button>
          ) : (
            <div className="otp-inline">
              <input
                type="text"
                maxLength={64}
                pattern="[a-fA-F0-9]{64}"
                placeholder="Paste 64-char security token"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/[^a-fA-F0-9]/g, ""))}
              />
              <button type="button" className="btn-primary" onClick={verifyEmailCode} disabled={verifying || otp.length !== 64}>
                Verify
              </button>
            </div>
          )}
        </div>
      )}

      <form className="modal-form" onSubmit={saveProfile}>
        {error && <div className="form-alert error" role="alert">{error}</div>}

        <div className="form-two">
          <label>
            Full name *
            <input
              type="text"
              required
              minLength={2}
              value={form.name}
              onChange={(e) => setForm({
                ...form,
                name: user.role === "hospital" ? e.target.value : sanitizePersonNameInput(e.target.value)
              })}
            />
          </label>
          <label>
            Mobile (10 digits)
            <input
              type="tel"
              inputMode="numeric"
              maxLength={10}
              pattern="[6-9]\d{9}"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })}
              placeholder="9876543210"
            />
          </label>
        </div>

        {user.role === "hospital" && (
          <label>
            Hospital / Blood bank name
            <input
              type="text"
              value={form.hospitalName}
              onChange={(e) => setForm({ ...form, hospitalName: e.target.value })}
            />
          </label>
        )}

        <div className="form-two">
          <label>
            City
            <input
              type="text"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              placeholder="City"
            />
          </label>
          <label>
            Pincode (6 digits)
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              pattern="[1-9]\d{5}"
              value={form.pincode}
              onChange={(e) => setForm({ ...form, pincode: e.target.value.replace(/\D/g, "").slice(0, 6) })}
              placeholder="400001"
            />
          </label>
        </div>

        <label>
          Street / Area address
          <input
            type="text"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            placeholder="Area, landmark"
          />
        </label>

        {user.role !== "hospital" && (
          <div className="form-two">
            <label>
              Blood group
              <select value={form.bloodGroup} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}>
                <option value="">Not specified</option>
                {groups.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </label>
            <label>
              Gender
              <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                <option value="male">Male (90d cooldown)</option>
                <option value="female">Female (120d cooldown)</option>
                <option value="other">Other (90d cooldown)</option>
              </select>
            </label>
          </div>
        )}

        {user.role !== "hospital" && (
          <div className="form-two">
            <label>
              Age (years)
              <input
                type="number"
                min={12}
                max={100}
                value={form.age}
                onChange={(e) => setForm({ ...form, age: e.target.value })}
                placeholder="18–65 fit"
              />
            </label>
            <label>
              Weight (kg)
              <input
                type="number"
                min={30}
                max={300}
                value={form.weightKg}
                onChange={(e) => setForm({ ...form, weightKg: e.target.value })}
                placeholder="Min 50 kg"
              />
            </label>
          </div>
        )}

        {user.role === "donor" && (
          <div className="form-two">
            <label>
              Last donation date
              <input
                type="date"
                max={new Date().toISOString().slice(0, 10)}
                value={form.lastDonationAt}
                onChange={(e) => setForm({ ...form, lastDonationAt: e.target.value })}
              />
            </label>
            <label className="checkbox-card">
              <input
                type="checkbox"
                checked={form.available}
                disabled={user.eligibility && !user.eligibility.eligible}
                onChange={(e) => setForm({ ...form, available: e.target.checked })}
              />
              <span>
                <strong>Available for donation</strong>
                <small>
                  {user.eligibility && !user.eligibility.eligible
                    ? (user.eligibility.ineligibleReasons?.[0] || "Blocked until donor fitness criteria are met")
                    : "Appear in donor matches & emergency alerts"}
                </small>
              </span>
            </label>
          </div>
        )}

        <button className="btn-primary full-btn" type="submit" disabled={saving}>
          {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />}
          {saving ? "Saving changes..." : "Save profile"}
        </button>
      </form>
    </ModalDialog>
  );
}
