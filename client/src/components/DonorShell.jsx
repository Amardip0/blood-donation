import { useEffect, useState } from "react";
import {
  Bell,
  CheckCircle2,
  ClipboardList,
  Droplet,
  Heart,
  HeartPulse,
  LogOut,
  Map as MapIcon,
  Settings,
  X
} from "lucide-react";
import { DonorOverviewDashboard } from "./RoleDashboards";
import RequestsView from "./RequestsView";
import LiveMapView from "./LiveMapView";
import { EligibilityView, MedicalHistoryView, MyDonationsView } from "./DonorWorkspaceViews";
import { PixelBloodDrop } from "./PixelIcons";

const TABS = [
  { id: "Donor Mission", icon: Heart },
  { id: "Compatible Requests", icon: HeartPulse },
  { id: "My Donations", icon: Droplet },
  { id: "Medical History", icon: ClipboardList },
  { id: "Eligibility", icon: CheckCircle2 },
  { id: "Live Map", icon: MapIcon }
];

export default function DonorShell({
  user,
  live,
  hospitals,
  requests,
  notice,
  setNotice,
  preselectedHospitalId,
  setPreselectedHospitalId,
  onUserUpdated,
  onUpdateRequest,
  onOpenProfile,
  notifications = [],
  unreadNotifCount = 0,
  onRefreshNotifications,
  onLogout
}) {
  const [tab, setTab] = useState("Donor Mission");
  const [search, setSearch] = useState("");
  const ineligibleReasons = user?.eligibility && !user.eligibility.eligible ? (user.eligibility.ineligibleReasons || []) : [];

  useEffect(() => {
    document.title = `${tab} | LifeFlow`;
  }, [tab]);

  const openCompatCount = requests.filter((r) => !["fulfilled", "cancelled"].includes(r.status)).length;

  return (
    <div className="app dark donor-shell">
      <header className="shell-topbar donor-topbar">
        <div className="shell-brand-group">
          <span className="donor-mark">
            <PixelBloodDrop size={20} />
          </span>
          <div>
            <div className="shell-title-row">
              <strong>{user.name}</strong>
              <span className="topbar-role-pill donor">
                DONOR HUB · {user.bloodGroup || "SET GROUP"}
              </span>
            </div>
            <small>
              {[user.taluka || user.city, user.district, user.state].filter(Boolean).join(", ") || "Complete your city in Medical History"}
              {user.pincode ? ` · PIN ${user.pincode}` : ""} · {user.available ? "Available Now" : "Standby"}
            </small>
          </div>
        </div>

        <div className="shell-actions">
          <input
            type="search"
            className="compact-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search compatible hospital requests..."
            aria-label="Donor search"
          />
          <span className={`live-pill ${live ? "connected" : "offline"}`}>
            <i /> {live ? "LIVE MATCHING" : "RECONNECTING"}
          </span>
          {unreadNotifCount > 0 && (
            <button type="button" className="pill-btn active" onClick={() => setTab("Donor Mission")}>
              <Bell size={13} /> {unreadNotifCount} Alert{unreadNotifCount > 1 ? "s" : ""}
            </button>
          )}
          <button type="button" className="icon-btn" onClick={onOpenProfile} title="Profile & Verification">
            <Settings size={17} />
          </button>
          <button type="button" className="icon-btn" onClick={onLogout} title="Sign out">
            <LogOut size={17} />
          </button>
        </div>
      </header>

      <nav className="shell-nav-strip" aria-label="Donor workspace sections">
        {TABS.map((t) => (
          <button
            type="button"
            key={t.id}
            className={`shell-tab-btn ${tab === t.id ? "active" : ""}`}
            onClick={() => setTab(t.id)}
          >
            <t.icon size={15} />
            <span>{t.id}</span>
            {t.id === "Compatible Requests" && openCompatCount > 0 && <b>{openCompatCount}</b>}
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

        {ineligibleReasons.length > 0 && (
          <div className="fitness-block-banner" role="alert">
            <div>
              <strong>Not Eligible to Connect or Donate Right Now</strong>
              <ul>
                {ineligibleReasons.map((reason, idx) => <li key={idx}>{reason}</li>)}
              </ul>
            </div>
            <button type="button" className="btn-secondary sm" onClick={() => setTab("Medical History")}>
              Review Criteria
            </button>
          </div>
        )}

        {tab === "Donor Mission" && (
          <DonorOverviewDashboard
            user={user}
            requests={requests}
            notifications={notifications}
            onRefreshNotifications={onRefreshNotifications}
            onUserUpdated={onUserUpdated}
            onUpdateRequest={onUpdateRequest}
            onNavigate={(dest) => {
              if (dest === "Blood Requests") setTab("Compatible Requests");
              else if (dest === "My Donations") setTab("My Donations");
              else if (dest === "Medical History") setTab("Medical History");
              else if (dest === "Eligibility") setTab("Eligibility");
              else if (dest === "Live Map") setTab("Live Map");
              else setTab("Donor Mission");
            }}
            onNotice={setNotice}
          />
        )}

        {tab === "Compatible Requests" && (
          <RequestsView
            user={user}
            requests={requests}
            search={search}
            onUpdateRequest={onUpdateRequest}
            onNotice={setNotice}
          />
        )}

        {tab === "My Donations" && (
          <MyDonationsView
            user={user}
            hospitals={hospitals}
            preselectedHospitalId={preselectedHospitalId}
            onNotice={setNotice}
          />
        )}

        {tab === "Medical History" && (
          <MedicalHistoryView user={user} onUserUpdated={onUserUpdated} onNotice={setNotice} />
        )}

        {tab === "Eligibility" && (
          <EligibilityView
            user={user}
            onUserUpdated={onUserUpdated}
            onOpenProfile={onOpenProfile}
            onNavigate={(dest) => setTab(dest === "Medical History" ? "Medical History" : "Eligibility")}
            onNotice={setNotice}
          />
        )}

        {tab === "Live Map" && (
          <LiveMapView
            user={user}
            live={live}
            search={search}
            onBookHospital={(hospitalId) => {
              setPreselectedHospitalId(hospitalId);
              setTab("My Donations");
            }}
            onNavigate={(dest) => setTab(dest === "My Donations" ? "My Donations" : "Donor Mission")}
          />
        )}
      </main>
    </div>
  );
}
