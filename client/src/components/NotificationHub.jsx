import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bell,
  Building2,
  CheckCheck,
  Filter,
  Loader2,
  Mail,
  MessageSquareReply,
  Send,
  ShieldAlert,
  Users
} from "lucide-react";
import { api } from "../lib/api";
import { formatDateTime, groups } from "../lib/blood";
import LocationFilterBar from "./LocationFilterBar";

export default function NotificationHub({ user, notifications = [], unreadCount = 0, onRefreshNotifications, onNotice }) {
  const isAdmin = user?.role === "admin";
  const [smtpStatus, setSmtpStatus] = useState({ configured: false, host: "", from: "" });
  const [hospitalsList, setHospitalsList] = useState([]);
  const [hospSearch, setHospSearch] = useState("");
  const [inboxFilter, setInboxFilter] = useState("all");

  // Compose state
  const [targetType, setTargetType] = useState(isAdmin ? "all_hospitals" : "admins");
  const [selectedHospitalIds, setSelectedHospitalIds] = useState([]);
  const [loc, setLoc] = useState({ state: "", district: "", taluka: "" });
  const [bloodGroup, setBloodGroup] = useState("");
  const [onlyVerified, setOnlyVerified] = useState(false);
  const [category, setCategory] = useState(isAdmin ? "admin_directive" : "hospital_alert");
  const [severity, setSeverity] = useState("info");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [sendEmail, setSendEmail] = useState(true);
  const [sending, setSending] = useState(false);

  // Audience preview state ("kise bhejna hai kise nahi")
  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Reply state keyed by notification id
  const [replyMap, setReplyMap] = useState({});
  const [replyEmailMap, setReplyEmailMap] = useState({});
  const [replyBusyId, setReplyBusyId] = useState("");

  useEffect(() => {
    api("/notifications/status").then((r) => r.smtp && setSmtpStatus(r.smtp)).catch(() => {});
    if (isAdmin) {
      api("/notifications/hospitals-list").then((r) => setHospitalsList(r.hospitals || [])).catch(() => {});
    }
  }, [isAdmin]);

  const audiencePayload = useMemo(() => ({
    targetType,
    hospitalIds: targetType === "specific_hospitals" ? selectedHospitalIds : [],
    state: loc.state,
    district: loc.district,
    taluka: loc.taluka,
    bloodGroup: ["eligible_donors", "all_staff_and_donors"].includes(targetType) ? bloodGroup : "",
    onlyVerified,
    onlyAvailableEligible: true
  }), [targetType, selectedHospitalIds, loc.state, loc.district, loc.taluka, bloodGroup, onlyVerified]);

  const loadPreview = useCallback(async () => {
    setPreviewLoading(true);
    try {
      const res = await api("/notifications/preview-recipients", {
        method: "POST",
        body: JSON.stringify({ audience: audiencePayload })
      });
      setPreview(res);
    } catch {
      setPreview(null);
    } finally {
      setPreviewLoading(false);
    }
  }, [audiencePayload]);

  useEffect(() => {
    const t = setTimeout(loadPreview, 180);
    return () => clearTimeout(t);
  }, [loadPreview]);

  function toggleHospitalSelection(id) {
    setSelectedHospitalIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleSend(e) {
    e.preventDefault();
    if (title.trim().length < 3 || message.trim().length < 5) {
      onNotice("Enter a valid notification title (min 3 chars) and message (min 5 chars).");
      return;
    }
    setSending(true);
    try {
      const res = await api("/notifications", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          message: message.trim(),
          category,
          severity,
          sendEmail,
          audience: audiencePayload
        })
      });
      setTitle("");
      setMessage("");
      onNotice(res.message);
      onRefreshNotifications?.();
    } catch (err) {
      onNotice(err.message);
    } finally {
      setSending(false);
    }
  }

  async function markRead(id) {
    try {
      await api(`/notifications/${id}/read`, { method: "PATCH" });
      onRefreshNotifications?.();
    } catch {}
  }

  async function markAllRead() {
    try {
      await api("/notifications/read-all", { method: "PATCH" });
      onRefreshNotifications?.();
      onNotice("All notifications marked as read.");
    } catch (err) {
      onNotice(err.message);
    }
  }

  async function sendReply(e, notifId) {
    e.preventDefault();
    const text = (replyMap[notifId] || "").trim();
    if (text.length < 2) {
      onNotice("Enter a reply message (at least 2 characters).");
      return;
    }
    setReplyBusyId(notifId);
    try {
      const res = await api(`/notifications/${notifId}/reply`, {
        method: "POST",
        body: JSON.stringify({ message: text, sendEmail: replyEmailMap[notifId] ?? true })
      });
      setReplyMap((m) => ({ ...m, [notifId]: "" }));
      onNotice(res.message);
      onRefreshNotifications?.();
    } catch (err) {
      onNotice(err.message);
    } finally {
      setReplyBusyId("");
    }
  }

  const filteredHospitals = hospitalsList.filter((h) => {
    const q = hospSearch.trim().toLowerCase();
    if (!q) return true;
    return `${h.name} ${h.city} ${h.district} ${h.state} ${h.pincode}`.toLowerCase().includes(q);
  });

  const visibleNotifs = notifications.filter((n) => {
    if (inboxFilter === "unread") return !n.isRead;
    if (inboxFilter === "critical") return n.severity === "critical";
    if (inboxFilter === "from_hospitals") return n.senderRole === "hospital";
    if (inboxFilter === "from_admin") return n.senderRole === "admin";
    return true;
  });

  const showLocationFilter = ["filtered_hospitals", "eligible_donors", "all_staff_and_donors"].includes(targetType);
  const showBloodFilter = ["eligible_donors", "all_staff_and_donors"].includes(targetType);

  return (
    <div className="stack-gap">
      <section className="panel pixel-dots">
        <div className="panel-head wrap">
          <div>
            <h3>{isAdmin ? "Admin Notification, Filter & SMTP Broadcast Hub" : "Hospital ↔ Admin Notification & Alert Center"}</h3>
            <p>
              {isAdmin
                ? "Select exactly who receives each alert (specific hospitals, State/District/Taluka, or medically fit donors) with live Socket.IO & SMTP email"
                : "Receive Admin directives, reply in real time, or alert medically fit compatible donors via Socket.IO & SMTP email"}
            </p>
          </div>
          <div className="row-actions">
            <span className={`badge-pill ${smtpStatus.configured ? "ok" : "warn"}`}>
              <Mail size={13} />
              {smtpStatus.configured ? `SMTP Ready (${smtpStatus.host})` : "SMTP Not Configured (In-App Active)"}
            </span>
          </div>
        </div>

        <div className="notification-split">
          {/* Left: Targeted Composer ("kise bhejna hai kise nahi") */}
          <form className="modal-form compose-card" onSubmit={handleSend}>
            <div className="compose-head">
              <strong><Filter size={15} /> Target Audience Filter</strong>
              <small>Only verified / medically fit recipients match donor filters</small>
            </div>

            <div className="form-two">
              <label>
                Send to (Target Audience) *
                <select value={targetType} onChange={(e) => setTargetType(e.target.value)}>
                  {isAdmin ? (
                    <>
                      <option value="all_hospitals">All Approved Hospitals</option>
                      <option value="specific_hospitals">Select Specific Hospital(s)</option>
                      <option value="filtered_hospitals">Hospitals by State / District / Taluka</option>
                      <option value="eligible_donors">Fit &amp; Compatible Donors Only</option>
                      <option value="all_staff_and_donors">All Hospitals + Fit Donors</option>
                    </>
                  ) : (
                    <>
                      <option value="admins">System Administrators (Direct Admin Message)</option>
                      <option value="eligible_donors">Fit &amp; Compatible Donors (Emergency Alert)</option>
                    </>
                  )}
                </select>
              </label>

              <label>
                Severity &amp; Category *
                <div className="form-two compact-pair">
                  <select value={severity} onChange={(e) => setSeverity(e.target.value)}>
                    <option value="info">Info</option>
                    <option value="success">Success / Approved</option>
                    <option value="warning">Warning / Low Stock</option>
                    <option value="critical">Critical Emergency</option>
                  </select>
                  <select value={category} onChange={(e) => setCategory(e.target.value)}>
                    <option value={isAdmin ? "admin_directive" : "hospital_alert"}>
                      {isAdmin ? "Admin Directive" : "Hospital Alert"}
                    </option>
                    <option value="stock_transfer">Stock Transfer</option>
                    <option value="emergency_broadcast">Emergency</option>
                    <option value="approval_update">Verification</option>
                    <option value="general">General</option>
                  </select>
                </div>
              </label>
            </div>

            {isAdmin && targetType === "specific_hospitals" && (
              <div className="recipient-picker-box">
                <div className="recipient-picker-head">
                  <span>Pick specific hospitals ({selectedHospitalIds.length} selected)</span>
                  <input
                    type="search"
                    className="compact-input"
                    value={hospSearch}
                    onChange={(e) => setHospSearch(e.target.value)}
                    placeholder="Filter hospital name, city, PIN..."
                  />
                </div>
                <div className="recipient-checklist">
                  {filteredHospitals.slice(0, 60).map((h) => (
                    <label key={h.id} className="recipient-check-item">
                      <input
                        type="checkbox"
                        checked={selectedHospitalIds.includes(h.id)}
                        onChange={() => toggleHospitalSelection(h.id)}
                      />
                      <span>
                        <strong>{h.name}</strong>
                        <small>{[h.taluka || h.city, h.district, h.state].filter(Boolean).join(", ")}{h.pincode ? ` (${h.pincode})` : ""}</small>
                      </span>
                    </label>
                  ))}
                  {filteredHospitals.length === 0 && <small>No approved hospitals matched search.</small>}
                </div>
              </div>
            )}

            {showLocationFilter && (
              <div className="stack-xs">
                <LocationFilterBar value={loc} onChange={setLoc} compact />
              </div>
            )}

            {(showBloodFilter || targetType === "filtered_hospitals") && (
              <div className="form-two">
                {showBloodFilter && (
                  <label>
                    Compatible Blood Group Target
                    <select value={bloodGroup} onChange={(e) => setBloodGroup(e.target.value)}>
                      <option value="">All blood groups (fit &amp; available donors)</option>
                      {groups.map((g) => <option key={g} value={g}>Compatible with {g}</option>)}
                    </select>
                  </label>
                )}
                {isAdmin && targetType === "filtered_hospitals" && (
                  <label className="inline-check" style={{ marginTop: 18 }}>
                    <input
                      type="checkbox"
                      checked={onlyVerified}
                      onChange={(e) => setOnlyVerified(e.target.checked)}
                    />
                    Admin-Verified Hospitals Only
                  </label>
                )}
              </div>
            )}

            {/* Live Preview Box */}
            <div className="recipient-preview-box">
              <div className="recipient-preview-top">
                <span>
                  <Users size={14} />{" "}
                  {previewLoading
                    ? "Calculating matching recipients..."
                    : `${preview?.matchedCount ?? 0} recipient(s) selected · ${preview?.emailEligibleCount ?? 0} with valid email`}
                </span>
                {preview?.excludedUnfitCount > 0 && (
                  <span className="inline-warn">
                    <ShieldAlert size={12} /> {preview.excludedUnfitCount} unfit donor(s) excluded
                  </span>
                )}
              </div>
              {preview?.sampleRecipients?.length > 0 && (
                <div className="sample-pills">
                  {preview.sampleRecipients.map((r) => (
                    <span key={r.id} className="badge-pill neutral">
                      {r.name}{r.bloodGroup ? ` (${r.bloodGroup})` : ""}
                    </span>
                  ))}
                  {preview.matchedCount > preview.sampleRecipients.length && (
                    <span className="badge-pill neutral">+{preview.matchedCount - preview.sampleRecipients.length} more</span>
                  )}
                </div>
              )}
            </div>

            <label>
              Subject / Title *
              <input
                type="text"
                required
                minLength={3}
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={isAdmin ? "e.g. Regional O- Stock Audit & Transfer Directive" : "e.g. Urgent A- Platelets Needed — Requesting Stock Transfer"}
              />
            </label>

            <label>
              Message Details *
              <textarea
                rows={3}
                required
                minLength={5}
                maxLength={2000}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write clear instructions, hospital details, or required blood units..."
              />
            </label>

            <label className="checkbox-card">
              <input
                type="checkbox"
                checked={sendEmail}
                onChange={(e) => setSendEmail(e.target.checked)}
              />
              <span>
                <strong>Also send via SMTP Email ({smtpStatus.configured ? "Active" : "Needs SMTP keys in .env"})</strong>
                <small>
                  {smtpStatus.configured
                    ? `Emails dispatch from ${smtpStatus.from} to all filtered recipients alongside instant dashboard alerts.`
                    : "Real-time Socket.IO dashboard alerts deliver immediately; configure SMTP_HOST, SMTP_USER & SMTP_PASS in server/.env for external emails."}
                </small>
              </span>
            </label>

            <button type="submit" className="btn-primary full-btn" disabled={sending}>
              {sending ? <Loader2 size={15} className="spin" /> : <Send size={15} />}
              {sending ? "Dispatching..." : `Send Live Notification (${preview?.matchedCount ?? 0} recipients)`}
            </button>
          </form>

          {/* Right: Interactive Two-Way Feed */}
          <div className="inbox-column">
            <div className="toolbar-row no-border">
              <div className="filter-pills">
                {[
                  { id: "all", label: `All (${notifications.length})` },
                  { id: "unread", label: `Unread (${unreadCount})` },
                  ...(isAdmin ? [{ id: "from_hospitals", label: "From Hospitals" }] : [{ id: "from_admin", label: "From Admin" }]),
                  { id: "critical", label: "Critical" }
                ].map((f) => (
                  <button
                    type="button"
                    key={f.id}
                    className={`pill-btn ${inboxFilter === f.id ? "active" : ""}`}
                    onClick={() => setInboxFilter(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              {unreadCount > 0 && (
                <button type="button" className="small-action ok" onClick={markAllRead}>
                  <CheckCheck size={13} /> Mark all read
                </button>
              )}
            </div>

            {visibleNotifs.length === 0 ? (
              <div className="empty-state">
                <span><Bell size={24} /></span>
                <strong>No notifications in this view</strong>
                <p>Messages exchanged between Admin and Hospitals, approval notices, and broadcasts appear here in real time.</p>
              </div>
            ) : (
              <div className="notif-thread-list">
                {visibleNotifs.map((n) => (
                  <article key={n._id} className={`notif-thread-card ${n.severity} ${!n.isRead ? "unread" : ""}`}>
                    <div className="notif-thread-top">
                      <div className="notif-thread-badges">
                        <span className={`urgency-tag ${n.severity === "critical" ? "critical" : n.severity === "warning" ? "urgent" : "normal"}`}>
                          {n.severity}
                        </span>
                        <span className="badge-pill neutral">{n.senderRole?.toUpperCase()}</span>
                        {!n.isRead && <span className="inline-warn">NEW</span>}
                      </div>
                      <small>{formatDateTime(n.updatedAt || n.createdAt)}</small>
                    </div>

                    <h4>{n.title}</h4>
                    <p className="notif-body">{n.message}</p>

                    <div className="notif-meta-row">
                      <span><Building2 size={12} /> From: <b>{n.senderName}</b></span>
                      <span><Users size={12} /> {n.recipientCount || 0} recipient(s)</span>
                      {n.excludedCount > 0 && <span>{n.excludedCount} unfit excluded</span>}
                      <span>
                        <Mail size={12} /> {n.emailStats?.sentCount > 0 ? `SMTP sent: ${n.emailStats.sentCount}` : n.emailStats?.requested ? "SMTP skipped (not configured)" : "In-app only"}
                      </span>
                      {!n.isRead && (
                        <button type="button" className="small-action" onClick={() => markRead(n._id)}>
                          Mark read
                        </button>
                      )}
                    </div>

                    {n.replies?.length > 0 && (
                      <div className="notif-replies">
                        {n.replies.map((rep) => (
                          <div key={rep._id} className={`notif-reply-item ${rep.senderRole}`}>
                            <div className="notif-reply-head">
                              <strong>{rep.senderName} <em>({rep.senderRole})</em></strong>
                              <small>{formatDateTime(rep.createdAt)}{rep.emailDispatched ? " · SMTP" : ""}</small>
                            </div>
                            <p>{rep.message}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    <form className="notif-reply-form" onSubmit={(e) => sendReply(e, n._id)}>
                      <input
                        type="text"
                        value={replyMap[n._id] || ""}
                        onChange={(e) => setReplyMap((m) => ({ ...m, [n._id]: e.target.value }))}
                        placeholder={isAdmin ? "Reply to hospital..." : "Reply to Admin..."}
                        maxLength={1000}
                      />
                      <label className="inline-check" title="Also send SMTP email on reply">
                        <input
                          type="checkbox"
                          checked={replyEmailMap[n._id] ?? true}
                          onChange={(e) => setReplyEmailMap((m) => ({ ...m, [n._id]: e.target.checked }))}
                        />
                        Mail
                      </label>
                      <button type="submit" className="small-action ok" disabled={replyBusyId === n._id}>
                        <MessageSquareReply size={13} /> {replyBusyId === n._id ? "..." : "Reply"}
                      </button>
                    </form>
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
