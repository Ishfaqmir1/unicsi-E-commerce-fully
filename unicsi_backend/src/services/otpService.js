import nodemailer from "nodemailer";
import crypto from "crypto";
import OTP from "../models/OTP.js";
import dotenv from "dotenv";

dotenv.config();

/**
 * Configure the Nodemailer transporter using SMTP credentials
 */
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT),
  secure: false,
  family: 4,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
  dnsOptions: { family: 4 },
});

const DEFAULT_OTP_TTL_MS = 5 * 60 * 1000;
const DEFAULT_RESEND_COOLDOWN_MS = 60 * 1000;
const DEFAULT_OTP_PURPOSE = "signup";
const OTP_KEY_DELIMITER = "::";
const FALLBACK_HASH_SECRET = "otp-fallback-secret-change-me";

const getOtpHashSecret = () =>
  String(process.env.OTP_HASH_SECRET || process.env.JWT_ACCESS_SECRET || FALLBACK_HASH_SECRET);

const normalizeEmail = (email) => String(email || "").trim().toLowerCase();

const parsePositiveInt = (value, fallback) => {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  if (Number.isFinite(parsed) && parsed > 0) {
    return parsed;
  }
  return fallback;
};

const normalizePurpose = (purpose) => {
  const value = String(purpose || DEFAULT_OTP_PURPOSE)
    .trim()
    .toLowerCase();
  return value || DEFAULT_OTP_PURPOSE;
};

const buildOtpKey = (email, purpose = DEFAULT_OTP_PURPOSE) =>
  `${normalizePurpose(purpose)}${OTP_KEY_DELIMITER}${normalizeEmail(email)}`;

const generateNumericOtp = () =>
  Math.floor(100000 + Math.random() * 900000).toString();

const hashOtp = (otp) =>
  crypto
    .createHmac("sha256", getOtpHashSecret())
    .update(String(otp || ""))
    .digest("hex");

const safeEqualHex = (left, right) => {
  const a = Buffer.from(String(left || ""), "utf8");
  const b = Buffer.from(String(right || ""), "utf8");
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
};

const verifyOtpRecordValue = (recordValue, otp) => {
  const hashed = hashOtp(otp);
  if (safeEqualHex(recordValue, hashed)) {
    return true;
  }

  // Backward compatibility with previously stored plaintext OTP rows.
  return String(recordValue || "") === String(otp || "");
};

const otpMailTemplate = ({ heading, intro, otp, ttlMinutes }) => `
  <div style="font-family:Segoe UI,Arial,sans-serif;line-height:1.6;color:#1f2937;">
    <h2 style="margin:0 0 12px;">${heading}</h2>
    <p style="margin:0 0 12px;">${intro}</p>
    <div style="display:inline-block;padding:10px 16px;border-radius:8px;background:#f3f4f6;border:1px solid #e5e7eb;">
      <span style="font-size:28px;letter-spacing:4px;font-weight:700;color:#0f172a;">${otp}</span>
    </div>
    <p style="margin:12px 0 0;">This OTP is valid for ${ttlMinutes} minute${ttlMinutes > 1 ? "s" : ""}.</p>
    <p style="margin:8px 0 0;color:#6b7280;font-size:13px;">If you did not request this, you can ignore this email.</p>
  </div>
`;

const deleteOtpByKey = async (otpKey) => {
  await OTP.destroy({ where: { email: otpKey } });
};

const createOtpRecord = async ({ otpKey, otp, ttlMs }) => {
  const expiresAt = new Date(Date.now() + ttlMs);
  await OTP.create({ email: otpKey, otp: hashOtp(otp), expiresAt });
  return expiresAt;
};

/**
 * Generate and send OTP to user email for signup verification
 * @param {string} email - Email to which OTP should be sent
 */
export const sendOTP = async (email) => {
  const normalizedEmail = normalizeEmail(email);
  const otp = generateNumericOtp();
  const ttlMs = parsePositiveInt(process.env.OTP_TTL_MS, DEFAULT_OTP_TTL_MS);
  const otpKey = buildOtpKey(normalizedEmail, "signup");

  await Promise.all([deleteOtpByKey(otpKey), deleteOtpByKey(normalizedEmail)]);
  await createOtpRecord({ otpKey, otp, ttlMs });

  await transporter.sendMail({
    from: `"Unicsi Verification" <${process.env.SMTP_USER}>`,
    to: normalizedEmail,
    subject: "Email Verification - Unicsi",
    html: otpMailTemplate({
      heading: "Verify Your Email Address",
      intro: "Use the OTP below to complete your signup.",
      otp,
      ttlMinutes: Math.max(1, Math.floor(ttlMs / 60000)),
    }),
  });

  return otp;
};

/**
 * Verify if provided OTP is valid for given email
 * @param {string} email
 * @param {string} otp
 * @param {boolean} consume - if true, delete OTP after successful verification (default: true)
 * @returns {boolean}
 */
export const verifyOTP = async (email, otp, consume = true) => {
  const normalizedEmail = normalizeEmail(email);
  const otpKey = buildOtpKey(normalizedEmail, "signup");
  let record = await OTP.findOne({ where: { email: otpKey } });
  const legacyOtpKey = normalizedEmail;

  if (!record) {
    record = await OTP.findOne({ where: { email: legacyOtpKey } });
  }
  if (!record) return false;

  if (record.expiresAt < new Date()) {
    await Promise.all([deleteOtpByKey(otpKey), deleteOtpByKey(legacyOtpKey)]);
    return false;
  }

  if (!verifyOtpRecordValue(record.otp, otp)) {
    return false;
  }

  if (consume) {
    await Promise.all([deleteOtpByKey(otpKey), deleteOtpByKey(legacyOtpKey)]);
  }
  return true;
};

/**
 * Sends OTP for a scoped purpose (example: forgot-password).
 */
export const sendScopedOTP = async ({
  email,
  purpose,
  subject,
  heading,
  intro,
  ttlMs = parsePositiveInt(process.env.OTP_TTL_MS, DEFAULT_OTP_TTL_MS),
  resendCooldownMs = parsePositiveInt(
    process.env.OTP_RESEND_COOLDOWN_MS,
    DEFAULT_RESEND_COOLDOWN_MS,
  ),
}) => {
  const normalizedEmail = normalizeEmail(email);
  const safeTtlMs = Math.max(60 * 1000, parsePositiveInt(ttlMs, DEFAULT_OTP_TTL_MS));
  const safeCooldownMs = Math.max(
    10 * 1000,
    parsePositiveInt(resendCooldownMs, DEFAULT_RESEND_COOLDOWN_MS),
  );
  const otp = generateNumericOtp();
  const otpKey = buildOtpKey(normalizedEmail, purpose);

  const existingRecord = await OTP.findOne({ where: { email: otpKey } });
  if (existingRecord?.createdAt) {
    const elapsedMs = Date.now() - new Date(existingRecord.createdAt).getTime();
    const remainingMs = safeCooldownMs - elapsedMs;
    if (remainingMs > 0) {
      const retryAfterSeconds = Math.ceil(remainingMs / 1000);
      const error = new Error("Please wait before requesting another OTP.");
      error.code = "OTP_RESEND_COOLDOWN";
      error.retryAfterSeconds = retryAfterSeconds;
      throw error;
    }
  }

  await deleteOtpByKey(otpKey);
  const expiresAt = await createOtpRecord({ otpKey, otp, ttlMs: safeTtlMs });

  await transporter.sendMail({
    from: `"Unicsi Verification" <${process.env.SMTP_USER}>`,
    to: normalizedEmail,
    subject: subject || "OTP Verification - Unicsi",
    html: otpMailTemplate({
      heading: heading || "One Time Password",
      intro: intro || "Use this OTP to continue your request.",
      otp,
      ttlMinutes: Math.max(1, Math.floor(safeTtlMs / 60000)),
    }),
  });

  return {
    expiresAt,
    retryAfterSeconds: Math.ceil(safeCooldownMs / 1000),
  };
};

/**
 * Verify scoped OTP value.
 */
export const verifyScopedOTP = async (email, otp, purpose, consume = true) => {
  const otpKey = buildOtpKey(email, purpose);
  const record = await OTP.findOne({ where: { email: otpKey } });
  if (!record) return false;

  if (record.expiresAt < new Date()) {
    await deleteOtpByKey(otpKey);
    return false;
  }

  const isValid = verifyOtpRecordValue(record.otp, otp);
  if (!isValid) {
    return false;
  }

  if (consume) {
    await deleteOtpByKey(otpKey);
  }

  return true;
};
