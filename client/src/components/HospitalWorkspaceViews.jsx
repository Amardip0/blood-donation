import { useEffect, useState } from "react";
import { CheckCircle2, Clock3, FlaskConical, Loader2, Radio, ShieldAlert, UserCheck, Users, XCircle } from "lucide-react";
import { api } from "../lib/api";
import { formatDateTime, isValidBloodPressure, STATUS_LABELS, toneForGroup } from "../lib/blood";
import ModalDialog from "./ModalDialog";
import LocationFilterBar from "./LocationFilterBar";

export function HospitalAppointmentsView({ onNotice, onInventoryRefresh }) {
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");

  // Check-In Screening Modal state
  const [screenAppt, setScreenAppt] = useState(null);
  const [screenForm, setScreenForm] = useState({ hemoglobin: "13.2", bloodPressure: "120/80", weightKg: "65", notes: "" });
  const [screenError, setScreenError] = useState("");
  const [screenSaving, setScreenSaving] = useState(false);

  // TTI Lab Test Modal state
  const [ttiAppt, setTtiAppt] = useState(null);
  const [ttiForm, setTtiForm] = useState({ hiv: "negative", hepB: "negative", hepC: "negative", malaria: "negative", notes: "" });
  const [ttiSaving, setTtiSaving] = useState(false);

  useEffect(() => {
    setLoading(true);
    api("/appointments")
      .then((res) => setAppointments(res.appointments || []))
      .catch((err) => onNotice(err.message))
      .finally(() => setLoading(false));
  }, []);

  function openCheckInModal(appt) {
    setScreenError("");
    setScreenForm({
      hemoglobin: "13.2",
      bloodPressure: "120/80",
      weightKg: String(appt.donor?.weightKg || 65),
      notes: ""
    });
    setScreenAppt(appt);
  }

  async function submitCheckIn(e, defer = false) {
    if (e) e.preventDefault();
    if (!screenAppt) return;
    setScreenError("");
    if (!isValidBloodPressure(screenForm.bloodPressure)) {
      setScreenError("Enter valid blood pressure in SYS/DIA format (e.g. 120/80).");
      return;
    }
    setScreenSaving(true);
    try {
      const res = await api(`/appointments/${screenAppt._id}/check-in`, {
        method: "PATCH",
        body: JSON.stringify({
          hemoglobin: Number(screenForm.hemoglobin),
          bloodPressure: screenForm.bloodPressure,
          weightKg: Number(screenForm.weightKg),
          notes: screenForm.notes,
          defer
        })
      });
      setAppointments((old) => old.map((a) => (a._id === screenAppt._id ? res.appointment : a)));
      onNotice(res.message);
      setScreenAppt(null);
    } catch (err) {
      setScreenError(err.message);
    } finally {
      setScreenSaving(false);
    }
  }

  async function updateStatus(id, status) {
    setBusyId(id);
    try {
      const res = await api(`/appointments/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status })
      });
      setAppointments((old) => old.map((a) => (a._id === id ? res.appointment : a)));
      onNotice(res.message);
    } catch (err) {
      onNotice(err.message);
    } finally {
      setBusyId("");
    }
  }

  function openTtiModal(appt) {
    setTtiForm({ hiv: "negative", hepB: "negative", hepC: "negative", malaria: "negative", notes: "" });
    setTtiAppt(appt);
  }

  async function submitTtiTest(e) {
    e.preventDefault();
    if (!ttiAppt) return;
    setTtiSaving(true);
    try {
      const res = await api(`/appointments/${ttiAppt._id}/tti-test`, {
        method: "PATCH",
        body: JSON.stringify(ttiForm)
      });
      setAppointments((old) => old.map((a) => (a._id === ttiAppt._id ? res.appointment : a)));
      if (res.appointment.testingStatus === "approved") {
        onInventoryRefresh();
      }
      onNotice(res.message);
      setTtiAppt(null);
    } catch (err) {
      onNotice(err.message);
    } finally {
      setTtiSaving(false);
    }
  }

  return (
    <section className="panel">
      <div className="panel-head wrap">
        <div>
          <h3>Donor appointments & quarantine screening</h3>
          <p>
            1) Check-in screening (Hb ≥ 12.5 g/dL, Weight ≥ 50 kg) → 2) Collect into quarantine → 3) TTI clearance (+1 unit to live stock)
          </p>
        </div>
        <span className="date-chip">{appointments.length} appointment(s)</span>
      </div>

      {loading ? (
        <div className="empty-state">Loading appointments…</div>
      ) : appointments.length === 0 ? (
        <div className="empty-state">
          <span><Clock3 size={24} /></span>
          <strong>No scheduled donor appointments</strong>
          <p>When donors book slots at your blood bank, they will appear here for screening and TTI clearance.</p>
        </div>
      ) : (
        <div className="request-cards">
          {appointments.map((a) => (
            <div className="request-row wrap-row" key={a._id}>
              <span className={`blood-badge ${toneForGroup(a.bloodGroup)}`}>{a.bloodGroup}</span>
              <div className="request-info">
                <strong>{a.donor?.name || "Donor"} · {a.donor?.phone || a.donor?.email}</strong>
                <p>
                  {formatDateTime(a.scheduledFor)}
                  {a.screening?.hemoglobin ? ` · Hb ${a.screening.hemoglobin} g/dL · BP ${a.screening.bloodPressure}` : ""}
                  {a.notes ? ` · ${a.notes}` : ""}
                </p>
              </div>
              <span className={`status ${a.status}`}>{STATUS_LABELS[a.status] || a.status.replaceAll("_", " ")}</span>
              <div className="row-actions">
                {a.status === "scheduled" && (
                  <button
                    type="button"
                    className="small-action"
                    disabled={busyId === a._id}
                    onClick={() => openCheckInModal(a)}
                  >
                    <UserCheck size={12} /> Check in & screen
                  </button>
                )}
                {a.status === "checked_in" && (
                  <button
                    type="button"
                    className="small-action ok"
                    disabled={busyId === a._id}
                    onClick={() => updateStatus(a._id, "quarantine_pending")}
                  >
                    <CheckCircle2 size={12} /> Complete (Quarantine)
                  </button>
                )}
                {a.status === "quarantine_pending" && (
                  <button
                    type="button"
                    className="btn-primary sm"
                    disabled={busyId === a._id}
                    onClick={() => openTtiModal(a)}
                  >
                    <FlaskConical size={13} /> TTI Lab Clearance
                  </button>
                )}
                {["scheduled", "checked_in"].includes(a.status) && (
                  <button
                    type="button"
                    className="small-action danger"
                    disabled={busyId === a._id}
                    onClick={() => updateStatus(a._id, "cancelled")}
                  >
                    <XCircle size={12} /> Cancel
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Check-In Screening Modal */}
      <ModalDialog
        open={Boolean(screenAppt)}
        onClose={() => setScreenAppt(null)}
        title="Check-in vitals & medical review"
        eyebrow="PRE-DONATION SCREENING"
      >
        {screenAppt && (
          <form className="modal-form" onSubmit={(e) => submitCheckIn(e, false)}>
            {screenError && <div className="form-alert error" role="alert">{screenError}</div>}

            <div className="verify-box">
              <div>
                <strong>{screenAppt.donor?.name} ({screenAppt.bloodGroup} · {screenAppt.donor?.gender || "male"})</strong>
                <p>
                  Allergies: <b>{screenAppt.donor?.medicalHistory?.allergies || "None"}</b> · Medications:{" "}
                  <b>{screenAppt.donor?.medicalHistory?.medications || "None"}</b>
                </p>
                <p>
                  Chronic: <b>{screenAppt.donor?.medicalHistory?.chronicConditions || "None"}</b> · 6-mo Surgery/Tattoo:{" "}
                  <b>{screenAppt.donor?.medicalHistory?.recentSurgeryOrTattoo ? "YES (Review)" : "No"}</b>
                </p>
              </div>
            </div>

            <div className="form-two">
              <label>
                Hemoglobin (g/dL, min 12.5) *
                <input
                  type="number"
                  step="0.1"
                  min={4}
                  max={25}
                  required
                  value={screenForm.hemoglobin}
                  onChange={(e) => setScreenForm({ ...screenForm, hemoglobin: e.target.value })}
                />
              </label>
              <label>
                Blood pressure *
                <input
                  type="text"
                  required
                  value={screenForm.bloodPressure}
                  onChange={(e) => setScreenForm({ ...screenForm, bloodPressure: e.target.value })}
                  placeholder="120/80"
                />
              </label>
            </div>

            <label>
              Weight (kg, min 50) *
              <input
                type="number"
                step="0.5"
                min={30}
                max={300}
                required
                value={screenForm.weightKg}
                onChange={(e) => setScreenForm({ ...screenForm, weightKg: e.target.value })}
              />
            </label>

            <label>
              Screening notes
              <input
                type="text"
                maxLength={300}
                value={screenForm.notes}
                onChange={(e) => setScreenForm({ ...screenForm, notes: e.target.value })}
                placeholder="Vitals normal, cleared for phlebotomy"
              />
            </label>

            <div className="form-two">
              <button type="button" className="btn-secondary" disabled={screenSaving} onClick={() => submitCheckIn(null, true)}>
                <ShieldAlert size={15} /> Defer donor
              </button>
              <button type="submit" className="btn-primary" disabled={screenSaving}>
                {screenSaving ? <Loader2 size={15} className="spin" /> : <UserCheck size={15} />}
                Pass & Check In
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* TTI Lab Test Clearance Modal */}
      <ModalDialog
        open={Boolean(ttiAppt)}
        onClose={() => setTtiAppt(null)}
        title="TTI lab clearance"
        eyebrow="QUARANTINE RELEASE GATE"
      >
        {ttiAppt && (
          <form className="modal-form" onSubmit={submitTtiTest}>
            <div className="form-alert info">
              Unit <strong>{ttiAppt.bloodGroup}</strong> from <strong>{ttiAppt.donor?.name}</strong> is in{" "}
              <b>quarantine_pending</b>. Inventory increments by +1 only when all 4 TTI markers test Negative.
            </div>

            <div className="form-two">
              <label>
                HIV I & II
                <select value={ttiForm.hiv} onChange={(e) => setTtiForm({ ...ttiForm, hiv: e.target.value })}>
                  <option value="negative">Negative (Cleared)</option>
                  <option value="positive">Positive (Reject)</option>
                </select>
              </label>
              <label>
                Hepatitis B (HBsAg)
                <select value={ttiForm.hepB} onChange={(e) => setTtiForm({ ...ttiForm, hepB: e.target.value })}>
                  <option value="negative">Negative (Cleared)</option>
                  <option value="positive">Positive (Reject)</option>
                </select>
              </label>
            </div>

            <div className="form-two">
              <label>
                Hepatitis C (Anti-HCV)
                <select value={ttiForm.hepC} onChange={(e) => setTtiForm({ ...ttiForm, hepC: e.target.value })}>
                  <option value="negative">Negative (Cleared)</option>
                  <option value="positive">Positive (Reject)</option>
                </select>
              </label>
              <label>
                Malaria
                <select value={ttiForm.malaria} onChange={(e) => setTtiForm({ ...ttiForm, malaria: e.target.value })}>
                  <option value="negative">Negative (Cleared)</option>
                  <option value="positive">Positive (Reject)</option>
                </select>
              </label>
            </div>

            <label>
              Lab notes (optional)
              <input
                type="text"
                maxLength={300}
                value={ttiForm.notes}
                onChange={(e) => setTtiForm({ ...ttiForm, notes: e.target.value })}
                placeholder="ELISA / NAT batch reference"
              />
            </label>

            <button type="submit" className="btn-primary full-btn" disabled={ttiSaving}>
              {ttiSaving ? <Loader2 size={15} className="spin" /> : <FlaskConical size={15} />}
              {ttiForm.hiv === "negative" && ttiForm.hepB === "negative" && ttiForm.hepC === "negative" && ttiForm.malaria === "negative"
                ? `Approve Negative & Release (+1 ${ttiAppt.bloodGroup} Unit)`
                : "Mark Positive & Quarantine Reject"}
            </button>
          </form>
        )}
      </ModalDialog>
    </section>
  );
}

export function EmergencyBroadcastView({ requests, onUpdateRequest, onOpenRequest, onNotice }) {
  const [selectedId, setSelectedId] = useState("");
  const [message, setMessage] = useState("");
  const [loc, setLoc] = useState({ state: "", district: "", taluka: "" });
  const [sendEmail, setSendEmail] = useState(true);
  const [preview, setPreview] = useState(null);
  const [sending, setSending] = useState(false);

  const active = requests.filter((r) => !["fulfilled", "cancelled"].includes(r.status));
  const currentId = selectedId || active[0]?._id || "";
  const selectedReq = active.find((r) => r._id === currentId);

  useEffect(() => {
    if (!selectedReq) {
      setPreview(null);
      return;
    }
    const t = setTimeout(() => {
      api("/notifications/preview-recipients", {
        method: "POST",
        body: JSON.stringify({
          audience: {
            targetType: "eligible_donors",
            state: loc.state,
            district: loc.district,
            taluka: loc.taluka,
            bloodGroup: selectedReq.bloodGroup,
            onlyAvailableEligible: true
          }
        })
      }).then(setPreview).catch(() => {});
    }, 180);
    return () => clearTimeout(t);
  }, [selectedReq?.bloodGroup, loc.state, loc.district, loc.taluka]);

  async function sendBroadcast(e) {
    e.preventDefault();
    if (!currentId) return;
    setSending(true);
    try {
      const res = await api(`/requests/${currentId}/broadcast`, {
        method: "POST",
        body: JSON.stringify({
          message,
          state: loc.state,
          district: loc.district,
          taluka: loc.taluka,
          sendEmail
        })
      });
      onUpdateRequest(res.request);
      setMessage("");
      onNotice(res.message);
    } catch (err) {
      onNotice(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="panel">
      <div className="panel-head wrap">
        <div>
          <h3>Targeted emergency donor broadcast</h3>
          <p>Filter by State → District → Taluka &amp; Blood Group — medically unfit donors are automatically excluded</p>
        </div>
        <button type="button" className="btn-secondary" onClick={onOpenRequest}>
          + Create request
        </button>
      </div>

      {active.length === 0 ? (
        <div className="empty-state">
          <span><Radio size={24} /></span>
          <strong>No active requests to broadcast</strong>
          <p>Create a blood request first, then broadcast it to compatible fit donors in the network.</p>
          <button type="button" className="btn-primary" onClick={onOpenRequest}>
            Create emergency request
          </button>
        </div>
      ) : (
        <form className="modal-form broadcast-form" onSubmit={sendBroadcast}>
          <label>
            Select active request *
            <select value={currentId} onChange={(e) => setSelectedId(e.target.value)}>
              {active.map((r) => (
                <option key={r._id} value={r._id}>
                  [{r.bloodGroup}] {r.patientName} at {r.hospitalName} ({r.unitsPledged || 0}/{r.unitsRequired || r.units} units · {r.urgency})
                </option>
              ))}
            </select>
          </label>

          <LocationFilterBar value={loc} onChange={setLoc} compact />

          {preview && (
            <div className="recipient-preview-box">
              <div className="recipient-preview-top">
                <span>
                  <Users size={14} /> <strong>{preview.matchedCount}</strong> fit compatible donor(s) will be notified ({preview.emailEligibleCount} with email)
                </span>
                {preview.excludedUnfitCount > 0 && (
                  <span className="inline-warn">
                    <ShieldAlert size={12} /> {preview.excludedUnfitCount} unfit donor(s) excluded
                  </span>
                )}
              </div>
            </div>
          )}

          <label>
            Dispatch note (optional)
            <input
              type="text"
              maxLength={200}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="e.g. Trauma bay 2 — immediate crossmatch ready"
            />
          </label>

          <label className="checkbox-card">
            <input type="checkbox" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} />
            <span>
              <strong>Also notify matched donors via SMTP Email</strong>
              <small>Sends instant dashboard + Socket.IO alert and emails when SMTP is configured</small>
            </span>
          </label>

          <button type="submit" className="btn-primary" disabled={sending}>
            <Radio size={16} /> {sending ? "Broadcasting..." : "Send targeted live broadcast"}
          </button>
        </form>
      )}
    </section>
  );
}
