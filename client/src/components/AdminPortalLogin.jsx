import { useState } from "react";
import { ArrowLeft, Eye, EyeOff, Loader2, Lock, ShieldCheck } from "lucide-react";
import { api, setAccessToken } from "../lib/api";
import { PixelBloodDrop } from "./PixelIcons";

export default function AdminPortalLogin({ onSuccess, onExit }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await api("/admin/login", {
        method: "POST",
        skipRefresh: true,
        body: JSON.stringify({ email, password })
      });
      if (res.adminToken) setAccessToken(res.adminToken);
      onSuccess(res.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="app dark admin-portal-shell">
      <div className="hero-orb orb-a" aria-hidden="true" />
      <div className="hero-orb orb-b" aria-hidden="true" />

      <div className="admin-portal-card pixel-dots">
        <div className="admin-portal-head">
          <span className="brand-mark">
            <ShieldCheck size={22} />
          </span>
          <div>
            <span className="eyebrow">
              <PixelBloodDrop size={11} /> RESTRICTED ACCESS
            </span>
            <h1>LifeFlow Admin Portal</h1>
          </div>
        </div>

        <p className="admin-portal-sub">
          Protected administrative gateway. Sessions expire automatically on inactivity and failed attempts are rate-limited.
        </p>

        <form className="modal-form" onSubmit={handleSubmit}>
          {error && <div className="form-alert error" role="alert">{error}</div>}

          <label>
            Administrator email *
            <input
              type="email"
              required
              autoComplete="username"
              autofocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@lifeflow.org"
            />
          </label>

          <label>
            Password *
            <div className="password-wrap">
              <input
                type={showPass ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter administrator password"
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

          <button type="submit" className="btn-primary full-btn" disabled={submitting}>
            {submitting ? <Loader2 size={16} className="spin" /> : <Lock size={16} />}
            {submitting ? "Verifying privileges..." : "Authenticate to Admin Console"}
          </button>
        </form>

        <button type="button" className="admin-back-link" onClick={onExit}>
          <ArrowLeft size={14} /> Return to LifeFlow Public Network
        </button>
      </div>
    </div>
  );
}
