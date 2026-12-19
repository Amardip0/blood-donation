import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowUpRight,
  Bell,
  Building2,
  Droplet,
  HeartPulse,
  KeyRound,
  LayoutDashboard,
  Loader2,
  LogIn,
  LogOut,
  Map as MapIcon,
  MapPin,
  Moon,
  PhoneCall,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { Analytics } from "@vercel/analytics/react";
import { io } from "socket.io-client";
import { api, getSocketUrl, setAccessToken } from "./lib/api";
import { groups } from "./lib/blood";
import AuthModal from "./components/AuthModal";
import RequestModal from "./components/RequestModal";
import ProfileModal from "./components/ProfileModal";
import ModalDialog from "./components/ModalDialog";
import OverviewView from "./components/OverviewView";
import InventoryView from "./components/InventoryView";
import DonorNetworkView from "./components/DonorNetworkView";
import LiveMapView from "./components/LiveMapView";
import AdminPortalLogin from "./components/AdminPortalLogin";
import HospitalPortalLogin from "./components/HospitalPortalLogin";
import HospitalShell from "./components/HospitalShell";
import AdminShell from "./components/AdminShell";
import DonorShell from "./components/DonorShell";
import SeekerTrackView from "./components/SeekerTrackView";
import { PixelBloodDrop } from "./components/PixelIcons";

const emptyStock = groups.map((group) => ({ group, units: 0 }));

const PUBLIC_TABS = [
  { id: "Emergency Portal", icon: LayoutDashboard },
  { id: "Find Donors", icon: Users },
  { id: "Blood Banks", icon: Droplet },
  { id: "Live Map", icon: MapIcon },
  { id: "Track Request", icon: MapPin },
];

function getInitialDark() {
  try {
    const saved = localStorage.getItem("color-scheme");
    if (saved === "light") return false;
    if (saved === "dark") return true;
  } catch {}
  return typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-color-scheme: light)").matches
    ? false
    : true;
}

function parseTrackCodeFromPath() {
  if (typeof window === "undefined") return "";
  const match = window.location.pathname.match(
    /^\/track\/([A-Za-z0-9-]+)\/?$/i,
  );
  return match ? match[1].toUpperCase() : "";
}

function isAdminPortalPath() {
  if (typeof window === "undefined") return false;
  return /^\/(admin-portal\/login|secure-admin)\/?$/i.test(
    window.location.pathname,
  );
}

function isHospitalPortalPath() {
  if (typeof window === "undefined") return false;
  return /^\/(hospital-portal\/login|hospital-portal)\/?$/i.test(
    window.location.pathname,
  );
}

function loadSavedTracks() {
  try {
    const parsed = JSON.parse(localStorage.getItem("lf_guest_tracks") || "[]");
    return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
  } catch {
    return [];
  }
}

function App() {
  const initialTrack = parseTrackCodeFromPath();
  const [dark, setDark] = useState(getInitialDark);
  const [portalScreen, setPortalScreen] = useState(() =>
    isAdminPortalPath()
      ? "admin"
      : isHospitalPortalPath()
        ? "hospital"
        : "public",
  );
  const [page, setPage] = useState(
    initialTrack ? "Track Request" : "Emergency Portal",
  );
  const [activeTrackingCode, setActiveTrackingCode] = useState(initialTrack);
  const [savedTrackingCodes, setSavedTrackingCodes] = useState(loadSavedTracks);
  const [recipientGroup, setRecipientGroup] = useState("AB+");
  const [stock, setStock] = useState(emptyStock);
  const [hospitals, setHospitals] = useState([]);
  const [requests, setRequests] = useState([]);
  const [overview, setOverview] = useState(null);
  const [notice, setNotice] = useState("");
  const [user, setUser] = useState(null);
  const [authModal, setAuthModal] = useState({
    open: false,
    mode: "login",
    defaultRole: "donor",
  });
  const [requestOpen, setRequestOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [gateOpen, setGateOpen] = useState(false);
  const [gateKey, setGateKey] = useState("");
  const [gateError, setGateError] = useState("");
  const [gateLoading, setGateLoading] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [serverNotifications, setServerNotifications] = useState([]);
  const [unreadServerNotifs, setUnreadServerNotifs] = useState(0);
  const [live, setLive] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [connToast, setConnToast] = useState(null);
  const [search, setSearch] = useState("");
  const [preselectedHospitalId, setPreselectedHospitalId] = useState("");
  const notifRef = useRef(null);
  const wasDisconnectedRef = useRef(false);

  const pushNotification = useCallback((text, tone = "info") => {
    setNotifications((old) =>
      [
        {
          id: `${Date.now()}-${Math.random()}`,
          text,
          tone,
          time: new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
          unread: true,
        },
        ...old,
      ].slice(0, 20),
    );
  }, []);

  const rememberTrackingCode = useCallback((code) => {
    if (!code) return;
    const clean = code.toUpperCase();
    setSavedTrackingCodes((prev) => {
      const next = [clean, ...prev.filter((c) => c !== clean)].slice(0, 8);
      try {
        localStorage.setItem("lf_guest_tracks", JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const openTrackingView = useCallback(
    (code) => {
      setPortalScreen("public");
      if (code) {
        const clean = code.toUpperCase();
        setActiveTrackingCode(clean);
        rememberTrackingCode(clean);
        if (window.location.pathname !== `/track/${clean}`) {
          window.history.pushState({}, "", `/track/${clean}`);
        }
      }
      setPage("Track Request");
    },
    [rememberTrackingCode],
  );

  const openHospitalPortal = useCallback(() => {
    setPortalScreen("hospital");
    window.history.pushState({}, "", "/hospital-portal/login");
  }, []);

  const openAdminPortal = useCallback(() => {
    setPortalScreen("admin");
    window.history.pushState({}, "", "/admin-portal/login");
  }, []);

  const navigateTo = useCallback((nextPage) => {
    setPortalScreen("public");
    const mapped =
      nextPage === "Overview"
        ? "Emergency Portal"
        : nextPage === "Donor Network"
          ? "Find Donors"
          : nextPage === "Blood Inventory"
            ? "Blood Banks"
            : nextPage;
    setPage(mapped);
    if (
      mapped !== "Track Request" &&
      (window.location.pathname.startsWith("/track/") ||
        isAdminPortalPath() ||
        isHospitalPortalPath())
    ) {
      window.history.pushState({}, "", "/");
    }
  }, []);

  // Hidden Admin shortcut: Ctrl + Shift + A
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "a") {
        e.preventDefault();
        setGateError("");
        setGateKey("");
        setGateOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      if (isAdminPortalPath()) setPortalScreen("admin");
      else if (isHospitalPortalPath()) setPortalScreen("hospital");
      else setPortalScreen("public");

      const code = parseTrackCodeFromPath();
      if (code) {
        setActiveTrackingCode(code);
        setPage("Track Request");
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const loadServerNotifications = useCallback(async (signedInUser) => {
    if (!signedInUser) {
      setServerNotifications([]);
      setUnreadServerNotifs(0);
      return;
    }
    try {
      const res = await api("/notifications");
      setServerNotifications(res.notifications || []);
      setUnreadServerNotifs(res.unreadCount || 0);
    } catch {}
  }, []);

  const loadNetworkData = useCallback(
    async (signedInUser) => {
      const reqPath = signedInUser ? "/requests/mine" : "/requests";
      const [ovRes, invRes, hospRes, reqRes] = await Promise.allSettled([
        api("/analytics/overview"),
        api("/inventory"),
        api("/inventory/hospitals"),
        api(reqPath),
      ]);

      if (ovRes.status === "fulfilled") setOverview(ovRes.value);
      if (invRes.status === "fulfilled" && invRes.value?.byGroup) {
        setStock(invRes.value.byGroup);
      }
      if (hospRes.status === "fulfilled")
        setHospitals(hospRes.value.hospitals || []);
      if (reqRes.status === "fulfilled")
        setRequests(reqRes.value.requests || []);
      if (signedInUser) loadServerNotifications(signedInUser);
    },
    [loadServerNotifications],
  );

  useEffect(() => {
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.content = dark ? "dark" : "light";
    try {
      localStorage.setItem("color-scheme", dark ? "dark" : "light");
    } catch {}
  }, [dark]);

  useEffect(() => {
    if (user && ["admin", "hospital", "donor"].includes(user.role)) return;
    if (portalScreen === "admin") {
      document.title = "Admin Portal Login | LifeFlow";
      return;
    }
    if (portalScreen === "hospital") {
      document.title = "Hospital Partner Portal | LifeFlow";
      return;
    }
    const labelMap = {
      "Emergency Portal":
        "LifeFlow — Real-Time Blood Donation & Emergency Network",
      "Find Donors": "Donor Network | LifeFlow",
      "Blood Banks": "Blood Banks | LifeFlow",
      "Live Map": "Live Map | LifeFlow",
      "Track Request": activeTrackingCode
        ? `Track ${activeTrackingCode} | LifeFlow`
        : "Track Request | LifeFlow",
    };
    document.title = labelMap[page] || `${page} | LifeFlow`;
  }, [user, portalScreen, page, activeTrackingCode]);

  useEffect(() => {
    let active = true;
    api("/auth/session", { skipRefresh: true })
      .then(({ user: me, accessToken }) => {
        if (!active) return;
        if (accessToken) setAccessToken(accessToken);
        if (!me) {
          loadNetworkData(null);
          return;
        }
        setUser(me);
        if (
          (me.role === "admin" && isAdminPortalPath()) ||
          (me.role === "hospital" && isHospitalPortalPath())
        ) {
          setPortalScreen("public");
          window.history.replaceState({}, "", "/");
        }
        loadNetworkData(me);
      })
      .catch(() => {
        if (!active) return;
        loadNetworkData(null);
      });
    return () => {
      active = false;
    };
  }, [loadNetworkData]);

  // Automatic logout on inactivity (15 mins) for administrator sessions
  useEffect(() => {
    if (user?.role !== "admin") return;
    let timer;
    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(
        async () => {
          try {
            await api("/admin/logout", { method: "POST" });
          } catch {}
          setAccessToken(null);
          setUser(null);
          setNotice("Administrator session logged out due to inactivity.");
          openAdminPortal();
        },
        15 * 60 * 1000,
      );
    };
    const events = ["mousemove", "keydown", "click", "scroll"];
    events.forEach((ev) =>
      window.addEventListener(ev, resetTimer, { passive: true }),
    );
    resetTimer();
    return () => {
      clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [user?.role, openAdminPortal]);

  useEffect(() => {
    const onOffline = () => {
      setIsOnline(false);
      wasDisconnectedRef.current = true;
      setConnToast({
        tone: "offline",
        text: "You are offline. Changes will sync once reconnected.",
      });
    };
    const onOnline = () => {
      setIsOnline(true);
      if (wasDisconnectedRef.current) {
        wasDisconnectedRef.current = false;
        setConnToast({
          tone: "reconnected",
          text: "Connection restored — syncing live network data.",
        });
        loadNetworkData(user);
        setTimeout(() => setConnToast(null), 3500);
      }
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, [loadNetworkData, user]);

  useEffect(() => {
    if (!notifOpen) return;
    const onDown = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target))
        setNotifOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [notifOpen]);

  useEffect(() => {
    const socket = io(getSocketUrl(), {
      withCredentials: true,
      reconnectionAttempts: 10,
      transports: ["websocket", "polling"],
    });

    socket.on("connect", () => {
      setLive(true);
      if (wasDisconnectedRef.current) {
        wasDisconnectedRef.current = false;
        setConnToast({
          tone: "reconnected",
          text: "Live Socket.IO reconnected — data synced.",
        });
        loadNetworkData(user);
        setTimeout(() => setConnToast(null), 3500);
      }
    });
    socket.on("connected", () => setLive(true));
    socket.on("disconnect", () => {
      setLive(false);
      wasDisconnectedRef.current = true;
      setConnToast({
        tone: "offline",
        text: "Live sync interrupted. Reconnecting...",
      });
    });

    socket.on("critical-request", (data) => {
      const msg = `Critical ${data.bloodGroup} (${data.units || 1}u) alert at ${data.hospitalName}`;
      setNotice(msg);
      pushNotification(msg, "critical");
    });

    socket.on("request-created", (created) => {
      setRequests((old) =>
        old.some((r) => r._id === created._id) ? old : [created, ...old],
      );
      api("/analytics/overview")
        .then(setOverview)
        .catch(() => {});
    });

    socket.on("request-updated", (updated) => {
      setRequests((old) =>
        old.map((r) => (r._id === updated._id ? updated : r)),
      );
      api("/analytics/overview")
        .then(setOverview)
        .catch(() => {});
    });

    socket.on("request-status", (data) => {
      setRequests((old) =>
        old.map((x) =>
          x._id === data.requestId
            ? {
                ...x,
                status: data.status,
                unitsPledged: data.unitsPledged ?? x.unitsPledged,
                unitsFulfilled: data.unitsFulfilled ?? x.unitsFulfilled,
                matchedCount: data.matchedCount ?? x.matchedCount,
              }
            : x,
        ),
      );
      pushNotification(
        `Request ${data.trackingCode || ""} updated to ${String(data.status).replaceAll("_", " ")}`,
      );
    });

    socket.on("inventory-updated", (data) => {
      if (Array.isArray(data.byGroup)) {
        setStock(data.byGroup);
      } else if (typeof data.totalGroupUnits === "number") {
        setStock((old) =>
          old.map((x) =>
            x.group === data.bloodGroup
              ? { ...x, units: data.totalGroupUnits }
              : x,
          ),
        );
      }
      api("/inventory/hospitals")
        .then((r) => setHospitals(r.hospitals || []))
        .catch(() => {});
      api("/analytics/overview")
        .then(setOverview)
        .catch(() => {});
    });

    socket.on("appointment-updated", () => {
      api("/analytics/overview")
        .then(setOverview)
        .catch(() => {});
    });

    const handleServerNotifEvent = (data, isReply = false) => {
      if (!user) return;
      const targeted =
        user.role === "admin" ||
        (Array.isArray(data.recipientIds) &&
          data.recipientIds.includes(user.id));
      if (!targeted) return;
      loadServerNotifications(user);
      if (data.senderId && data.senderId !== user.id) {
        const text = isReply
          ? `Reply from ${data.senderName}: ${data.title}`
          : `${data.senderName}: ${data.title}`;
        setNotice(text);
        pushNotification(
          text,
          data.severity === "critical" ? "critical" : "info",
        );
      }
    };

    socket.on("notification:new", (data) =>
      handleServerNotifEvent(data, false),
    );
    socket.on("notification:reply", (data) =>
      handleServerNotifEvent(data, true),
    );

    return () => {
      socket.disconnect();
    };
  }, [pushNotification, loadNetworkData, loadServerNotifications, user]);

  function handleAuthSuccess(signedInUser) {
    setUser(signedInUser);
    setPortalScreen("public");
    if (isAdminPortalPath() || isHospitalPortalPath()) {
      window.history.replaceState({}, "", "/");
    }
    setPage("Emergency Portal");
    loadNetworkData(signedInUser);
  }

  function requestLogoutConfirm() {
    setLogoutConfirmOpen(true);
  }

  async function confirmLogout() {
    setLogoutBusy(true);
    const role = user?.role;
    const path =
      role === "admin"
        ? "/admin/logout"
        : role === "hospital"
          ? "/hospital/logout"
          : "/auth/logout";
    try {
      await api(path, { method: "POST" });
    } catch {}
    setLogoutBusy(false);
    setLogoutConfirmOpen(false);
    setAccessToken(null);
    setUser(null);
    navigateTo("Emergency Portal");
    setNotice("Signed out.");
    loadNetworkData(null);
  }

  const logoutConfirmModal = (
    <ModalDialog
      open={logoutConfirmOpen}
      onClose={() => {
        if (!logoutBusy) setLogoutConfirmOpen(false);
      }}
      title="Confirm Sign Out"
      eyebrow="SESSION SAFETY"
    >
      <div className="modal-form">
        {user && (
          <div className="confirm-box">
            Signed in as <strong>{user.hospitalName || user.name}</strong> (
            {user.role})
          </div>
        )}
        <p className="subheading">
          Are you sure you want to sign out? If you clicked the sign-out button
          by mistake, stay signed in.
        </p>
        <div className="confirm-actions">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setLogoutConfirmOpen(false)}
            disabled={logoutBusy}
          >
            Stay Signed In
          </button>
          <button
            type="button"
            className="btn-danger"
            onClick={confirmLogout}
            disabled={logoutBusy}
          >
            {logoutBusy ? (
              <Loader2 size={15} className="spin" />
            ) : (
              <LogOut size={15} />
            )}
            {logoutBusy ? "Signing out..." : "Yes, Sign Out"}
          </button>
        </div>
      </div>
    </ModalDialog>
  );

  async function verifyAdminGate(e) {
    e.preventDefault();
    setGateError("");
    setGateLoading(true);
    try {
      await api("/admin/verify-gate", {
        method: "POST",
        skipRefresh: true,
        body: JSON.stringify({ passkey: gateKey }),
      });
      setGateOpen(false);
      setGateKey("");
      openAdminPortal();
    } catch (err) {
      setGateError(err.message);
    } finally {
      setGateLoading(false);
    }
  }

  function handleRequestCreated(result) {
    const created = result.request || result;
    const code = result.trackingCode || created.trackingCode;
    setRequests((old) => [
      created,
      ...old.filter((r) => r._id !== created._id),
    ]);
    api("/analytics/overview")
      .then(setOverview)
      .catch(() => {});
    if (code) {
      rememberTrackingCode(code);
      if (user?.role === "hospital" || user?.role === "admin") {
        setNotice(`Patient blood request created! Tracking code: ${code}`);
      } else {
        openTrackingView(code);
        setNotice(`Emergency request created! Tracking code: ${code}`);
      }
    } else {
      setNotice("Blood request submitted successfully.");
    }
  }

  function handleRequestUpdated(updated) {
    setRequests((old) => old.map((r) => (r._id === updated._id ? updated : r)));
    api("/analytics/overview")
      .then(setOverview)
      .catch(() => {});
  }

  // 1. Dedicated Admin Login Screen
  if (portalScreen === "admin" && user?.role !== "admin") {
    return (
      <AdminPortalLogin
        onSuccess={handleAuthSuccess}
        onExit={() => navigateTo("Emergency Portal")}
      />
    );
  }

  // 2. Dedicated Hospital Partner Login / Application Screen
  if (portalScreen === "hospital" && user?.role !== "hospital") {
    return (
      <HospitalPortalLogin
        onSuccess={handleAuthSuccess}
        onExit={() => navigateTo("Emergency Portal")}
      />
    );
  }

  // 3. Dedicated Administrator Command Shell
  if (user?.role === "admin") {
    return (
      <>
        <AdminShell
          user={user}
          live={live && isOnline}
          overview={overview}
          stock={stock}
          requests={requests}
          notice={notice}
          setNotice={setNotice}
          onOpenRequest={() => setRequestOpen(true)}
          onUpdateRequest={handleRequestUpdated}
          onOpenTracking={openTrackingView}
          onRefreshData={() => loadNetworkData(user)}
          notifications={serverNotifications}
          unreadNotifCount={unreadServerNotifs}
          onRefreshNotifications={() => loadServerNotifications(user)}
          onLogout={requestLogoutConfirm}
        />
        <RequestModal
          open={requestOpen}
          user={user}
          hospitals={hospitals}
          onClose={() => setRequestOpen(false)}
          onCreated={handleRequestCreated}
        />
        <div className="app dark" style={{ minHeight: 0, background: "none" }}>
          {logoutConfirmModal}
        </div>
      </>
    );
  }

  // 4. Dedicated Hospital Partner Operations Shell
  if (user?.role === "hospital") {
    return (
      <>
        <HospitalShell
          user={user}
          live={live && isOnline}
          stock={stock}
          hospitals={hospitals}
          requests={requests}
          notice={notice}
          setNotice={setNotice}
          onOpenRequest={() => setRequestOpen(true)}
          onOpenProfile={() => setProfileOpen(true)}
          onStockSaved={(byGroup) => {
            setStock(byGroup);
            api("/inventory/hospitals")
              .then((r) => setHospitals(r.hospitals || []))
              .catch(() => {});
          }}
          onUpdateRequest={handleRequestUpdated}
          onOpenTracking={openTrackingView}
          onRefreshData={() => loadNetworkData(user)}
          notifications={serverNotifications}
          unreadNotifCount={unreadServerNotifs}
          onRefreshNotifications={() => loadServerNotifications(user)}
          onLogout={requestLogoutConfirm}
        />
        <RequestModal
          open={requestOpen}
          user={user}
          hospitals={hospitals}
          onClose={() => setRequestOpen(false)}
          onCreated={handleRequestCreated}
        />
        <ProfileModal
          open={profileOpen}
          user={user}
          onClose={() => setProfileOpen(false)}
          onUpdated={setUser}
          onNotice={setNotice}
        />
        <div className="app dark" style={{ minHeight: 0, background: "none" }}>
          {logoutConfirmModal}
        </div>
      </>
    );
  }

  // 5. Dedicated Donor Mission Shell (NO Seeker/Request-Creation Clutter)
  if (user?.role === "donor") {
    return (
      <>
        <DonorShell
          user={user}
          live={live && isOnline}
          hospitals={hospitals}
          requests={requests}
          notice={notice}
          setNotice={setNotice}
          preselectedHospitalId={preselectedHospitalId}
          setPreselectedHospitalId={setPreselectedHospitalId}
          onUserUpdated={setUser}
          onUpdateRequest={handleRequestUpdated}
          onOpenProfile={() => setProfileOpen(true)}
          notifications={serverNotifications}
          unreadNotifCount={unreadServerNotifs}
          onRefreshNotifications={() => loadServerNotifications(user)}
          onLogout={requestLogoutConfirm}
        />
        <ProfileModal
          open={profileOpen}
          user={user}
          onClose={() => setProfileOpen(false)}
          onUpdated={setUser}
          onNotice={setNotice}
        />
        <div className="app dark" style={{ minHeight: 0, background: "none" }}>
          {logoutConfirmModal}
        </div>
      </>
    );
  }

  // 6. Clean Public / Seeker Portal (matching the Hospital Shell topbar + pill strip layout!)
  const criticalRequests = requests.filter(
    (r) =>
      r.urgency === "critical" &&
      !["fulfilled", "cancelled"].includes(r.status),
  );
  const critical = criticalRequests.length;
  const unreadNotifs = notifications.filter((n) => n.unread).length;

  return (
    <div className={`${dark ? "app dark" : "app light"} public-shell`}>
      <header className="shell-topbar">
        <div className="shell-brand-group">
          <button
            type="button"
            className="brand"
            onClick={() => navigateTo("Emergency Portal")}
            onDoubleClick={() => {
              setGateError("");
              setGateKey("");
              setGateOpen(true);
            }}
          >
            <span className="brand-mark">
              <HeartPulse size={21} />
            </span>
            <span>
              Life<span className="brand-red">Flow</span>
              <small>BLOOD NETWORK</small>
            </span>
          </button>
          <span className={`topbar-role-pill ${user?.role || "guest"}`}>
            {user ? "SEEKER PORTAL" : "PUBLIC / GUEST"}
          </span>
        </div>

        <div className="top-search">
          <Search size={16} />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Quick search city, pincode, or blood group..."
            aria-label="Quick search city or blood group"
          />
          {search && (
            <button
              type="button"
              className="clear-search"
              onClick={() => setSearch("")}
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="shell-actions">
          <span
            className={`live-pill ${live && isOnline ? "connected" : "offline"}`}
          >
            <i /> <PixelBloodDrop size={12} />{" "}
            {live && isOnline ? "LIVE BLOOD NETWORK" : "RECONNECTING"}
          </span>

          <div className="notif-wrap" ref={notifRef}>
            <button
              type="button"
              className={`icon-btn notification ${critical > 0 ? "has-critical" : ""}`}
              onClick={() => {
                setNotifOpen((o) => !o);
                setNotifications((old) =>
                  old.map((n) => ({ ...n, unread: false })),
                );
              }}
              aria-label="Live critical alerts"
            >
              <Bell size={18} />
              {(unreadNotifs > 0 || critical > 0) && (
                <b>{unreadNotifs || critical}</b>
              )}
            </button>

            {notifOpen && (
              <div
                className="notif-popover"
                role="region"
                aria-label="Notifications"
              >
                <div className="notif-head">
                  <strong>Live critical alerts</strong>
                  {notifications.length > 0 && (
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => setNotifications([])}
                    >
                      Clear
                    </button>
                  )}
                </div>
                {critical > 0 && (
                  <button
                    type="button"
                    className="notif-item critical"
                    onClick={() => {
                      navigateTo("Track Request");
                      setNotifOpen(false);
                    }}
                  >
                    <strong>{critical} critical blood request(s) active</strong>
                    <span>Track or pledge as a donor</span>
                  </button>
                )}
                {notifications.length === 0 && critical === 0 ? (
                  <p className="notif-empty">
                    All caught up. Real-time alerts appear here.
                  </p>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`notif-item ${n.tone === "critical" ? "critical" : ""}`}
                    >
                      <strong>{n.text}</strong>
                      <span>{n.time}</span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            className="icon-btn"
            onClick={() => setDark((d) => !d)}
            aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
          >
            {dark ? <Sun size={18} /> : <Moon size={18} />}
          </button>

          <button
            type="button"
            className="btn-primary sm"
            onClick={() => setRequestOpen(true)}
          >
            + Request Blood
          </button>

          {user ? (
            <div className="user-menu">
              <button
                type="button"
                className="profile-chip"
                onClick={() => setProfileOpen(true)}
              >
                <span className="avatar">
                  {user.name?.[0]?.toUpperCase() || "U"}
                </span>
                <span>{user.name}</span>
                <Settings size={14} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={requestLogoutConfirm}
                title="Sign out"
              >
                <LogOut size={16} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn-secondary sm"
              onClick={() =>
                setAuthModal({
                  open: true,
                  mode: "login",
                  defaultRole: "donor",
                })
              }
            >
              <LogIn size={15} /> Sign in
            </button>
          )}
        </div>
      </header>

      {/* Emergency Ticker Banner */}
      {criticalRequests.length > 0 && (
        <div className="emergency-ticker" role="alert">
          <div className="ticker-left">
            <span className="ticker-dot" />
            <strong>CRITICAL EMERGENCY:</strong>
            <span>
              {criticalRequests[0].bloodGroup} (
              {criticalRequests[0].unitsPledged || 0}/
              {criticalRequests[0].unitsRequired || criticalRequests[0].units}{" "}
              units) needed at {criticalRequests[0].hospitalName}
            </span>
          </div>
          <button
            type="button"
            className="ticker-cta"
            onClick={() => navigateTo("Find Donors")}
          >
            Find Compatible Donors <ArrowUpRight size={14} />
          </button>
        </div>
      )}

      {/* Horizontal Pill Navigation Strip (Hospital Shell Style) */}
      <nav className="shell-nav-strip" aria-label="Public navigation">
        {PUBLIC_TABS.map((t) => (
          <button
            type="button"
            key={t.id}
            className={`shell-tab-btn ${page === t.id ? "active" : ""}`}
            onClick={() => navigateTo(t.id)}
          >
            <t.icon size={15} />
            <span>{t.id}</span>
          </button>
        ))}

        <button
          type="button"
          className="shell-tab-btn partner-pill"
          onClick={openHospitalPortal}
        >
          <Building2 size={15} />
          <span>Hospital Partner Portal</span>
          <ArrowUpRight size={13} />
        </button>
      </nav>

      <main className="shell-main">
        {notice && (
          <motion.div
            className="notice"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            role="status"
          >
            <Bell size={16} />
            <span>{notice}</span>
            <button
              type="button"
              className="notice-close"
              onClick={() => setNotice("")}
              aria-label="Dismiss notice"
            >
              <X size={15} />
            </button>
          </motion.div>
        )}

        <AnimatePresence mode="wait">
          <motion.div
            key={page}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
          >
            {page === "Emergency Portal" && (
              <OverviewView
                user={user}
                activeRole="seeker"
                overview={overview}
                stock={stock}
                requests={requests}
                recipientGroup={recipientGroup}
                setRecipientGroup={setRecipientGroup}
                onOpenRequest={() => setRequestOpen(true)}
                onOpenRegisterDonor={() =>
                  setAuthModal({
                    open: true,
                    mode: "register",
                    defaultRole: "donor",
                  })
                }
                onOpenTracking={openTrackingView}
                onUserUpdated={setUser}
                onUpdateRequest={handleRequestUpdated}
                onNotice={setNotice}
                onNavigate={navigateTo}
              />
            )}

            {page === "Find Donors" && (
              <DonorNetworkView
                user={user}
                search={search}
                onOpenRequest={() => setRequestOpen(true)}
              />
            )}

            {page === "Blood Banks" && (
              <InventoryView
                user={user}
                stock={stock}
                hospitals={hospitals}
                search={search}
                onStockSaved={setStock}
                onNotice={setNotice}
              />
            )}

            {page === "Live Map" && (
              <LiveMapView
                user={user}
                live={live}
                search={search}
                onOpenRequest={() => setRequestOpen(true)}
                onNavigate={navigateTo}
              />
            )}

            {page === "Track Request" && (
              <SeekerTrackView
                user={user}
                requests={requests}
                activeTrackingCode={activeTrackingCode}
                savedTrackingCodes={savedTrackingCodes}
                onSelectTrackingCode={openTrackingView}
                onOpenRequest={() => setRequestOpen(true)}
                onUpdateRequest={handleRequestUpdated}
                onNotice={setNotice}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      <footer className="footer">
        <div className="footer-helpline">
          <PhoneCall size={13} />
          <span>
            Emergency Helpline: <strong>108</strong> / <strong>112</strong>
          </span>
        </div>

        <nav className="footer-links" aria-label="Footer navigation">
          <button type="button" onClick={() => navigateTo("Emergency Portal")}>
            Emergency Portal
          </button>
          <button type="button" onClick={() => navigateTo("Live Map")}>
            Live Map
          </button>
          <button type="button" onClick={openHospitalPortal}>
            Hospital Partner Portal
          </button>
          <button type="button" onClick={() => setPrivacyOpen(true)}>
            Privacy Policy
          </button>
        </nav>

        <div className="footer-meta">
          <span
            className="footer-status"
            onDoubleClick={() => {
              setGateError("");
              setGateKey("");
              setGateOpen(true);
            }}
          >
            <i className={`status-dot ${live && isOnline ? "" : "offline"}`} />
            {live && isOnline ? "Network Online" : "Offline"}
          </span>
          <span>© 2026 LifeFlow v2.1</span>
        </div>
      </footer>

      <AnimatePresence>
        {connToast && (
          <motion.div
            className={`conn-toast ${connToast.tone}`}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            role="status"
          >
            {connToast.tone === "offline" ? (
              <WifiOff size={16} />
            ) : (
              <Wifi size={16} />
            )}
            <span>{connToast.text}</span>
            <button
              type="button"
              onClick={() => setConnToast(null)}
              aria-label="Close connection status"
            >
              <X size={14} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <AuthModal
        open={authModal.open}
        initialMode={authModal.mode}
        defaultRole={authModal.defaultRole}
        onClose={() => setAuthModal((m) => ({ ...m, open: false }))}
        onSuccess={handleAuthSuccess}
        onOpenHospitalPortal={openHospitalPortal}
        onNotice={setNotice}
      />

      <RequestModal
        open={requestOpen}
        user={user}
        hospitals={hospitals}
        onClose={() => setRequestOpen(false)}
        onCreated={handleRequestCreated}
      />

      <ProfileModal
        open={profileOpen}
        user={user}
        onClose={() => setProfileOpen(false)}
        onUpdated={setUser}
        onNotice={setNotice}
      />

      <ModalDialog
        open={gateOpen}
        onClose={() => setGateOpen(false)}
        title="Security Access Verification"
        eyebrow="RESTRICTED GATEWAY"
      >
        <form className="modal-form" onSubmit={verifyAdminGate}>
          {gateError && (
            <div className="form-alert error" role="alert">
              {gateError}
            </div>
          )}
          <p className="subheading">
            Enter the administrator security passkey to unlock the Admin
            Governance Login portal.
          </p>
          <label>
            Security passkey *
            <input
              type="password"
              required
              autofocus
              value={gateKey}
              onChange={(e) => setGateKey(e.target.value)}
              placeholder="Enter security passkey"
            />
          </label>
          <button
            type="submit"
            className="btn-primary full-btn"
            disabled={gateLoading}
          >
            {gateLoading ? (
              <Loader2 size={15} className="spin" />
            ) : (
              <KeyRound size={15} />
            )}
            {gateLoading ? "Verifying..." : "Verify & Open Admin Portal"}
          </button>
        </form>
      </ModalDialog>

      <ModalDialog
        open={privacyOpen}
        onClose={() => setPrivacyOpen(false)}
        title="Privacy & Medical Data Policy"
        eyebrow="LIFEFLOW TRUST & SAFETY"
      >
        <div className="modal-form">
          <p className="subheading">
            1. Donor phone numbers are masked (e.g., 98XXXXXX21) for guests and
            seekers until a donor explicitly pledges to a request.
          </p>
          <p className="subheading">
            2. Live Map donor pins use approximate city/neighborhood coordinates
            only — exact home addresses are never exposed on public maps.
          </p>
          <p className="subheading">
            3. Donor medical history and screening vitals are restricted
            strictly to the donor and the verifying hospital during check-in.
          </p>
          <button
            type="button"
            className="btn-primary full-btn"
            onClick={() => setPrivacyOpen(false)}
          >
            Understood
          </button>
        </div>
      </ModalDialog>

      {logoutConfirmModal}
    </div>
  );
}

export default App;
