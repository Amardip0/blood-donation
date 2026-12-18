import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, Copy, MapPin, MessageCircle, Phone, Search, Users } from "lucide-react";
import { api } from "../lib/api";
import { formatDateTime, formatRequestStatus, toneForGroup, toTelUrl, toWhatsAppUrl } from "../lib/blood";

const STEPS = [
  { key: "pending", label: "Pending" },
  { key: "matched", label: "Matched" },
  { key: "donor_en_route", label: "En Route" },
  { key: "fulfilled", label: "Fulfilled" }
];

function getStepIndex(status) {
  if (status === "partially_matched") return 1;
  return STEPS.findIndex((s) => s.key === status);
}

export default function SeekerTrackView({
  user,
  requests,
  activeTrackingCode,
  savedTrackingCodes = [],
  onSelectTrackingCode,
  onOpenRequest,
  onUpdateRequest,
  onNotice
}) {
  const [lookupInput, setLookupInput] = useState(activeTrackingCode || "");
  const [trackedRequest, setTrackedRequest] = useState(null);
  const [loadingTrack, setLoadingTrack] = useState(false);

  const mine = user
    ? requests.filter((r) => String(r.requester?._id || r.requester) === String(user.id))
    : [];

  useEffect(() => {
    if (activeTrackingCode) {
      setLookupInput(activeTrackingCode);
      fetchByCode(activeTrackingCode);
    }
  }, [activeTrackingCode]);

  // Keep trackedRequest synced with real-time Socket.IO updates from parent `requests`
  useEffect(() => {
    if (!trackedRequest) return;
    const liveMatch = requests.find((r) => r._id === trackedRequest._id);
    if (liveMatch && (liveMatch.status !== trackedRequest.status || liveMatch.unitsPledged !== trackedRequest.unitsPledged)) {
      fetchByCode(trackedRequest.trackingCode, true);
    }
  }, [requests, trackedRequest?._id]);

  async function fetchByCode(code, silent = false) {
    const clean = String(code || "").trim().toUpperCase();
    if (!clean) return;
    if (!silent) setLoadingTrack(true);
    try {
      const res = await api(`/requests/track/${encodeURIComponent(clean)}`);
      setTrackedRequest(res.request);
      onSelectTrackingCode?.(clean);
    } catch (err) {
      if (!silent) onNotice(err.message);
      setTrackedRequest(null);
    } finally {
      if (!silent) setLoadingTrack(false);
    }
  }

  async function cancelRequest(r) {
    try {
      if (user && r.requester) {
        const res = await api(`/requests/${r._id}/status`, {
          method: "PATCH",
          body: JSON.stringify({ status: "cancelled" })
        });
        onUpdateRequest(res.request);
        if (trackedRequest?._id === r._id) setTrackedRequest(res.request);
      } else if (r.trackingCode) {
        const res = await api(`/requests/track/${encodeURIComponent(r.trackingCode)}/cancel`, {
          method: "POST",
          body: JSON.stringify({ contactPhone: r.contactPhone })
        });
        onUpdateRequest(res.request);
        setTrackedRequest(res.request);
      }
      onNotice("Request cancelled.");
    } catch (err) {
      onNotice(err.message);
    }
  }

  function copyLink(code) {
    const url = `${window.location.origin}/track/${code}`;
    navigator.clipboard?.writeText(url).then(() => onNotice(`Tracking link copied: ${url}`)).catch(() => onNotice(url));
  }

  const displayList = trackedRequest
    ? [trackedRequest, ...mine.filter((m) => m._id !== trackedRequest._id)]
    : mine;

  return (
    <section className="panel">
      <div className="panel-head wrap">
        <div>
          <h3>Live request tracker</h3>
          <p>Enter a tracking code (e.g. LF-84920) or view your submitted requests in real time</p>
        </div>
        <button type="button" className="btn-primary" onClick={onOpenRequest}>
          + Emergency request (No login)
        </button>
      </div>

      <form
        className="track-lookup-bar"
        onSubmit={(e) => {
          e.preventDefault();
          fetchByCode(lookupInput);
        }}
      >
        <input
          type="text"
          value={lookupInput}
          onChange={(e) => setLookupInput(e.target.value.toUpperCase())}
          placeholder="Enter tracking code (e.g. LF-84920)"
          aria-label="Tracking code"
        />
        <button type="submit" className="btn-secondary" disabled={loadingTrack}>
          <Search size={15} /> {loadingTrack ? "Looking up..." : "Track live"}
        </button>
      </form>

      {savedTrackingCodes.length > 0 && (
        <div className="saved-codes-row">
          <span>Recent codes:</span>
          {savedTrackingCodes.map((code) => (
            <button
              type="button"
              key={code}
              className={`pill-btn ${trackedRequest?.trackingCode === code ? "active" : ""}`}
              onClick={() => {
                setLookupInput(code);
                fetchByCode(code);
              }}
            >
              {code}
            </button>
          ))}
        </div>
      )}

      {displayList.length === 0 ? (
        <div className="empty-state">
          <span><MapPin size={24} /></span>
          <strong>No tracked requests loaded</strong>
          <p>Submit an emergency blood request (no signup needed) to get a live `/track/LF-XXXXX` tracking code.</p>
          <button type="button" className="btn-primary" onClick={onOpenRequest}>
            Request blood now
          </button>
        </div>
      ) : (
        <div className="request-cards">
          {displayList.map((r) => {
            const currentIdx = getStepIndex(r.status);
            const isCancelled = r.status === "cancelled";
            const unitsRequired = r.unitsRequired || r.units || 1;
            const unitsPledged = r.unitsPledged || 0;
            const pct = Math.min(100, Math.round((unitsPledged / unitsRequired) * 100));

            return (
              <article className="request-card" key={r._id}>
                <div className="request-card-top">
                  <div className="request-card-title">
                    <span className={`blood-badge ${toneForGroup(r.bloodGroup)}`}>{r.bloodGroup}</span>
                    <div>
                      <strong>
                        {r.patientName} · {unitsRequired} unit(s)
                        {r.trackingCode && (
                          <button type="button" className="code-chip" onClick={() => copyLink(r.trackingCode)}>
                            {r.trackingCode} <Copy size={11} />
                          </button>
                        )}
                      </strong>
                      <p>{r.hospitalName} · {formatDateTime(r.createdAt)}</p>
                    </div>
                  </div>
                  <span className={`status ${r.status}`}>{formatRequestStatus(r)}</span>
                </div>

                <div className="unit-progress-wrap">
                  <div className="unit-progress-label">
                    <span>Matched: {unitsPledged}/{unitsRequired} units</span>
                    <span>Fulfilled: {r.unitsFulfilled || 0}/{unitsRequired} units</span>
                  </div>
                  <div className="stock-track">
                    <i style={{ width: `${pct}%` }} />
                  </div>
                </div>

                {!isCancelled && (
                  <ol className="track-stepper" aria-label="Request progress">
                    {STEPS.map((step, idx) => {
                      const done = currentIdx >= idx;
                      return (
                        <motion.li
                          key={step.key}
                          className={done ? "done" : ""}
                          initial={{ opacity: 0.65, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.25, delay: idx * 0.05 }}
                        >
                          <span className="step-node">{done ? <CheckCircle2 size={14} /> : idx + 1}</span>
                          <span>{step.label}</span>
                        </motion.li>
                      );
                    })}
                  </ol>
                )}

                <div className="request-card-meta">
                  <span><MapPin size={13} /> {r.address}</span>
                  <span><Users size={13} /> {r.pledges?.length || r.matchedCount || 0} donor pledge(s)</span>
                  {r.contactPhone && <span><Phone size={13} /> {r.contactPhone}</span>}
                </div>

                {r.requisitionSlip && (
                  <div>
                    <img src={r.requisitionSlip} alt="Doctor requisition slip" className="slip-preview" />
                  </div>
                )}

                {r.pledges?.length > 0 && (
                  <div className="pledge-list-box">
                    {r.pledges.map((p) => (
                      <div key={p._id} className="pledge-item">
                        <span>
                          <b>{p.donorName}</b> ({p.donorBloodGroup}) · {p.units} unit(s) · <em>{p.status.replaceAll("_", " ")}</em>
                        </span>
                        {p.donorPhone && (
                          <div className="row-actions">
                            <a href={toTelUrl(p.donorPhone)} className="small-action ok">
                              <Phone size={12} /> Call {p.donorPhone}
                            </a>
                            <a
                              href={toWhatsAppUrl(p.donorPhone, `Hi ${p.donorName}, thank you for pledging blood for ${r.patientName} (${r.trackingCode || ""}) at ${r.hospitalName}.`)}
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

                {!["fulfilled", "cancelled"].includes(r.status) && (
                  <div className="request-card-actions">
                    <button type="button" className="small-action danger" onClick={() => cancelRequest(r)}>
                      Cancel request
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
