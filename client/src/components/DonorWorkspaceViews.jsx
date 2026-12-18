import { useEffect, useState } from "react";
import { CalendarPlus, CheckCircle2, ClipboardList, Clock3, Heart, Loader2, Save, ShieldAlert, XCircle } from "lucide-react";
import { api } from "../lib/api";
import { formatDate, formatDateTime, groups, isValidPincode6, STATUS_LABELS, toneForGroup } from "../lib/blood";
import LocationFilterBar from "./LocationFilterBar";

export function MyDonationsView({ user, hospitals, preselectedHospitalId = "", onNotice }) {
  const [donations, setDonations] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loc, setLoc] = useState({ state: user?.state || "", district: user?.district || "", taluka: "" });
  const [form, setForm] = useState({
    hospitalId: preselectedHospitalId || "",
    scheduledFor: "",
    bloodGroup: user?.bloodGroup || "O+",
    notes: ""
  });

  const scopedHospitals = hospitals.filter((h) => {
    if (loc.state && (h.state || "").toLowerCase() !== loc.state.toLowerCase()) return false;
    if (loc.district && (h.district || "").toLowerCase() !== loc.district.toLowerCase()) return false;
    if (loc.taluka && !`${h.taluka || ""} ${h.city || ""}`.toLowerCase().includes(loc.taluka.toLowerCase())) return false;
    return true;
  });

  async function loadData() {
    setLoading(true);
    try {
      const [donRes, apptRes] = await Promise.all([api("/donors/donations"), api("/appointments")]);
      setDonations(donRes.donations || []);
      setAppointments(apptRes.appointments || []);
    } catch (err) {
      onNotice(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (user) loadData();
  }, [user?.id]);

  useEffect(() => {
    if (preselectedHospitalId) {
      setForm((f) => ({ ...f, hospitalId: preselectedHospitalId }));
    } else if (scopedHospitals.length && !scopedHospitals.some((h) => h.id === form.hospitalId)) {
      setForm((f) => ({ ...f, hospitalId: scopedHospitals[0].id }));
    }
  }, [scopedHospitals.length, preselectedHospitalId, loc.state, loc.district, loc.taluka]);

  const isDonorFit = user?.eligibility ? Boolean(user.eligibility.eligible) : true;
  const ineligibleReasons = user?.eligibility?.ineligibleReasons || [];

  async function bookAppointment(e) {
    e.preventDefault();
    if (!isDonorFit) {
      onNotice(ineligibleReasons[0] || "Booking blocked: donor eligibility criteria not met.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await api("/appointments", {
        method: "POST",
        body: JSON.stringify(form)
      });
      setAppointments((old) => [res.appointment, ...old]);
      setForm((f) => ({ ...f, scheduledFor: "", notes: "" }));
      onNotice(res.message);
    } catch (err) {
      onNotice(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function cancelAppointment(id) {
    try {
      const res = await api(`/appointments/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: "cancelled" })
      });
      setAppointments((old) => old.map((a) => (a._id === id ? res.appointment : a)));
      onNotice("Appointment cancelled.");
    } catch (err) {
      onNotice(err.message);
    }
  }

  return (
    <div className="stack-gap">
      <div className="lower-grid">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h3>Book a donation slot</h3>
              <p>Schedule a visit at a verified partner blood bank</p>
            </div>
            <span className="mini-icon"><CalendarPlus size={17} /></span>
          </div>

          {hospitals.length === 0 ? (
            <div className="empty-state">
              <strong>No partner hospitals available yet</strong>
              <p>Partner blood banks will appear here once registered on the network.</p>
            </div>
          ) : (
            <form className="modal-form" onSubmit={bookAppointment}>
              <LocationFilterBar value={loc} onChange={setLoc} compact />
              <label>
                Partner hospital ({scopedHospitals.length} in area) *
                <select
                  required
                  value={form.hospitalId}
                  onChange={(e) => setForm({ ...form, hospitalId: e.target.value })}
                >
                  {scopedHospitals.slice(0, 80).map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}{h.city ? ` — ${h.city}` : ""}{h.pincode ? ` (${h.pincode})` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <div className="form-two">
                <label>
                  Date & time *
                  <input
                    type="datetime-local"
                    required
                    min={new Date(Date.now() + 10 * 60_000).toISOString().slice(0, 16)}
                    value={form.scheduledFor}
                    onChange={(e) => setForm({ ...form, scheduledFor: e.target.value })}
                  />
                </label>
                <label>
                  Blood group *
                  <select
                    value={form.bloodGroup}
                    onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}
                  >
                    {groups.map((g) => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                Notes (optional)
                <input
                  type="text"
                  maxLength={300}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Preferred time window or notes"
                />
              </label>
              <button type="submit" className="btn-primary full-btn" disabled={submitting || !isDonorFit}>
                {submitting ? <Loader2 size={16} className="spin" /> : <CalendarPlus size={16} />}
                {!isDonorFit
                  ? "Booking Blocked — Eligibility Criteria Not Met"
                  : submitting
                    ? "Scheduling..."
                    : "Schedule donation appointment"}
              </button>
              {!isDonorFit && ineligibleReasons.length > 0 && (
                <div className="form-alert error" role="alert">
                  {ineligibleReasons.join(" · ")}
                </div>
              )}
            </form>
          )}
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h3>My appointments</h3>
              <p>Upcoming visits, screening vitals, and TTI lab status</p>
            </div>
            <span className="date-chip">{appointments.length} total</span>
          </div>
          {loading ? (
            <div className="empty-state">Loading appointments…</div>
          ) : appointments.length === 0 ? (
            <div className="empty-state">
              <span><Clock3 size={24} /></span>
              <strong>No appointments yet</strong>
              <p>Schedule a slot on the left to donate at a partner hospital.</p>
            </div>
          ) : (
            appointments.map((a) => (
              <div className="request-row wrap-row" key={a._id}>
                <span className={`blood-badge ${toneForGroup(a.bloodGroup)}`}>{a.bloodGroup}</span>
                <div className="request-info">
                  <strong>{a.hospital?.hospitalName || a.hospital?.name || "Hospital"}</strong>
                  <p>
                    {formatDateTime(a.scheduledFor)}
                    {a.screening?.hemoglobin ? ` · Hb ${a.screening.hemoglobin} g/dL · BP ${a.screening.bloodPressure}` : ""}
                  </p>
                </div>
                <span className={`status ${a.status}`}>{STATUS_LABELS[a.status] || a.status.replaceAll("_", " ")}</span>
                {["scheduled", "checked_in"].includes(a.status) && (
                  <button type="button" className="small-action danger" onClick={() => cancelAppointment(a._id)}>
                    <XCircle size={12} /> Cancel
                  </button>
                )}
              </div>
            ))
          )}
        </section>
      </div>

      <section className="panel">
        <div className="panel-head">
          <div>
            <h3>Donation & TTI lab history</h3>
            <p>Collected units move from quarantine pending to approved once TTI tests clear</p>
          </div>
          <span className="date-chip">{donations.length} record(s)</span>
        </div>
        {loading ? (
          <div className="empty-state">Loading donation history…</div>
        ) : donations.length === 0 ? (
          <div className="empty-state">
            <span><Heart size={24} /></span>
            <strong>No donations recorded yet</strong>
            <p>Once a hospital collects your donation, its screening vitals and TTI status appear here.</p>
          </div>
        ) : (
          donations.map((d) => (
            <div className="request-row" key={`${d.type}-${d.id}`}>
              <span className={`blood-badge ${toneForGroup(d.bloodGroup)}`}>{d.bloodGroup}</span>
              <div className="request-info">
                <strong>{d.location}</strong>
                <p>
                  {d.type === "appointment" ? "Scheduled donation" : "Emergency response"} · {d.units} unit(s) · {formatDate(d.date)}
                  {d.hemoglobin ? ` · Hb ${d.hemoglobin} g/dL` : ""}
                </p>
              </div>
              <span className={`status ${d.testingStatus === "approved" ? "fulfilled" : d.testingStatus === "rejected" ? "cancelled" : "quarantine_pending"}`}>
                TTI: {d.testingStatus}
              </span>
            </div>
          ))
        )}
      </section>
    </div>
  );
}

export function EligibilityView({ user, onUserUpdated, onOpenProfile, onNavigate, onNotice }) {
  const [elig, setElig] = useState(null);
  const [toggling, setToggling] = useState(false);

  useEffect(() => {
    api("/donors/eligibility")
      .then(setElig)
      .catch((err) => onNotice(err.message));
  }, [user?.bloodGroup, user?.weightKg, user?.lastDonationAt, user?.available, user?.gender, user?.medicalHistory?.recentSurgeryOrTattoo]);

  async function toggleAvailability() {
    setToggling(true);
    try {
      const res = await api("/auth/profile", {
        method: "PATCH",
        body: JSON.stringify({ available: !user.available })
      });
      onUserUpdated(res.user);
      onNotice(res.user.available ? "You are now marked available for donor matching." : "You are now on standby.");
    } catch (err) {
      onNotice(err.message);
    } finally {
      setToggling(false);
    }
  }

  const cooldownDays = elig?.cooldownDays || 90;
  const cooldownPct = elig ? Math.round(((cooldownDays - elig.daysRemaining) / cooldownDays) * 100) : 100;

  return (
    <section className="panel">
      <div className="panel-head wrap">
        <div>
          <h3>Donor eligibility & readiness</h3>
          <p>Gender-aware recovery cooldown (90d Male / 120d Female), minimum weight, and medical check</p>
        </div>
        <div className="row-actions">
          <button type="button" className="btn-secondary" onClick={() => onNavigate?.("Medical History")}>
            Medical History
          </button>
          <button type="button" className="btn-secondary" onClick={onOpenProfile}>
            Edit profile
          </button>
        </div>
      </div>

      {!elig ? (
        <div className="empty-state">Checking eligibility…</div>
      ) : (
        <div className="elig-layout">
          <div className={`elig-banner ${elig.eligible ? "ready" : "wait"}`}>
            {elig.eligible ? <CheckCircle2 size={28} /> : <ShieldAlert size={28} />}
            <div>
              <strong>{elig.eligible ? "You are eligible to donate blood" : "Action or cooldown required before donating"}</strong>
              {elig.eligible ? (
                <p>All baseline checks passed. Toggle availability on to appear in urgent matches.</p>
              ) : (
                <ul className="reason-list">
                  {(elig.ineligibleReasons || []).map((r, i) => <li key={i}>{r}</li>)}
                </ul>
              )}
            </div>
            <button
              type="button"
              className={user.available ? "btn-secondary" : "btn-primary"}
              disabled={toggling || !elig.eligible}
              onClick={toggleAvailability}
            >
              {!elig.eligible ? "Blocked (Not Fit)" : user.available ? "Available (Switch off)" : "Go Available"}
            </button>
          </div>

          <div className="elig-checks">
            <div className="elig-check-card">
              <span>{elig.cooldownDays}-day cooldown ({elig.gender})</span>
              <strong>{elig.cooldownEligible ? "Cleared" : `${elig.daysRemaining}d left`}</strong>
              <div className="stock-track">
                <i style={{ width: `${Math.max(5, Math.min(100, cooldownPct))}%` }} />
              </div>
              <small>
                {elig.nextEligibleAt ? `Next eligible: ${formatDate(elig.nextEligibleAt)}` : `Last donation: ${formatDate(elig.lastDonationAt)}`}
              </small>
            </div>

            <div className="elig-check-card">
              <span>Blood group</span>
              <strong>{elig.bloodGroup || "Not set"}</strong>
              <small>{elig.hasBloodGroup ? "Ready for compatibility matching" : "Set blood group in Profile"}</small>
            </div>

            <div className="elig-check-card">
              <span>Weight requirement</span>
              <strong>{elig.weightKg ? `${elig.weightKg} kg` : "Not set"}</strong>
              <small className={elig.weightOk ? "stock-ok" : "low-stock"}>
                {elig.weightOk ? `Meets >= ${elig.minWeightKg} kg minimum` : `Must be at least ${elig.minWeightKg} kg`}
              </small>
            </div>

            <div className="elig-check-card">
              <span>6-month surgery/tattoo</span>
              <strong>{elig.noRecentSurgeryOrTattoo ? "Clear" : "Deferred"}</strong>
              <small className={elig.noRecentSurgeryOrTattoo ? "stock-ok" : "low-stock"}>
                {elig.noRecentSurgeryOrTattoo ? "No recent surgery or tattoo" : "Flagged in Medical History"}
              </small>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export function MedicalHistoryView({ user, onUserUpdated, onNotice }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    gender: "male",
    age: "",
    bloodGroup: "O+",
    weightKg: "",
    city: "",
    pincode: "",
    lat: "",
    lng: "",
    allergies: "",
    medications: "",
    chronicConditions: "",
    recentSurgeryOrTattoo: false
  });

  useEffect(() => {
    setLoading(true);
    api("/donors/medical-history")
      .then((res) => {
        setData(res);
        setForm({
          gender: res.gender || "male",
          age: res.age ?? "",
          bloodGroup: res.bloodGroup || "",
          weightKg: res.weightKg ?? "",
          city: res.city || "",
          pincode: res.pincode || "",
          lat: res.location?.lat ?? "",
          lng: res.location?.lng ?? "",
          allergies: res.medicalHistory?.allergies || "",
          medications: res.medicalHistory?.medications || "",
          chronicConditions: res.medicalHistory?.chronicConditions || "",
          recentSurgeryOrTattoo: Boolean(res.medicalHistory?.recentSurgeryOrTattoo)
        });
      })
      .catch((err) => onNotice(err.message))
      .finally(() => setLoading(false));
  }, [user?.id]);

  async function saveMedicalHistory(e) {
    e.preventDefault();
    if (form.pincode.trim() && !isValidPincode6(form.pincode)) {
      onNotice("Pincode must be a valid 6-digit Indian postal code.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        gender: form.gender,
        age: form.age ? Number(form.age) : null,
        bloodGroup: form.bloodGroup || null,
        weightKg: form.weightKg ? Number(form.weightKg) : null,
        city: form.city,
        pincode: form.pincode.trim(),
        medicalHistory: {
          allergies: form.allergies,
          medications: form.medications,
          chronicConditions: form.chronicConditions,
          recentSurgeryOrTattoo: form.recentSurgeryOrTattoo
        }
      };
      if (form.lat !== "" && form.lng !== "") {
        payload.location = { lat: Number(form.lat), lng: Number(form.lng) };
      }

      const res = await api("/auth/profile", {
        method: "PATCH",
        body: JSON.stringify(payload)
      });
      onUserUpdated(res.user);
      const refreshed = await api("/donors/medical-history");
      setData(refreshed);
      onNotice("Medical history & eligibility profile saved.");
    } catch (err) {
      onNotice(err.message);
    } finally {
      setSaving(false);
    }
  }

  const elig = data?.eligibility;
  const records = data?.donationRecords || [];

  return (
    <div className="stack-gap">
      {elig && (
        <div className={`elig-banner ${elig.eligible ? "ready" : "wait"}`}>
          {elig.eligible ? <CheckCircle2 size={26} /> : <ShieldAlert size={26} />}
          <div>
            <strong>
              {elig.cooldownEligible
                ? "Cooldown cleared — ready to donate"
                : `Next eligible date: ${formatDate(elig.nextEligibleAt)} (${elig.daysRemaining} day(s) left)`}
            </strong>
            <p>
              Private record: only you and the hospital verifying you at check-in can view your medical history.
              Cooldown rule: {elig.cooldownDays} days ({form.gender === "female" ? "Female" : "Male/Other"}).
            </p>
          </div>
          <span className="date-chip">
            {elig.daysRemaining === 0 ? "Eligible now" : `${elig.daysRemaining}d countdown`}
          </span>
        </div>
      )}

      <div className="lower-grid">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h3>Health profile & location</h3>
              <p>Keep your allergies, medications, and 6-month check current</p>
            </div>
            <span className="mini-icon"><ClipboardList size={17} /></span>
          </div>

          {loading ? (
            <div className="empty-state">Loading medical profile…</div>
          ) : (
            <form className="modal-form" onSubmit={saveMedicalHistory}>
              <div className="form-two">
                <label>
                  Gender (cooldown rule) *
                  <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                    <option value="male">Male (90-day cooldown)</option>
                    <option value="female">Female (120-day cooldown)</option>
                    <option value="other">Other (90-day cooldown)</option>
                  </select>
                </label>
                <label>
                  Blood group *
                  <select value={form.bloodGroup} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}>
                    <option value="">Select group</option>
                    {groups.map((g) => <option key={g} value={g}>{g}</option>)}
                  </select>
                </label>
              </div>

              <div className="form-two">
                <label>
                  Age (years, 18–65 fit) *
                  <input
                    type="number"
                    required
                    min={12}
                    max={100}
                    value={form.age}
                    onChange={(e) => setForm({ ...form, age: e.target.value })}
                    placeholder="18–65"
                  />
                </label>
                <label>
                  Weight (kg, min 50 fit) *
                  <input
                    type="number"
                    required
                    min={30}
                    max={300}
                    value={form.weightKg}
                    onChange={(e) => setForm({ ...form, weightKg: e.target.value })}
                    placeholder="Min 50 kg"
                  />
                </label>
              </div>
              <label>
                City
                <input
                  type="text"
                  maxLength={100}
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  placeholder="e.g. Mumbai"
                />
              </label>

              <div className="form-two">
                <label>
                  Pincode (6 digits)
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    pattern="[1-9]\d{5}"
                    value={form.pincode}
                    onChange={(e) => setForm({ ...form, pincode: e.target.value.replace(/\D/g, "").slice(0, 6) })}
                    placeholder="400050"
                  />
                </label>
                <div className="form-two">
                  <label>
                    Lat (opt)
                    <input
                      type="number"
                      step="any"
                      min={-90}
                      max={90}
                      value={form.lat}
                      onChange={(e) => setForm({ ...form, lat: e.target.value })}
                      placeholder="19.07"
                    />
                  </label>
                  <label>
                    Lng (opt)
                    <input
                      type="number"
                      step="any"
                      min={-180}
                      max={180}
                      value={form.lng}
                      onChange={(e) => setForm({ ...form, lng: e.target.value })}
                      placeholder="72.87"
                    />
                  </label>
                </div>
              </div>

              <label>
                Known allergies
                <input
                  type="text"
                  maxLength={300}
                  value={form.allergies}
                  onChange={(e) => setForm({ ...form, allergies: e.target.value })}
                  placeholder="e.g. Penicillin, None"
                />
              </label>

              <label>
                Current medications
                <input
                  type="text"
                  maxLength={300}
                  value={form.medications}
                  onChange={(e) => setForm({ ...form, medications: e.target.value })}
                  placeholder="List any ongoing medications or None"
                />
              </label>

              <label>
                Chronic conditions
                <input
                  type="text"
                  maxLength={300}
                  value={form.chronicConditions}
                  onChange={(e) => setForm({ ...form, chronicConditions: e.target.value })}
                  placeholder="e.g. Hypertension, Diabetes, None"
                />
              </label>

              <label className="checkbox-card">
                <input
                  type="checkbox"
                  checked={form.recentSurgeryOrTattoo}
                  onChange={(e) => setForm({ ...form, recentSurgeryOrTattoo: e.target.checked })}
                />
                <span>
                  <strong>Surgery or tattoo in the last 6 months</strong>
                  <small>Temporarily defers donation eligibility for safety</small>
                </span>
              </label>

              <button type="submit" className="btn-primary full-btn" disabled={saving}>
                {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />}
                {saving ? "Saving..." : "Save medical history"}
              </button>
            </form>
          )}
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h3>Past donation records</h3>
              <p>Hospital check-in vitals, screening outcomes, and TTI lab results</p>
            </div>
            <span className="date-chip">{records.length} record(s)</span>
          </div>

          {loading ? (
            <div className="empty-state">Loading records…</div>
          ) : records.length === 0 ? (
            <div className="empty-state">
              <span><ClipboardList size={24} /></span>
              <strong>No past screening records yet</strong>
              <p>When you check in at a hospital blood bank, your vitals (Hb, BP) and TTI lab status are logged here.</p>
            </div>
          ) : (
            <div className="request-cards">
              {records.map((rec, idx) => (
                <div className="request-card" key={rec._id || idx}>
                  <div className="request-card-top">
                    <div>
                      <strong>{rec.hospitalName || "Partner Hospital"}</strong>
                      <p>{formatDate(rec.date)} · {rec.units} unit(s)</p>
                    </div>
                    <span className={`status ${rec.testingStatus === "approved" ? "fulfilled" : rec.testingStatus === "rejected" ? "cancelled" : "quarantine_pending"}`}>
                      {rec.screeningResult} · TTI {rec.testingStatus}
                    </span>
                  </div>
                  <div className="request-card-meta">
                    <span>Hemoglobin: <b>{rec.hemoglobin ?? "—"} g/dL</b></span>
                    <span>BP: <b>{rec.bloodPressure || "—"}</b></span>
                    <span>Weight: <b>{rec.weightKg ?? "—"} kg</b></span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
