import { useState } from "react";
import { Activity, ArrowUpRight, CheckCircle2, Droplet, HeartPulse, MapPin, Search, Users } from "lucide-react";
import { motion } from "framer-motion";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { compatibleDonors, compatibleRecipients, formatRequestStatus, groups, toneForGroup } from "../lib/blood";
import { PixelBloodDrop, PixelHeart } from "./PixelIcons";
import { AdminOverviewDashboard, DonorOverviewDashboard, HospitalOverviewDashboard } from "./RoleDashboards";

function Metric({ icon: Icon, label, value, delta, foot, tone }) {
  return (
    <motion.div className="metric-card pixel-dots" whileHover={{ y: -3, transition: { duration: 0.18 } }}>
      <div className={`metric-icon ${tone}`}>
        <Icon size={19} />
      </div>
      <span className="metric-label">{label}</span>
      <strong className="metric-value">{value}</strong>
      <div className="metric-bottom">
        <span className="metric-delta">{delta}</span>
        <span>{foot}</span>
      </div>
      <div className={`metric-glow ${tone}`} />
    </motion.div>
  );
}

export default function OverviewView({
  user,
  activeRole,
  overview,
  stock,
  requests,
  recipientGroup,
  setRecipientGroup,
  onOpenRequest,
  onOpenRegisterDonor,
  onOpenTracking,
  onUserUpdated,
  onUpdateRequest,
  onNotice,
  onNavigate
}) {
  const [quickCode, setQuickCode] = useState("");

  if (user?.role === "admin") {
    return (
      <AdminOverviewDashboard
        user={user}
        overview={overview}
        requests={requests}
        onUpdateRequest={onUpdateRequest}
        onNavigate={onNavigate}
        onNotice={onNotice}
      />
    );
  }

  if (user?.role === "hospital" || (!user && activeRole === "hospital")) {
    if (user?.role === "hospital") {
      return (
        <HospitalOverviewDashboard
          user={user}
          requests={requests}
          onNavigate={onNavigate}
          onOpenRequest={onOpenRequest}
          onNotice={onNotice}
        />
      );
    }
  }

  if (user?.role === "donor") {
    return (
      <DonorOverviewDashboard
        user={user}
        requests={requests}
        onUserUpdated={onUserUpdated}
        onUpdateRequest={onUpdateRequest}
        onNavigate={onNavigate}
        onNotice={onNotice}
      />
    );
  }

  const totalUnits = stock.reduce((n, x) => n + x.units, 0);
  const activeCount = overview?.activeRequests ?? requests.filter((r) => !["fulfilled", "cancelled"].includes(r.status)).length;
  const criticalCount = overview?.criticalRequests ?? requests.filter((r) => r.urgency === "critical" && !["fulfilled", "cancelled"].includes(r.status)).length;
  const chartData = overview?.weeklyActivity?.length
    ? overview.weeklyActivity
    : [
        { day: "Mon", requests: 0, donations: 0 },
        { day: "Tue", requests: 0, donations: 0 },
        { day: "Wed", requests: 0, donations: 0 },
        { day: "Thu", requests: 0, donations: 0 },
        { day: "Fri", requests: 0, donations: 0 },
        { day: "Sat", requests: 0, donations: 0 },
        { day: "Sun", requests: 0, donations: 0 }
      ];

  const maxBar = Math.max(20, ...stock.map((s) => s.units));

  return (
    <>
      <section className="hero-banner pixel-dots">
        <div className="hero-pixel-grid" aria-hidden="true" />
        <div className="hero-orb orb-a" aria-hidden="true" />
        <div className="hero-orb orb-b" aria-hidden="true" />
        <div className="hero-orb orb-c" aria-hidden="true" />

        <div className="hero-copy">
          <span className="hero-label">
            <span className="pulse-dot" />
            <PixelBloodDrop size={13} />
            LIVE BLOOD NETWORK · EVERY SECOND COUNTS
          </span>
          <h2>
            Be the reason
            <br />
            <em>someone lives.</em>
          </h2>
          <p>
            Coordinate compatible blood donors, hospital stock, and urgent transfusion requests — no mandatory seeker signup required.
          </p>
          <div className="hero-actions">
            <button type="button" className="btn-white" onClick={onOpenRequest}>
              Request blood <ArrowUpRight size={16} />
            </button>
            {user ? (
              <button type="button" className="btn-outline-white" onClick={() => onNavigate(user.role === "donor" ? "Eligibility" : "Blood Requests")}>
                {user.role === "donor" ? "Check eligibility" : "View active queue"}
              </button>
            ) : (
              <button type="button" className="btn-outline-white" onClick={() => onNavigate("Donor Network")}>
                Find donors now
              </button>
            )}
            {!user && (
              <button type="button" className="btn-outline-white" onClick={onOpenRegisterDonor}>
                Become a donor
              </button>
            )}
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="orbit orbit-three" />
          <div className="heart-core">
            <PixelHeart size={48} />
          </div>
          <span className="float-tag tag-one">
            <PixelBloodDrop size={14} /> Real-time match
          </span>
          <span className="float-tag tag-two">
            <MapPin size={15} /> Guest-first discovery
          </span>
          <span className="float-tag tag-three">
            <CheckCircle2 size={15} /> TTI verified stock
          </span>
        </div>
      </section>

      {/* Seeker / Guest Quick Track Bar */}
      <section className="panel quick-track-strip pixel-dots">
        <div>
          <strong>Have a tracking code?</strong>
          <p>Enter your request code (e.g. LF-84920) to track donor pledges &amp; contact details live without logging in.</p>
        </div>
        <form
          className="track-lookup-bar compact"
          onSubmit={(e) => {
            e.preventDefault();
            if (quickCode.trim()) onOpenTracking?.(quickCode.trim());
          }}
        >
          <input
            type="text"
            value={quickCode}
            onChange={(e) => setQuickCode(e.target.value.toUpperCase())}
            placeholder="LF-84920"
            aria-label="Enter tracking code"
          />
          <button type="submit" className="btn-primary sm">
            <Search size={14} /> Track Live
          </button>
        </form>
      </section>

      <div className="section-head">
        <div>
          <h3>Network overview</h3>
          <p>Live operational figures aggregated from connected hospitals, donors, and requests</p>
        </div>
        <span className="date-chip">
          <Activity size={14} /> {overview ? "Synced with database" : "Waiting for database"}
        </span>
      </div>

      <div className="metric-grid">
        <Metric
          icon={Users}
          label="Registered donors"
          value={(overview?.totalDonors ?? 0).toLocaleString()}
          delta={`${overview?.availableDonors ?? 0} available`}
          foot={`${overview?.verifiedDonors ?? 0} verified`}
          tone="red"
        />
        <Metric
          icon={HeartPulse}
          label="Active requests"
          value={String(activeCount)}
          delta={criticalCount > 0 ? `${criticalCount} critical` : "All stable"}
          foot="Pending / partial / matched"
          tone="orange"
        />
        <Metric
          icon={Droplet}
          label="Available units"
          value={totalUnits.toLocaleString()}
          delta={`${overview?.totalHospitals ?? 0} blood bank(s)`}
          foot="TTI-cleared stock"
          tone="green"
        />
        <Metric
          icon={CheckCircle2}
          label="Fulfilled requests"
          value={(overview?.fulfilledRequests ?? 0).toLocaleString()}
          delta="Completed"
          foot="Tracked transfusions"
          tone="blue"
        />
      </div>

      <div className="chart-grid">
        <section className="panel chart-panel">
          <div className="panel-head">
            <div>
              <h3>7-day activity</h3>
              <p>Requests opened vs. donations & fulfilled transfusions</p>
            </div>
            <span className="chart-legend">
              <i /> Requests <i className="legend-mint" /> Donations
            </span>
          </div>
          <div className="chart-area">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 6, left: -22, bottom: 0 }}>
                <defs>
                  <linearGradient id="redFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#D71927" stopOpacity={0.34} />
                    <stop offset="100%" stopColor="#790B13" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="var(--grid)" />
                <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: "var(--muted)", fontSize: 11 }} />
                <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "var(--muted)", fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    background: "var(--panel)",
                    border: "1px solid var(--border)",
                    borderRadius: 12,
                    color: "var(--text)"
                  }}
                />
                <Area type="monotone" dataKey="requests" stroke="#D71927" strokeWidth={2.5} fill="url(#redFill)" />
                <Area type="monotone" dataKey="donations" stroke="#10B981" strokeWidth={2.5} fill="transparent" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="panel stock-panel">
          <div className="panel-head">
            <div>
              <h3>Blood inventory</h3>
              <p>Live units across partner banks</p>
            </div>
            <button type="button" className="text-link" onClick={() => onNavigate("Blood Inventory")}>
              Manage <ArrowUpRight size={14} />
            </button>
          </div>
          <div className="stock-list">
            {stock.slice(0, 5).map((s) => (
              <div className="stock-row" key={s.group}>
                <span className={`blood-badge ${toneForGroup(s.group)}`}>{s.group}</span>
                <div className="stock-track">
                  <i style={{ width: `${Math.min(100, (s.units / maxBar) * 100)}%` }} />
                </div>
                <strong>{s.units}</strong>
                <span className={s.units < 10 ? "low-stock" : "stock-ok"}>{s.units < 10 ? "Low" : "Good"}</span>
              </div>
            ))}
          </div>
          <button type="button" className="wide-link" onClick={() => onNavigate("Blood Inventory")}>
            View all 8 blood groups <ArrowUpRight size={15} />
          </button>
        </section>
      </div>

      <div className="lower-grid">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h3>Urgent blood requests</h3>
              <p>Live queue prioritizing critical and partially matched cases</p>
            </div>
            <button type="button" className="text-link" onClick={() => onNavigate("Blood Requests")}>
              View all <ArrowUpRight size={14} />
            </button>
          </div>
          {requests.length === 0 ? (
            <div className="empty-state">
              <span>
                <HeartPulse size={24} />
              </span>
              <strong>No active requests yet</strong>
              <p>Submit a blood request to initiate donor matching and live hospital alerts.</p>
              <button type="button" className="btn-secondary" onClick={onOpenRequest}>
                Create a request
              </button>
            </div>
          ) : (
            requests.slice(0, 4).map((r) => (
              <div className="request-row" key={r._id}>
                <span className={`blood-badge ${toneForGroup(r.bloodGroup)}`}>{r.bloodGroup}</span>
                <div className="request-info">
                  <strong>
                    {r.hospitalName} · <span className={`urgency-tag ${r.urgency}`}>{r.urgency}</span>
                  </strong>
                  <p>
                    {r.patientName} · {r.unitsPledged || 0}/{r.unitsRequired || r.units} units pledged
                  </p>
                </div>
                <span className={`status ${r.status}`}>{formatRequestStatus(r)}</span>
              </div>
            ))
          )}
        </section>

        <section className="panel compatibility-panel">
          <div className="panel-head">
            <div>
              <h3>Compatibility finder</h3>
              <p>Red blood cell compatibility reference</p>
            </div>
            <span className="mini-icon">
              <Activity size={17} />
            </span>
          </div>
          <label className="field-label">Select blood group</label>
          <div className="group-select-grid">
            {groups.map((g) => (
              <button
                type="button"
                key={g}
                onClick={() => setRecipientGroup(g)}
                className={`group-choice ${recipientGroup === g ? "selected" : ""}`}
              >
                {g}
              </button>
            ))}
          </div>
          <div className="compatible-result">
            <div>
              <span className="result-label">Can receive RBC from ({compatibleDonors(recipientGroup).length})</span>
              <strong>{recipientGroup} recipient</strong>
            </div>
            <div className="compatible-tags">
              {compatibleDonors(recipientGroup).map((g) => (
                <span key={g}>{g}</span>
              ))}
            </div>
          </div>
          <div className="compatible-result secondary">
            <div>
              <span className="result-label">Can donate RBC to ({compatibleRecipients(recipientGroup).length})</span>
              <strong>{recipientGroup} donor</strong>
            </div>
            <div className="compatible-tags blue">
              {compatibleRecipients(recipientGroup).map((g) => (
                <span key={g}>{g}</span>
              ))}
            </div>
          </div>
          <p className="disclaimer">
            Reference only. Clinical staff must confirm ABO/Rh typing and crossmatching prior to transfusion.
          </p>
        </section>
      </div>
    </>
  );
}
