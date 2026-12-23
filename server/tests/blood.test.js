import test from "node:test";
import assert from "node:assert/strict";
import {
  BLOOD_GROUPS,
  canDonateTo,
  canReceiveFrom,
  getCompatibleDonorsFor,
  isDonationEligible,
  evaluateDonorEligibility,
  maskPhone,
  isValidPersonName,
  isValidMobile10,
  extractMobile10,
  isValidPincode6,
  isValidBloodPressure,
  sanitizeText,
  sanitizeSearchQuery,
  validateRequisitionSlipUpload
} from "../src/utils/blood.js";
import { assertValidObjectId } from "../src/utils/asyncHandler.js";

test("BLOOD_GROUPS contains all 8 standard ABO/Rh groups", () => {
  assert.deepEqual(BLOOD_GROUPS, ["O-", "O+", "A-", "A+", "B-", "B+", "AB-", "AB+"]);
});

test("Universal donor (O-) and universal recipient (AB+) compatibility", () => {
  for (const recipient of BLOOD_GROUPS) {
    assert.equal(canDonateTo("O-", recipient), true);
    assert.equal(canReceiveFrom("AB+", recipient), true);
  }
  assert.deepEqual(getCompatibleDonorsFor("O-"), ["O-"]);
  assert.deepEqual(getCompatibleDonorsFor("AB+"), BLOOD_GROUPS);
  assert.equal(canDonateTo("A+", "O-"), false);
  assert.equal(canDonateTo("B+", "A+"), false);
});

test("Gender-based donation cooldown: 90 days male, 120 days female", () => {
  const now = new Date("2026-12-18T12:00:00Z");
  assert.equal(isDonationEligible(null, "male", now).eligible, true);

  const days95Ago = new Date(now.getTime() - 95 * 86400000);
  const maleRes = isDonationEligible(days95Ago, "male", now);
  assert.equal(maleRes.eligible, true);
  assert.equal(maleRes.cooldownDays, 90);
  assert.equal(maleRes.daysRemaining, 0);

  const femaleRes = isDonationEligible(days95Ago, "female", now);
  assert.equal(femaleRes.eligible, false);
  assert.equal(femaleRes.cooldownDays, 120);
  assert.equal(femaleRes.daysRemaining, 25);

  const days120Ago = new Date(now.getTime() - 120 * 86400000);
  assert.equal(isDonationEligible(days120Ago, "female", now).eligible, true);
});

test("evaluateDonorEligibility checks weight, bloodGroup, surgery/tattoo flag, and suspension", () => {
  const now = new Date("2026-12-18T12:00:00Z");
  assert.equal(evaluateDonorEligibility({ bloodGroup: "O+", weightKg: 60 }, now).eligible, true);
  assert.equal(evaluateDonorEligibility({ bloodGroup: "O+", weightKg: 45 }, now).eligible, false);
  assert.equal(evaluateDonorEligibility({ weightKg: 60 }, now).eligible, false);
  assert.equal(evaluateDonorEligibility({ bloodGroup: "O+", weightKg: 60, suspended: true }, now).eligible, false);
  assert.equal(
    evaluateDonorEligibility({ bloodGroup: "O+", weightKg: 60, medicalHistory: { recentSurgeryOrTattoo: true } }, now).eligible,
    false
  );
});

test("maskPhone protects donor phone numbers for guests", () => {
  assert.equal(maskPhone("+91 98200 30021"), "98XXXXXX21");
  assert.equal(maskPhone("9876543210"), "98XXXXXX10");
  assert.equal(maskPhone(""), "Contact via request");
});

test("assertValidObjectId rejects malformed IDs with status 400", () => {
  assert.doesNotThrow(() => assertValidObjectId("507f1f77bcf86cd799439011"));
  assert.throws(
    () => assertValidObjectId("not-an-id", "request ID"),
    (err) => err.status === 400 && err.message === "Invalid request ID"
  );
});

import jwt from "jsonwebtoken";
import { requireAdmin } from "../src/middleware/auth.js";

test("requireAdmin rejects normal user token with 403 Forbidden", async () => {
  process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "test_secret_123";
  const normalToken = jwt.sign({ sub: "507f1f77bcf86cd799439011", role: "donor", tokenType: "user" }, process.env.JWT_ACCESS_SECRET);
  let statusCode = 200;
  let body = null;
  const req = { cookies: { lf_access: normalToken }, headers: {} };
  const res = {
    status(code) { statusCode = code; return this; },
    json(payload) { body = payload; return this; }
  };
  await requireAdmin(req, res, () => {});
  assert.equal(statusCode, 403);
  assert.equal(body?.message, "Administrator privileges required");
});

import { requireHospital } from "../src/middleware/auth.js";

test("requireHospital rejects normal user token with 403 Forbidden", async () => {
  process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "test_secret_123";
  const normalToken = jwt.sign({ sub: "507f1f77bcf86cd799439011", role: "donor", tokenType: "user" }, process.env.JWT_ACCESS_SECRET);
  let statusCode = 200;
  let body = null;
  const req = { cookies: { lf_access: normalToken }, headers: {} };
  const res = {
    status(code) { statusCode = code; return this; },
    json(payload) { body = payload; return this; }
  };
  await requireHospital(req, res, () => {});
  assert.equal(statusCode, 403);
  assert.equal(body?.message, "Hospital partner privileges required");
});

test("Strict form validators reject invalid names, mobile lengths, pincodes, and BP", () => {
  assert.equal(isValidPersonName("Aarav R. Sharma"), true);
  assert.equal(isValidPersonName("Aarav123"), false);
  assert.equal(isValidPersonName("Dr@Test"), false);
  assert.equal(isValidPersonName("A"), false);

  assert.equal(isValidMobile10("9876543210"), true);
  assert.equal(isValidMobile10("+91 98200 30021"), true);
  assert.equal(extractMobile10("+91 98200 30021"), "9820030021");
  assert.equal(isValidMobile10("987654321"), false);
  assert.equal(isValidMobile10("98765432101"), false);
  assert.equal(isValidMobile10("9999999999"), false);
  assert.equal(isValidMobile10("5123456789"), false);

  assert.equal(isValidPincode6("400001"), true);
  assert.equal(isValidPincode6("040001"), false);
  assert.equal(isValidPincode6("40001"), false);

  assert.equal(isValidBloodPressure("120/80"), true);
  assert.equal(isValidBloodPressure("80/120"), false);
  assert.equal(isValidBloodPressure("abc"), false);
});

test("evaluateDonorEligibility lists detailed reasons when donor is medically unfit", () => {
  const now = new Date("2026-12-18T12:00:00Z");
  const unfit = evaluateDonorEligibility({
    bloodGroup: "O+",
    age: 16,
    weightKg: 42,
    medicalHistory: { recentSurgeryOrTattoo: true, chronicConditions: "Active tuberculosis" }
  }, now);
  assert.equal(unfit.eligible, false);
  assert.equal(unfit.ineligibleReasons.length >= 4, true);
  assert.ok(unfit.ineligibleReasons.some((r) => r.includes("18–65")));
  assert.ok(unfit.ineligibleReasons.some((r) => r.includes("50 kg")));
});

test("File upload validator blocks SVG/PHP/JS payloads and spoofed headers while allowing real PNG", () => {
  const realPngB64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]).toString("base64");
  assert.equal(validateRequisitionSlipUpload(`data:image/png;base64,${realPngB64}`, "slip.png").valid, true);
  assert.equal(validateRequisitionSlipUpload(`data:image/png;base64,${realPngB64}`, "shell.php").valid, false);
  assert.equal(validateRequisitionSlipUpload(`data:image/png;base64,${realPngB64}`, "vector.svg").valid, false);
  assert.equal(validateRequisitionSlipUpload("data:image/svg+xml;base64,PHN2Zz4=", "xss.svg").valid, false);
  const spoofedPhp = Buffer.from("<?php system($_GET['c']); ?>").toString("base64");
  assert.equal(validateRequisitionSlipUpload(`data:image/png;base64,${spoofedPhp}`, "fake.png").valid, false);
});

test("Sanitizers strip HTML tags and MongoDB $ operators cleanly", () => {
  assert.equal(sanitizeText("<b>Hello</b> <script>alert(1)</script> World"), "Hello alert(1) World");
  assert.equal(sanitizeSearchQuery("Mumbai $ne <>"), "Mumbai ne");
});

import { normalizeFromHeader } from "../src/services/email.js";

test("normalizeFromHeader repairs malformed MAIL_FROM formats for Resend", () => {
  assert.equal(
    normalizeFromHeader('"LifeFlow Blood Network" <alerts@amardip.me>'),
    "LifeFlow Blood Network <alerts@amardip.me>"
  );
  assert.equal(
    normalizeFromHeader("MAIL_FROM=LifeFlow Blood Network <alerts@amardip.me>"),
    "LifeFlow Blood Network <alerts@amardip.me>"
  );
  assert.equal(
    normalizeFromHeader("LifeFlow Blood Network alerts@amardip.me"),
    "LifeFlow Blood Network <alerts@amardip.me>"
  );
  assert.equal(
    normalizeFromHeader("LifeFlow Blood Network < alerts@amardip.me >"),
    "LifeFlow Blood Network <alerts@amardip.me>"
  );
  assert.equal(
    normalizeFromHeader("[alerts@amardip.me](mailto:alerts@amardip.me)"),
    "alerts@amardip.me"
  );
  assert.equal(
    normalizeFromHeader("LifeFlow Blood Network", "LifeFlow Blood Network <onboarding@resend.dev>"),
    "LifeFlow Blood Network <onboarding@resend.dev>"
  );
});
