import { Op } from "sequelize";
import sequelize from "../config/database.js";
import { ContactQuery } from "../models/index.js";

const CONTACT_QUERY_STATUSES = new Set(["NEW", "CONTACTED", "CLOSED"]);
const NEWSLETTER_SUBSCRIPTION_MESSAGE = "Newsletter subscription from website footer.";

const clean = (value) => String(value || "").trim();

const validateContactPayload = (body = {}) => {
  const firstName = clean(body.firstName || body.first_name);
  const lastName = clean(body.lastName || body.last_name);
  const mobile = clean(body.mobile);
  const email = clean(body.email).toLowerCase();
  const message = clean(body.message);

  if (!firstName) return { error: "First name is required" };
  if (!mobile) return { error: "Mobile number is required" };
  if (!email) return { error: "Email address is required" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Valid email address is required" };
  }
  if (!message) return { error: "Message is required" };
  if (message.length > 5000) {
    return { error: "Message must be 5000 characters or fewer" };
  }

  return { firstName, lastName, mobile, email, message };
};

export const createContactQuery = async (req, res) => {
  try {
    const payload = validateContactPayload(req.body);
    if (payload.error) {
      return res.status(400).json({ success: false, message: payload.error });
    }

    const query = await ContactQuery.create({
      first_name: payload.firstName,
      last_name: payload.lastName || null,
      mobile: payload.mobile,
      email: payload.email,
      message: payload.message,
    });

    return res.status(201).json({
      success: true,
      message: "Thanks for reaching out. Our team will contact you soon.",
      data: { query_id: query.query_id },
    });
  } catch (error) {
    console.error("Error creating contact query:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to submit contact query",
    });
  }
};

export const listContactQueries = async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
    const search = clean(req.query.search);
    const status = clean(req.query.status).toUpperCase();
    const type = clean(req.query.type).toLowerCase();

    const where = {};
    if (status && CONTACT_QUERY_STATUSES.has(status)) {
      where.status = status;
    }
    if (type === "subscription") {
      where.message = NEWSLETTER_SUBSCRIPTION_MESSAGE;
    } else if (type === "contact") {
      where.message = { [Op.ne]: NEWSLETTER_SUBSCRIPTION_MESSAGE };
    }
    if (search) {
      const searchWhere = [
        { first_name: { [Op.iLike]: `%${search}%` } },
        { last_name: { [Op.iLike]: `%${search}%` } },
        { email: { [Op.iLike]: `%${search}%` } },
        { mobile: { [Op.iLike]: `%${search}%` } },
        { message: { [Op.iLike]: `%${search}%` } },
      ];
      where[Op.and] = [...(where[Op.and] || []), { [Op.or]: searchWhere }];
    }

    const { rows, count } = await ContactQuery.findAndCountAll({
      where,
      limit,
      offset: (page - 1) * limit,
      order: [["createdAt", "DESC"]],
    });

    const statsRows = await ContactQuery.findAll({
      attributes: [
        "status",
        [sequelize.fn("COUNT", sequelize.col("query_id")), "count"],
      ],
      group: ["status"],
      raw: true,
    });

    const stats = { NEW: 0, CONTACTED: 0, CLOSED: 0, total: 0 };
    statsRows.forEach((row) => {
      const rowStatus = row.status;
      const value = Number(row.count) || 0;
      if (CONTACT_QUERY_STATUSES.has(rowStatus)) {
        stats[rowStatus] = value;
        stats.total += value;
      }
    });

    return res.json({
      success: true,
      data: rows,
      count,
      stats,
      pagination: {
        page,
        limit,
        totalItems: count,
        totalPages: Math.max(1, Math.ceil(count / limit)),
      },
    });
  } catch (error) {
    console.error("Error fetching contact queries:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch contact queries",
    });
  }
};

export const updateContactQuery = async (req, res) => {
  try {
    const query = await ContactQuery.findByPk(req.params.query_id);
    if (!query) {
      return res.status(404).json({ success: false, message: "Query not found" });
    }

    const status = clean(req.body.status).toUpperCase();
    const adminNotes =
      req.body.admin_notes !== undefined ? clean(req.body.admin_notes) : undefined;

    const updates = {};
    if (status) {
      if (!CONTACT_QUERY_STATUSES.has(status)) {
        return res.status(400).json({ success: false, message: "Invalid status" });
      }
      updates.status = status;
    }
    if (adminNotes !== undefined) {
      updates.admin_notes = adminNotes || null;
    }

    await query.update(updates);
    return res.json({
      success: true,
      message: "Contact query updated successfully",
      data: query,
    });
  } catch (error) {
    console.error("Error updating contact query:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update contact query",
    });
  }
};
