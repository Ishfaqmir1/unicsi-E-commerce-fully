import express from "express";
import { auth, requireRole } from "../middlewares/auth.js";
import {
  getNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  deleteNotification,
  sendNotification,
  broadcastNotification,
} from "../controllers/notificationController.js";

const router = express.Router();

// User routes (authenticated - any role)
router.get("/", auth, getNotifications);
router.get("/unread-count", auth, getUnreadCount);
router.patch("/:id/read", auth, markAsRead);
router.patch("/read-all", auth, markAllAsRead);
router.delete("/:id", auth, deleteNotification);

// Admin routes
router.post("/send", auth, requireRole("ADMIN"), sendNotification);
router.post("/broadcast", auth, requireRole("ADMIN"), broadcastNotification);

export default router;
