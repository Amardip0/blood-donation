import { useEffect, useState } from "react";
import {
  Activity,
  Bell,
  Building2,
  CheckCircle2,
  HeartPulse,
  LayoutDashboard,
  Loader2,
  LogOut,
  Map as MapIcon,
  Plus,
  ShieldCheck,
  Users,
  X,
  XCircle
} from "lucide-react";
import { api } from "../lib/api";
import { AdminOverviewDashboard } from "./RoleDashboards";
import { AdminAnalyticsView, AdminUsersView } from "./AdminViews";
import RequestsView from "./RequestsView";
import LiveMapView from "./LiveMapView";
import ModalDialog from "./ModalDialog";
import NotificationHub from "./NotificationHub";
import { extractMobile10, isValidMobile10, isValidPincode6 } from "../lib/blood";

const TABS = [
  { id: "Command Overview", icon: LayoutDashboard },
  { id: "Hospital Approvals", icon: Building2 },
  { id: "Notifications & Mail", icon: Bell },
  { id: "User Governance", icon: Users },
  { id: "Emergency Oversight", icon: HeartPulse },
  { id: "Network Analytics", icon: Activity },
  { id: "Live Map", icon: MapIcon }
];

export default function AdminShell({
  user,
  live,
  overview,
  stock,
  requests,
  notice,
  setNotice,
  onOpenRequest,
  onUpdateRequest,
  onOpenTracking,
  onRefreshData,
  notifications = [],
  unreadNotifCount = 0,
  onRefreshNotifications,
  onLogout
}) {
  const [tab, setTab] = useState("Command Overview");
  const [search, setSearch] = useState("");
  const [hospitals, setHospitals] = useState([]);
  const [hospFilter, setHospFilter] = useState("ALL");
  const [loadingHosp, setLoadingHosp] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState("");
  const [addForm, setAddForm] = useState({
    hospitalName: "",
    hospitalLicenseNo: "",
    email: "",
    password: "",
    phone: "",
    address: "",
    city: "",
    pincode: ""
  });

  async function loadHospitals() {
    setLoadingHosp(true);
    try {
      const res = await api("/admin/hospitals");
      setHospitals(res.hospitals || []);
    } catch (err) {
      setNotice(err.message);
    } finally {
      setLoadingHosp(false);
    }
  }

  useEffect(() => {
    loadHospitals();
  }, []);

  useEffect(() => {
    document.title = `${tab} · Admin Console | LifeFlow`;
  }, [tab]);

  async function handleApproval(id, status, reason = "") {
    if (status === "rejected" && !reason) {
      const target = hospitals.find((h) => (h._id || h.id) === id);
      setRejectReason("");
      setRejectTarget(target || { _id: id, name: "Hospital Partner" });
      return;
    }
    setBusyId(id);
    try {
      const res = await api(`/admin/hospitals/${id}/approval`, {
        method: "PATCH",
        body: JSON.stringify({ status, reason })
      });
      setHospitals((old) => old.map((h) => (h._id === id ? res.hospital : h)));
      setNotice(res.message);
      setRejectTarget(null);
      setRejectReason("");
      onRefreshData?.();
    } catch (err) {
      setNotice(err.message);
    } finally {
      setBusyId("");
    }
  }

  async function handleAddHospital(e) {
    e.preventDefault();
    setAddError("");
    if (!isValidMobile10(addForm.phone)) {
      setAddError("Hospital mobile must be strictly 10 digits (starting with 6–9).");
      return;
    }
    if (!isValidPincode6(addForm.pincode)) {
      setAddError("Pincode must be a valid 6-digit Indian postal code.");
      return;
    }
    setAdding(true);
    try {
      const res = await api("/admin/hospitals", {
        method: "POST",
        body: JSON.stringify({ ...addForm, phone: extractMobile10(addForm.phone) })
      });
      setHospitals((old) => [res.hospital, ...old]);
      setNotice(res.message);
      setAddOpen(false);
      setAddForm({
        hospitalName: "",
        hospitalLicenseNo: "",
        email: "",
        password: "",
        phone: "",
        address: "",
        city: "",
        pincode: ""
      });
      onRefreshData?.();
    } catch (err) {
      setAddError(err.message);
    } finally {
      setAdding(false);
    }
  }

  const pendingHospCount = hospitals.filter((h) => h.hospitalApprovalStatus === "pending").length;
  const q = search.trim().toLowerCase();
  const visibleHospitals = hospitals.filter((h) => {
    if (hospFilter !== "ALL" && h.hospitalApprovalStatus !== hospFilter) return false;
    if (q && !`${h.hospitalName || h.name} ${h.city} ${h.pincode} ${h.hospitalLicenseNo}`.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  return (
    <div className="app dark admin-shell">
      <header className="shell-topbar admin-topbar">
        <div className="shell-brand-group">
          <span className="admin-mark">
            <ShieldCheck size={21} />
          </span>
          <div>
            <div className="shell-title-row">
              <strong>LifeFlow Governance Console</strong>
              <span className="topbar-role-pill admin">SUPER ADMIN</span>
            </div>
            <small>{user.name} · {user.email} · Auto-logout 15m inactivity</small>
          </div>
        </div>

        <div className="shell-actions">
          <input
            type="search"
            className="compact-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search hospitals, users, cities, pincodes..."
            aria-label="Admin search"
          />
          <span className={`live-pill ${live ? "connected" : "offline"}`}>
            <i /> {live ? "LIVE" : "RECONNECTING"}
          </span>
          <button type="button" className="btn-primary sm" onClick={() => setAddOpen(true)}>
            <Plus size={14} /> Add Hospital
          </button>
          <button type="button" className="icon-btn" onClick={onLogout} title="Sign out Admin Console">
            <LogOut size={17} />
          </button>
        </div>
      </header>

      <nav className="shell-nav-strip admin-nav-strip" aria-label="Administrator sections">
        {TABS.map((t) => (
          <button
            type="button"
            key={t.id}
            className={`shell-tab-btn ${tab === t.id ? "active" : ""}`}
            onClick={() => setTab(t.id)}
          >
            <t.icon size={15} />
            <span>{t.id}</span>
            {t.id === "Hospital Approvals" && pendingHospCount > 0 && <b>{pendingHospCount}</b>}
            {t.id === "Notifications & Mail" && unreadNotifCount > 0 && <b>{unreadNotifCount}</b>}
          </button>
        ))}
      </nav>

      <main className="shell-main">
        {notice && (
          <div className="notice" role="status">
            <Bell size={16} />
            <span>{notice}</span>
            <button type="button" className="notice-close" onClick={() => setNotice("")} aria-label="Dismiss notice">
              <X size={15} />
            </button>
          </div>
        )}

        {tab === "Command Overview" && (
          <AdminOverviewDashboard
            user={user}
            overview={overview}
            requests={requests}
            notifications={notifications}
            unreadNotifCount={unreadNotifCount}
            onUpdateRequest={onUpdateRequest}
            onNavigate={(dest) => {
              if (dest === "User Management") setTab("User Governance");
              else if (dest === "Analytics") setTab("Network Analytics");
              else if (dest === "Blood Requests") setTab("Emergency Oversight");
              else if (dest === "Live Map") setTab("Live Map");
              else if (dest === "Notifications & Mail") setTab("Notifications & Mail");
              else setTab("Hospital Approvals");
            }}
            onNotice={setNotice}
          />
        )}

        {tab === "Notifications & Mail" && (
          <NotificationHub
            user={user}
            notifications={notifications}
            unreadCount={unreadNotifCount}
            onRefreshNotifications={onRefreshNotifications}
            onNotice={setNotice}
          />
        )}

        {tab === "Hospital Approvals" && (
          <section className="panel pixel-dots">
            <div className="panel-head wrap">
              <div>
                <h3>Hospital partner approvals &amp; onboarding</h3>
                <p>Review newly registered blood banks, verify license numbers, or add pre-approved hospitals directly</p>
              </div>
              <div className="head-controls">
                <button type="button" className="btn-primary sm" onClick={() => setAddOpen(true)}>
                  <Plus size={14} /> Add Pre-Approved Hospital
                </button>
              </div>
            </div>

            <div className="toolbar-row">
              <div className="filter-pills">
                {[
                  { id: "ALL", label: `All (${hospitals.length})` },
                  { id: "pending", label: `Pending Approval (${pendingHospCount})` },
                  { id: "approved", label: "Approved" },
                  { id: "rejected", label: "Rejected" }
                ].map((f) => (
                  <button
                    type="button"
                    key={f.id}
                    className={`pill-btn ${hospFilter === f.id ? "active" : ""}`}
                    onClick={() => setHospFilter(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {loadingHosp ? (
              <div className="empty-state">Loading hospitals…</div>
            ) : visibleHospitals.length === 0 ? (
              <div className="empty-state">
                <span><Building2 size={24} /></span>
                <strong>No hospital applications in this filter</strong>
                <p>Pending hospital registrations from the Hospital Partner Portal appear here for approval.</p>
              </div>
            ) : (
              <div className="request-cards">
                {visibleHospitals.map((h) => (
                  <div className="request-row wrap-row" key={h._id || h.id}>
                    <span className="avatar">{(h.hospitalName || h.name)?.[0]?.toUpperCase() || "H"}</span>
                    <div className="request-info">
                      <strong>
                        {h.hospitalName || h.name}{" "}
                        {h.hospitalLicenseNo && <span className="code-chip">Lic: {h.hospitalLicenseNo}</span>}
                      </strong>
                      <p>
                        {h.email} · {h.phone} · {h.address} ({h.city} {h.pincode ? `· PIN ${h.pincode}` : ""})
                      </p>
                    </div>
                    <span
                      className={`status ${
                        h.hospitalApprovalStatus === "approved"
                          ? "fulfilled"
                          : h.hospitalApprovalStatus === "rejected"
                            ? "rejected"
                            : "quarantine_pending"
                      }`}
                    >
                      {h.hospitalApprovalStatus || "approved"}
                    </span>
                    <div className="row-actions">
                      {h.hospitalApprovalStatus !== "approved" && (
                        <button
                          type="button"
                          className="small-action ok"
                          disabled={busyId === (h._id || h.id)}
                          onClick={() => handleApproval(h._id || h.id, "approved")}
                        >
                          <CheckCircle2 size={12} /> Approve
                        </button>
                      )}
                      {h.hospitalApprovalStatus !== "rejected" && (
                        <button
                          type="button"
                          className="small-action danger"
                          disabled={busyId === (h._id || h.id)}
                          onClick={() => handleApproval(h._id || h.id, "rejected")}
                        >
                          <XCircle size={12} /> Reject
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === "User Governance" && (
          <AdminUsersView currentUserId={user.id} search={search} onNotice={setNotice} />
        )}

        {tab === "Emergency Oversight" && (
          <RequestsView
            user={user}
            requests={requests}
            search={search}
            onOpenRequest={onOpenRequest}
            onUpdateRequest={onUpdateRequest}
            onOpenTracking={onOpenTracking}
            onNotice={setNotice}
          />
        )}

        {tab === "Network Analytics" && <AdminAnalyticsView overview={overview} stock={stock} />}

        {tab === "Live Map" && (
          <LiveMapView
            user={user}
            live={live}
            search={search}
            onOpenRequest={onOpenRequest}
            onNavigate={() => setTab("Hospital Approvals")}
          />
        )}
      </main>

      <ModalDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add pre-approved hospital"
        eyebrow="ADMIN DIRECT ONBOARDING"
      >
        <form className="modal-form" onSubmit={handleAddHospital}>
          {addError && <div className="form-alert error" role="alert">{addError}</div>}
          <div className="form-two">
            <label>
              Hospital / Blood Bank name *
              <input
                type="text"
                required
                minLength={3}
                value={addForm.hospitalName}
                onChange={(e) => setAddForm({ ...addForm, hospitalName: e.target.value })}
              />
            </label>
            <label>
              License No. *
              <input
                type="text"
                required
                minLength={3}
                value={addForm.hospitalLicenseNo}
                onChange={(e) => setAddForm({ ...addForm, hospitalLicenseNo: e.target.value })}
              />
            </label>
          </div>
          <div className="form-two">
            <label>
              Official email *
              <input
                type="email"
                required
                value={addForm.email}
                onChange={(e) => setAddForm({ ...addForm, email: e.target.value })}
              />
            </label>
            <label>
              Mobile (10 digits) *
              <input
                type="tel"
                inputMode="numeric"
                required
                maxLength={10}
                pattern="[6-9]\d{9}"
                value={addForm.phone}
                onChange={(e) => setAddForm({ ...addForm, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })}
                placeholder="9876543210"
              />
            </label>
          </div>
          <label>
            Street address *
            <input
              type="text"
              required
              minLength={4}
              value={addForm.address}
              onChange={(e) => setAddForm({ ...addForm, address: e.target.value })}
            />
          </label>
          <div className="form-two">
            <label>
              City *
              <input
                type="text"
                required
                value={addForm.city}
                onChange={(e) => setAddForm({ ...addForm, city: e.target.value })}
              />
            </label>
            <label>
              Pincode (6 digits) *
              <input
                type="text"
                inputMode="numeric"
                required
                maxLength={6}
                pattern="[1-9]\d{5}"
                value={addForm.pincode}
                onChange={(e) => setAddForm({ ...addForm, pincode: e.target.value.replace(/\D/g, "").slice(0, 6) })}
                placeholder="400001"
              />
            </label>
          </div>
          <label>
            Initial password (min 10 chars) *
            <input
              type="password"
              required
              minLength={10}
              value={addForm.password}
              onChange={(e) => setAddForm({ ...addForm, password: e.target.value })}
            />
          </label>
          <button type="submit" className="btn-primary full-btn" disabled={adding}>
            {adding ? <Loader2 size={15} className="spin" /> : <CheckCircle2 size={15} />}
            {adding ? "Creating hospital..." : "Create & Approve Hospital"}
          </button>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Reject Hospital Application"
        eyebrow="ADMIN VERIFICATION DECISION"
      >
        {rejectTarget && (
          <form
            className="modal-form"
            onSubmit={(e) => {
              e.preventDefault();
              handleApproval(
                rejectTarget._id || rejectTarget.id,
                "rejected",
                rejectReason.trim() || "Verification criteria not met"
              );
            }}
          >
            <div className="confirm-box">
              Rejecting: <strong>{rejectTarget.hospitalName || rejectTarget.name}</strong>
            </div>
            <label>
              Rejection reason (sent to hospital &amp; logged) *
              <input
                type="text"
                required
                minLength={4}
                maxLength={300}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Clinical license number could not be verified"
              />
            </label>
            <div className="confirm-actions">
              <button type="button" className="btn-secondary" onClick={() => setRejectTarget(null)}>
                Cancel
              </button>
              <button type="submit" className="btn-danger" disabled={busyId === (rejectTarget._id || rejectTarget.id)}>
                <XCircle size={15} /> Confirm Rejection
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}
