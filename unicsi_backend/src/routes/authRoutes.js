import express from "express";
import axios from "axios";
import crypto from "crypto";
import dotenv from "dotenv";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import {
  signup,
  login,
  sendOtpHandler,
  verifyOtpHandler,
  sendForgotPasswordOtpHandler,
  verifyForgotPasswordOtpHandler,
  resetForgotPasswordHandler,
  logout,
  refreshToken,
} from "../controllers/authController.js";
import { auth } from "../middlewares/auth.js";
import { AccessRole, User } from "../models/index.js";
import { normalizePages } from "../utils/rbac.js";


dotenv.config();
const router = express.Router();

const API_KEY = process.env.SHOPIFY_API_KEY;
const API_SECRET = process.env.SHOPIFY_API_SECRET;
const SCOPES = process.env.SHOPIFY_SCOPES;
const REDIRECT_URI = process.env.SHOPIFY_REDIRECT_URI;

let storeSessions = {}; // replace with DB in production

// Rate limiters for auth endpoints
// Isolate by IP + loginAs so supplier login limits don't block dropshipper/admin
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 15, // 15 attempts per window
  message: { message: "Too many attempts, please try again later" },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}:${req.body?.loginAs || "unknown"}`,
});

const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5, // 5 OTP requests per 15 min
  message: { message: "Too many OTP requests, please try again later" },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}:${req.body?.email || "unknown"}`,
});

const forgotPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { success: false, message: "Too many forgot-password attempts. Please try later." },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Route: POST /api/auth/send-otp
 * Purpose: Sends OTP to the provided email
 */
router.post("/send-otp", otpLimiter, sendOtpHandler);

/**
 * Route: POST /api/auth/verify-otp
 * Purpose: Verifies OTP before allowing signup
 */
router.post("/verify-otp", otpLimiter, verifyOtpHandler);

router.post("/forgot-password/send-otp", forgotPasswordLimiter, sendForgotPasswordOtpHandler);
router.post("/forgot-password/verify-otp", forgotPasswordLimiter, verifyForgotPasswordOtpHandler);
router.post("/forgot-password/reset", forgotPasswordLimiter, resetForgotPasswordHandler);

/**
 * Route: POST /api/auth/signup
 * Purpose: Creates new user after OTP verification
 */
router.post("/signup", authLimiter, signup);

/**
 * Route: POST /api/auth/login
 * Purpose: Authenticates user and returns JWT token
 */
router.post("/login", authLimiter, login);

router.post("/logout", logout);

router.post("/refresh", refreshToken);

router.get("/me", auth, async (req, res) => {
  try {
    const userDetails = await User.findOne({
      where: {user_id: req.user.userId},
      attributes: { exclude: ['password', 'shopify_access_token'] },
      include: [{ model: AccessRole, as: "accessRole" }],
    });

    if (!userDetails) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    const json = userDetails.toJSON();
    const accessRole = json.accessRole
      ? {
        role_id: json.accessRole.role_id,
        name: json.accessRole.name,
        description: json.accessRole.description,
        type: json.accessRole.type,
        pages: normalizePages(json.accessRole.pages),
        is_system: json.accessRole.is_system,
        status: json.accessRole.status,
      }
      : null;

    return res.json({
      success: true,
      message: "User details fetched successfully",
      data: {
        ...json,
        adminRoleId: json.admin_role_id || null,
        pages: accessRole ? accessRole.pages : [],
        accessRole,
      },
    });
  } catch (err) {
    console.error('[/me] User lookup failed:', err.message, err);
    return res.status(500).json({ success: false, message: 'Failed to fetch user details. Please try again.' });
  }
})

export default router;
