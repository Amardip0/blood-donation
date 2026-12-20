export const BLOOD_GROUPS = ["O-", "O+", "A-", "A+", "B-", "B+", "AB-", "AB+"];
export const MIN_DONOR_WEIGHT_KG = 50;
export const MIN_DONOR_AGE = 18;
export const MAX_DONOR_AGE = 65;
export const MIN_HEMOGLOBIN_GDL = 12.5;
export const MALE_COOLDOWN_DAYS = 90;
export const FEMALE_COOLDOWN_DAYS = 120;

export const DISQUALIFYING_CONDITION_REGEX = /\b(hiv|aids|hepatitis|hep\s*[bc]|cancer|leukemia|lymphoma|heart\s*disease|cardiac|stroke|kidney\s*failure|dialysis|epilepsy|seizure|tuberculosis|tb|malaria|hemophilia|bleeding\s*disorder)\b/i;

export function isValidPersonName(value) {
  const s = String(value || "").trim();
  if (s.length < 2 || s.length > 100) return false;
  if (/\d/.test(s)) return false;
  if (!/^[A-Za-z][A-Za-z\s.'-]{1,99}$/.test(s)) return false;
  return (s.match(/[A-Za-z]/g) || []).length >= 2;
}

export function extractMobile10(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return digits;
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

const DONATE_TO = {
  "O-": ["O-", "O+", "A-", "A+", "B-", "B+", "AB-", "AB+"],
  "O+": ["O+", "A+", "B+", "AB+"],
  "A-": ["A-", "A+", "AB-", "AB+"],
  "A+": ["A+", "AB+"],
  "B-": ["B-", "B+", "AB-", "AB+"],
  "B+": ["B+", "AB+"],
  "AB-": ["AB-", "AB+"],
  "AB+": ["AB+"]
};

export const canDonateTo = (donor, recipient) => Boolean(DONATE_TO[donor]?.includes(recipient));
export const canReceiveFrom = (recipient, donor) => canDonateTo(donor, recipient);
export const getCompatibleDonorsFor = (recipient) => BLOOD_GROUPS.filter((donor) => canDonateTo(donor, recipient));

export function getCooldownDays(gender) {
  return gender === "female" ? FEMALE_COOLDOWN_DAYS : MALE_COOLDOWN_DAYS;
}

export function isDonationEligible(lastDonationAt, genderOrNow = "male", maybeNow = new Date()) {
  const gender = genderOrNow instanceof Date ? "male" : (genderOrNow || "male");
  const now = genderOrNow instanceof Date ? genderOrNow : maybeNow;
  const cooldownDays = getCooldownDays(gender);

  if (!lastDonationAt) {
    return { eligible: true, daysRemaining: 0, cooldownDays, nextEligibleAt: null };
  }
  const last = new Date(lastDonationAt);
  if (Number.isNaN(last.getTime())) {
    return { eligible: true, daysRemaining: 0, cooldownDays, nextEligibleAt: null };
  }
  const elapsedMs = now.getTime() - last.getTime();
  const days = Math.floor(elapsedMs / 86400000);
  const daysRemaining = Math.max(0, cooldownDays - days);
  const nextEligibleAt = daysRemaining > 0 ? new Date(last.getTime() + cooldownDays * 86400000) : null;
  return { eligible: days >= cooldownDays, daysRemaining, cooldownDays, nextEligibleAt };
}

export function evaluateDonorEligibility(user, now = new Date()) {
  const gender = user?.gender || "male";
  const cooldown = isDonationEligible(user?.lastDonationAt, gender, now);
  const hasBloodGroup = BLOOD_GROUPS.includes(user?.bloodGroup);
  const weightProvided = user?.weightKg !== null && user?.weightKg !== undefined && user?.weightKg !== "";
  const weightOk = weightProvided && Number(user.weightKg) >= MIN_DONOR_WEIGHT_KG;
  const ageProvided = user?.age !== null && user?.age !== undefined && user?.age !== "";
  const ageNum = ageProvided ? Number(user.age) : null;
  const ageOk = !ageProvided || (ageNum >= MIN_DONOR_AGE && ageNum <= MAX_DONOR_AGE);
  const noRecentSurgeryOrTattoo = !user?.medicalHistory?.recentSurgeryOrTattoo;
  const chronicText = `${user?.medicalHistory?.chronicConditions || ""} ${user?.medicalHistory?.medications || ""}`.trim();
  const chronicOk = !DISQUALIFYING_CONDITION_REGEX.test(chronicText);
  const ttiRejected = Array.isArray(user?.donationRecords)
    && user.donationRecords.some((r) => r.testingStatus === "rejected" && r.screeningResult !== "deferred");
  const ttiClear = !ttiRejected;
  const notSuspended = !user?.suspended;

  const ineligibleReasons = [];
  if (!notSuspended) ineligibleReasons.push("Account is currently suspended by administrator.");
  if (!hasBloodGroup) ineligibleReasons.push("Blood group is missing from your donor profile.");
  if (!ageOk) ineligibleReasons.push(`Donor age must be ${MIN_DONOR_AGE}–${MAX_DONOR_AGE} years (recorded: ${ageNum} yrs).`);
  if (!weightProvided) {
    ineligibleReasons.push(`Body weight is required (minimum ${MIN_DONOR_WEIGHT_KG} kg to donate safely).`);
  } else if (Number(user.weightKg) < MIN_DONOR_WEIGHT_KG) {
    ineligibleReasons.push(`Weight ${user.weightKg} kg is below the minimum ${MIN_DONOR_WEIGHT_KG} kg requirement.`);
  }
  if (!cooldown.eligible) {
    const nextDateLabel = cooldown.nextEligibleAt ? cooldown.nextEligibleAt.toISOString().slice(0, 10) : "later";
    ineligibleReasons.push(`${cooldown.cooldownDays}-day recovery cooldown active: ${cooldown.daysRemaining} day(s) remaining (next eligible ${nextDateLabel}).`);
  }
  if (!noRecentSurgeryOrTattoo) {
    ineligibleReasons.push("Recent surgery or tattoo within the last 6 months flagged in Medical History.");
  }
  if (!chronicOk) {
    ineligibleReasons.push("Medical History lists a disqualifying chronic condition or high-risk medication.");
  }
  if (!ttiClear) {
    ineligibleReasons.push("Previous lab TTI screening flagged reactive/rejected; blood bank clearance required.");
  }

  return {
    eligible: ineligibleReasons.length === 0,
    ineligibleReasons,
    cooldownEligible: cooldown.eligible,
    daysRemaining: cooldown.daysRemaining,
    cooldownDays: cooldown.cooldownDays,
    nextEligibleAt: cooldown.nextEligibleAt,
    weightOk,
    ageOk,
    hasBloodGroup,
    noRecentSurgeryOrTattoo,
    chronicOk,
    ttiClear,
    notSuspended,
    gender
  };
}

export function maskPhone(phone) {
  const raw = String(phone || "").trim();
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "Contact via request";
  const local = digits.length > 10 ? digits.slice(-10) : digits;
  if (local.length <= 4) return "X".repeat(local.length);
  return `${local.slice(0, 2)}${"X".repeat(local.length - 4)}${local.slice(-2)}`;
}

export function normalizePhoneDigits(phone) {
  return String(phone || "").replace(/\D/g, "");
}

export function sanitizeText(value, maxLen = 300) {
  return String(value || "")
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export function sanitizeSearchQuery(value, maxLen = 100) {
  return String(value || "")
    .replace(/[\u0000-\u001F\u007F$<>]/g, "")
    .trim()
    .slice(0, maxLen);
}

const BLOCKED_UPLOAD_EXT_RX = /\.(php\d*|phtml|js|mjs|cjs|ts|sh|bash|zsh|bat|cmd|exe|dll|msi|ps1|py|pl|rb|svg|html|htm|xhtml|xml)$/i;
const ALLOWED_UPLOAD_EXT_RX = /\.(png|jpe?g|webp)$/i;

export function validateRequisitionSlipUpload(value, filename = "") {
  if (!value) return { valid: true };
  if (typeof value !== "string") {
    return { valid: false, message: "Invalid requisition slip format." };
  }

  if (filename) {
    const cleanName = String(filename).trim();
    if (BLOCKED_UPLOAD_EXT_RX.test(cleanName) || !ALLOWED_UPLOAD_EXT_RX.test(cleanName)) {
      return { valid: false, message: "Blocked file type. Only .png, .jpg, .jpeg, or .webp images are allowed." };
    }
  }

  const match = value.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    return { valid: false, message: "Requisition slip must be a valid PNG, JPG, or WebP image (SVG/scripts blocked)." };
  }

  const declaredMime = match[1].toLowerCase();
  const b64 = match[2];
  if (b64.length > 900_000) {
    return { valid: false, message: "Requisition slip image must be under 600 KB." };
  }

  const buf = Buffer.from(b64, "base64");
  if (!buf.length || buf.length > 600 * 1024) {
    return { valid: false, message: "Requisition slip image must be under 600 KB." };
  }

  const isPng = buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isJpg = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isWebp = buf.length >= 12 && buf.slice(0, 4).toString("ascii") === "RIFF" && buf.slice(8, 12).toString("ascii") === "WEBP";

  if ((declaredMime === "png" && !isPng) || ((declaredMime === "jpeg" || declaredMime === "jpg") && !isJpg) || (declaredMime === "webp" && !isWebp)) {
    return { valid: false, message: "Uploaded file contents do not match its declared PNG/JPG/WebP image header." };
  }

  return { valid: true };
}
