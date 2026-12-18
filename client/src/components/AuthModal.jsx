import { useState, useEffect } from "react";
import { ArrowUpRight, Eye, EyeOff, KeyRound, Loader2, MailCheck } from "lucide-react";
import ModalDialog from "./ModalDialog";
import { api, setAccessToken } from "../lib/api";
import {
  extractMobile10,
  groups,
  isValidMobile10,
  isValidPersonName,
  isValidPincode6,
  sanitizePersonNameInput
} from "../lib/blood";

export default function AuthModal({
  open,
  initialMode = "login",
  defaultRole = "donor",
  onClose,
  onSuccess,
  onOpenHospitalPortal,
  onNotice
}) {
  const [mode, setMode] = useState(initialMode); // login | register | forgot | reset
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    role: defaultRole,
    gender: "male",
    age: "",
    bloodGroup: "O+",
    phone: "",
    address: "",
    city: "",
    pincode: "",
    hospitalName: "",
    weightKg: "",
    otp: ""
  });

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError("");
      setInfo("");
      setShowPass(false);
      setForm((prev) => ({ ...prev, role: defaultRole || prev.role }));
    }
  }, [open, initialMode, defaultRole]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setInfo("");
    setSubmitting(true);
    try {
      if (mode === "login") {
        const res = await api("/auth/login", {
          method: "POST",
          body: JSON.stringify({ email: form.email, password: form.password })
        });
        if (res.accessToken) setAccessToken(res.accessToken);
        onSuccess(res.user);
        onNotice(`Welcome back, ${res.user.name}!`);
        onClose();
      } else if (mode === "register") {
        if (!isValidPersonName(form.name)) {
          setError("Full name must contain letters only (no numbers or symbols, min 2 characters).");
          setSubmitting(false);
          return;
        }
        if (!isValidMobile10(form.phone)) {
          setError("Mobile number must be strictly 10 digits (starting with 6–9).");
          setSubmitting(false);
          return;
        }
        if (form.pincode.trim() && !isValidPincode6(form.pincode)) {
          setError("Pincode must be a valid 6-digit Indian postal code.");
          setSubmitting(false);
          return;
        }
        if (form.role === "donor") {
          if (!form.age || Number(form.age) < 12 || Number(form.age) > 100) {
            setError("Enter a valid age (years) for donor eligibility evaluation.");
            setSubmitting(false);
            return;
          }
          if (!form.weightKg || Number(form.weightKg) < 30 || Number(form.weightKg) > 300) {
            setError("Enter your body weight in kg (minimum 50 kg required to donate).");
            setSubmitting(false);
            return;
          }
        }
        const payload = {
          name: form.name.trim(),
          email: form.email,
          password: form.password,
          role: form.role,
          gender: form.gender,
          age: form.age ? Number(form.age) : undefined,
          phone: extractMobile10(form.phone),
          address: form.address,
          city: form.city,
          pincode: form.pincode.trim(),
          hospitalName: form.role === "hospital" ? form.hospitalName || form.name : undefined,
          bloodGroup: form.role === "hospital" ? undefined : form.bloodGroup,
          weightKg: form.role === "donor" && form.weightKg ? Number(form.weightKg) : undefined
        };
        const res = await api("/auth/register", {
          method: "POST",
          body: JSON.stringify(payload)
        });
        if (res.accessToken) setAccessToken(res.accessToken);
        onSuccess(res.user);
        onNotice(`Account created! Welcome to LifeFlow, ${res.user.name}.`);
        onClose();
      } else if (mode === "forgot") {
        const res = await api("/auth/forgot-password", {
          method: "POST",
          body: JSON.stringify({ email: form.email })
        });
        setInfo(res.message);
        setMode("reset");
      } else if (mode === "reset") {
        const res = await api("/auth/reset-password", {
          method: "POST",
          body: JSON.stringify({ email: form.email, otp: form.otp.trim(), password: form.password })
        });
        setInfo(res.message);
        setForm((f) => ({ ...f, otp: "", password: "" }));
        setMode("login");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const titles = {
    login: "Sign in to LifeFlow",
    register: "Join the LifeFlow network",
    forgot: "Reset your password",
    reset: "Enter verification code"
  };

  return (
    <ModalDialog open={open} onClose={onClose} title={titles[mode]}>
      <form onSubmit={handleSubmit} className="modal-form">
        {error && <div className="form-alert error" role="alert">{error}</div>}
        {info && <div className="form-alert info" role="status">{info}</div>}

        {mode === "register" && (
          <>
            <div className="form-two">
              <label>
                Full name *
                <input
                  type="text"
                  name="name"
                  required
                  minLength={2}
                  maxLength={100}
                  autoComplete="name"
                  autofocus
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: sanitizePersonNameInput(e.target.value) })}
                  placeholder="Aarav Sharma (letters only)"
                />
              </label>
              <label>
                Account type *
                <select
                  name="role"
                  value={form.role === "hospital" ? "donor" : form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                >
                  <option value="donor">Blood Donor</option>
                  <option value="seeker">Patient / Seeker</option>
                </select>
              </label>
            </div>

            {(
              <div className="form-two">
                <label>
                  Blood group *
                  <select
                    name="bloodGroup"
                    value={form.bloodGroup}
                    onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}
                  >
                    {groups.map((g) => <option key={g} value={g}>{g}</option>)}
                  </select>
                </label>
                {form.role === "donor" ? (
                  <label>
                    Gender (cooldown rule)
                    <select
                      name="gender"
                      value={form.gender}
                      onChange={(e) => setForm({ ...form, gender: e.target.value })}
                    >
                      <option value="male">Male (90d)</option>
                      <option value="female">Female (120d)</option>
                      <option value="other">Other (90d)</option>
                    </select>
                  </label>
                ) : (
                  <label>
                    Mobile (10 digits) *
                    <input
                      type="tel"
                      name="phone"
                      inputMode="numeric"
                      required
                      maxLength={10}
                      pattern="[6-9]\d{9}"
                      autoComplete="tel"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })}
                      placeholder="9876543210"
                    />
                  </label>
                )}
              </div>
            )}

            {form.role === "donor" && (
              <div className="form-two">
                <label>
                  Age (years, 18–65 fit) *
                  <input
                    type="number"
                    name="age"
                    required
                    min={12}
                    max={100}
                    value={form.age}
                    onChange={(e) => setForm({ ...form, age: e.target.value })}
                    placeholder="e.g. 26"
                  />
                </label>
                <label>
                  Weight (kg, min 50 fit) *
                  <input
                    type="number"
                    name="weightKg"
                    required
                    min={30}
                    max={300}
                    value={form.weightKg}
                    onChange={(e) => setForm({ ...form, weightKg: e.target.value })}
                    placeholder="Min 50 kg"
                  />
                </label>
              </div>
            )}

            <div className="form-two">
              {form.role !== "seeker" && (
                <label>
                  Mobile (10 digits) *
                  <input
                    type="tel"
                    name="phone"
                    inputMode="numeric"
                    required
                    maxLength={10}
                    pattern="[6-9]\d{9}"
                    autoComplete="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })}
                    placeholder="9876543210"
                  />
                </label>
              )}
              <label>
                Pincode (6 digits)
                <input
                  type="text"
                  name="pincode"
                  inputMode="numeric"
                  maxLength={6}
                  pattern="[1-9]\d{5}"
                  value={form.pincode}
                  onChange={(e) => setForm({ ...form, pincode: e.target.value.replace(/\D/g, "").slice(0, 6) })}
                  placeholder="400001"
                />
              </label>
            </div>

            <div className="form-two">
              <label>
                City
                <input
                  type="text"
                  name="city"
                  maxLength={100}
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  placeholder="e.g. Mumbai"
                />
              </label>
              <label>
                Street / Area address
                <input
                  type="text"
                  name="address"
                  autoComplete="street-address"
                  maxLength={300}
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="Area, landmark"
                />
              </label>
            </div>
          </>
        )}

        <label>
          Email address *
          <input
            type="email"
            name="email"
            required
            autoComplete={mode === "login" ? "username" : "email"}
            autoCapitalize="none"
            spellCheck={false}
            autofocus={mode !== "register"}
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="you@example.com"
          />
        </label>

        {mode === "reset" && (
          <label>
            6-digit email OTP *
            <input
              type="text"
              name="otp"
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              value={form.otp}
              onChange={(e) => setForm({ ...form, otp: e.target.value.replace(/\D/g, "") })}
              placeholder="123456"
            />
          </label>
        )}

        {mode !== "forgot" && (
          <label>
            {mode === "reset" ? "New password *" : "Password *"}
            <div className="password-wrap">
              <input
                type={showPass ? "text" : "password"}
                name="password"
                required
                minLength={mode === "login" ? 1 : 10}
                maxLength={128}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder={mode === "login" ? "Enter your password" : "At least 10 characters"}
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
            {mode !== "login" && <span className="field-hint">Use at least 10 characters.</span>}
          </label>
        )}

        {mode === "login" && (
          <div className="demo-quick-box">
            <span>Quick demo fill (public users):</span>
            <div className="demo-quick-row">
              <button
                type="button"
                className="pill-btn"
                onClick={() => setForm((f) => ({ ...f, email: "donor@lifeflow.org", password: "LifeFlow#2026!" }))}
              >
                Demo Donor
              </button>
              <button
                type="button"
                className="pill-btn"
                onClick={() => setForm((f) => ({ ...f, email: "seeker@lifeflow.org", password: "LifeFlow#2026!" }))}
              >
                Demo Seeker
              </button>
            </div>
          </div>
        )}

        {onOpenHospitalPortal && (
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              onClose();
              onOpenHospitalPortal();
            }}
          >
            Blood Bank / Hospital Partner? Open Hospital Portal →
          </button>
        )}

        <button className="btn-primary full-btn" type="submit" disabled={submitting}>
          {submitting ? <Loader2 size={16} className="spin" /> : mode === "forgot" ? <MailCheck size={16} /> : mode === "reset" ? <KeyRound size={16} /> : <ArrowUpRight size={16} />}
          {submitting
            ? "Please wait..."
            : mode === "login"
              ? "Sign in securely"
              : mode === "register"
                ? "Create account"
                : mode === "forgot"
                  ? "Send 6-digit OTP"
                  : "Reset password"}
        </button>

        <div className="auth-links">
          {mode === "login" && (
            <>
              <button type="button" className="link-btn" onClick={() => { setError(""); setMode("forgot"); }}>
                Forgot password?
              </button>
              <span className="form-switch">
                New to LifeFlow?{" "}
                <button type="button" onClick={() => { setError(""); setMode("register"); }}>Create account</button>
              </span>
            </>
          )}
          {mode === "register" && (
            <span className="form-switch">
              Already registered?{" "}
              <button type="button" onClick={() => { setError(""); setMode("login"); }}>Sign in</button>
            </span>
          )}
          {(mode === "forgot" || mode === "reset") && (
            <span className="form-switch">
              Remembered your password?{" "}
              <button type="button" onClick={() => { setError(""); setMode("login"); }}>Back to sign in</button>
            </span>
          )}
        </div>
      </form>
    </ModalDialog>
  );
}
