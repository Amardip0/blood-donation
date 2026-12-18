import { useEffect, useState } from "react";
import {
  Activity,
  Bell,
  Building2,
  Clock3,
  Droplet,
  HeartPulse,
  LogOut,
  Map as MapIcon,
  Settings,
  ShieldCheck,
  Users,
  X,
  Zap
} from "lucide-react";
import { HospitalOverviewDashboard } from "./RoleDashboards";
import InventoryView from "./InventoryView";
import RequestsView from "./RequestsView";
import DonorNetworkView from "./DonorNetworkView";
import LiveMapView from "./LiveMapView";
import { EmergencyBroadcastView, HospitalAppointmentsView } from "./HospitalWorkspaceViews";
import NotificationHub from "./NotificationHub";

const TABS = [
  { id: "Operations", icon: Activity },
  { id: "Blood Stock", icon: Droplet },
  { id: "Screening & TTI", icon: Clock3 },
  { id: "Patient Requests", icon: HeartPulse },
  { id: "Admin & Alerts", icon: Bell },
  { id: "Emergency Broadcast", icon: Zap },
  { id: "Live Map", icon: MapIcon },
  { id: "Donor Directory", icon: Users }
];

export default function HospitalShell({
  user,
  live,
  stock,
  hospitals,
  requests,
  notice,
  setNotice,
  onOpenRequest,
  onOpenProfile,
  onStockSaved,
  onUpdateRequest,
  onOpenTracking,
  onRefreshData,
  notifications = [],
  unreadNotifCount = 0,
  onRefreshNotifications,
  onLogout
}) {
  const [tab, setTab] = useState("Operations");
  const [search, setSearch] = useState("");

  useEffect(() => {
    document.title = `${tab} · Hospital Portal | LifeFlow`;
  }, [tab]);

  const openRequestsCount = requests.filter((r) => !["fulfilled", "cancelled"].includes(r.status)).length;

  return (
    <div className="app dark hospital-shell">
      <header className="shell-topbar hospital-topbar">
        <div className="shell-brand-group">
          <span className="hosp-mark">
            <Building2 size={21} />
          </span>
          <div>
            <div className="shell-title-row">
              <strong>{user.hospitalName || user.name}</strong>
              <span className="topbar-role-pill hospital">
                <ShieldCheck size={11} /> APPROVED HOSPITAL BANK
              </span>
            </div>
            <small>
              {user.city || user.address} {user.pincode ? `· PIN ${user.pincode}` : ""}
              {user.hospitalLicenseNo ? ` · License ${user.hospitalLicenseNo}` : ""}
            </small>
          </div>
        </div>

        <div className="shell-actions">
          <input
            type="search"
            className="compact-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search stock, patients, donors..."
            aria-label="Hospital search"
          />
          <span className={`live-pill ${live ? "connected" : "offline"}`}>
            <i /> {live ? "LIVE SYNC" : "RECONNECTING"}
          </span>
          <button type="button" className="btn-primary sm" onClick={onOpenRequest}>
            + Patient Request
          </button>
          <button type="button" className="icon-btn" onClick={onOpenProfile} title="Facility profile">
            <Settings size={17} />
          </button>
          <button type="button" className="icon-btn" onClick={onLogout} title="Sign out of Hospital Portal">
            <LogOut size={17} />
          </button>
        </div>
      </header>

      <nav className="shell-nav-strip" aria-label="Hospital workspace sections">
        {TABS.map((t) => (
          <button
            type="button"
            key={t.id}
            className={`shell-tab-btn ${tab === t.id ? "active" : ""}`}
            onClick={() => setTab(t.id)}
          >
            <t.icon size={15} />
            <span>{t.id}</span>
            {t.id === "Patient Requests" && openRequestsCount > 0 && <b>{openRequestsCount}</b>}
            {t.id === "Admin & Alerts" && unreadNotifCount > 0 && <b>{unreadNotifCount}</b>}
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

        {tab === "Operations" && (
          <HospitalOverviewDashboard
            user={user}
            requests={requests}
            notifications={notifications}
            unreadNotifCount={unreadNotifCount}
            onNavigate={(label) => {
              if (label === "Blood Inventory") setTab("Blood Stock");
              else if (label === "Appointments") setTab("Screening & TTI");
              else if (label === "Blood Requests") setTab("Patient Requests");
              else if (label === "Emergency Broadcast") setTab("Emergency Broadcast");
              else if (label === "Admin & Alerts") setTab("Admin & Alerts");
              else setTab("Operations");
            }}
            onOpenRequest={onOpenRequest}
            onNotice={setNotice}
          />
        )}

        {tab === "Admin & Alerts" && (
          <NotificationHub
            user={user}
            notifications={notifications}
            unreadCount={unreadNotifCount}
            onRefreshNotifications={onRefreshNotifications}
            onNotice={setNotice}
          />
        )}

        {tab === "Blood Stock" && (
          <InventoryView
            user={user}
            stock={stock}
            hospitals={hospitals}
            search={search}
            onStockSaved={onStockSaved}
            onNotice={setNotice}
          />
        )}

        {tab === "Screening & TTI" && (
          <HospitalAppointmentsView onNotice={setNotice} onInventoryRefresh={onRefreshData} />
        )}

        {tab === "Patient Requests" && (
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

        {tab === "Emergency Broadcast" && (
          <EmergencyBroadcastView
            requests={requests}
            onUpdateRequest={onUpdateRequest}
            onOpenRequest={onOpenRequest}
            onNotice={setNotice}
          />
        )}

        {tab === "Live Map" && (
          <LiveMapView
            user={user}
            live={live}
            search={search}
            onOpenRequest={onOpenRequest}
            onNavigate={(dest) => setTab(dest === "Blood Inventory" ? "Blood Stock" : "Operations")}
          />
        )}

        {tab === "Donor Directory" && (
          <DonorNetworkView user={user} search={search} onOpenRequest={onOpenRequest} />
        )}
      </main>
    </div>
  );
}
