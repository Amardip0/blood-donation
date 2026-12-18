import { useState } from "react";
import { CheckCircle2, Droplet, HeartPulse, MapPin, MessageCircle, Phone, Radio, ShieldAlert, Users, XCircle } from "lucide-react";
import { api } from "../lib/api";
import { canDonateTo, formatDateTime, formatRequestStatus, groups, toneForGroup, toTelUrl, toWhatsAppUrl } from "../lib/blood";

export default function RequestsView({ user, requests, search, onOpenRequest, onUpdateRequest, onOpenTracking, onNotice }) {
  const [statusFilter, setStatusFilter] = useState("active");
  const [groupFilter, setGroupFilter] = useState("ALL");
  const [busyId, setBusyId] = useState("");
  const [pledgeUnitsMap, setPledgeUnitsMap] = useState({});

  const q = search.trim().toLowerCase();
  const filtered = requests.filter((r) => {
    if (statusFilter === "active" && ["fulfilled", "cancelled"].includes(r.status)) return false;
    if (statusFilter === "critical" && (r.urgency !== "critical" || ["fulfilled", "cancelled"].includes(r.status))) return false;
    if (statusFilter === "fulfilled" && r.status !== "fulfilled") return false;
    if (groupFilter !== "ALL" && r.bloodGroup !== groupFilter) return false;
    if (q && !`${r.patientName} ${r.hospitalName} ${r.address} ${r.bloodGroup} ${r.urgency} ${r.trackingCode || ""}`.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  async function changeStatus(id, status) {
    setBusyId(id);
    try {
      const res = await api(`/requests/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status })
      });
      onUpdateRequest(res.request);
      onNotice(`Request status updated to ${formatRequestStatus(res.request)}.`);
    } catch (err) {
      onNotice(err.message);
    } finally {
      setBusyId("");
    }
  }

  async function respondToRequest(r, enRoute = false) {
    setBusyId(r._id);
    const reqUnits = r.unitsRequired || r.units || 1;
    const remaining = Math.max(1, reqUnits - (r.unitsPledged || 0));
    const units = Math.min(remaining, Number(pledgeUnitsMap[r._id] || 1));
    try {
      const res = await api(`/requests/${r._id}/respond`, {
        method: "POST",
        body: JSON.stringify({ enRoute, units })
      });
      onUpdateRequest(res.request);
      onNotice(res.message);
    } catch (err) {
      onNotice(err.message);
    } finally {
      setBusyId("");
    }
  }

  async function broadcastRequest(id) {
    setBusyId(id);
    try {
      const res = await api(`/requests/${id}/broadcast`, { method: "POST" });
      onUpdateRequest(res.request);
      onNotice(res.message);
    } catch (err) {
      onNotice(err.message);
    } finally {
      setBusyId("");
    }
  }

  const isDonor = user?.role === "donor";
  const isStaff = user && ["hospital", "admin"].includes(user.role);
  const isDonorFit = !isDonor || (user?.eligibility ? Boolean(user.eligibility.eligible) : true);
  const ineligibleReasons = user?.eligibility?.ineligibleReasons || [];

  return (
    <section className="panel">
      <div className="panel-head wrap">
        <div>
          <h3>{isDonor ? `Compatible requests for ${user.bloodGroup || "your blood group"}` : "Blood request queue"}</h3>
          <p>
            {isDonor
              ? "Pledge 1 or more units to help fulfill compatible urgent patient requests in real time"
              : "Partial-unit matching allows multiple compatible donors to fulfill multi-unit requests together"}
          </p>
        </div>
        {!isDonor && onOpenRequest && (
          <button type="button" className="btn-primary" onClick={onOpenRequest}>
            + New request
          </button>
        )}
      </div>

      {isDonor && !isDonorFit && (
        <div className="form-alert error" role="alert" style={{ marginBottom: 14 }}>
          <strong><ShieldAlert size={14} style={{ display: "inline", verticalAlign: "text-bottom", marginRight: 6 }} />Cannot Connect or Pledge — Donor Eligibility Blocked:</strong>
          <ul className="reason-list" style={{ marginTop: 6 }}>
            {ineligibleReasons.map((reason, idx) => <li key={idx}>{reason}</li>)}
          </ul>
        </div>
      )}

      <div className="toolbar-row">
        <div className="filter-pills">
          {[
            { id: "active", label: "Active" },
            { id: "critical", label: "Critical" },
            { id: "fulfilled", label: "Fulfilled" },
            { id: "all", label: "All" }
          ].map((tab) => (
            <button
              type="button"
              key={tab.id}
              className={`pill-btn ${statusFilter === tab.id ? "active" : ""}`}
              onClick={() => setStatusFilter(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <select
          className="compact-select"
          value={groupFilter}
          onChange={(e) => setGroupFilter(e.target.value)}
          aria-label="Filter by blood group"
        >
          <option value="ALL">All blood groups</option>
          {groups.map((g) => (
            <option key={g} value={g}>{g}</option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <span><Droplet size={24} /></span>
          <strong>No matching blood requests</strong>
          <p>Try clearing filters or submit a new blood request to start matching donors.</p>
          <button type="button" className="btn-secondary" onClick={onOpenRequest}>
            Create request
          </button>
        </div>
      ) : (
        <div className="request-cards">
          {filtered.map((r) => {
            const isOwner = Boolean(user && r.requester && String(r.requester?._id || r.requester) === String(user.id));
            const isOpen = !["fulfilled", "cancelled"].includes(r.status);
            const unitsRequired = r.unitsRequired || r.units || 1;
            const unitsPledged = r.unitsPledged || 0;
            const remainingUnits = Math.max(0, unitsRequired - unitsPledged);
            const pct = Math.min(100, Math.round((unitsPledged / unitsRequired) * 100));
            const canDonorRespond =
              user?.role === "donor" &&
              isOpen &&
              remainingUnits > 0 &&
              !r.viewerHasResponded &&
              user.bloodGroup &&
              canDonateTo(user.bloodGroup, r.bloodGroup);

            return (
              <article className={`request-card pixel-dots ${r.urgency}`} key={r._id}>
                <div className="request-card-top">
                  <div className="request-card-title">
                    <span className={`blood-badge ${toneForGroup(r.bloodGroup)}`}>{r.bloodGroup}</span>
                    <div>
                      <strong>
                        {r.hospitalName}
                        {r.trackingCode && (
                          <button
                            type="button"
                            className="code-chip"
                            onClick={() => onOpenTracking?.(r.trackingCode)}
                          >
                            {r.trackingCode}
                          </button>
                        )}
                      </strong>
                      <p>
                        Patient: {r.patientName} · {unitsRequired} unit(s) needed ·{" "}
                        <span className={`urgency-tag ${r.urgency}`}>{r.urgency}</span>
                      </p>
                    </div>
                  </div>
                  <span className={`status ${r.status}`}>{formatRequestStatus(r)}</span>
                </div>

                <div className="unit-progress-wrap">
                  <div className="unit-progress-label">
                    <span>Units pledged: {unitsPledged}/{unitsRequired}</span>
                    <span>{remainingUnits > 0 ? `${remainingUnits} unit(s) still needed` : "Target units matched"}</span>
                  </div>
                  <div className="stock-track">
                    <i style={{ width: `${pct}%` }} />
                  </div>
                </div>

                <div className="request-card-meta">
                  <span><MapPin size={13} /> {r.address}</span>
                  <span><Users size={13} /> {r.pledges?.length || r.matchedCount || 0} donor pledge(s)</span>
                  {r.contactPhone && <span><Phone size={13} /> {r.contactPhone}</span>}
                  <span><HeartPulse size={13} /> {formatDateTime(r.createdAt)}</span>
                </div>

                {r.notes && <p className="request-notes">{r.notes}</p>}

                {r.pledges?.length > 0 && (isStaff || isOwner) && (
                  <div className="pledge-list-box">
                    {r.pledges.map((p) => (
                      <div key={p._id} className="pledge-item">
                        <span>
                          <b>{p.donorName}</b> ({p.donorBloodGroup}) · {p.units} unit(s) · <em>{p.status.replaceAll("_", " ")}</em>
                        </span>
                        {p.donorPhone && (
                          <div className="row-actions">
                            <a href={toTelUrl(p.donorPhone)} className="small-action ok">
                              <Phone size={12} /> {p.donorPhone}
                            </a>
                            <a
                              href={toWhatsAppUrl(p.donorPhone, `Hi ${p.donorName}, following up on your blood pledge for ${r.patientName} at ${r.hospitalName}.`)}
                              target="_blank"
                              rel="noreferrer"
                              className="small-action wa"
                            >
                              <MessageCircle size={12} /> WhatsApp
                            </a>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div className="request-card-actions">
                  {canDonorRespond && !isDonorFit && (
                    <span className="inline-warn" title={ineligibleReasons[0] || "Medically ineligible"}>
                      Not Fit — Connection Blocked
                    </span>
                  )}
                  {canDonorRespond && isDonorFit && (
                    <>
                      {remainingUnits > 1 && (
                        <select
                          className="compact-select"
                          aria-label="Units to pledge"
                          value={pledgeUnitsMap[r._id] || 1}
                          onChange={(e) => setPledgeUnitsMap((m) => ({ ...m, [r._id]: Number(e.target.value) }))}
                        >
                          {Array.from({ length: Math.min(5, remainingUnits) }, (_, i) => i + 1).map((n) => (
                            <option key={n} value={n}>{n} unit{n > 1 ? "s" : ""}</option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        className="btn-primary sm"
                        disabled={busyId === r._id}
                        onClick={() => respondToRequest(r, false)}
                      >
                        Pledge to donate ({user.bloodGroup})
                      </button>
                    </>
                  )}

                  {user?.role === "donor" && r.viewerHasResponded && isOpen && r.status !== "donor_en_route" && (
                    <button
                      type="button"
                      className="btn-secondary sm"
                      disabled={busyId === r._id}
                      onClick={() => respondToRequest(r, true)}
                    >
                      Mark En Route
                    </button>
                  )}

                  {isStaff && isOpen && (
                    <>
                      <select
                        className="compact-select"
                        aria-label={`Change status for ${r.patientName}`}
                        value={r.status}
                        disabled={busyId === r._id}
                        onChange={(e) => changeStatus(r._id, e.target.value)}
                      >
                        <option value="pending">Pending match</option>
                        <option value="partially_matched">Partially matched</option>
                        <option value="matched">Matched</option>
                        <option value="donor_en_route">Donor en route</option>
                        <option value="fulfilled">Fulfilled</option>
                        <option value="cancelled">Cancelled</option>
                      </select>
                      <button
                        type="button"
                        className="small-action"
                        disabled={busyId === r._id}
                        onClick={() => broadcastRequest(r._id)}
                      >
                        <Radio size={13} /> Broadcast
                      </button>
                      <button
                        type="button"
                        className="small-action ok"
                        disabled={busyId === r._id}
                        onClick={() => changeStatus(r._id, "fulfilled")}
                      >
                        <CheckCircle2 size={13} /> Mark fulfilled
                      </button>
                    </>
                  )}

                  {isOwner && !isStaff && isOpen && (
                    <button
                      type="button"
                      className="small-action danger"
                      disabled={busyId === r._id}
                      onClick={() => changeStatus(r._id, "cancelled")}
                    >
                      <XCircle size={13} /> Cancel request
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
