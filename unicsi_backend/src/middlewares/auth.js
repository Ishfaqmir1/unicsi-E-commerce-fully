import jwt from "jsonwebtoken";
import dotenv from "dotenv";
import { User } from "../models/User.js";
import { Reseller } from "../models/index.js";
dotenv.config();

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
    // Host-only cookie clear (matches local/dev login cookie behavior).
    res.clearCookie(cookieName, baseOptions);

    // Domain-scoped cookie clear (matches production behavior).
    if (isProd) {
      res.clearCookie(cookieName, {
        ...baseOptions,
        domain: ".unicsi.com",
      });
    } else {
      // Defensive clear for environments where localhost domain cookie is used.
      res.clearCookie(cookieName, {
        ...baseOptions,
        domain: "localhost",
      });
    }
  }
};

export const auth = async (req, res, next) => {
  let token = null;

  // 1️⃣ First check Authorization header
  const header = req.headers.authorization || "";
  if (header.startsWith("Bearer ")) {
    token = header.slice(7);
  }

  // 2️⃣ If not found, check cookies
  if (!token && req.cookies?.access_token) {
    token = req.cookies.access_token;
  }

  // console.log("token", req.cookies?.access_token);

  if (!token) {
    return res.status(401).json({ message: "No token provided" });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
    const userId = decoded.userId || decoded.id;

    if (userId) {
      const user = await User.findByPk(userId, {
        attributes: ["user_id", "email", "role", "status", "admin_role_id"],
      });

      if (!user) {
        return res.status(401).json({ message: "User not found" });
      }

      if (user.status !== "ACTIVE") {
        return res.status(403).json({ message: "Account is inactive" });
      }
      if (user.role === "RESELLER") {
        const reseller = await Reseller.findOne({
          where: { user_id: user.user_id },
          attributes: ["status"],
          order: [["createdAt", "DESC"]],
        });
        if (reseller?.status === "blocked") {
          clearAuthCookies(res);
          return res.status(401).json({
            message: ACCOUNT_BLOCKED_MESSAGE,
            code: ACCOUNT_BLOCKED_CODE,
          });
        }
      }

      decoded.userId = user.user_id;
      decoded.email = user.email;
      decoded.role = user.role;
      decoded.adminRoleId = user.admin_role_id || null;

      User.update(
        { last_active_at: new Date() },
        { where: { user_id: user.user_id } },
      ).catch(() => {});
    }

    req.user = decoded;
    next();
  } catch (e) {
    return res.status(401).json({ message: "Invalid or expired token" });
  }
};

export const requireRole =
  (...roles) =>
  (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: "Forbidden" });
    }
    next();
  };
