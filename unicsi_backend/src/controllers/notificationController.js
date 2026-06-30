import { Notification } from "../models/index.js";
import { Op } from "sequelize";

// Extract user ID from JWT payload (supplierId for SUPPLIER, userId for ADMIN/RESELLER)
const getUserId = (user) => user.supplierId || user.userId || user.id;

// Get notifications for logged-in user
export const getNotifications = async (req, res) => {
  try {
    const { page = 1, limit = 20, unread_only } = req.query;
    const offset = (page - 1) * limit;

    const where = {
      user_id: getUserId(req.user),
      user_type: req.user.role,
    };

    if (unread_only === "true") {
      where.is_read = false;
    }

    const count = Number(await Notification.count({ where })) || 0;
    const rows = await Notification.findAll({
      where,
      order: [["created_at", "DESC"]],
      limit: parseInt(limit),
      offset: parseInt(offset),
    });

    res.json({
      success: true,
      data: rows,
      pagination: {
        total: count,
        page: parseInt(page),
        limit: parseInt(limit),
        total_pages: Math.ceil(count / limit),
      },
    });
  } catch (error) {
    console.error("Get notifications error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch notifications" });
  }
};

// Get unread count
export const getUnreadCount = async (req, res) => {
  try {
    const count = await Notification.count({
      where: {
        user_id: getUserId(req.user),
        user_type: req.user.role,
        is_read: false,
      },
    });

    res.json({ success: true, data: { unread_count: count } });
  } catch (error) {
    console.error("Get unread count error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch unread count" });
  }
};

// Mark single notification as read
export const markAsRead = async (req, res) => {
  try {
    const { id } = req.params;

    const notification = await Notification.findOne({
      where: {
        notification_id: id,
        user_id: getUserId(req.user),
        user_type: req.user.role,
      },
    });

    if (!notification) {
      return res.status(404).json({ success: false, message: "Notification not found" });
    }

    await notification.update({ is_read: true, read_at: new Date() });

    res.json({ success: true, message: "Notification marked as read" });
  } catch (error) {
    console.error("Mark as read error:", error);
    res.status(500).json({ success: false, message: "Failed to mark notification as read" });
  }
};

// Mark all notifications as read
export const markAllAsRead = async (req, res) => {
  try {
    await Notification.update(
      { is_read: true, read_at: new Date() },
      {
        where: {
          user_id: getUserId(req.user),
          user_type: req.user.role,
          is_read: false,
        },
      }
    );

    res.json({ success: true, message: "All notifications marked as read" });
  } catch (error) {
    console.error("Mark all as read error:", error);
    res.status(500).json({ success: false, message: "Failed to mark all as read" });
  }
};

// Delete a notification
export const deleteNotification = async (req, res) => {
  try {
    const { id } = req.params;

    const deleted = await Notification.destroy({
      where: {
        notification_id: id,
        user_id: getUserId(req.user),
        user_type: req.user.role,
      },
    });

    if (!deleted) {
      return res.status(404).json({ success: false, message: "Notification not found" });
    }

    res.json({ success: true, message: "Notification deleted" });
  } catch (error) {
    console.error("Delete notification error:", error);
    res.status(500).json({ success: false, message: "Failed to delete notification" });
  }
};

// Create notification (internal utility - used by other controllers)
export const createNotification = async ({ user_id, user_type, title, message, type, reference_id, reference_type }) => {
  try {
    const notification = await Notification.create({
      user_id,
      user_type,
      title,
      message,
      type,
      reference_id,
      reference_type,
    });
    return notification;
  } catch (error) {
    console.error("Create notification error:", error);
    return null;
  }
};

// Admin: Send notification to specific user (admin-only)
export const sendNotification = async (req, res) => {
  try {
    const { user_id, user_type, title, message, type } = req.body;

    if (!user_id || !user_type || !title || !message) {
      return res.status(400).json({ success: false, message: "user_id, user_type, title, and message are required" });
    }

    const notification = await Notification.create({
      user_id,
      user_type,
      title,
      message,
      type: type || "SYSTEM",
    });

    res.status(201).json({ success: true, data: notification });
  } catch (error) {
    console.error("Send notification error:", error);
    res.status(500).json({ success: false, message: "Failed to send notification" });
  }
};

// Admin: Broadcast notification to all users of a type
export const broadcastNotification = async (req, res) => {
  try {
    const { user_type, title, message, type } = req.body;

    if (!user_type || !title || !message) {
      return res.status(400).json({ success: false, message: "user_type, title, and message are required" });
    }

    // Get all user IDs of the specified type
    let userIds = [];
    if (user_type === "SUPPLIER") {
      const { Supplier } = await import("../models/index.js");
      const suppliers = await Supplier.findAll({ attributes: ["supplier_id"] });
      userIds = suppliers.map((s) => s.supplier_id);
    } else if (user_type === "RESELLER") {
      const { Reseller } = await import("../models/index.js");
      const resellers = await Reseller.findAll({ attributes: ["reseller_id"] });
      userIds = resellers.map((r) => r.reseller_id);
    }

    const notifications = userIds.map((id) => ({
      user_id: id,
      user_type,
      title,
      message,
      type: type || "SYSTEM",
    }));

    await Notification.bulkCreate(notifications);

    res.status(201).json({ success: true, message: `Notification sent to ${userIds.length} ${user_type.toLowerCase()}s` });
  } catch (error) {
    console.error("Broadcast notification error:", error);
    res.status(500).json({ success: false, message: "Failed to broadcast notification" });
  }
};
