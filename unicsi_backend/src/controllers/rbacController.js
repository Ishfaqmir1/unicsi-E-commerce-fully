import bcrypt from "bcryptjs";
import crypto from "crypto";
import { Op } from "sequelize";
import sequelize from "../config/database.js";
import { AccessRole, User } from "../models/index.js";
import {
  ADMIN_PAGES,
  normalizePages,
} from "../utils/rbac.js";

const MEMBER_ATTRIBUTES = [
  "user_id",
  "name",
  "email",
  "phone_number",
  "role",
  "status",
  "admin_role_id",
  "last_active_at",
  "createdAt",
  "updatedAt",
];

function rolePayload(role) {
  if (!role) return null;
  return {
    role_id: role.role_id,
    name: role.name,
    description: role.description,
    type: role.type,
    pages: normalizePages(role.pages),
    is_system: role.is_system,
    status: role.status,
    createdAt: role.createdAt,
    updatedAt: role.updatedAt,
  };
}

function memberPayload(member) {
  const json = member.toJSON();
  return {
    user_id: json.user_id,
    name: json.name,
    email: json.email,
    phone_number: json.phone_number,
    status: json.status,
    role: rolePayload(json.accessRole),
    role_id: json.admin_role_id,
    last_active_at: json.last_active_at,
    createdAt: json.createdAt,
    updatedAt: json.updatedAt,
  };
}

async function ensureOwnerRole() {
  const pages = ADMIN_PAGES.map((p) => p.slug);
  const [owner, created] = await AccessRole.findOrCreate({
    where: { name: "Super Admin" },
    defaults: {
      name: "Super Admin",
      description: "Full system access",
      type: "PREDEFINED",
      is_system: true,
      pages,
    },
  });

  if (!created && (!Array.isArray(owner.pages) || owner.pages.length < pages.length)) {
    owner.pages = pages;
    await owner.save();
  }

  return owner;
}

export async function ensureRbacSchema() {
  await sequelize.query(`ALTER TABLE "Users" ADD COLUMN IF NOT EXISTS "admin_role_id" UUID`);
  await sequelize.query(`ALTER TABLE "Users" ADD COLUMN IF NOT EXISTS "last_active_at" TIMESTAMP WITH TIME ZONE`);
  await sequelize.query(`ALTER TABLE "Users" DROP CONSTRAINT IF EXISTS "Users_admin_role_id_fkey"`);
}

export async function seedAccessRoles() {
  await ensureRbacSchema();
  const roleCount = await AccessRole.count();

  if (roleCount === 0) {
    await ensureOwnerRole();
  }

  const owner = await ensureOwnerRole();
  await User.update(
    { admin_role_id: owner.role_id },
    { where: { role: "ADMIN", admin_role_id: null } },
  );
}

class RbacController {
  getPermissionCatalog = async (_req, res) => {
    return res.status(200).json({
      success: true,
      data: ADMIN_PAGES,
    });
  };

  listRoles = async (req, res) => {
    try {
      const { search, status } = req.query;
      const where = {};

      if (status && ["ACTIVE", "INACTIVE"].includes(status)) {
        where.status = status;
      }

      if (search?.trim()) {
        where.name = { [Op.iLike]: `%${search.trim()}%` };
      }

      const roles = await AccessRole.findAll({
        where,
        order: [
          ["is_system", "DESC"],
          ["name", "ASC"],
        ],
      });

      return res.status(200).json({
        success: true,
        data: roles.map(rolePayload),
        count: roles.length,
      });
    } catch (error) {
      console.error("Error listing roles:", error);
      return res.status(500).json({ success: false, message: "Failed to load roles" });
    }
  };

  createRole = async (req, res) => {
    try {
      const name = req.body?.name?.trim();
      const description = req.body?.description?.trim() || null;
      const pages = req.body?.pages || [];

      if (!name) {
        return res.status(400).json({ success: false, message: "Role name is required" });
      }

      const existing = await AccessRole.findOne({ where: { name } });
      if (existing) {
        return res.status(409).json({ success: false, message: "Role already exists" });
      }

      const role = await AccessRole.create({
        name,
        description,
        type: "CUSTOM",
        pages: normalizePages(pages),
        status: req.body?.status === "INACTIVE" ? "INACTIVE" : "ACTIVE",
      });

      return res.status(201).json({ success: true, data: rolePayload(role) });
    } catch (error) {
      console.error("Error creating role:", error);
      return res.status(500).json({ success: false, message: "Failed to create role" });
    }
  };

  updateRole = async (req, res) => {
    try {
      const role = await AccessRole.findByPk(req.params.role_id);
      if (!role) {
        return res.status(404).json({ success: false, message: "Role not found" });
      }

      if (role.is_system && req.body?.name && req.body.name.trim() !== role.name) {
        return res.status(400).json({
          success: false,
          message: "System role names cannot be changed",
        });
      }

      if (req.body?.name) {
        const name = req.body.name.trim();
        const existing = await AccessRole.findOne({
          where: { name, role_id: { [Op.ne]: role.role_id } },
        });
        if (existing) {
          return res.status(409).json({ success: false, message: "Role already exists" });
        }
        role.name = name;
      }

      if ("description" in req.body) {
        role.description = req.body.description?.trim() || null;
      }
      if ("pages" in req.body) {
        role.pages = normalizePages(req.body.pages || []);
      }
      if (["ACTIVE", "INACTIVE"].includes(req.body?.status)) {
        role.status = req.body.status;
      }

      await role.save();
      return res.status(200).json({ success: true, data: rolePayload(role) });
    } catch (error) {
      console.error("Error updating role:", error);
      return res.status(500).json({ success: false, message: "Failed to update role" });
    }
  };

  deleteRole = async (req, res) => {
    try {
      const role = await AccessRole.findByPk(req.params.role_id);
      if (!role) {
        return res.status(404).json({ success: false, message: "Role not found" });
      }

      if (role.name === "Super Admin") {
        return res.status(400).json({
          success: false,
          message: "Super Admin role cannot be deleted",
        });
      }

      const owner = await ensureOwnerRole();
      const [reassignedMembers] = await User.update(
        { admin_role_id: owner.role_id },
        { where: { role: "ADMIN", admin_role_id: role.role_id } },
      );

      await role.destroy();
      return res.status(200).json({
        success: true,
        message: "Role deleted",
        reassigned_members: reassignedMembers,
      });
    } catch (error) {
      console.error("Error deleting role:", error);
      return res.status(500).json({ success: false, message: "Failed to delete role" });
    }
  };

  listMembers = async (req, res) => {
    try {
      const { search, roleId, status } = req.query;
      const where = { role: "ADMIN" };

      if (status && ["ACTIVE", "INACTIVE"].includes(status)) {
        where.status = status;
      }

      if (roleId) {
        where.admin_role_id = roleId;
      }

      if (search?.trim()) {
        const q = `%${search.trim()}%`;
        where[Op.or] = [
          { name: { [Op.iLike]: q } },
          { email: { [Op.iLike]: q } },
          { phone_number: { [Op.iLike]: q } },
        ];
      }

      const members = await User.findAll({
        where,
        attributes: MEMBER_ATTRIBUTES,
        include: [{ model: AccessRole, as: "accessRole" }],
        order: [["createdAt", "DESC"]],
      });

      return res.status(200).json({
        success: true,
        data: members.map(memberPayload),
        count: members.length,
      });
    } catch (error) {
      console.error("Error listing members:", error);
      return res.status(500).json({ success: false, message: "Failed to load members" });
    }
  };

  createMember = async (req, res) => {
    try {
      await ensureRbacSchema();

      const name = req.body?.name?.trim();
      const email = req.body?.email?.trim()?.toLowerCase();
      const phoneNumber = req.body?.phone_number?.trim() || null;
      const roleId = req.body?.role_id;
      const status = req.body?.status === "INACTIVE" ? "INACTIVE" : "ACTIVE";

      if (!name || !email || !roleId) {
        return res.status(400).json({
          success: false,
          message: "Name, email, and role are required",
        });
      }

      const accessRole = await AccessRole.findOne({
        where: { role_id: roleId, status: "ACTIVE" },
      });
      if (!accessRole) {
        return res.status(400).json({ success: false, message: "Active role is required" });
      }

      const existing = await User.findOne({ where: { email } });
      if (existing) {
        return res.status(409).json({ success: false, message: "Email already exists" });
      }

      const temporaryPassword =
        req.body?.temporary_password?.trim() ||
        crypto.randomBytes(6).toString("base64url");
      const password = await bcrypt.hash(temporaryPassword, 10);

      const member = await User.create({
        name,
        email,
        phone_number: phoneNumber,
        password,
        role: "ADMIN",
        admin_role_id: roleId,
        status,
      });

      const created = await User.findByPk(member.user_id, {
        attributes: MEMBER_ATTRIBUTES,
        include: [{ model: AccessRole, as: "accessRole" }],
      });

      return res.status(201).json({
        success: true,
        data: memberPayload(created),
        temporary_password: temporaryPassword,
      });
    } catch (error) {
      console.error("Error creating member:", error);
      return res.status(500).json({ success: false, message: "Failed to create member" });
    }
  };

  updateMember = async (req, res) => {
    try {
      await ensureRbacSchema();

      const member = await User.findOne({
        where: { user_id: req.params.user_id, role: "ADMIN" },
      });
      if (!member) {
        return res.status(404).json({ success: false, message: "Member not found" });
      }

      if (req.body?.email) {
        const email = req.body.email.trim().toLowerCase();
        const existing = await User.findOne({
          where: { email, user_id: { [Op.ne]: member.user_id } },
        });
        if (existing) {
          return res.status(409).json({ success: false, message: "Email already exists" });
        }
        member.email = email;
      }

      if (req.body?.name) member.name = req.body.name.trim();
      if ("phone_number" in req.body) {
        member.phone_number = req.body.phone_number?.trim() || null;
      }
      if (req.body?.role_id) {
        const accessRole = await AccessRole.findOne({
          where: { role_id: req.body.role_id, status: "ACTIVE" },
        });
        if (!accessRole) {
          return res.status(400).json({ success: false, message: "Active role is required" });
        }
        member.admin_role_id = req.body.role_id;
      }
      if (["ACTIVE", "INACTIVE"].includes(req.body?.status)) {
        if (member.user_id === req.user?.userId && req.body.status === "INACTIVE") {
          return res.status(400).json({
            success: false,
            message: "You cannot deactivate your own account",
          });
        }
        member.status = req.body.status;
      }

      await member.save();

      const updated = await User.findByPk(member.user_id, {
        attributes: MEMBER_ATTRIBUTES,
        include: [{ model: AccessRole, as: "accessRole" }],
      });

      return res.status(200).json({ success: true, data: memberPayload(updated) });
    } catch (error) {
      console.error("Error updating member:", error);
      return res.status(500).json({ success: false, message: "Failed to update member" });
    }
  };

  deleteMember = async (req, res) => {
    try {
      if (req.params.user_id === req.user?.userId) {
        return res.status(400).json({
          success: false,
          message: "You cannot delete your own account",
        });
      }

      const member = await User.findOne({
        where: { user_id: req.params.user_id, role: "ADMIN" },
      });
      if (!member) {
        return res.status(404).json({ success: false, message: "Member not found" });
      }

      await member.destroy();
      return res.status(200).json({ success: true, message: "Member deleted" });
    } catch (error) {
      console.error("Error deleting member:", error);
      return res.status(500).json({ success: false, message: "Failed to delete member" });
    }
  };

  listActivityLogs = async (req, res) => {
    try {
      const { actor_id, action_type, from, to, page = 1, limit = 20 } = req.query;

      const { AdminActivityLog } = await import("../models/index.js");

      const where = {};
      if (actor_id) where.actor_id = actor_id;
      if (action_type) where.action_type = action_type;

      if (from || to) {
        where.createdAt = {};
        if (from) where.createdAt[Op.gte] = new Date(from);
        if (to) where.createdAt[Op.lte] = new Date(to);
      }

      const offset = (page - 1) * limit;

      const { rows, count } = await AdminActivityLog.findAndCountAll({
        where,
        order: [["createdAt", "DESC"]],
        limit: parseInt(limit, 10),
        offset: parseInt(offset, 10),
        include: [
          {
            model: User,
            as: "actor",
            attributes: ["user_id", "name", "email", "role"],
            include: [{ model: AccessRole, as: "accessRole", attributes: ["name"] }]
          }
        ]
      });

      return res.status(200).json({
        success: true,
        data: rows,
        pagination: {
          total: count,
          page: parseInt(page, 10),
          pages: Math.ceil(count / limit)
        }
      });
    } catch (error) {
      console.error("Error listing activity logs:", error);
      return res.status(500).json({ success: false, message: "Failed to list activity logs" });
    }
  };
}

export default new RbacController();
