import { useState } from "react";
import { ArrowLeft, Building2, CheckCircle2, Clock3, Eye, EyeOff, Loader2, ShieldCheck } from "lucide-react";
import { api, setAccessToken } from "../lib/api";
import { extractMobile10, isValidMobile10, isValidPincode6 } from "../lib/blood";

export default function HospitalPortalLogin({ onSuccess, onExit }) {
  const [tab, setTab] = useState("login"); // login | register
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [pendingNotice, setPendingNotice] = useState("");

  const [loginForm, setLoginForm] = useState({ email: "", password: "" });
  const [regForm, setRegForm] = useState({
    hospitalName: "",
    hospitalLicenseNo: "",
    email: "",
    password: "",
    phone: "",
    address: "",
    city: "",
    pincode: ""
  });

  async function handleLogin(e) {
    e.preventDefault();
    setError("");
    setPendingNotice("");
    setSubmitting(true);
    try {
      const res = await api("/hospital/login", {
        method: "POST",
        skipRefresh: true,
        body: JSON.stringify(loginForm)
      });
      if (res.hospitalToken) setAccessToken(res.hospitalToken);
      onSuccess(res.user);
    } catch (err) {
      if (err.data?.code === "APPROVAL_PENDING") {
        setPendingNotice(err.message);
      } else {
        setError(err.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegister(e) {
    e.preventDefault();
    setError("");
    setPendingNotice("");
    if (!isValidMobile10(regForm.phone)) {
      setError("Official contact mobile must be strictly 10 digits (starting with 6–9).");
      return;
    }
    if (!isValidPincode6(regForm.pincode)) {
      setError("Pincode must be a valid 6-digit Indian postal code.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await api("/hospital/register", {
        method: "POST",
        skipRefresh: true,
        body: JSON.stringify({ ...regForm, phone: extractMobile10(regForm.phone) })
      });
      setPendingNotice(res.message);
      setTab("login");
      setLoginForm({ email: regForm.email, password: "" });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="app dark hospital-portal-shell">
      <div className="hosp-orb orb-1" aria-hidden="true" />
      <div className="hosp-orb orb-2" aria-hidden="true" />

      <div className="portal-card hospital-card-box pixel-dots">
        <div className="admin-portal-head">
          <span className="hosp-mark">
            <Building2 size={22} />
          </span>
          <div>
            <span className="eyebrow">CLINICAL PARTNER GATEWAY</span>
            <h1>Hospital &amp; Blood Bank Portal</h1>
          </div>
        </div>

        <p className="admin-portal-sub">
          Separate clinical workspace for approved blood banks. New hospitals require administrator approval before dashboard access is unlocked.
        </p>

        <div className="portal-tabs">
          <button
            type="button"
            className={`pill-btn ${tab === "login" ? "active" : ""}`}
            onClick={() => { setTab("login"); setError(""); }}
          >
            Partner Sign In
          </button>
          <button
            type="button"
            className={`pill-btn ${tab === "register" ? "active" : ""}`}
            onClick={() => { setTab("register"); setError(""); setPendingNotice(""); }}
          >
            Apply as New Hospital
          </button>
        </div>

        {pendingNotice && (
          <div className="form-alert info" role="status">
            <Clock3 size={15} style={{ display: "inline", marginRight: 6, verticalAlign: "text-bottom" }} />
            {pendingNotice}
          </div>
        )}
        {error && <div className="form-alert error" role="alert">{error}</div>}

        {tab === "login" ? (
          <form className="modal-form" onSubmit={handleLogin}>
            <label>
              Hospital official email *
              <input
                type="email"
                required
                autoComplete="username"
                autofocus
                value={loginForm.email}
                onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                placeholder="hospital@lifeflow.org"
              />
            </label>

            <label>
              Password *
              <div className="password-wrap">
                <input
                  type={showPass ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={loginForm.password}
                  onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                  placeholder="Enter hospital password"
                />
                <button
                  type="button"
                  className="pass-toggle"
                  aria-pressed={showPass}
                  aria-label={showPass ? "Hide password" : "Show password"}
                  onClick={() => setShowPass((v) => !v)}
                >
                  {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </label>

            <div className="demo-quick-box">
              <span>Quick fill verified hospital demo:</span>
              <div className="demo-quick-row">
                <button
                  type="button"
                  className="pill-btn"
                  onClick={() => setLoginForm({ email: "hospital@lifeflow.org", password: "LifeFlow#2026!" })}
                >
                  Apollo City Blood Bank
                </button>
                <button
                  type="button"
                  className="pill-btn"
                  onClick={() => setLoginForm({ email: "sahyadri@lifeflow.org", password: "LifeFlow#2026!" })}
                >
                  Sahyadri Trauma Center
                </button>
              </div>
            </div>

            <button type="submit" className="btn-primary full-btn" disabled={submitting}>
              {submitting ? <Loader2 size={16} className="spin" /> : <ShieldCheck size={16} />}
              {submitting ? "Verifying hospital..." : "Enter Hospital Command Shell"}
            </button>
          </form>
        ) : (
          <form className="modal-form" onSubmit={handleRegister}>
            <div className="form-two">
              <label>
                Hospital / Blood Bank name *
                <input
                  type="text"
                  required
                  minLength={3}
                  value={regForm.hospitalName}
                  onChange={(e) => setRegForm({ ...regForm, hospitalName: e.target.value })}
                  placeholder="City Trauma Blood Bank"
                />
              </label>
              <label>
                Clinical License / Reg No. *
                <input
                  type="text"
                  required
                  minLength={4}
                  value={regForm.hospitalLicenseNo}
                  onChange={(e) => setRegForm({ ...regForm, hospitalLicenseNo: e.target.value })}
                  placeholder="BB-MH-2026-041"
                />
              </label>
            </div>

            <div className="form-two">
              <label>
                Official email *
                <input
                  type="email"
                  required
                  value={regForm.email}
                  onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                  placeholder="bloodbank@hospital.org"
                />
              </label>
              <label>
                Official mobile (10 digits) *
                <input
                  type="tel"
                  inputMode="numeric"
                  required
                  maxLength={10}
                  pattern="[6-9]\d{9}"
                  value={regForm.phone}
                  onChange={(e) => setRegForm({ ...regForm, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })}
                  placeholder="9876543210"
                />
              </label>
            </div>

            <label>
              Street address *
              <input
                type="text"
                required
                minLength={5}
                value={regForm.address}
                onChange={(e) => setRegForm({ ...regForm, address: e.target.value })}
                placeholder="Medical Square, Landmark"
              />
            </label>

            <div className="form-two">
              <label>
                City *
                <input
                  type="text"
                  required
                  value={regForm.city}
                  onChange={(e) => setRegForm({ ...regForm, city: e.target.value })}
                  placeholder="Mumbai"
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
                  value={regForm.pincode}
                  onChange={(e) => setRegForm({ ...regForm, pincode: e.target.value.replace(/\D/g, "").slice(0, 6) })}
                  placeholder="400020"
                />
              </label>
            </div>

            <label>
              Create password (min 10 chars) *
              <input
                type="password"
                required
                minLength={10}
                value={regForm.password}
                onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                placeholder="Strong clinical account password"
              />
            </label>

            <button type="submit" className="btn-primary full-btn" disabled={submitting}>
              {submitting ? <Loader2 size={16} className="spin" /> : <CheckCircle2 size={16} />}
              {submitting ? "Submitting application..." : "Submit for Admin Approval"}
            </button>
          </form>
        )}

        <button type="button" className="admin-back-link" onClick={onExit}>
          <ArrowLeft size={14} /> Return to Public Donor / Seeker Network
        </button>
      </div>
    </div>
  );
}
