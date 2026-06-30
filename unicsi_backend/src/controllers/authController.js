import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { sendOTP, verifyOTP, sendScopedOTP, verifyScopedOTP } from "../services/otpService.js";
import { User } from "../models/User.js";
import { AccessRole, Supplier, SupplierKyc, Reseller } from "../models/index.js";
import { normalizePages } from "../utils/rbac.js";
import sequelize from "../config/database.js";

const ALLOWED_SIGNUP_ROLES = ["RESELLER", "SUPPLIER"];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_MIN_LENGTH = 8;
const FORGOT_PASSWORD_OTP_PURPOSE = "forgot_password";
const FORGOT_PASSWORD_RESET_TOKEN_PURPOSE = "forgot_password_reset";
const FORGOT_PASSWORD_RESET_TOKEN_TTL = String(
  process.env.FORGOT_PASSWORD_RESET_TOKEN_TTL || "15m",
).trim();
const FORGOT_PASSWORD_OTP_TTL_MS = Number.parseInt(
  String(process.env.FORGOT_PASSWORD_OTP_TTL_MS || ""),
  10,
) || 10 * 60 * 1000;
const FORGOT_PASSWORD_RESEND_COOLDOWN_MS = Number.parseInt(
  String(process.env.FORGOT_PASSWORD_RESEND_COOLDOWN_MS || ""),
  10,
) || 60 * 1000;

const RESELLER_LOGIN_ROLES = new Set(["RESELLER", "ADMIN", "KEY_ACCOUNT_MANAGER"]);
const SUPPLIER_LOGIN_ROLES = new Set(["SUPPLIER"]);

const normalizeEmail = (value) => String(value || "").trim().toLowerCase();

const normalizeLoginAs = (value) => String(value || "").trim().toUpperCase();
const EMAIL_NOT_VALID_MESSAGE = "Email not valid";
const ACCOUNT_BLOCKED_CODE = "ACCOUNT_BLOCKED";
const ACCOUNT_BLOCKED_MESSAGE =
  "Your account has been blocked. Please contact support.";

const clearAuthCookies = (res) => {
  const isProd = process.env.NODE_ENV === "production";
  const baseOptions = {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
    path: "/",
  };
  const cookieNames = ["access_token", "refresh_token", "user_role"];

  for (const cookieName of cookieNames) {
    // Host-only cookie clear (local/dev default)
    res.clearCookie(cookieName, baseOptions);

    // Domain-scoped cookie clear (production)
    if (isProd) {
      res.clearCookie(cookieName, { ...baseOptions, domain: ".unicsi.com" });
    } else {
      res.clearCookie(cookieName, { ...baseOptions, domain: "localhost" });
    }
  }
};

const getResellerStatus = async (userId) => {
  const reseller = await Reseller.findOne({
    where: { user_id: userId },
    attributes: ["status"],
    order: [["createdAt", "DESC"]],
  });
  return reseller?.status || null;
};

const isRoleAllowedForLoginContext = (role, loginAs) => {
  if (loginAs === "SUPPLIER") {
    return SUPPLIER_LOGIN_ROLES.has(role);
  }
  return RESELLER_LOGIN_ROLES.has(role);
};

/**
 * Step 1: Send OTP to a user's email for verification
 */
export const sendOtpHandler = async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();

    // Validate email using regex pattern
    if (!email || !EMAIL_REGEX.test(email)) {
      return res.status(400).json({ message: "Invalid email format" });
    }

    const [existingUser, existingSupplier] = await Promise.all([
      User.findOne({ where: { email } }),
      Supplier.findOne({ where: { email } }),
    ]);
    if (existingUser || existingSupplier) {
      return res.status(400).json({
        message: "Email already registered. Please login.",
      });
    }

    // Send OTP using service
    await sendOTP(email);

    return res.status(200).json({ message: "OTP sent successfully" });
  } catch (error) {
    console.error("OTP Send Error:", error);
    return res.status(500).json({ message: "Failed to send OTP" });
  }
};

/**
 * Step 2: Verify OTP sent to email
 */
export const verifyOtpHandler = async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const { otp } = req.body;

    // Validate the OTP using service (don't consume — signup will consume it)
    const valid = await verifyOTP(email, otp, false);
    if (!valid) {
      return res.status(400).json({ message: "Invalid or expired OTP" });
    }

    return res.status(200).json({ message: "OTP verified successfully" });
  } catch (error) {
    console.error("OTP Verification Error:", error);
    return res.status(500).json({ message: "Failed to verify OTP" });
  }
};

const getEligibleUserForForgotPassword = async (email, loginAs) => {
  const user = await User.findOne({ where: { email } });
  if (!user) return null;
  if (!isRoleAllowedForLoginContext(user.role, loginAs)) {
    return null;
  }
  return user;
};

/**
 * Step 1 (forgot password): Send OTP to email.
 */
export const sendForgotPasswordOtpHandler = async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const loginAs = normalizeLoginAs(req.body?.loginAs || "RESELLER");

    if (!email || !EMAIL_REGEX.test(email)) {
      return res.status(400).json({ success: false, message: EMAIL_NOT_VALID_MESSAGE });
    }

    const user = await getEligibleUserForForgotPassword(email, loginAs);

    if (!user) {
      return res.status(400).json({ success: false, message: EMAIL_NOT_VALID_MESSAGE });
    }

    try {
      await sendScopedOTP({
        email,
        purpose: FORGOT_PASSWORD_OTP_PURPOSE,
        subject: "Password Reset OTP - Unicsi",
        heading: "Reset Your Password",
        intro: "Use this OTP to continue resetting your password.",
        ttlMs: FORGOT_PASSWORD_OTP_TTL_MS,
        resendCooldownMs: FORGOT_PASSWORD_RESEND_COOLDOWN_MS,
      });
    } catch (otpError) {
      if (otpError?.code === "OTP_RESEND_COOLDOWN") {
        return res.status(200).json({
          success: true,
          message: "OTP already sent. Please wait before requesting again.",
          data: {
            expiresInSeconds: Math.floor(FORGOT_PASSWORD_OTP_TTL_MS / 1000),
            retryAfterSeconds:
              Number(otpError?.retryAfterSeconds) ||
              Math.ceil(FORGOT_PASSWORD_RESEND_COOLDOWN_MS / 1000),
          },
        });
      }
      throw otpError;
    }

    return res.status(200).json({
      success: true,
      message: "OTP sent successfully",
      data: {
        expiresInSeconds: Math.floor(FORGOT_PASSWORD_OTP_TTL_MS / 1000),
        retryAfterSeconds: Math.ceil(FORGOT_PASSWORD_RESEND_COOLDOWN_MS / 1000),
      },
    });
  } catch (error) {
    console.error("Forgot Password OTP Send Error:", error);
    return res.status(500).json({ success: false, message: "Failed to send OTP" });
  }
};

/**
 * Step 2 (forgot password): Verify OTP (non-consuming).
 */
export const verifyForgotPasswordOtpHandler = async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const otp = String(req.body?.otp || "").trim();
    const loginAs = normalizeLoginAs(req.body?.loginAs || "RESELLER");

    if (!email || !EMAIL_REGEX.test(email)) {
      return res.status(400).json({ success: false, message: "Invalid email format" });
    }
    if (!/^[0-9]{6}$/.test(otp)) {
      return res.status(400).json({ success: false, message: "OTP must be 6 digits" });
    }

    const user = await getEligibleUserForForgotPassword(email, loginAs);
    if (!user) {
      return res.status(400).json({ success: false, message: "Invalid or expired OTP" });
    }

    const valid = await verifyScopedOTP(email, otp, FORGOT_PASSWORD_OTP_PURPOSE, false);
    if (!valid) {
      return res.status(400).json({ success: false, message: "Invalid or expired OTP" });
    }

    const resetToken = jwt.sign(
      {
        purpose: FORGOT_PASSWORD_RESET_TOKEN_PURPOSE,
        email,
        loginAs,
      },
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: FORGOT_PASSWORD_RESET_TOKEN_TTL },
    );

    return res.status(200).json({
      success: true,
      message: "OTP verified successfully",
      data: {
        resetToken,
      },
    });
  } catch (error) {
    console.error("Forgot Password OTP Verification Error:", error);
    return res.status(500).json({ success: false, message: "Failed to verify OTP" });
  }
};

/**
 * Step 3 (forgot password): Reset password after OTP verification.
 */
export const resetForgotPasswordHandler = async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const otp = String(req.body?.otp || "").trim();
    const resetToken = String(req.body?.resetToken || "").trim();
    const loginAs = normalizeLoginAs(req.body?.loginAs || "RESELLER");
    const newPassword = String(req.body?.newPassword || "");

    if (!email || !EMAIL_REGEX.test(email)) {
      return res.status(400).json({ success: false, message: "Invalid email format" });
    }
    if (!resetToken && !/^[0-9]{6}$/.test(otp)) {
      return res.status(400).json({ success: false, message: "OTP must be 6 digits" });
    }
    if (newPassword.length < PASSWORD_MIN_LENGTH) {
      return res.status(400).json({
        success: false,
        message: `Password must be at least ${PASSWORD_MIN_LENGTH} characters`,
      });
    }

    const user = await getEligibleUserForForgotPassword(email, loginAs);
    if (!user) {
      return res.status(400).json({ success: false, message: "Invalid or expired OTP" });
    }

    let authorizedByResetToken = false;
    if (resetToken) {
      try {
        const decoded = jwt.verify(resetToken, process.env.JWT_ACCESS_SECRET);
        const tokenEmail = normalizeEmail(decoded?.email);
        const tokenLoginAs = normalizeLoginAs(decoded?.loginAs || "RESELLER");
        const tokenPurpose = String(decoded?.purpose || "").trim().toLowerCase();
        if (
          tokenPurpose === FORGOT_PASSWORD_RESET_TOKEN_PURPOSE &&
          tokenEmail === email &&
          tokenLoginAs === loginAs
        ) {
          authorizedByResetToken = true;
        }
      } catch (_tokenError) {
        authorizedByResetToken = false;
      }
    }

    if (!authorizedByResetToken) {
      const valid = await verifyScopedOTP(email, otp, FORGOT_PASSWORD_OTP_PURPOSE, true);
      if (!valid) {
        return res.status(400).json({ success: false, message: "Invalid or expired OTP" });
      }
    }

    const passwordMatchesCurrent = await bcrypt.compare(newPassword, user.password);
    if (passwordMatchesCurrent) {
      return res.status(400).json({
        success: false,
        message: "New password must be different from current password",
      });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await User.update(
      { password: hashedPassword, last_active_at: new Date() },
      { where: { user_id: user.user_id } },
    );

    const isProd = process.env.NODE_ENV === "production";
    const cookieOptions = {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? "none" : "lax",
      path: "/",
    };
    if (isProd) {
      cookieOptions.domain = ".unicsi.com";
    }

    // Ensure current browser session does not keep old credentials cached.
    res.clearCookie("access_token", cookieOptions);
    res.clearCookie("refresh_token", cookieOptions);
    res.clearCookie("user_role", cookieOptions);

    return res.status(200).json({
      success: true,
      message: "Password reset successful. Please login with your new password.",
    });
  } catch (error) {
    console.error("Forgot Password Reset Error:", error);
    return res.status(500).json({ success: false, message: "Failed to reset password" });
  }
};

/**
 * Step 3: User Signup (only after OTP verified)
 */
export const signup = async (req, res) => {
  try {
    const { name, password, role, otp } = req.body;
    const email = String(req.body?.email || "").trim().toLowerCase();

    // Validate role — only allow RESELLER and SUPPLIER signups
    if (!role || !ALLOWED_SIGNUP_ROLES.includes(role)) {
      return res.status(400).json({ message: "Invalid role" });
    }

    // Validate email format
    if (!email || !EMAIL_REGEX.test(email)) {
      return res.status(400).json({ message: "Invalid email format" });
    }

    // Server-side password validation
    if (!password || password.length < 8) {
      return res.status(400).json({ message: "Password must be at least 8 characters" });
    }

    // Server-side OTP verification
    if (!otp) {
      return res
        .status(400)
        .json({ message: "OTP is required for signup" });
    }
    const isOtpValid = await verifyOTP(email, otp);
    if (!isOtpValid) {
      return res
        .status(400)
        .json({ message: "Invalid or expired OTP" });
    }

    // ✅ Step 2: Ensure email not already used
    const existingUser = await User.findOne({ where: { email } });
    if (existingUser) {
      return res.status(400).json({ message: "Email already registered" });
    }

    // ✅ Step 3: Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // ✅ Step 4: Create user (and supplier if applicable) in a transaction
    const t = await sequelize.transaction();
    try {
      const user = await User.create({
        name,
        email,
        password: hashedPassword,
        role,
      }, { transaction: t });

      if (role === "SUPPLIER") {
        await Supplier.create({
          name: name,
          email: email,
          password: hashedPassword,
          account_status: "pending",
        }, { transaction: t });
      }

      await t.commit();

      return res.status(201).json({
        success: true,
        message: "User registered successfully",
        data: {
          id: user.user_id,
          name: user.name,
          email: user.email,
          role: user.role,
        },
      });
    } catch (txError) {
      await t.rollback();
      // Handle unique constraint (race condition: two signups at same time)
      if (txError.name === "SequelizeUniqueConstraintError") {
        return res.status(400).json({ message: "Email already registered" });
      }
      throw txError;
    }
  } catch (error) {
    console.error("Signup Error:", error);
    res.status(500).json({ message: "Server error" });
  }
};

/**
 * Step 4: User Login (existing flow)
 */
export const login = async (req, res) => {
  try {
    const { password, loginAs } = req.body;
    const email = String(req.body?.email || "").trim().toLowerCase();

    if (!email || !password) {
      return res.status(400).json({ message: "Email and password are required" });
    }

    const user = await User.findOne({ where: { email } });
    if (!user)
      return res.status(400).json({ message: "Invalid email or password" });

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch)
      return res.status(400).json({ message: "Invalid email or password" });

    if (user.status !== "ACTIVE") {
      return res.status(403).json({ message: "Account is inactive" });
    }

    // Enforce role-based login separation
    if (loginAs === "SUPPLIER" && user.role !== "SUPPLIER") {
      return res.status(403).json({ message: "This account is not a supplier account" });
    }
    if (loginAs === "RESELLER" && !["RESELLER", "ADMIN", "KEY_ACCOUNT_MANAGER"].includes(user.role)) {
      return res.status(403).json({ message: "This account is not a reseller account" });
    }

    let supplier = null;
    let accessRole = null;
    let payload = { role: user.role };

    if (user.role === "SUPPLIER") {
      supplier = await Supplier.findOne({ where: { email } });
      if (!supplier) {
        return res.status(500).json({ message: "Supplier account not found. Please contact support." });
      }
      payload.supplierId = supplier.supplier_id;
    }

    if (["ADMIN", "RESELLER", "CUSTOMER"].includes(user.role)) {
      payload.userId = user.user_id;
    }
    if (user.role === "ADMIN" && user.admin_role_id) {
      payload.adminRoleId = user.admin_role_id;
      try {
        accessRole = await AccessRole.findOne({
          where: { role_id: user.admin_role_id, status: "ACTIVE" },
        });
      } catch (_error) {
        accessRole = null;
      }
    }

    if (user.role === "RESELLER") {
      const resellerStatus = await getResellerStatus(user.user_id);
      if (resellerStatus === "blocked") {
        clearAuthCookies(res);
        return res.status(403).json({
          success: false,
          message: ACCOUNT_BLOCKED_MESSAGE,
          code: ACCOUNT_BLOCKED_CODE,
        });
      }

      if (!resellerStatus) {
        await Reseller.findOrCreate({
          where: { user_id: user.user_id },
          defaults: {
            user_id: user.user_id,
            status: "active",
          },
        });
      }
    }

    const accessToken = jwt.sign(
      payload,
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: "1d" }
    );

    const refreshToken = jwt.sign(
      payload,
      process.env.JWT_REFRESH_SECRET,
      { expiresIn: "7d" }
    );

    const isProd = process.env.NODE_ENV === "production";

    const cookieOptions = {
      httpOnly: true,
      secure: isProd,                 // true only in HTTPS
      sameSite: isProd ? "none" : "lax",
      path: "/",
    };

    // Only set domain in production
    if (isProd) {
      cookieOptions.domain = ".unicsi.com";
    }


    // 🍪 Set access_token cookie (1 day)
    res.cookie("access_token", accessToken, {
      ...cookieOptions,
      maxAge: 24 * 60 * 60 * 1000,
    });

    // 🍪 Set refresh_token cookie (7 days)
    res.cookie("refresh_token", refreshToken, {
      ...cookieOptions,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    // 🍪 Set user_role cookie (7 days)
    res.cookie("user_role", user.role.toLowerCase(), {
      ...cookieOptions,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return res.status(200).json({
      success: true,
      message: "Login successful",
      token: accessToken,
      refreshToken: refreshToken,
      data: {
        id: user.user_id,
        supplier_id: user.role === "SUPPLIER" ? supplier.supplier_id : null,
        name: user.name,
        email: user.email,
        role: user.role,
        adminRoleId: user.admin_role_id || null,
        pages: accessRole ? normalizePages(accessRole.pages) : [],
        accessRole: accessRole
          ? {
              role_id: accessRole.role_id,
              name: accessRole.name,
              description: accessRole.description,
              type: accessRole.type,
              is_system: accessRole.is_system,
              status: accessRole.status,
            }
          : null,
      },
    });
  } catch (error) {
    console.error("Login Error:", error);
    return res.status(500).json({ message: "Server error" });
  }
};


export const logout = async (req, res) => {
  try {
    clearAuthCookies(res);

    return res.status(200).json({ message: "Logged out successfully" });
  } catch (error) {
    console.error("Logout Error:", error);
    return res.status(500).json({ message: "Server error" });
  }
};


export const refreshToken = async (req, res) => {
  try {
    const token = req.cookies?.refresh_token;
    if (!token) {
      return res.status(401).json({ message: "No refresh token provided" });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
    } catch (e) {
      return res.status(401).json({ message: "Invalid or expired refresh token" });
    }

    const resolvedUserId = decoded.userId || decoded.id || null;
    let user = null;

    if (resolvedUserId) {
      user = await User.findByPk(resolvedUserId, {
        attributes: ["user_id", "role", "status", "admin_role_id"],
      });

      if (!user) {
        clearAuthCookies(res);
        return res.status(401).json({ message: "User not found" });
      }

      if (user.status !== "ACTIVE") {
        clearAuthCookies(res);
        return res.status(401).json({ message: "Account is inactive" });
      }

      if (user.role === "RESELLER") {
        const resellerStatus = await getResellerStatus(user.user_id);
        if (resellerStatus === "blocked") {
          clearAuthCookies(res);
          return res.status(401).json({
            message: ACCOUNT_BLOCKED_MESSAGE,
            code: ACCOUNT_BLOCKED_CODE,
          });
        }
      }
    }

    // Build same payload shape as login, preferring live DB role/status context.
    const payload = { role: user?.role || decoded.role };
    if (decoded.supplierId) payload.supplierId = decoded.supplierId;
    if (resolvedUserId) payload.userId = resolvedUserId;
    if (user?.admin_role_id) {
      payload.adminRoleId = user.admin_role_id;
    } else if (decoded.adminRoleId) {
      payload.adminRoleId = decoded.adminRoleId;
    }

    const newAccessToken = jwt.sign(
      payload,
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: "1d" }
    );

    const isProd = process.env.NODE_ENV === "production";
    const cookieOptions = {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? "none" : "lax",
      path: "/",
    };
    if (isProd) cookieOptions.domain = ".unicsi.com";

    res.cookie("access_token", newAccessToken, {
      ...cookieOptions,
      maxAge: 24 * 60 * 60 * 1000,
    });

    return res.status(200).json({
      success: true,
      message: "Token refreshed",
      token: newAccessToken,
    });
  } catch (error) {
    console.error("Refresh Token Error:", error);
    return res.status(500).json({ message: "Server error" });
  }
};


