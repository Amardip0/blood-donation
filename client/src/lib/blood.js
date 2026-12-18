export const groups = ["O-", "O+", "A-", "A+", "B-", "B+", "AB-", "AB+"];
export const MIN_DONOR_WEIGHT_KG = 50;
export const MIN_DONOR_AGE = 18;
export const MAX_DONOR_AGE = 65;

export function isValidPersonName(value) {
  const s = String(value || "").trim();
  if (s.length < 2 || s.length > 100) return false;
  if (/\d/.test(s)) return false;
  if (!/^[A-Za-z][A-Za-z\s.'-]{1,99}$/.test(s)) return false;
  return (s.match(/[A-Za-z]/g) || []).length >= 2;
}

export function sanitizePersonNameInput(value) {
  return String(value || "").replace(/[^A-Za-z\s.'-]/g, "");
}

export function extractMobile10(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return digits.slice(0, 10);
}

export function isValidMobile10(value) {
  const d = extractMobile10(value);
  return /^[6-9]\d{9}$/.test(d) && !/^(\d)\1{9}$/.test(d);
}

export function isValidPincode6(value) {
  return /^[1-9]\d{5}$/.test(String(value || "").trim());
}

export function isValidBloodPressure(value) {
  const match = String(value || "").trim().match(/^(\d{2,3})\s*\/\s*(\d{2,3})$/);
  if (!match) return false;
  const sys = Number(match[1]);
  const dia = Number(match[2]);
  return sys >= 70 && sys <= 220 && dia >= 40 && dia <= 130 && sys > dia;
}

const donate = {
  "O-": groups,
  "O+": ["O+", "A+", "B+", "AB+"],
  "A-": ["A-", "A+", "AB-", "AB+"],
  "A+": ["A+", "AB+"],
  "B-": ["B-", "B+", "AB-", "AB+"],
  "B+": ["B+", "AB+"],
  "AB-": ["AB-", "AB+"],
  "AB+": ["AB+"]
};

export const canDonateTo = (donor, recipient) => Boolean(donate[donor]?.includes(recipient));
export const compatibleDonors = (recipient) => groups.filter((donor) => canDonateTo(donor, recipient));
export const compatibleRecipients = (donor) => donate[donor] || [];

export function toneForGroup(group) {
  if (!group) return "red";
  if (group.startsWith("O")) return "red";
  if (group.startsWith("A") && !group.startsWith("AB")) return "blue";
  if (group.startsWith("B")) return "violet";
  return "green";
}

export const STATUS_LABELS = {
  pending: "Pending match",
  partially_matched: "Partially matched",
  matched: "Matched",
  donor_en_route: "Donor en route",
  fulfilled: "Fulfilled",
  cancelled: "Cancelled",
  scheduled: "Scheduled",
  checked_in: "Checked in",
  quarantine_pending: "Quarantine (TTI pending)",
  completed: "Completed",
  rejected: "TTI rejected"
};

export const URGENCY_LABELS = {
  normal: "Normal",
  urgent: "Urgent",
  critical: "Critical"
};

export function formatRequestStatus(r) {
  if (!r) return "";
  const reqUnits = r.unitsRequired || r.units || 1;
  const pledged = r.unitsPledged || 0;
  if (r.status === "partially_matched") {
    return `Partially Matched (${pledged}/${reqUnits} units)`;
  }
  return STATUS_LABELS[r.status] || r.status;
}

export function toWhatsAppUrl(phone, text = "") {
  const digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return "";
  const withCountry = digits.length === 10 ? `91${digits}` : digits;
  const q = text ? `?text=${encodeURIComponent(text)}` : "";
  return `https://wa.me/${withCountry}${q}`;
}

export function toTelUrl(phone) {
  const clean = String(phone || "").replace(/[^\d+]/g, "");
  return clean ? `tel:${clean}` : "";
}

export function formatDateTime(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(d);
}

export function formatDate(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(d);
}
