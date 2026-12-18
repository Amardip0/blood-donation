import { useEffect, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Building2,
  CalendarPlus,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Droplet,
  FlaskConical,
  HeartPulse,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Users
} from "lucide-react";
import { api } from "../lib/api";
import { canDonateTo, formatDate, formatDateTime, formatRequestStatus, groups, toneForGroup } from "../lib/blood";
import { PixelBloodDrop } from "./PixelIcons";

/* ==========================================================================
   1. ADMINISTRATOR COMMAND CONSOLE OVERVIEW
   ========================================================================== */
export function AdminOverviewDashboard({ user, overview, requests, notifications = [], unreadNotifCount = 0, onUpdateRequest, onNavigate, onNotice }) {
  const [users, setUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [busyId, setBusyId] = useState("");

  useEffect(() => {
    setLoadingUsers(true);
    api("/admin/users")
      .then((res) => setUsers(res.users || []))
      .catch(() => {})
      .finally(() => setLoadingUsers(false));
  }, []);

  async function quickVerify(id, verified) {
    setBusyId(id);
    try {
      const res = await api(`/admin/users/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ verified })
      });
      setUsers((old) => old.map((u) => (u._id === id ? res.user : u)));
      onNotice(verified ? "Account verified." : "Verification removed.");
    } catch (err) {
      onNotice(err.message);
    } finally {
      setBusyId("");
    }
  }

  async function quickBroadcast(id) {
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

  const unverifiedQueue = users.filter((u) => !u.verified && !u.suspended && u.role !== "admin").slice(0, 6);
  const openRequests = requests.filter((r) => !["fulfilled", "cancelled"].includes(r.status)).slice(0, 6);
  const hospitalCount = users.filter((u) => u.role === "hospital").length || overview?.totalHospitals || 0;
  const donorCount = users.filter((u) => u.role === "donor").length || overview?.totalDonors || 0;

  return (
    <div className="stack-gap">
      <section className="role-hero role-hero-admin pixel-dots">
        <div className="role-hero-copy">
          <span className="role-tag admin">
            <ShieldCheck size={13} /> ADMINISTRATOR COMMAND CONSOLE
          </span>
          <h2>Governance, Verification &amp; Network Oversight</h2>
          <p>
            Signed in as <strong>{user.name}</strong> ({user.email}). Session auto-locks after 15 minutes of inactivity.
          </p>
          <div className="hero-actions">
            <button type="button" className="btn-primary" onClick={() => onNavigate("Notifications & Mail")}>
              Notifications &amp; Mail ({unreadNotifCount} unread) <ArrowUpRight size={15} />
            </button>
            <button type="button" className="btn-outline-white" onClick={() => onNavigate("User Management")}>
              Manage All Users
            </button>
            <button type="button" className="btn-outline-white" onClick={() => onNavigate("Analytics")}>
              Open Analytics
            </button>
            <button type="button" className="btn-outline-white" onClick={() => onNavigate("Live Map")}>
              Inspect Live Map
            </button>
          </div>
        </div>
        <div className="role-hero-stats">
          <div>
            <span>Pending Review</span>
            <strong>{users.filter((u) => !u.verified && u.role !== "admin").length}</strong>
          </div>
          <div>
            <span>Partner Banks</span>
            <strong>{hospitalCount}</strong>
          </div>
          <div>
            <span>Total Donors</span>
            <strong>{donorCount.toLocaleString()}</strong>
          </div>
          <div>
            <span>Network Units</span>
            <strong>{(overview?.totalUnits || 0).toLocaleString()}</strong>
          </div>
        </div>
      </section>

      <div className="lower-grid">
        <section className="panel pixel-dots">
          <div className="panel-head">
            <div>
              <h3>Verification queue (Admin action)</h3>
              <p>Verify newly registered donors and partner hospitals</p>
            </div>
            <button type="button" className="text-link" onClick={() => onNavigate("User Management")}>
              Full directory <ArrowUpRight size={14} />
            </button>
          </div>

          {loadingUsers ? (
            <div className="empty-state">Loading pending accounts…</div>
          ) : unverifiedQueue.length === 0 ? (
            <div className="empty-state">
              <span><CheckCircle2 size={22} /></span>
              <strong>All accounts verified</strong>
              <p>No pending donor or hospital accounts require review right now.</p>
            </div>
          ) : (
            unverifiedQueue.map((u) => (
              <div className="request-row wrap-row" key={u._id}>
                <span className="avatar">{u.name?.[0]?.toUpperCase() || "U"}</span>
                <div className="request-info">
                  <strong>{u.hospitalName || u.name} ({u.role})</strong>
                  <p>{u.email} · {u.city || "India"} {u.pincode ? `(${u.pincode})` : ""}</p>
                </div>
                <button
                  type="button"
                  className="small-action ok"
                  disabled={busyId === u._id}
                  onClick={() => quickVerify(u._id, true)}
                >
                  <ShieldCheck size={12} /> Verify
                </button>
              </div>
            ))
          )}
        </section>

        <section className="panel pixel-dots">
          <div className="panel-head">
            <div>
              <h3>Active emergency escalations</h3>
              <p>Broadcast critical shortages across compatible donors</p>
            </div>
            <button type="button" className="text-link" onClick={() => onNavigate("Blood Requests")}>
              Manage queue <ArrowUpRight size={14} />
            </button>
          </div>

          {openRequests.length === 0 ? (
            <div className="empty-state">
              <span><HeartPulse size={22} /></span>
              <strong>No active escalations</strong>
              <p>Open patient requests appear here for network-wide oversight.</p>
            </div>
          ) : (
            openRequests.map((r) => (
              <div className="request-row wrap-row" key={r._id}>
                <span className={`blood-badge ${toneForGroup(r.bloodGroup)}`}>{r.bloodGroup}</span>
                <div className="request-info">
                  <strong>{r.hospitalName} · <span className={`urgency-tag ${r.urgency}`}>{r.urgency}</span></strong>
                  <p>{r.patientName} · {r.unitsPledged || 0}/{r.unitsRequired || r.units} units</p>
                </div>
                <button
                  type="button"
                  className="small-action"
                  disabled={busyId === r._id}
                  onClick={() => quickBroadcast(r._id)}
                >
                  <Radio size={12} /> Broadcast
                </button>
              </div>
            ))
          )}
        </section>
      </div>

      <section className="panel pixel-dots">
        <div className="panel-head wrap">
          <div>
            <h3>Hospital ↔ Admin Real-Time Notification Feed</h3>
            <p>Incoming partner hospital escalations, approval events, and sent SMTP broadcasts</p>
          </div>
          <button type="button" className="text-link" onClick={() => onNavigate("Notifications & Mail")}>
            Compose / Reply ({unreadNotifCount} unread) <ArrowUpRight size={14} />
          </button>
        </div>
        {notifications.length === 0 ? (
          <div className="empty-state">
            <strong>No notifications exchanged yet</strong>
            <p>Use Notifications &amp; Mail to message filtered hospitals, approved partners, or fit donors.</p>
          </div>
        ) : (
          <div className="request-cards">
            {notifications.slice(0, 4).map((n) => (
              <div className="request-row wrap-row" key={n._id}>
                <span className={`urgency-tag ${n.severity === "critical" ? "critical" : n.severity === "warning" ? "urgent" : "normal"}`}>
                  {n.severity}
                </span>
                <div className="request-info">
                  <strong>{n.title} {!n.isRead && <em className="inline-warn">NEW</em>}</strong>
                  <p>
                    From {n.senderName} ({n.senderRole}) · {n.recipientCount || 0} recipient(s) · {n.replies?.length || 0} repl{n.replies?.length === 1 ? "y" : "ies"}
                  </p>
                </div>
                <button type="button" className="small-action" onClick={() => onNavigate("Notifications & Mail")}>
                  Open Thread
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/* ==========================================================================
   2. HOSPITAL / BLOOD BANK OPERATIONS OVERVIEW
   ========================================================================== */
export function HospitalOverviewDashboard({ user, requests, notifications = [], unreadNotifCount = 0, onNavigate, onOpenRequest, onNotice }) {
  const [myStock, setMyStock] = useState(groups.map((g) => ({ group: g, units: 0 })));
  const [appointments, setAppointments] = useState([]);
  const [savingGroup, setSavingGroup] = useState("");

  useEffect(() => {
    api("/inventory/mine").then((r) => r.stock && setMyStock(r.stock)).catch(() => {});
    api("/appointments").then((r) => setAppointments(r.appointments || [])).catch(() => {});
  }, [user?.id]);

  async function adjustUnit(group, nextUnits) {
    const clean = Math.max(0, nextUnits);
    setMyStock((old) => old.map((x) => (x.group === group ? { ...x, units: clean } : x)));
    setSavingGroup(group);
    try {
      await api(`/inventory/${encodeURIComponent(group)}`, {
        method: "PUT",
        body: JSON.stringify({ units: clean })
      });
    } catch (err) {
      onNotice(err.message);
    } finally {
      setSavingGroup("");
    }
  }

  const totalHospitalUnits = myStock.reduce((s, x) => s + x.units, 0);
  const lowGroups = myStock.filter((s) => s.units < 10);
  const scheduledCount = appointments.filter((a) => a.status === "scheduled").length;
  const checkedInCount = appointments.filter((a) => a.status === "checked_in").length;
  const quarantineCount = appointments.filter((a) => a.status === "quarantine_pending").length;
  const activeRequests = requests.filter((r) => !["fulfilled", "cancelled"].includes(r.status)).slice(0, 5);

  return (
    <div className="stack-gap">
      <section className="role-hero role-hero-hospital pixel-dots">
        <div className="role-hero-copy">
          <span className="role-tag hospital">
            <Building2 size={13} /> HOSPITAL BLOOD BANK OPERATIONS
          </span>
          <h2>{user.hospitalName || user.name}</h2>
          <p>
            {user.address || user.city || "Partner Facility"} {user.pincode ? `· PIN ${user.pincode}` : ""} ·{" "}
            {user.verified ? "Verified Blood Bank" : "Pending Admin Verification"}
          </p>
          <div className="hero-actions">
            <button type="button" className="btn-primary" onClick={() => onNavigate("Appointments")}>
              Screen Donors &amp; TTI Lab ({scheduledCount + quarantineCount})
            </button>
            <button type="button" className="btn-outline-white" onClick={() => onNavigate("Admin & Alerts")}>
              Admin &amp; Alerts ({unreadNotifCount} unread)
            </button>
            <button type="button" className="btn-outline-white" onClick={() => onNavigate("Emergency Broadcast")}>
              Emergency Broadcast
            </button>
            <button type="button" className="btn-outline-white" onClick={onOpenRequest}>
              + Request Blood
            </button>
          </div>
        </div>
        <div className="role-hero-stats">
          <div>
            <span>Bank Stock</span>
            <strong>{totalHospitalUnits}</strong>
          </div>
          <div>
            <span>Low Groups</span>
            <strong>{lowGroups.length}</strong>
          </div>
          <div>
            <span>Check-Ins</span>
            <strong>{scheduledCount + checkedInCount}</strong>
          </div>
          <div>
            <span>Quarantine TTI</span>
            <strong>{quarantineCount}</strong>
          </div>
        </div>
      </section>

      <section className="panel pixel-dots">
        <div className="panel-head wrap">
          <div>
            <h3>Your live blood bank stock</h3>
            <p>Quick +/- adjustments sync immediately with MongoDB and the Live Map</p>
          </div>
          <button type="button" className="text-link" onClick={() => onNavigate("Blood Inventory")}>
            Full stock sliders <ArrowUpRight size={14} />
          </button>
        </div>
        <div className="hospital-quick-stock">
          {myStock.map((s) => (
            <div key={s.group} className={`quick-stock-tile ${s.units < 10 ? "low" : ""}`}>
              <div className="quick-stock-top">
                <span className={`blood-badge ${toneForGroup(s.group)}`}>{s.group}</span>
                <small className={s.units < 10 ? "low-stock" : "stock-ok"}>
                  {savingGroup === s.group ? "Saving..." : s.units < 10 ? "Low" : "OK"}
                </small>
              </div>
              <strong>{s.units} <small>units</small></strong>
              <div className="quick-stock-btns">
                <button type="button" onClick={() => adjustUnit(s.group, s.units - 1)} aria-label={`Decrease ${s.group}`}>−</button>
                <button type="button" onClick={() => adjustUnit(s.group, s.units + 1)} aria-label={`Increase ${s.group}`}>+</button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="lower-grid">
        <section className="panel pixel-dots">
          <div className="panel-head">
            <div>
              <h3>Screening &amp; TTI lab pipeline</h3>
              <p>Units enter stock only after TTI lab clearance (HIV / Hep-B / Hep-C / Malaria)</p>
            </div>
            <button type="button" className="text-link" onClick={() => onNavigate("Appointments")}>
              Open Console <ArrowUpRight size={14} />
            </button>
          </div>
          {appointments.length === 0 ? (
            <div className="empty-state">
              <span><FlaskConical size={22} /></span>
              <strong>No pending donor appointments</strong>
              <p>Donor bookings at your blood bank will appear here for Hb/BP check-in and TTI testing.</p>
            </div>
          ) : (
            appointments.slice(0, 5).map((a) => (
              <div className="request-row" key={a._id}>
                <span className={`blood-badge ${toneForGroup(a.bloodGroup)}`}>{a.bloodGroup}</span>
                <div className="request-info">
                  <strong>{a.donor?.name || "Donor"}</strong>
                  <p>{formatDateTime(a.scheduledFor)}</p>
                </div>
                <span className={`status ${a.status}`}>{a.status.replaceAll("_", " ")}</span>
              </div>
            ))
          )}
        </section>

        <section className="panel pixel-dots">
          <div className="panel-head">
            <div>
              <h3>Incoming patient requests</h3>
              <p>Update status or broadcast urgent shortages</p>
            </div>
            <button type="button" className="text-link" onClick={() => onNavigate("Blood Requests")}>
              All requests <ArrowUpRight size={14} />
            </button>
          </div>
          {activeRequests.length === 0 ? (
            <div className="empty-state">
              <span><HeartPulse size={22} /></span>
              <strong>Queue clear</strong>
              <p>Active blood requests will appear here.</p>
            </div>
          ) : (
            activeRequests.map((r) => (
              <div className="request-row" key={r._id}>
                <span className={`blood-badge ${toneForGroup(r.bloodGroup)}`}>{r.bloodGroup}</span>
                <div className="request-info">
                  <strong>{r.patientName} · <span className={`urgency-tag ${r.urgency}`}>{r.urgency}</span></strong>
                  <p>{r.hospitalName} · {r.unitsPledged || 0}/{r.unitsRequired || r.units} units</p>
                </div>
                <span className={`status ${r.status}`}>{formatRequestStatus(r)}</span>
              </div>
            ))
          )}
        </section>
      </div>

      <section className="panel pixel-dots">
        <div className="panel-head wrap">
          <div>
            <h3>Admin Directives &amp; Network Alerts</h3>
            <p>Two-way notifications between System Admin and your Blood Bank</p>
          </div>
          <button type="button" className="text-link" onClick={() => onNavigate("Admin & Alerts")}>
            Message Admin / Reply ({unreadNotifCount} unread) <ArrowUpRight size={14} />
          </button>
        </div>
        {notifications.length === 0 ? (
          <div className="empty-state">
            <strong>No Admin alerts yet</strong>
            <p>Admin announcements, stock transfer directives, and verification updates appear here.</p>
          </div>
        ) : (
          <div className="request-cards">
            {notifications.slice(0, 4).map((n) => (
              <div className="request-row wrap-row" key={n._id}>
                <span className={`urgency-tag ${n.severity === "critical" ? "critical" : n.severity === "warning" ? "urgent" : "normal"}`}>
                  {n.severity}
                </span>
                <div className="request-info">
                  <strong>{n.title} {!n.isRead && <em className="inline-warn">NEW</em>}</strong>
                  <p>{n.senderName} ({n.senderRole}) · {formatDateTime(n.updatedAt || n.createdAt)}</p>
                </div>
                <button type="button" className="small-action" onClick={() => onNavigate("Admin & Alerts")}>
                  Reply / View
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/* ==========================================================================
   3. DONOR PERSONAL MISSION HUB OVERVIEW
   ========================================================================== */
export function DonorOverviewDashboard({ user, requests, notifications = [], onRefreshNotifications, onUserUpdated, onUpdateRequest, onNavigate, onNotice }) {
  const [elig, setElig] = useState(null);
  const [appointments, setAppointments] = useState([]);
  const [toggling, setToggling] = useState(false);
  const [pledgingId, setPledgingId] = useState("");

  useEffect(() => {
    api("/donors/eligibility").then(setElig).catch(() => {});
    api("/appointments").then((r) => setAppointments(r.appointments || [])).catch(() => {});
  }, [user?.id, user?.available, user?.bloodGroup, user?.weightKg, user?.age, user?.lastDonationAt, user?.gender, user?.medicalHistory?.recentSurgeryOrTattoo]);

  const effectiveElig = elig || user?.eligibility;
  const isDonorFit = effectiveElig ? Boolean(effectiveElig.eligible) : true;
  const ineligibleReasons = effectiveElig?.ineligibleReasons || [];

  async function toggleAvailability() {
    setToggling(true);
    try {
      const res = await api("/auth/profile", {
        method: "PATCH",
        body: JSON.stringify({ available: !user.available })
      });
      onUserUpdated(res.user);
      onNotice(res.user.available ? "You are now Available for donor matching!" : "Availability switched to Standby.");
    } catch (err) {
      onNotice(err.message);
    } finally {
      setToggling(false);
    }
  }

  async function quickPledge(requestId) {
    setPledgingId(requestId);
    try {
      const res = await api(`/requests/${requestId}/respond`, {
        method: "POST",
        body: JSON.stringify({ units: 1 })
      });
      onUpdateRequest(res.request);
      onNotice(res.message);
    } catch (err) {
      onNotice(err.message);
    } finally {
      setPledgingId("");
    }
  }

  const compatibleRequests = requests.filter(
    (r) =>
      !["fulfilled", "cancelled"].includes(r.status) &&
      (r.unitsPledged || 0) < (r.unitsRequired || r.units || 1) &&
      user.bloodGroup &&
      canDonateTo(user.bloodGroup, r.bloodGroup)
  );

  const upcomingAppt = appointments.find((a) => ["scheduled", "checked_in"].includes(a.status));

  return (
    <div className="stack-gap">
      <section className="role-hero role-hero-donor pixel-dots">
        <div className="role-hero-copy">
          <span className="role-tag donor">
            <PixelBloodDrop size={12} /> DONOR MISSION HUB · {user.bloodGroup || "SET GROUP"}
          </span>
          <h2>Ready to save a life, {user.name.split(" ")[0]}?</h2>
          <p>
            {user.city || user.address || "Update your city"} {user.pincode ? `· PIN ${user.pincode}` : ""} ·{" "}
            {elig?.eligible
              ? "Eligible to donate today"
              : elig?.daysRemaining > 0
                ? `${elig.daysRemaining} day(s) left in ${elig.cooldownDays}-day recovery`
                : "Complete your health profile to enable matching"}
          </p>
          <div className="hero-actions">
            <button type="button" className="btn-primary" disabled={toggling || !isDonorFit} onClick={toggleAvailability}>
              {!isDonorFit
                ? "Unavailable (Not Fit)"
                : user.available
                  ? "Status: Available (Switch Off)"
                  : "Go Available Now"}
            </button>
            <button type="button" className="btn-outline-white" onClick={() => onNavigate("My Donations")}>
              <CalendarPlus size={15} /> Book Slot
            </button>
            <button type="button" className="btn-outline-white" onClick={() => onNavigate("Medical History")}>
              <ClipboardList size={15} /> Medical History
            </button>
          </div>
        </div>
        <div className="role-hero-stats">
          <div>
            <span>Blood Group</span>
            <strong>{user.bloodGroup || "—"}</strong>
          </div>
          <div>
            <span>Cooldown</span>
            <strong>{elig ? (elig.daysRemaining === 0 ? "Clear" : `${elig.daysRemaining}d`) : "—"}</strong>
          </div>
          <div>
            <span>Compatible Needs</span>
            <strong>{compatibleRequests.length}</strong>
          </div>
          <div>
            <span>Next Eligible</span>
            <strong className="sm-stat">{elig?.nextEligibleAt ? formatDate(elig.nextEligibleAt) : "Now"}</strong>
          </div>
        </div>
      </section>

      <div className="lower-grid">
        <section className="panel pixel-dots">
          <div className="panel-head">
            <div>
              <h3>Compatible requests matching {user.bloodGroup || "your group"}</h3>
              <p>Pledge 1 unit directly — your phone unlocks only for requests you pledge to</p>
            </div>
            <button type="button" className="text-link" onClick={() => onNavigate("Blood Requests")}>
              All requests <ArrowUpRight size={14} />
            </button>
          </div>
          {!user.bloodGroup ? (
            <div className="empty-state">
              <span><ShieldAlert size={22} /></span>
              <strong>Blood group not set</strong>
              <p>Add your blood group in Medical History so we can match compatible patients.</p>
              <button type="button" className="btn-primary sm" onClick={() => onNavigate("Medical History")}>
                Update Medical History
              </button>
            </div>
          ) : compatibleRequests.length === 0 ? (
            <div className="empty-state">
              <span><CheckCircle2 size={22} /></span>
              <strong>No urgent compatible shortages right now</strong>
              <p>You can still schedule a routine blood bank donation slot.</p>
              <button type="button" className="btn-secondary sm" onClick={() => onNavigate("My Donations")}>
                Book a Donation Slot
              </button>
            </div>
          ) : (
            compatibleRequests.slice(0, 5).map((r) => (
              <div className="request-row wrap-row" key={r._id}>
                <span className={`blood-badge ${toneForGroup(r.bloodGroup)}`}>{r.bloodGroup}</span>
                <div className="request-info">
                  <strong>{r.hospitalName} · <span className={`urgency-tag ${r.urgency}`}>{r.urgency}</span></strong>
                  <p>{r.address} · {r.unitsPledged || 0}/{r.unitsRequired || r.units} units matched</p>
                </div>
                {r.viewerHasResponded ? (
                  <span className="status matched">Pledged</span>
                ) : !isDonorFit ? (
                  <span className="inline-warn" title={ineligibleReasons[0] || "Medically ineligible"}>
                    Not Fit — Blocked
                  </span>
                ) : (
                  <button
                    type="button"
                    className="btn-primary sm"
                    disabled={pledgingId === r._id}
                    onClick={() => quickPledge(r._id)}
                  >
                    Pledge 1 Unit
                  </button>
                )}
              </div>
            ))
          )}
        </section>

        <section className="panel pixel-dots">
          <div className="panel-head">
            <div>
              <h3>Your donation readiness</h3>
              <p>Upcoming hospital visit and eligibility snapshot</p>
            </div>
            <button type="button" className="text-link" onClick={() => onNavigate("Eligibility")}>
              Full check <ArrowUpRight size={14} />
            </button>
          </div>
          {upcomingAppt ? (
            <div className="elig-banner ready">
              <Clock3 size={22} />
              <div>
                <strong>Upcoming: {upcomingAppt.hospital?.hospitalName || upcomingAppt.hospital?.name}</strong>
                <p>{formatDateTime(upcomingAppt.scheduledFor)} · Status: {upcomingAppt.status.replaceAll("_", " ")}</p>
              </div>
              <button type="button" className="btn-secondary sm" onClick={() => onNavigate("My Donations")}>
                View
              </button>
            </div>
          ) : (
            <div className="empty-state">
              <span><CalendarPlus size={22} /></span>
              <strong>No upcoming appointment</strong>
              <p>Pick any verified blood bank on the Live Map or in My Donations to book a slot.</p>
              <button type="button" className="btn-secondary sm" onClick={() => onNavigate("Live Map")}>
                Pick Hospital on Map
              </button>
            </div>
          )}
        </section>
      </div>

      <section className="panel pixel-dots">
        <div className="panel-head wrap">
          <div>
            <h3>Real-Time Blood Network &amp; Emergency Alerts</h3>
            <p>Verified critical requests and network notices matching eligible donors</p>
          </div>
          {notifications.some((n) => !n.isRead) && (
            <button
              type="button"
              className="small-action ok"
              onClick={async () => {
                await api("/notifications/read-all", { method: "PATCH" }).catch(() => {});
                onRefreshNotifications?.();
              }}
            >
              Mark all read
            </button>
          )}
        </div>
        {notifications.length === 0 ? (
          <div className="empty-state">
            <strong>No active alerts for your profile</strong>
            <p>Urgent hospital broadcasts matching your blood group &amp; eligibility appear here in real time.</p>
          </div>
        ) : (
          <div className="request-cards">
            {notifications.slice(0, 5).map((n) => (
              <div className="request-row wrap-row" key={n._id}>
                <span className={`urgency-tag ${n.severity === "critical" ? "critical" : "normal"}`}>{n.severity}</span>
                <div className="request-info">
                  <strong>{n.title} {!n.isRead && <em className="inline-warn">NEW</em>}</strong>
                  <p>{n.message}</p>
                </div>
                <small>{formatDateTime(n.createdAt)}</small>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
