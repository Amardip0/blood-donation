import { useState, useEffect } from "react";
import { HeartPulse, ImagePlus, Loader2, Trash2 } from "lucide-react";
import ModalDialog from "./ModalDialog";
import { api } from "../lib/api";
import { extractMobile10, groups, isValidMobile10, isValidPersonName, sanitizePersonNameInput } from "../lib/blood";

export default function RequestModal({ open, user, hospitals = [], onClose, onCreated }) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    patientName: "",
    bloodGroup: "O+",
    unitsRequired: 1,
    urgency: "urgent",
    hospitalName: "",
    address: "",
    contactPhone: "",
    notes: "",
    requisitionSlip: ""
  });

  useEffect(() => {
    if (open) {
      setError("");
      setForm((prev) => ({
        ...prev,
        hospitalName: user?.role === "hospital" ? (user.hospitalName || user.name) : prev.hospitalName,
        address: user?.role === "hospital" ? (user.address || prev.address) : prev.address,
        contactPhone: user?.phone ? extractMobile10(user.phone) : prev.contactPhone
      }));
    }
  }, [open, user]);

  function pickHospital(id) {
    const found = hospitals.find((h) => h.id === id);
    if (found) {
      setForm((f) => ({
        ...f,
        hospitalName: found.name,
        address: found.address || f.address
      }));
    }
  }

  function handleSlipFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/\.(png|jpe?g|webp)$/i.test(file.name || "")) {
      setError("Blocked file extension. Only .png, .jpg, .jpeg, or .webp images are allowed.");
      e.target.value = "";
      return;
    }
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("Please upload a PNG, JPG, or WebP image for the requisition slip.");
      e.target.value = "";
      return;
    }
    if (file.size > 600 * 1024) {
      setError("Requisition slip image must be under 600 KB.");
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setError("");
      setForm((f) => ({
        ...f,
        requisitionSlip: String(reader.result || ""),
        requisitionSlipName: file.name || ""
      }));
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    if (!isValidPersonName(form.patientName)) {
      setError("Patient name must contain letters only (no numbers or symbols, min 2 characters).");
      return;
    }
    if (!isValidMobile10(form.contactPhone)) {
      setError("Contact mobile must be strictly 10 digits (starting with 6–9).");
      return;
    }
    const unitsNum = Number(form.unitsRequired);
    if (!Number.isInteger(unitsNum) || unitsNum < 1 || unitsNum > 20) {
      setError("Units needed must be a whole number between 1 and 20.");
      return;
    }
    setSubmitting(true);
    try {
      const result = await api("/requests", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          patientName: form.patientName.trim(),
          contactPhone: extractMobile10(form.contactPhone),
          requisitionSlipName: form.requisitionSlipName || "",
          units: unitsNum,
          unitsRequired: unitsNum
        })
      });
      onCreated(result);
      setForm({
        patientName: "",
        bloodGroup: "O+",
        unitsRequired: 1,
        urgency: "urgent",
        hospitalName: "",
        address: "",
        contactPhone: user?.phone || "",
        notes: "",
        requisitionSlip: ""
      });
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Emergency blood request"
      eyebrow={user ? "LIFEFLOW VERIFIED REQUEST" : "NO SIGN-IN REQUIRED · INSTANT TRACKING"}
    >
      <form className="modal-form" onSubmit={handleSubmit}>
        {error && <div className="form-alert error" role="alert">{error}</div>}

        <div className="form-two">
          <label>
            Patient name *
            <input
              type="text"
              required
              minLength={2}
              maxLength={100}
              autofocus
              value={form.patientName}
              onChange={(e) => setForm({ ...form, patientName: sanitizePersonNameInput(e.target.value) })}
              placeholder="Patient full name (letters only)"
            />
          </label>
          <label>
            Contact mobile (10 digits) *
            <input
              type="tel"
              inputMode="numeric"
              required
              maxLength={10}
              pattern="[6-9]\d{9}"
              value={form.contactPhone}
              onChange={(e) => setForm({ ...form, contactPhone: e.target.value.replace(/\D/g, "").slice(0, 10) })}
              placeholder="9876543210"
            />
          </label>
        </div>

        <div className="form-two">
          <label>
            Blood group *
            <select
              value={form.bloodGroup}
              onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}
            >
              {groups.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </label>
          <label>
            Units needed (1–20) *
            <input
              type="number"
              min={1}
              max={20}
              required
              value={form.unitsRequired}
              onChange={(e) => setForm({ ...form, unitsRequired: e.target.value })}
            />
          </label>
        </div>

        <label>
          Urgency level *
          <select
            value={form.urgency}
            onChange={(e) => setForm({ ...form, urgency: e.target.value })}
          >
            <option value="normal">Normal — scheduled transfusion</option>
            <option value="urgent">Urgent — within 24 hours</option>
            <option value="critical">Critical emergency — immediate broadcast</option>
          </select>
        </label>

        {hospitals.length > 0 && (
          <label>
            Quick-fill partner blood bank (optional)
            <select defaultValue="" onChange={(e) => pickHospital(e.target.value)}>
              <option value="">Select a partner hospital</option>
              {hospitals.map((h) => (
                <option key={h.id} value={h.id}>{h.name}{h.address ? ` — ${h.address}` : ""}</option>
              ))}
            </select>
          </label>
        )}

        <label>
          Hospital name *
          <input
            type="text"
            required
            minLength={2}
            maxLength={150}
            value={form.hospitalName}
            onChange={(e) => setForm({ ...form, hospitalName: e.target.value })}
            placeholder="Hospital or trauma center name"
          />
        </label>

        <label>
          Hospital address *
          <input
            type="text"
            required
            minLength={4}
            maxLength={300}
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            placeholder="Street, area, city, pincode"
          />
        </label>

        <label>
          Doctor&apos;s requisition slip (optional image, max 600 KB)
          <div className="file-upload-row">
            <label className="btn-secondary sm file-btn">
              <ImagePlus size={14} /> {form.requisitionSlip ? "Replace image" : "Upload slip image"}
              <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={handleSlipFile} />
            </label>
            {form.requisitionSlip && (
              <button
                type="button"
                className="small-action danger"
                onClick={() => setForm((f) => ({ ...f, requisitionSlip: "" }))}
              >
                <Trash2 size={13} /> Remove
              </button>
            )}
          </div>
          {form.requisitionSlip && (
            <img src={form.requisitionSlip} alt="Doctor requisition slip preview" className="slip-preview" />
          )}
        </label>

        <label>
          Clinical notes (optional)
          <textarea
            rows={2}
            maxLength={500}
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="Ward / ICU bed or crossmatch instructions..."
          />
        </label>

        <button className="btn-primary full-btn" type="submit" disabled={submitting}>
          {submitting ? <Loader2 size={16} className="spin" /> : <HeartPulse size={16} />}
          {submitting ? "Creating tracking link..." : "Submit & get live tracking code"}
        </button>

        <p className="disclaimer">
          {user
            ? "You will receive a unique tracking code (e.g. LF-84920) to share with family and monitor real-time pledges."
            : "No signup needed (max 2 active requests per phone). Save your tracking link to monitor live donor pledges and contacts."}
        </p>
      </form>
    </ModalDialog>
  );
}
