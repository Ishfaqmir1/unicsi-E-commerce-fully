import {
  ShopifyStore,
  User,
  Product,
  ProductVariant,
  ProductImage,
  reseller_bank_details,
  reseller_gst_details,
  reseller_profile_details,
  Order,
  Reseller,
  Payment,
  PlatformSetting,
  DropshipperSourceRequest,
  DropshipperShopifyPrice,
  Category,
  dropshipper_shopify_secretes,
  ShopifyOrder,
  ShopifyOrderItem,
  ShopifyOrderStatusHistory,
  NdrCase,
  ProductVideo,
} from "../models/index.js";
import {
  parseAnalyticsDateRange,
  getDropshipperBulkOrderAnalytics,
  emptyOrderAnalytics,
  getPreviousPeriodBounds,
  getDropshipperBulkOrderSummaryWithStatus,
  resolveDropshipperAnalyticsFilters,
} from "../utils/dropshipperOrderAnalytics.js";
import {
  saveShopifyProductHistory,
  createShopifyOrders,
  syncShopifyOrderFromWebhook,
  getShopifyProductHistoryService,
  getShopifyOrdersService,
  getShopifyOrdersByStatusService,
} from "../utils/dropshipperFunc.js";
import crypto from "crypto";
import axios from "axios";
import Decimal from "decimal.js";
import bcrypt from "bcryptjs";
import { getAdminBankDetailsForSupplier } from "../utils/adminFunc.js";
import { Op } from "sequelize";
import { mapToShopifyProduct } from "../utils/commonFunc.js";
import { publicFileUrl } from "../utils/publicFileUrl.js";
import { registerShopifyWebhook, unregisterShopifyWebhook, listShopifyWebhooks } from '../services/shopifyWebhookService.js';
import { initiateVelocityReattempt, initiateVelocityRTO } from '../services/velocityLogistics.js';
import { Notification } from '../models/index.js';
import {
  getDropshipperKycSnapshot,
  submitDropshipperKycForReview,
  upsertDropshipperKycAfterDocumentUpdate,
} from "../utils/dropshipperKyc.js";

const API_KEY = process.env.SHOPIFY_API_KEY;
const API_SECRET = process.env.SHOPIFY_API_SECRET;
const SCOPES = process.env.SHOPIFY_SCOPES;
const REDIRECT_URI = process.env.SHOPIFY_REDIRECT_URI;
const SHOPIFY_MANAGER_SETTINGS_KEY = "SHOPIFY_STORE_MANAGER_SETTINGS";

class DropshipperController {
  userPhoneColumnExists = null;
  userProfileColumnMap = null;
  orderTableColumns = null;
  sourceRequestColumnMap = null;

  getUserProfileColumnMap = async () => {
    if (this.userProfileColumnMap) {
      return this.userProfileColumnMap;
    }

    const map = {
      phoneNumberColumn: null,
      addressLine1: null,
      addressLine2: null,
      pincode: null,
      city: null,
      state: null,
      shopifyStoreColumn: null,
      shopifyAccessTokenColumn: null,
    };

    try {
      const tableName = User.getTableName();
      const table =
        typeof tableName === "string" ? tableName : tableName.tableName;
      const definition = await User.sequelize
        .getQueryInterface()
        .describeTable(table);

      const pickColumn = (...columns) =>
        columns.find((column) => Boolean(definition?.[column])) || null;

      map.phoneNumberColumn = pickColumn("phone_number");
      map.addressLine1 = pickColumn("addressLine1", "address_line1");
      map.addressLine2 = pickColumn("addressLine2", "address_line2");
      map.pincode = pickColumn("pincode", "pin_code");
      map.city = pickColumn("city");
      map.state = pickColumn("state");
      map.shopifyStoreColumn = pickColumn("shopify_store", "shopifyStore");
      map.shopifyAccessTokenColumn = pickColumn(
        "shopify_access_token",
        "shopifyAccessToken",
      );

      this.userPhoneColumnExists = Boolean(map.phoneNumberColumn);
    } catch (error) {
      this.userPhoneColumnExists = false;
    }

    this.userProfileColumnMap = map;
    return map;
  };

  getLegacyUserProfileExtraValues = async (userId) => {
    const columnMap = await this.getUserProfileColumnMap();
    const tableName = User.getTableName();
    const queryInterface = User.sequelize.getQueryInterface();

    const pairs = [
      { apiField: "addressLine1", column: columnMap.addressLine1 },
      { apiField: "addressLine2", column: columnMap.addressLine2 },
      { apiField: "pincode", column: columnMap.pincode },
      { apiField: "city", column: columnMap.city },
      { apiField: "state", column: columnMap.state },
    ].filter((pair) => Boolean(pair.column));

    if (pairs.length === 0) {
      return {
        addressLine1: null,
        addressLine2: null,
        pincode: null,
        city: null,
        state: null,
      };
    }

    const values = {
      addressLine1: null,
      addressLine2: null,
      pincode: null,
      city: null,
      state: null,
    };

    for (const { apiField, column } of pairs) {
      try {
        values[apiField] =
          (await queryInterface.rawSelect(
            tableName,
            { where: { user_id: userId } },
            column,
          )) ?? null;
      } catch (error) {
        values[apiField] = null;
      }
    }

    return values;
  };

  getResellerAddressValues = async (userId) => {
    const [profileDetails, legacyValues] = await Promise.all([
      reseller_profile_details.findOne({ where: { user_id: userId } }),
      this.getLegacyUserProfileExtraValues(userId),
    ]);

    return {
      addressLine1:
        profileDetails?.address_line1 ??
        legacyValues?.addressLine1 ??
        null,
      addressLine2:
        profileDetails?.address_line2 ??
        legacyValues?.addressLine2 ??
        null,
      pincode: profileDetails?.pincode ?? legacyValues?.pincode ?? null,
      city: profileDetails?.city ?? legacyValues?.city ?? null,
      state: profileDetails?.state ?? legacyValues?.state ?? null,
    };
  };

  upsertResellerAddressValues = async (userId, nextAddressValues) => {
    const payload = {};
    if (nextAddressValues.addressLine1 !== undefined) {
      payload.address_line1 = nextAddressValues.addressLine1 || null;
    }
    if (nextAddressValues.addressLine2 !== undefined) {
      payload.address_line2 = nextAddressValues.addressLine2 || null;
    }
    if (nextAddressValues.pincode !== undefined) {
      payload.pincode = nextAddressValues.pincode || null;
    }
    if (nextAddressValues.city !== undefined) {
      payload.city = nextAddressValues.city || null;
    }
    if (nextAddressValues.state !== undefined) {
      payload.state = nextAddressValues.state || null;
    }

    if (Object.keys(payload).length === 0) {
      return;
    }

    const [record, created] = await reseller_profile_details.findOrCreate({
      where: { user_id: userId },
      defaults: {
        user_id: userId,
        ...payload,
      },
    });

    if (!created) {
      await record.update(payload);
    }
  };

  hasUnexpectedFields = (body, allowedFields) => {
    const keys = Object.keys(body || {});
    const unexpected = keys.filter((key) => !allowedFields.includes(key));
    return { hasUnexpected: unexpected.length > 0, unexpected };
  };

  formatBankDetails = (record) => ({
    holderName: record?.account_holder_name || null,
    accountNumber: record?.account_number || null,
    ifsc: record?.ifsc_code || null,
    bankName: record?.bank_name || null,
    bankDetailProof: record?.bank_detail_proof || null,
  });

  formatGstDetails = (record) => ({
    gstNumber: record?.gst_number || null,
    panCardNumber: record?.pan_number || null,
    legalName: record?.gst_name || null,
    tradeName: record?.gst_name || null,
    gstCertificate: record?.gst_image || null,
    panCardNumberImage: record?.pan_image || null,
  });

  formatKycStatus = (snapshot) => ({
    status: snapshot?.status || "incomplete",
    canAccessRestrictedFeatures: Boolean(snapshot?.canAccessRestrictedFeatures),
    message: snapshot?.message || "KYC not complete",
    rejectionReason: snapshot?.rejectionReason || null,
    completedDocuments: {
      bank: Boolean(snapshot?.hasBankDetails),
      gst: Boolean(snapshot?.hasGstDetails),
    },
    submittedAt: snapshot?.kycDetails?.submitted_at || null,
    reviewedAt: snapshot?.kycDetails?.reviewed_at || null,
  });

  getUserProfileAttributes = async () => {
    const baseAttributes = [
      "user_id",
      "name",
      "email",
      "role",
      "status",
    ];

    const profileColumnMap = await this.getUserProfileColumnMap();

    if (this.userPhoneColumnExists) {
      baseAttributes.push("phone_number");
    }
    if (profileColumnMap.shopifyStoreColumn === "shopify_store") {
      baseAttributes.push("shopify_store");
    }

    return baseAttributes;
  };

  getAuthenticatedReseller = async (req) => {
    const { userId, role } = req.user || {};

    if (!userId || role !== "RESELLER") {
      return null;
    }

    const attributes = await this.getUserProfileAttributes();
    const user = await User.findOne({ where: { user_id: userId }, attributes });
    return user;
  };

  getAuthenticatedBuyer = async (
    req,
    allowedRoles = ["RESELLER", "CUSTOMER"],
  ) => {
    const { userId, role } = req.user || {};

    if (!userId || !allowedRoles.includes(role)) {
      return null;
    }

    const attributes = await this.getUserProfileAttributes();
    return User.findOne({ where: { user_id: userId }, attributes });
  };

  getBulkOrderConfig = async () => {
    const configRow = await PlatformSetting.findOne({
      where: { setting_key: "BULK_ORDER_CONFIG" },
    });

    if (!configRow?.setting_value) {
      throw new Error(
        "BULK_ORDER_CONFIG is not configured. Please configure it from admin panel.",
      );
    }

    return configRow.setting_value;
  };

  getOrderTableColumns = async () => {
    if (this.orderTableColumns) {
      return this.orderTableColumns;
    }

    try {
      const tableName = Order.getTableName();
      const table =
        typeof tableName === "string" ? tableName : tableName.tableName;
      const definition = await Order.sequelize
        .getQueryInterface()
        .describeTable(table);
      this.orderTableColumns = new Set(Object.keys(definition || {}));
    } catch (error) {
      this.orderTableColumns = new Set();
    }

    return this.orderTableColumns;
  };

  getSourceRequestColumnMap = async () => {
    if (this.sourceRequestColumnMap) {
      return this.sourceRequestColumnMap;
    }

    const map = {
      expectedDailyOrdersColumn: null,
    };

    try {
      const tableName = DropshipperSourceRequest.getTableName();
      const table =
        typeof tableName === "string" ? tableName : tableName.tableName;
      const definition = await DropshipperSourceRequest.sequelize
        .getQueryInterface()
        .describeTable(table);

      const pickColumn = (...columns) =>
        columns.find((column) => Boolean(definition?.[column])) || null;

      map.expectedDailyOrdersColumn = pickColumn(
        "expected_daily_orders",
        "expectedDailyOrders",
      );
    } catch (error) {
      map.expectedDailyOrdersColumn = null;
    }

    this.sourceRequestColumnMap = map;
    return map;
  };

  updateSourceRequestExpectedDailyOrders = async (
    requestId,
    expectedDailyOrders,
  ) => {
    const numericExpectedDailyOrders = Number(expectedDailyOrders);
    if (!Number.isFinite(numericExpectedDailyOrders)) {
      return;
    }

    const { expectedDailyOrdersColumn } = await this.getSourceRequestColumnMap();
    if (!expectedDailyOrdersColumn) {
      return;
    }

    await DropshipperSourceRequest.sequelize.getQueryInterface().bulkUpdate(
      DropshipperSourceRequest.getTableName(),
      {
        [expectedDailyOrdersColumn]: Math.trunc(numericExpectedDailyOrders),
      },
      { request_id: requestId },
    );
  };

  normalizeShopifyActiveStoreForUser = async (userId, transaction = null) => {
    const query = {
      where: { user_id: userId, uninstalled_at: null },
      order: [
        ["updatedAt", "DESC"],
        ["createdAt", "DESC"],
      ],
    };

    if (transaction) {
      query.transaction = transaction;
    }

    const stores = await ShopifyStore.findAll(query);
    if (!stores.length) {
      return {
        stores: [],
        activeStore: null,
        adminDisabled: false,
        adminLockedStoreIds: new Set(),
      };
    }

    const { adminDisabled, disabledStoreIds } =
      await this.getShopifyAdminControlForUser(userId);
    const hasAnyActive = stores.some((store) => Boolean(store.is_active));
    const shouldForceInactive = adminDisabled || hasAnyActive;

    if (shouldForceInactive) {
      await ShopifyStore.update(
        { is_active: false },
        {
          where: {
            user_id: userId,
            uninstalled_at: null,
            is_active: true,
          },
          ...(transaction ? { transaction } : {}),
        },
      );
    }

    const normalizedStores = shouldForceInactive
      ? await ShopifyStore.findAll(query)
      : stores;

    return {
      stores: normalizedStores,
      activeStore: null,
      adminDisabled: Boolean(adminDisabled),
      adminLockedStoreIds: disabledStoreIds,
    };
  };

  syncUserShopifyDefaults = async (userId, _activeStore, transaction = null) => {
    const profileColumnMap = await this.getUserProfileColumnMap();
    const tableName = User.getTableName();
    const updates = {};
    if (profileColumnMap.shopifyStoreColumn) {
      updates[profileColumnMap.shopifyStoreColumn] = null;
    }
    if (profileColumnMap.shopifyAccessTokenColumn) {
      updates[profileColumnMap.shopifyAccessTokenColumn] = null;
    }

    if (Object.keys(updates).length === 0) {
      return;
    }

    await User.sequelize.getQueryInterface().bulkUpdate(
      tableName,
      updates,
      { user_id: userId },
      {
        ...(transaction ? { transaction } : {}),
      },
    );
  };

  getShopifyManagerSettingsRecord = async () => {
    return PlatformSetting.findOne({
      where: { setting_key: SHOPIFY_MANAGER_SETTINGS_KEY },
    });
  };

  getShopifyManagerUserSetting = async (userId) => {
    const settingsRecord = await this.getShopifyManagerSettingsRecord();
    const settingValue =
      settingsRecord &&
      settingsRecord.setting_value &&
      typeof settingsRecord.setting_value === "object"
        ? settingsRecord.setting_value
        : {};
    const byUser =
      settingValue.byUser && typeof settingValue.byUser === "object"
        ? settingValue.byUser
        : {};
    return byUser[userId] && typeof byUser[userId] === "object"
      ? byUser[userId]
      : {};
  };

  getShopifyAdminControlForUser = async (userId) => {
    const userSetting = await this.getShopifyManagerUserSetting(userId);
    const disabledStoreIds = Array.isArray(userSetting?.disabledStoreIds)
      ? userSetting.disabledStoreIds
          .map((value) => String(value || "").trim())
          .filter(Boolean)
      : [];
    if (disabledStoreIds.length === 0) {
      const fallbackStoreId = String(
        userSetting?.lastStatusChange?.storeId || "",
      ).trim();
      const fallbackIsActive = Boolean(userSetting?.lastStatusChange?.isActive);
      if (fallbackStoreId && !fallbackIsActive) {
        disabledStoreIds.push(fallbackStoreId);
      }
    }
    return {
      adminDisabled: Boolean(userSetting?.adminDisabled),
      disabledStoreIds: new Set(disabledStoreIds),
    };
  };

  getShopifyAdminDisabledStoreIdsForUser = async (userId) => {
    const control = await this.getShopifyAdminControlForUser(userId);
    return control.disabledStoreIds;
  };

  isShopifyStoreAdminDisabled = async (userId, storeId) => {
    const normalizedStoreId = String(storeId || "").trim();
    if (!normalizedStoreId) return false;
    const disabledStoreIds =
      await this.getShopifyAdminDisabledStoreIdsForUser(userId);
    return disabledStoreIds.has(normalizedStoreId);
  };

  isShopifyAdminDisabledForUser = async (userId) => {
    const control = await this.getShopifyAdminControlForUser(userId);
    return Boolean(control.adminDisabled);
  };

  normalizeShopifyStoreDomain = (value) =>
    String(value || "")
      .trim()
      .replace(/^https?:\/\//i, "")
      .replace(/\/+$/, "")
      .toLowerCase();

  getSafeShopifyStoreErrorResponse = (
    error,
    fallbackMessage = "Failed to process Shopify store request",
  ) => {
    const dbCode = error?.original?.code || error?.parent?.code || null;
    const detail =
      error?.original?.detail ||
      error?.parent?.detail ||
      error?.original?.message ||
      error?.parent?.message ||
      error?.message ||
      "";
    const messageText = String(detail || "");

    const isTxnAborted = /current transaction is aborted/i.test(messageText);
    const isUniqueViolation =
      error?.name === "SequelizeUniqueConstraintError" ||
      String(dbCode) === "23505";
    const isUndefinedColumn = String(dbCode) === "42703";

    if (isUniqueViolation) {
      return {
        statusCode: 409,
        clientMessage:
          "This Shopify store is already linked. Please edit the existing store instead of creating a duplicate.",
        dbCode,
        detail,
      };
    }

    if (isTxnAborted) {
      return {
        statusCode: 500,
        clientMessage:
          "Failed to save Shopify store due to a database transaction issue. Please retry once. If it still fails, contact support.",
        dbCode,
        detail,
      };
    }

    if (isUndefinedColumn) {
      return {
        statusCode: 500,
        clientMessage:
          "Failed to process Shopify store due to a schema mismatch. Please contact support.",
        dbCode,
        detail,
      };
    }

    const requestedStatus = Number(error?.statusCode);
    const safeStatusCode =
      Number.isInteger(requestedStatus) &&
      requestedStatus >= 400 &&
      requestedStatus < 600
        ? requestedStatus
        : 500;

    return {
      statusCode: safeStatusCode,
      clientMessage:
        safeStatusCode >= 500
          ? fallbackMessage
          : messageText || fallbackMessage,
      dbCode,
      detail,
    };
  };

  buildFileUrl = (req, fieldName) => {
    const file = req.files?.[fieldName]?.[0];
    return publicFileUrl(req, file);
  };

  getProfile = async (req, res) => {
    try {
      const user = await this.getAuthenticatedReseller(req);

      if (!user) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      const [extraProfile, kycSnapshot] = await Promise.all([
        this.getResellerAddressValues(user.user_id),
        getDropshipperKycSnapshot(user.user_id),
      ]);

      return res.status(200).json({
        success: true,
        data: {
          user_id: user.user_id,
          store_id: user.user_id,
          name: user.name,
          email: user.email,
          phone_number: user.phone_number || null,
          role: user.role,
          status: user.status,
          shopify_store: user.shopify_store,
          addressLine1: extraProfile.addressLine1,
          addressLine2: extraProfile.addressLine2,
          pincode: extraProfile.pincode,
          city: extraProfile.city,
          state: extraProfile.state,
          kycStatus: this.formatKycStatus(kycSnapshot),
        },
      });
    } catch (error) {
      console.error(error);
      return res.status(500).json({ success: false, error: error.message });
    }
  };

  updateProfile = async (req, res) => {
    try {
      const user = await this.getAuthenticatedReseller(req);

      if (!user) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      const profileColumnMap = await this.getUserProfileColumnMap();
      const { name, email, phoneNumber, phone_number } = req.body;
      const nextName =
        typeof name === "string" ? name.trim() : undefined;
      const nextEmail =
        typeof email === "string" ? email.trim().toLowerCase() : undefined;
      const normalizeOptionalText = (value) =>
        value == null ? undefined : String(value).trim();
      const currentEmailRaw = String(user.email || "").trim();
      const currentEmail = currentEmailRaw.toLowerCase();

      if (nextEmail && nextEmail !== currentEmail) {
        return res
          .status(400)
          .json({ success: false, error: "Email cannot be changed" });
      }

      if (nextName) {
        user.name = nextName;
      }
      user.email = currentEmailRaw;
      if (this.userPhoneColumnExists) {
        user.phone_number = phoneNumber ?? phone_number ?? user.phone_number;
      }

      await user.save();

      const addressPayload = {};
      const nextAddressLine1 = normalizeOptionalText(
        req.body?.addressLine1 ?? req.body?.address_line1,
      );
      const nextAddressLine2 = normalizeOptionalText(
        req.body?.addressLine2 ?? req.body?.address_line2,
      );
      const nextPincode = normalizeOptionalText(
        req.body?.pincode ?? req.body?.pin_code,
      );
      const nextCity = normalizeOptionalText(req.body?.city);
      const nextState = normalizeOptionalText(req.body?.state);

      await this.upsertResellerAddressValues(user.user_id, {
        addressLine1: nextAddressLine1,
        addressLine2: nextAddressLine2,
        pincode: nextPincode,
        city: nextCity,
        state: nextState,
      });

      // Backward compatibility for environments where address columns still exist on Users.
      if (
        profileColumnMap.addressLine1 &&
        nextAddressLine1 !== undefined
      ) {
        addressPayload[profileColumnMap.addressLine1] = nextAddressLine1;
      }
      if (
        profileColumnMap.addressLine2 &&
        nextAddressLine2 !== undefined
      ) {
        addressPayload[profileColumnMap.addressLine2] = nextAddressLine2;
      }
      if (profileColumnMap.pincode && nextPincode !== undefined) {
        addressPayload[profileColumnMap.pincode] = nextPincode;
      }
      if (profileColumnMap.city && nextCity !== undefined) {
        addressPayload[profileColumnMap.city] = nextCity;
      }
      if (profileColumnMap.state && nextState !== undefined) {
        addressPayload[profileColumnMap.state] = nextState;
      }

      if (Object.keys(addressPayload).length > 0) {
        await User.sequelize
          .getQueryInterface()
          .bulkUpdate(User.getTableName(), addressPayload, {
            user_id: user.user_id,
          });
      }

      const [extraProfile, kycSnapshot] = await Promise.all([
        this.getResellerAddressValues(user.user_id),
        getDropshipperKycSnapshot(user.user_id),
      ]);

      return res.status(200).json({
        success: true,
        data: {
          user_id: user.user_id,
          store_id: user.user_id,
          name: user.name,
          email: user.email,
          phone_number: user.phone_number || null,
          role: user.role,
          status: user.status,
          addressLine1: extraProfile.addressLine1,
          addressLine2: extraProfile.addressLine2,
          pincode: extraProfile.pincode,
          city: extraProfile.city,
          state: extraProfile.state,
          kycStatus: this.formatKycStatus(kycSnapshot),
        },
        message: "Profile updated successfully",
      });
    } catch (error) {
      console.error(error);
      return res.status(500).json({ success: false, error: error.message });
    }
  };

  changePassword = async (req, res) => {
    try {
      const { userId, role } = req.user || {};
      const allowedRoles = ["RESELLER", "ADMIN", "KEY_ACCOUNT_MANAGER"];

      if (!userId || !allowedRoles.includes(role)) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      const user = await User.findOne({
        where: { user_id: userId },
        attributes: ["user_id", "password", "role"],
      });

      if (!user || !allowedRoles.includes(user.role)) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      const currentPassword = String(req.body?.currentPassword || "");
      const newPassword = String(req.body?.newPassword || "");
      const confirmPassword = String(req.body?.confirmPassword || "");

      if (!currentPassword || !newPassword || !confirmPassword) {
        return res.status(400).json({
          success: false,
          error:
            "currentPassword, newPassword and confirmPassword are required",
        });
      }

      if (newPassword !== confirmPassword) {
        return res.status(400).json({
          success: false,
          error: "New password and confirm password do not match",
        });
      }

      if (currentPassword === newPassword) {
        return res.status(400).json({
          success: false,
          error: "New password must be different from current password",
        });
      }

      const isCurrentPasswordValid = await bcrypt.compare(
        currentPassword,
        user.password || "",
      );

      if (!isCurrentPasswordValid) {
        return res.status(400).json({
          success: false,
          error: "Current password is incorrect",
        });
      }

      const hashedPassword = await bcrypt.hash(newPassword, 10);
      user.password = hashedPassword;
      await user.save();

      return res.status(200).json({
        success: true,
        message: "Password changed successfully",
      });
    } catch (error) {
      console.error(error);
      return res.status(500).json({ success: false, error: error.message });
    }
  };

  saveBankDetails = async (req, res) => {
    try {
      const user = await this.getAuthenticatedReseller(req);

      if (!user) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      const { hasUnexpected, unexpected } = this.hasUnexpectedFields(req.body, [
        "holderName",
        "accountNumber",
        "ifsc",
        "bankName",
        "holderEmail",
      ]);

      if (hasUnexpected) {
        return res.status(400).json({
          success: false,
          error: `Unexpected fields: ${unexpected.join(", ")}`,
        });
      }

      const { holderName, accountNumber, ifsc, bankName } = req.body;
      const normalizedHolderName = String(holderName || "").trim();
      const normalizedAccountNumber = String(accountNumber || "").trim();
      const normalizedIfsc = String(ifsc || "").trim();
      const normalizedBankName = String(bankName || "").trim();

      if (
        !normalizedHolderName ||
        !normalizedAccountNumber ||
        !normalizedIfsc
      ) {
        return res.status(400).json({
          success: false,
          error:
            "holderName, accountNumber and ifsc are required and cannot be null",
        });
      }

      const existingDetails = await reseller_bank_details.findOne({
        where: { user_id: user.user_id },
      });

      const bankProofUrl = this.buildFileUrl(req, "bankDetailProof");

      if (!bankProofUrl && !existingDetails?.bank_detail_proof) {
        return res.status(400).json({
          success: false,
          error: "bankDetailProof is required",
        });
      }

      const payload = {
        user_id: user.user_id,
        bank_name: normalizedBankName || existingDetails?.bank_name || null,
        account_holder_name: normalizedHolderName,
        account_number: normalizedAccountNumber,
        ifsc_code: normalizedIfsc,
        bank_detail_proof:
          bankProofUrl || existingDetails?.bank_detail_proof || null,
        bank_details_status: true,
      };

      let data;

      if (existingDetails) {
        await existingDetails.update(payload);
        data = existingDetails;
      } else {
        data = await reseller_bank_details.create(payload);
      }

      const kycSnapshot = await upsertDropshipperKycAfterDocumentUpdate(
        user.user_id,
      );

      return res.status(200).json({
        success: true,
        data: this.formatBankDetails(data),
        kycStatus: this.formatKycStatus(kycSnapshot),
        message: "Bank details saved successfully",
      });
    } catch (error) {
      console.error(error);
      return res.status(500).json({ success: false, error: error.message });
    }
  };

  getBankDetails = async (req, res) => {
    try {
      const user = await this.getAuthenticatedReseller(req);

      if (!user) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      const data = await reseller_bank_details.findOne({
        where: { user_id: user.user_id },
      });
      const kycSnapshot = await getDropshipperKycSnapshot(user.user_id);

      return res.status(200).json({
        success: true,
        data: this.formatBankDetails(data),
        kycStatus: this.formatKycStatus(kycSnapshot),
        user_id: user.user_id,
        store_id: user.user_id,
      });
    } catch (error) {
      console.error(error);
      return res.status(500).json({ success: false, error: error.message });
    }
  };

  getAdminBankDetails = async (req, res) => {
    try {
      const user = await this.getAuthenticatedReseller(req);

      if (!user) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }
      // return res.json({ user });

      const result = await getAdminBankDetailsForSupplier();
      const resultant = result[0].setting_value.paymentAccount;
      console.log("resultant", resultant)

      // if (!result.success) {
      //   return res.status(404).json(result);
      // }

      return res.status(200).json({ success: true, data: resultant });
    } catch (error) {
      console.error(error);
      return res.status(500).json({ success: false, error: error.message });
    }
  };

  saveGstDetails = async (req, res) => {
    try {
      const user = await this.getAuthenticatedReseller(req);

      if (!user) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      const { hasUnexpected, unexpected } = this.hasUnexpectedFields(req.body, [
        "gstNumber",
        "panCardNumber",
        "legalName",
        "tradeName",
        "doorNumber",
        "floorNumber",
        "buildingName",
        "street",
        "locality",
        "district",
        "city",
        "state",
        "pincode",
      ]);

      if (hasUnexpected) {
        return res.status(400).json({
          success: false,
          error: `Unexpected fields: ${unexpected.join(", ")}`,
        });
      }

      const { gstNumber, panCardNumber, legalName, tradeName } = req.body;
      const normalizedGstNumber = String(gstNumber || "").trim();
      const normalizedPanCardNumber = String(panCardNumber || "").trim();
      const normalizedLegalName = String(legalName || "").trim();
      const normalizedTradeName = String(tradeName || "").trim();

      const existingDetails = await reseller_gst_details.findOne({
        where: { user_id: user.user_id },
      });

      const gstImage = this.buildFileUrl(req, "gstCertificate");
      const panImage = this.buildFileUrl(req, "panCardNumberImage");

      const hasAnyGstInput = Boolean(
        normalizedGstNumber ||
          normalizedPanCardNumber ||
          normalizedTradeName ||
          gstImage ||
          panImage,
      );

      if (!hasAnyGstInput && !existingDetails) {
        const kycSnapshot = await upsertDropshipperKycAfterDocumentUpdate(
          user.user_id,
        );
        return res.status(200).json({
          success: true,
          data: null,
          kycStatus: this.formatKycStatus(kycSnapshot),
          message: "GST details skipped. This section is optional.",
        });
      }

      if (!hasAnyGstInput && existingDetails) {
        const kycSnapshot = await upsertDropshipperKycAfterDocumentUpdate(
          user.user_id,
        );
        return res.status(200).json({
          success: true,
          data: this.formatGstDetails(existingDetails),
          kycStatus: this.formatKycStatus(kycSnapshot),
          message: "No GST changes to save.",
        });
      }

      const resolvedGstNumber =
        normalizedGstNumber || String(existingDetails?.gst_number || "").trim();
      const resolvedPanNumber =
        normalizedPanCardNumber || String(existingDetails?.pan_number || "").trim();
      const resolvedLegalName =
        normalizedTradeName ||
        normalizedLegalName ||
        String(existingDetails?.gst_name || "").trim() ||
        resolvedGstNumber;

      if (!resolvedGstNumber) {
        return res.status(400).json({
          success: false,
          error: "gstNumber is required when saving GST details",
        });
      }

      if (!resolvedPanNumber) {
        return res.status(400).json({
          success: false,
          error: "panCardNumber is required when saving GST details",
        });
      }

      if (!panImage && !existingDetails?.pan_image) {
        return res.status(400).json({
          success: false,
          error: "panCardNumberImage is required",
        });
      }

      const payload = {
        user_id: user.user_id,
        gst_name: resolvedLegalName,
        gst_number: resolvedGstNumber,
        pan_number: resolvedPanNumber,
        gst_validity: new Date(),
        gst_status: true,
        gst_image: gstImage || existingDetails?.gst_image || null,
        pan_image: panImage || existingDetails?.pan_image || null,
      };

      let data;

      if (existingDetails) {
        await existingDetails.update(payload);
        data = existingDetails;
      } else {
        data = await reseller_gst_details.create(payload);
      }

      const kycSnapshot = await upsertDropshipperKycAfterDocumentUpdate(
        user.user_id,
      );

      return res.status(200).json({
        success: true,
        data: this.formatGstDetails(data),
        kycStatus: this.formatKycStatus(kycSnapshot),
        message: "GST details saved successfully",
      });
    } catch (error) {
      console.error(error);
      return res.status(500).json({ success: false, error: error.message });
    }
  };

  getGstDetails = async (req, res) => {
    try {
      const user = await this.getAuthenticatedReseller(req);

      if (!user) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      const data = await reseller_gst_details.findOne({
        where: { user_id: user.user_id },
      });
      const kycSnapshot = await getDropshipperKycSnapshot(user.user_id);

      return res.status(200).json({
        success: true,
        data: this.formatGstDetails(data),
        kycStatus: this.formatKycStatus(kycSnapshot),
        user_id: user.user_id,
        store_id: user.user_id,
      });
    } catch (error) {
      console.error(error);
      return res.status(500).json({ success: false, error: error.message });
    }
  };

  getKycStatus = async (req, res) => {
    try {
      const user = await this.getAuthenticatedReseller(req);

      if (!user) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      const snapshot = await getDropshipperKycSnapshot(user.user_id);
      return res.status(200).json({
        success: true,
        data: this.formatKycStatus(snapshot),
      });
    } catch (error) {
      console.error("Error fetching dropshipper KYC status:", error);
      return res.status(500).json({ success: false, error: error.message });
    }
  };

  submitKyc = async (req, res) => {
    try {
      const user = await this.getAuthenticatedReseller(req);

      if (!user) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      await Reseller.findOrCreate({
        where: { user_id: user.user_id },
        defaults: {
          user_id: user.user_id,
          status: "active",
        },
      });

      const result = await submitDropshipperKycForReview(user.user_id);

      if (!result.success) {
        return res.status(result.statusCode || 400).json({
          success: false,
          error: result.message || "Unable to submit KYC",
          data: this.formatKycStatus(result.snapshot),
        });
      }

      return res.status(200).json({
        success: true,
        message: result.message,
        data: this.formatKycStatus(result.snapshot),
      });
    } catch (error) {
      console.error("Error submitting dropshipper KYC:", error);
      return res.status(500).json({ success: false, error: error.message });
    }
  };

  generateInvoiceNumber = () => {
    const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
    return `INV-BULK-${Date.now()}-${rand}`;
  };

  getPlatformPaymentAccountDetails = async () => {
    const config = await this.getBulkOrderConfig();
    const paymentAccount = config?.paymentAccount;

    if (!paymentAccount) {
      throw new Error("paymentAccount is missing in BULK_ORDER_CONFIG");
    }

    return paymentAccount;
  };

  createBulkOrder = async (req, res) => {
    try {
      const config = await this.getBulkOrderConfig();
      const allowedRoles = config.allowRoles || ["RESELLER", "CUSTOMER"];
      const buyerUser = await this.getAuthenticatedBuyer(req, allowedRoles);

      if (!buyerUser) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      const {
        productId,
        quantity,
        customerName,
        customerPhone,
        customerEmail,
        deliveryAddress,
        transactionReference,
        paymentMode,
        amount,
        notes,
        gstNumber
      } = req.body;



      const paymentScreenshot = this.buildFileUrl(req, "paymentScreenshot");
      if (!paymentScreenshot) {
        return res.status(400).json({
          success: false,
          error: "paymentScreenshot is required",
        });
      }

      const product = await Product.findOne({
        where: { product_id: productId },
      });

      if (!product) {
        return res
          .status(404)
          .json({ success: false, error: "Product not found" });
      }

      // SUPPLIER-LEVEL SETTINGS: Fetch from product (set by supplier)
      // minOrderQty: from product.minimum_order_quantity (supplier sets per product)
      const productMinOrderQty = Number(product.minimum_order_quantity || 10);

      if (Number(quantity) < productMinOrderQty) {
        return res.status(400).json({
          success: false,
          error: `Minimum order quantity is ${productMinOrderQty}`,
        });
      }

      // ADMIN-LEVEL SETTINGS: Fetch from platform config
      const defaultMarginPerPiece = new Decimal(
        config.defaultMarginPerPiece || 0,
      );

      if (
        (product.bulk_price === null || product.bulk_price === undefined) &&
        (product.transfer_price === null ||
          product.transfer_price === undefined)
      ) {
        return res.status(400).json({
          success: false,
          error:
            "Pricing is not configured for this product. Provide bulk_price or transfer_price.",
        });
      }

      const unitBulkPrice =
        product.bulk_price !== null && product.bulk_price !== undefined
          ? new Decimal(product.bulk_price)
          : new Decimal(product.transfer_price).plus(defaultMarginPerPiece);

      const unitTransferPrice =
        product.transfer_price !== null && product.transfer_price !== undefined
          ? new Decimal(product.transfer_price)
          : Decimal.max(unitBulkPrice.minus(defaultMarginPerPiece), 0);

      const qty = new Decimal(quantity);

      // SUPPLIER-LEVEL SETTINGS: Get GST rate from product (set by supplier)
      const applicableGstRate = new Decimal(product.gst_rate ?? 0.18);

      // Per-order shipping: admin-set on product (falls back to legacy default if unset)
      const rawShip = product.default_shipping_charge;
      const shippingAmount =
        rawShip != null && rawShip !== "" && Number.isFinite(Number(rawShip))
          ? new Decimal(rawShip)
          : new Decimal(50);
      const platformMarginPerPiece = Decimal.max(
        unitBulkPrice.minus(unitTransferPrice),
        0,
      ).toDecimalPlaces(2);
      const platformTotalMargin = platformMarginPerPiece
        .mul(qty)
        .toDecimalPlaces(2);
      const supplierPayoutAmount = unitTransferPrice
        .mul(qty)
        .toDecimalPlaces(2);

      const [resellerRecord] = await Reseller.findOrCreate({
        where: { user_id: buyerUser.user_id },
        defaults: {
          user_id: buyerUser.user_id,
          status: "active",
        },
      });

      const subtotal = unitBulkPrice.mul(qty).toDecimalPlaces(2);
      const gstAmount = subtotal.mul(applicableGstRate).toDecimalPlaces(2);
      const totalPayable = subtotal
        .plus(gstAmount)
        .plus(shippingAmount)
        .toDecimalPlaces(2);

      const invoiceNumber = this.generateInvoiceNumber();
      const pendingPaymentStatus =
        config?.statusFlow?.pendingPayment || "Pending Payment";

      const orderPayload = {
        reseller_id: resellerRecord.reseller_id,
        order_type: "BULK",
        quantity: quantity,
        // unit_bulk_price: unitBulkPrice.toFixed(2),
        subtotal: subtotal.toFixed(2),
        shipping_amount: shippingAmount.toFixed(2),
        // gst_rate: applicableGstRate.toFixed(4),
        gst_amount: gstAmount.toFixed(2),
        total_payable: totalPayable.toFixed(2),
        total_amount: totalPayable.toFixed(2),
        invoice_number: invoiceNumber,
        user_business_details: {
          customerEmail: customerEmail || null,
          notes: notes || null,
        },
        customer_name: customerName,
        customer_phone: customerPhone,
        shipping_address: deliveryAddress,
        // supplier_transfer_price: unitTransferPrice.toFixed(2),
        platform_margin_per_piece: platformMarginPerPiece.toFixed(2),
        platform_total_margin: platformTotalMargin.toFixed(2),
        supplier_payout_amount: supplierPayoutAmount.toFixed(2),
        supplier_payout_status: "PENDING_DELIVERY",
        supplier_payout_cycle: config?.settlement?.cycle || null,
        payment_method: paymentMode === "upi" ? "UPI" : "DIRECT_BANK_TRANSFER",
        payment_status: "PROOF_SUBMITTED",
        transaction_reference: transactionReference,
        order_status: pendingPaymentStatus,
        orderDetails: [product],
        gst_number: gstNumber || null,
      };

      const orderColumns = await this.getOrderTableColumns();
      if (orderColumns.has("supplier_id")) {
        orderPayload.supplier_id = product.supplier_id;
      }

      const order = await Order.create(orderPayload);

      const payableAmount = new Decimal(
        amount ?? Number(order.total_payable || order.total_amount || 0),
      ).toDecimalPlaces(2);

      const payment = await Payment.create({
        order_id: order.order_id,
        payment_mode: paymentMode,
        amount: Number(payableAmount.toString()),
        payment_status: "initiated",
        transaction_ref: transactionReference,
        payment_screenshot_url: paymentScreenshot,
        verification_status: "pending",
        gateway: notes || null,
      });

      const companyBankDetails = await this.getPlatformPaymentAccountDetails();
      const productPlain = product.get({ plain: true });
      const productDetails = {
        ...productPlain,
        productId: productPlain.product_id,
        supplierId: productPlain.supplier_id,
        categoryId: productPlain.category_id,
        bulkPrice: productPlain.bulk_price,
        transferPrice: productPlain.transfer_price,
        gstRate: productPlain.gst_rate,
        minimumOrderQuantity: productPlain.minimum_order_quantity,
        bulkPriceRefreshDays: productPlain.bulk_price_refresh_days,
        approvalStatus: productPlain.approval_status,
        lifecycleStatus: productPlain.lifecycle_status,
      };

      return res.status(201).json({
        success: true,
        message:
          "Bulk order submitted with payment proof. Awaiting admin verification.",
        data: {
          orderId: order.order_id,
          invoiceNumber: order.invoice_number,
          productDetails: [productDetails],
          quantity: order.quantity,
          customerName: order.customer_name,
          customerPhone: order.customer_phone,
          customerEmail: customerEmail || null,
          deliveryAddress: order.shipping_address,
          unitBulkPrice: order.unit_bulk_price,
          subtotal: order.subtotal,
          shippingAmount: order.shipping_amount,
          gstRate: order.gst_rate,
          gstAmount: order.gst_amount,
          totalPayable: order.total_payable,
          orderStatus: order.order_status,
          paymentStatus: order.payment_status,
          transactionReference: order.transaction_reference,
          gstNumber: order.gst_number,
          paymentProof: {
            paymentId: payment.payment_id,
            paymentMode: payment.payment_mode,
            amount: payment.amount,
            screenshotUrl: payment.payment_screenshot_url,
            verificationStatus: payment.verification_status,
          },
          companyBankDetails,
        },
      });
    } catch (error) {
      console.error(error);
      return res.status(500).json({ success: false, error: error.message });
    }
  };

  getBulkOrderBankDetails = async (req, res) => {
    try {
      const config = await this.getBulkOrderConfig();
      const allowedRoles = config.allowRoles || ["RESELLER", "CUSTOMER"];
      const buyerUser = await this.getAuthenticatedBuyer(req, allowedRoles);

      if (!buyerUser) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      const { productId } = req.params;
      const product = await Product.findOne({
        where: { product_id: productId },
      });

      if (!product) {
        return res
          .status(404)
          .json({ success: false, error: "Product not found" });
      }

      const companyBankDetails = await this.getPlatformPaymentAccountDetails();

      return res.status(200).json({
        success: true,
        data: {
          productId,
          supplierId: product.supplier_id,
          minOrderQty: Number(product.minimum_order_quantity || 10),
          companyBankDetails,
        },
      });
    } catch (error) {
      console.error(error);
      return res.status(500).json({ success: false, error: error.message });
    }
  };

  submitSourceRequest = async (req, res) => {
    try {
      const user = await this.getAuthenticatedReseller(req);

      if (!user) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      const {
        productName,
        productCategoryId,
        productCategory,
        productImageUrl,
        productUrl,
        expectedPrice,
        expectedDailyOrders,
      } = req.body;

      const uploadedImageUrl = this.buildFileUrl(req, "productImage");
      const normalizeText = (value) =>
        typeof value === "string" && value.trim() ? value.trim() : null;
      const normalizedProductName = normalizeText(productName);
      const directProductUrl =
        normalizeText(productUrl) || normalizeText(productImageUrl);
      const categoryInput =
        normalizeText(productCategoryId) || normalizeText(productCategory);
      const expectedDailyOrdersValue = Number(expectedDailyOrders);
      const hasUploadedImage = Boolean(uploadedImageUrl);
      const hasDirectProductUrl = Boolean(directProductUrl);
      const UUID_REGEX =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

      if (!categoryInput) {
        return res.status(400).json({
          success: false,
          error: "Please select a featured category.",
        });
      }

      if (!normalizedProductName) {
        return res.status(400).json({
          success: false,
          error: "Product name is required.",
        });
      }

      if (
        !Number.isFinite(expectedDailyOrdersValue) ||
        expectedDailyOrdersValue <= 0
      ) {
        return res.status(400).json({
          success: false,
          error: "expectedDailyOrders must be a positive number",
        });
      }

      if (!hasUploadedImage && !hasDirectProductUrl) {
        return res.status(400).json({
          success: false,
          error:
            "Either productImage upload or productUrl/productImageUrl is required",
        });
      }

      if (hasUploadedImage && hasDirectProductUrl) {
        return res.status(400).json({
          success: false,
          error:
            "Provide either productImage upload or productUrl/productImageUrl, not both",
        });
      }

      const categoryWhere = UUID_REGEX.test(categoryInput)
        ? { id: categoryInput }
        : { name: categoryInput };
      const featuredCategory = await Category.findOne({
        attributes: ["id", "name"],
        where: {
          ...categoryWhere,
          is_active: true,
          is_featured: true,
        },
      });

      if (!featuredCategory) {
        return res.status(400).json({
          success: false,
          error:
            "Selected category is not available for sourcing. Please choose a featured category.",
        });
      }

      const sourceRequest = await DropshipperSourceRequest.create({
        user_id: user.user_id,
        product_name: normalizedProductName,
        product_category: featuredCategory.name,
        product_image_url: uploadedImageUrl || directProductUrl,
        product_url: directProductUrl,
        expected_price: expectedPrice,
        status: "IN_REVIEW",
      });

      await this.updateSourceRequestExpectedDailyOrders(
        sourceRequest.request_id,
        expectedDailyOrdersValue,
      );

      return res.status(201).json({
        success: true,
        message: "Product sourcing request submitted successfully",
        data: {
          requestId: sourceRequest.request_id,
          productName: sourceRequest.product_name,
          productCategory: sourceRequest.product_category,
          productCategoryId: featuredCategory.id,
          productImageUrl: sourceRequest.product_image_url,
          productUrl: sourceRequest.product_url,
          expectedPrice: sourceRequest.expected_price,
          expectedDailyOrders: Math.trunc(expectedDailyOrdersValue),
          status: sourceRequest.status,
          createdAt: sourceRequest.created_at,
        },
      });
    } catch (error) {
      console.error("Error submitting source request:", error);
      return res.status(500).json({ success: false, error: error.message });
    }
  };

  // connect shopify
  connectShopify = async (req, res) => {
    try {
      const { shop } = req.query;

      if (!shop || !shop.endsWith(".myshopify.com")) {
        return res.status(400).json({ error: "Invalid shop domain" });
      }

      console.log("req.user==>26", req.user);

      // Create secure state payload
      const statePayload = {
        userId: req.user.userId,
        nonce: crypto.randomBytes(8).toString("hex"),
      };

      const state = Buffer.from(JSON.stringify(statePayload)).toString(
        "base64",
      );

      const installUrl = `https://${shop}/admin/oauth/authorize?client_id=${API_KEY}&scope=${encodeURIComponent(
        SCOPES,
      )}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&state=${state}`;

      res.json({ installUrl });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Failed to connect Shopify" });
    }
  };

  // callback shopify
  callbackShopify = async (req, res) => {
    try {
      const { hmac, signature, ...query } = req.query;

      const map = Object.keys(query)
        .sort()
        .map(
          (key) =>
            `${key}=${Array.isArray(query[key]) ? query[key].join(",") : query[key]}`,
        )
        .join("&");

      // const userId = req.user.userId;

      const generatedHash = crypto
        .createHmac("sha256", API_SECRET)
        .update(map)
        .digest("hex");

      if (generatedHash !== hmac) {
        console.log("Generated:", generatedHash);
        console.log("Shopify:", hmac);
        console.log("Message:", map);
        return res.status(400).send("HMAC validation failed");
      }

      const { shop, code, state } = query;

      const decodedState = JSON.parse(
        Buffer.from(state, "base64").toString("utf8"),
      );

      const userId = decodedState.userId;

      const tokenRes = await axios.post(
        `https://${shop}/admin/oauth/access_token`,
        {
          client_id: API_KEY,
          client_secret: API_SECRET,
          code,
        },
      );

      const { access_token, scope } = tokenRes.data;

      await ShopifyStore.upsert(
        {
          store_name: shop,
          store_url: `https://${shop}`,
          access_token,
          scope,
          installed_at: new Date(),
          is_active: false,
        },
        {
          conflictFields: ["store_name"],
        },
      );

      await User.update(
        {
          shopify_store: null,
          shopify_access_token: null,
        },
        {
          where: { user_id: userId },
        },
      );

      res.redirect(`${process.env.FRONTEND_URL4}/marketplace/connect/success`);
    } catch (error) {
      console.error(error.response?.data || error);
      res.status(500).send("Shopify connection failed");
    }
  };

  pushProductToShopify = async (req, res) => {
    try {
      const user = await this.getAuthenticatedReseller(req);
      if (!user) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      const {
        productData,
        productId,
        selected_store_ids,
        selectedStoreIds,
        store_ids,
        storeIds,
      } = req.body || {};
      if (!productData) {
        return res.status(400).json({
          success: false,
          error: "productData is required",
        });
      }

      const requestedStoreIdsRaw = Array.isArray(selected_store_ids)
        ? selected_store_ids
        : Array.isArray(selectedStoreIds)
          ? selectedStoreIds
          : Array.isArray(store_ids)
            ? store_ids
            : Array.isArray(storeIds)
              ? storeIds
              : [];
      const requestedStoreIds = Array.from(
        new Set(
          requestedStoreIdsRaw
            .map((value) => String(value || "").trim())
            .filter(Boolean),
        ),
      );

      const { adminDisabled, disabledStoreIds } =
        await this.getShopifyAdminControlForUser(user.user_id);

      if (adminDisabled) {
        return res.status(403).json({
          success: false,
          code: "SHOPIFY_STORE_DISABLED_BY_ADMIN",
          error:
            "Your Shopify stores are currently disabled by admin. Please contact support.",
        });
      }

      const stores = await ShopifyStore.findAll({
        where: {
          user_id: user.user_id,
          uninstalled_at: null,
        },
        order: [
          ["updatedAt", "DESC"],
          ["createdAt", "DESC"],
        ],
      });

      if (!stores.length) {
        return res.status(400).json({
          success: false,
          error: "No Shopify store found. Please connect a store first.",
        });
      }

      const normalizedProductId = String(
        productId ||
          productData?.product_id ||
          productData?.productId ||
          "",
      ).trim();
      const normalizedSellingPrice = Number(
        productData?.dropshipperSellingPrice ??
          productData?.variants?.[0]?.ourPrice ??
          productData?.variants?.[0]?.price ??
          0,
      );
      const shopifyProductMrp = Number.isFinite(normalizedSellingPrice)
        ? normalizedSellingPrice
        : 0;

      const normalizedStores = stores.map((store) => {
        const storeId = String(store.storeId || "").trim();
        const storeUrl = String(store.store_url || "").trim();
        return {
          row: store,
          storeId,
          storeName: String(store.store_name || "").trim() || "Shopify Store",
          storeUrl,
          shopDomain: this.normalizeShopifyStoreDomain(storeUrl),
          hasToken: Boolean(String(store.access_token || "").trim()),
        };
      });

      const storesById = new Map(
        normalizedStores.map((store) => [store.storeId, store]),
      );

      let targetStores = [];
      if (requestedStoreIds.length > 0) {
        const unknownStoreIds = requestedStoreIds.filter(
          (storeId) => !storesById.has(storeId),
        );
        if (unknownStoreIds.length > 0) {
          return res.status(400).json({
            success: false,
            error: "One or more selected stores are invalid for this account.",
            invalid_store_ids: unknownStoreIds,
          });
        }
        targetStores = requestedStoreIds
          .map((storeId) => storesById.get(storeId))
          .filter(Boolean);
      } else {
        return res.status(400).json({
          success: false,
          error: "Please select at least one Shopify store.",
        });
      }

      if (!targetStores.length) {
        return res.status(400).json({
          success: false,
          error: "Please select at least one Shopify store.",
        });
      }

      const blockedStores = targetStores.filter((store) =>
        disabledStoreIds.has(store.storeId),
      );
      if (blockedStores.length > 0) {
        return res.status(403).json({
          success: false,
          code: "SHOPIFY_STORE_DISABLED_BY_ADMIN",
          error:
            "One or more selected stores are disabled by admin and cannot receive products.",
          blocked_store_ids: blockedStores.map((store) => store.storeId),
          blocked_store_names: blockedStores.map((store) => store.storeName),
        });
      }

      const invalidConnectionStores = targetStores.filter(
        (store) => !store.shopDomain || !store.hasToken,
      );
      if (invalidConnectionStores.length > 0) {
        return res.status(400).json({
          success: false,
          error:
            "One or more selected stores are missing valid Shopify connection details.",
          invalid_store_ids: invalidConnectionStores.map((store) => store.storeId),
          invalid_store_names: invalidConnectionStores.map(
            (store) => store.storeName,
          ),
        });
      }

      const shopifyPayload = mapToShopifyProduct(productData);
      if (!shopifyPayload.product) {
        return res.status(400).json({
          success: false,
          error: "Failed to map product data to Shopify format",
        });
      }

      const pushedStores = [];
      const failedStores = [];

      for (const targetStore of targetStores) {
        try {
          const productRes = await axios.post(
            `https://${targetStore.shopDomain}/admin/api/2026-01/products.json`,
            shopifyPayload,
            {
              headers: {
                "X-Shopify-Access-Token": targetStore.row.access_token,
                "Content-Type": "application/json",
              },
              timeout: 15000,
            },
          );

          const shopifyProduct = productRes.data?.product;
          if (!shopifyProduct) {
            throw new Error("Invalid Shopify response");
          }

          pushedStores.push({
            store_id: targetStore.storeId,
            store_name: targetStore.storeName,
            store_url: targetStore.storeUrl,
            shopify_product_id: shopifyProduct.id,
            data: shopifyProduct,
          });
        } catch (pushError) {
          failedStores.push({
            store_id: targetStore.storeId,
            store_name: targetStore.storeName,
            store_url: targetStore.storeUrl,
            status: pushError?.response?.status || null,
            error: pushError?.response?.data || pushError?.message || "Push failed",
          });
        }
      }

      if (!pushedStores.length) {
        return res.status(502).json({
          success: false,
          error: "Failed to push product to selected Shopify stores.",
          failed_stores: failedStores,
        });
      }

      const primaryPushedStore = pushedStores[0];
      const message =
        failedStores.length > 0
          ? `Product pushed to ${pushedStores.length} store(s); failed on ${failedStores.length} store(s).`
          : `Product pushed to ${pushedStores.length} store(s) successfully.`;

      let mappingSynced = false;
      if (normalizedProductId) {
        try {
          await DropshipperShopifyPrice.sequelize.transaction(async (transaction) => {
            for (const pushedStore of pushedStores) {
              const storeId = String(pushedStore?.store_id || "").trim();
              if (!storeId) continue;

              const where = {
                user_id: user.user_id,
                product_id: normalizedProductId,
                store_id: storeId,
              };

              const existing = await DropshipperShopifyPrice.findOne({
                where,
                transaction,
              });

              if (existing) {
                await existing.update(
                  {
                    shopify_product_id: String(
                      pushedStore.shopify_product_id || "",
                    ).trim(),
                    shopify_product_mrp: shopifyProductMrp,
                  },
                  { transaction },
                );
              } else {
                await DropshipperShopifyPrice.create(
                  {
                    user_id: user.user_id,
                    store_id: storeId,
                    product_id: normalizedProductId,
                    shopify_product_id: String(
                      pushedStore.shopify_product_id || "",
                    ).trim(),
                    shopify_product_mrp: shopifyProductMrp,
                  },
                  { transaction },
                );
              }
            }
          });
          mappingSynced = true;
        } catch (mappingError) {
          console.error("Failed to sync Shopify push mapping:", {
            user_id: user.user_id,
            product_id: normalizedProductId,
            message: mappingError?.message,
          });
        }
      }

      return res.json({
        success: true,
        message,
        shopify_product_id: primaryPushedStore.shopify_product_id,
        data: primaryPushedStore.data,
        pushed_to_store: primaryPushedStore.store_url,
        pushed_stores: pushedStores,
        failed_stores: failedStores,
        mapping_synced: mappingSynced,
      });
    } catch (error) {
      console.error("Shopify push product error:", {
        status: error.response?.status,
        data: error.response?.data,
        message: error.message,
      });

      const statusCode =
        typeof error.response?.status === "number" &&
        error.response.status >= 400 &&
        error.response.status < 600
          ? error.response.status
          : 500;

      return res.status(statusCode).json({
        success: false,
        error: error.response?.data || error.message,
      });
    }
  };

  // get shopify store
  getShopifyStore = async (req, res) => {
    try {
      const { shop } = req.query;
      const shopifyStore = await ShopifyStore.findOne({
        where: { store_name: shop },
      });
      return res.json(shopifyStore);
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Failed to get Shopify store" });
    }
  };

  getProducts = async (req, res) => {
    try {
      const getProducts = await Product.findAll({
        include: [
          { model: ProductVariant, as: "variants" },
          { model: ProductImage, as: "images" },
        ],
      });
      return res.json({
        success: true,
        message: "Products fetched successfully",
        count: getProducts.length,
        data: getProducts,
      });
    } catch (error) {
      console.error(error.response?.data || error);
      return res.status(500).json({
        success: false,
        message: "Failed to get products from Shopify",
        error: error.message,
      });
    }
  };

  webhookCustomersDataRequest = async (req, res) => {
    console.log("customers/data_request webhook received");
    console.log(req.body);
    res.status(200).send("OK");
  };

  webhookCustomersRedact = async (req, res) => {
    console.log("customers/redact webhook received");
    res.status(200).send("OK");
  };

  webhookShopRedact = async (req, res) => {
    console.log("shop/redact webhook received");
    res.status(200).send("OK");
  };

  // GET all active & approved products for dropshipper
  getAllDropshipperProducts = async (req, res) => {
    try {
      const page = Math.max(parseInt(req.query.page) || 1, 1);
      const limit = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 100);
      const offset = (page - 1) * limit;

      const { count, rows } = await Product.findAndCountAll({
        where: {
          approval_status: "approved",
          lifecycle_status: "active",
        },
        include: [
          {
            model: ProductVariant,
            as: "variants",
            where: { is_active: true },
            required: true,
          },
          { model: ProductImage, as: "images" },
          { model: Category, as: "category" },
          { model: ProductVideo, as: "videos" },
        ],
        order: [["createdAt", "DESC"]],
        limit,
        offset,
        distinct: true,
      });
      res.json({
        success: true,
        data: rows,
        pagination: {
          page,
          limit,
          totalItems: count,
          totalPages: Math.ceil(count / limit),
        },
      });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  };

  // GET single product details for dropshipper
  getDropshipperProductById = async (req, res) => {
    try {
      const { product_id } = req.params;
      const product = await Product.findOne({
        where: {
          product_id,
          approval_status: "approved",
          lifecycle_status: "active",
        },
        include: [
          {
            model: ProductVariant,
            as: "variants",
            where: { is_active: true },
            required: false,
          },
          { model: ProductImage, as: "images" },
          { model: Category, as: "category" },
          { model: ProductVideo, as: "videos" },
        ],
      });
      if (!product) {
        return res
          .status(404)
          .json({ success: false, error: "Product not found" });
      }
      res.json({ success: true, data: product });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  };

  // GET products by category ID for dropshipper
  getProductsByCategoryId = async (req, res) => {
    try {
      const { categoryId } = req.params;
      const page = Math.max(parseInt(req.query.page) || 1, 1);
      const limit = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 100);
      const offset = (page - 1) * limit;

      const { count, rows } = await Product.findAndCountAll({
        where: {
          approval_status: "approved",
          lifecycle_status: "active",
          category_id: categoryId,
        },
        include: [
          {
            model: ProductVariant,
            as: "variants",
            where: { is_active: true },
            required: true,
          },
          { model: ProductImage, as: "images" },
          { model: Category, as: "category" },
        ],
        order: [["createdAt", "DESC"]],
        limit,
        offset,
        distinct: true,
      });
      res.json({
        success: true,
        count,
        data: rows,
        pagination: {
          page,
          limit,
          totalItems: count,
          totalPages: Math.ceil(count / limit),
        },
      });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  };


  saveShopifySecrets = async (req, res) => {
    try {
      const user = await this.getAuthenticatedReseller(req);

      if (!user) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      const { hasUnexpected, unexpected } = this.hasUnexpectedFields(req.body, [
        "shopifyClientId",
        "shopifyClientSecret",
      ]);

      if (hasUnexpected) {
        return res.status(400).json({
          success: false,
          error: `Unexpected fields: ${unexpected.join(", ")}`,
        });
      }

      const shopifyClientId = String(req.body?.shopifyClientId || "").trim();
      const shopifyClientSecret = String(
        req.body?.shopifyClientSecret || "",
      ).trim();

      if (!shopifyClientId || !shopifyClientSecret) {
        return res.status(400).json({
          success: false,
          error: "shopifyClientId and shopifyClientSecret are required",
        });
      }

      const existingSecrets = await dropshipper_shopify_secretes.findOne({
        where: { user_id: user.user_id },
      });

      let secrets;
      if (existingSecrets) {
        secrets = await existingSecrets.update({
          shopify_client_id: shopifyClientId,
          shopify_client_secret: shopifyClientSecret,
        });
      } else {
        secrets = await dropshipper_shopify_secretes.create({
          user_id: user.user_id,
          shopify_client_id: shopifyClientId,
          shopify_client_secret: shopifyClientSecret,
        });
      }

      return res.status(200).json({
        success: true,
        message: "Shopify secrets saved successfully",
        data: {
          dropshipper_shopify_secretes_id:
            secrets.dropshipper_shopify_secretes_id,
          user_id: secrets.user_id,
          shopify_client_id: secrets.shopify_client_id,
          shopify_client_secret: secrets.shopify_client_secret,
          updatedAt: secrets.updatedAt,
        },
      });
    } catch (error) {
      console.error("Error saving Shopify secrets:", error);
      return res.status(500).json({ success: false, error: error.message });
    }
  };

  getShopifySecrets = async (req, res) => {
    try {
      const user = await this.getAuthenticatedReseller(req);

      if (!user) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      const secrets = await dropshipper_shopify_secretes.findOne({
        where: { user_id: user.user_id },
      });

      if (!secrets) {
        return res.status(404).json({
          success: false,
          error: "Shopify secrets not found",
        });
      }

      return res.status(200).json({
        success: true,
        data: {
          dropshipper_shopify_secretes_id:
            secrets.dropshipper_shopify_secretes_id,
          user_id: secrets.user_id,
          shopify_client_id: secrets.shopify_client_id,
          shopify_client_secret: secrets.shopify_client_secret,
          createdAt: secrets.createdAt,
          updatedAt: secrets.updatedAt,
        },
      });
    } catch (error) {
      console.error("Error fetching Shopify secrets:", error);
      return res.status(500).json({ success: false, error: error.message });
    }
  };

  getShopifyAccessToken = async (req, res) => {
    try {
      const user = await this.getAuthenticatedReseller(req);

      if (!user) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      const {
        stores: shopifyStores,
        adminDisabled,
        adminLockedStoreIds,
      } =
        await this.normalizeShopifyActiveStoreForUser(user.user_id);

      if (!shopifyStores.length) {
        return res.status(404).json({
          success: false,
          error: "Shopify store not found",
        });
      }

      if (adminDisabled) {
        return res.status(403).json({
          success: false,
          code: "SHOPIFY_STORE_DISABLED_BY_ADMIN",
          error:
            "Your Shopify stores are temporarily disabled by admin. Please contact support.",
        });
      }

      await this.syncUserShopifyDefaults(user.user_id, null);
      const lockedIds =
        adminLockedStoreIds instanceof Set ? adminLockedStoreIds : new Set();

      return res.status(200).json({
        success: true,
        data: shopifyStores.map((shopifyStore) => ({
          id: shopifyStore.storeId,
          storeId: shopifyStore.storeId,
          store_name: shopifyStore.store_name,
          store_url: shopifyStore.store_url,
          access_token: shopifyStore.access_token,
          is_default: false,
          is_active: false,
          admin_disabled: lockedIds.has(String(shopifyStore.storeId || "").trim()),
          installed_at: shopifyStore.installed_at,
          uninstalled_at: shopifyStore.uninstalled_at,
          createdAt: shopifyStore.createdAt,
          updatedAt: shopifyStore.updatedAt,
        })),
      });
    } catch (error) {
      const safeError = this.getSafeShopifyStoreErrorResponse(
        error,
        "Failed to fetch Shopify stores",
      );

      console.error("Error fetching Shopify access token:", {
        message: error?.message,
        dbCode: safeError.dbCode,
        detail: safeError.detail || null,
        stack: error?.stack,
      });

      return res.status(safeError.statusCode).json({
        success: false,
        error: safeError.clientMessage,
      });
    }
  };

  updateShopifyAccessToken = async (req, res) => {
    try {
      const user = await this.getAuthenticatedReseller(req);

      if (!user) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      if (await this.isShopifyAdminDisabledForUser(user.user_id)) {
        return res.status(403).json({
          success: false,
          code: "SHOPIFY_STORE_DISABLED_BY_ADMIN",
          error:
            "Your Shopify stores are currently disabled by admin. Please contact support.",
        });
      }

      const { store_name, store_url, access_token } = req.body;
      if (!store_url || String(store_url).trim() === "") {
        return res.status(400).json({
          success: false,
          error: "store_url is required and cannot be empty",
        });
      }

      if (!access_token || String(access_token).trim() === "") {
        return res.status(400).json({
          success: false,
          error: "access_token is required and cannot be empty",
        });
      }

      const trimmedStoreUrl = String(store_url).trim();
      const trimmedAccessToken = String(access_token).trim();
      const incomingStoreDomain = this.normalizeShopifyStoreDomain(trimmedStoreUrl);
      const derivedStoreName = incomingStoreDomain.split(".")[0] || "";
      const trimmedStoreName =
        String(store_name || "").trim() || String(derivedStoreName).trim();

      if (!trimmedStoreName) {
        return res.status(400).json({
          success: false,
          error: "Unable to resolve store_name from input. Please provide a valid store_name.",
        });
      }

      const isValidShopDomain = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i.test(
        incomingStoreDomain,
      );
      if (!isValidShopDomain) {
        return res.status(400).json({
          success: false,
          error:
            "store_url must be a valid Shopify domain (for example: your-store.myshopify.com)",
        });
      }

      const conflictingOtherUserStore = await ShopifyStore.findOne({
        where: {
          store_name: trimmedStoreName,
          user_id: {
            [Op.ne]: user.user_id,
            [Op.not]: null,
          },
        },
        attributes: ["storeId", "store_url", "uninstalled_at"],
      });

      if (conflictingOtherUserStore) {
        return res.status(409).json({
          success: false,
          error:
            "This Shopify store is already linked with another account. Please contact support if you believe this is incorrect.",
        });
      }

      const adminLockedStoreIds = await this.getShopifyAdminDisabledStoreIdsForUser(
        user.user_id,
      );
      if (adminLockedStoreIds.size > 0 && incomingStoreDomain) {
        const lockedStores = await ShopifyStore.findAll({
          where: {
            user_id: user.user_id,
            uninstalled_at: null,
            storeId: { [Op.in]: Array.from(adminLockedStoreIds) },
          },
          attributes: ["storeId", "store_name", "store_url"],
          raw: true,
        });

        const lockedMatch = lockedStores.find(
          (store) =>
            this.normalizeShopifyStoreDomain(store?.store_url) ===
            incomingStoreDomain,
        );

        if (lockedMatch) {
          return res.status(403).json({
            success: false,
            code: "SHOPIFY_STORE_DISABLED_BY_ADMIN",
            error:
              "This Shopify store is disabled by admin and cannot be activated from reseller panel.",
          });
        }
      }

      const { sequelize } = ShopifyStore;
      const now = new Date();
      let shopifyTxStep = "begin_transaction";

      const shopifyStore = await sequelize.transaction(async (transaction) => {
        shopifyTxStep = "lookup_same_store_by_name";
        const sameStoreByName = await ShopifyStore.findOne({
          where: { store_name: trimmedStoreName },
          transaction,
          lock: transaction.LOCK.UPDATE,
        });

        if (
          sameStoreByName &&
          sameStoreByName.user_id &&
          String(sameStoreByName.user_id).trim() !== String(user.user_id).trim()
        ) {
          const conflictError = new Error(
            "This Shopify store is already linked with another account.",
          );
          conflictError.statusCode = 409;
          throw conflictError;
        }

        shopifyTxStep = "fetch_existing_user_stores";
        const existingStores = await ShopifyStore.findAll({
          where: { user_id: user.user_id },
          order: [
            ["updatedAt", "DESC"],
            ["createdAt", "DESC"],
          ],
          transaction,
        });

        const sameDomainStore =
          existingStores.find(
            (store) =>
              this.normalizeShopifyStoreDomain(store?.store_url) ===
              incomingStoreDomain,
          ) || null;

        const sameNameStore = existingStores.find(
          (store) =>
            String(store?.store_name || "").trim().toLowerCase() ===
              trimmedStoreName.toLowerCase(),
        );

        let persistedStore = null;

        if (sameDomainStore) {
          shopifyTxStep = "update_same_domain_store";
          persistedStore = await sameDomainStore.update(
            {
              store_name: trimmedStoreName,
              store_url: incomingStoreDomain,
              access_token: trimmedAccessToken,
              scope: sameDomainStore.scope || "",
              installed_at: now,
              uninstalled_at: null,
              is_active: false,
            },
            { transaction },
          );
        } else if (sameNameStore) {
          shopifyTxStep = "update_same_name_store";
          persistedStore = await sameNameStore.update(
            {
              store_name: trimmedStoreName,
              store_url: incomingStoreDomain,
              access_token: trimmedAccessToken,
              scope: sameNameStore.scope || "",
              installed_at: now,
              uninstalled_at: null,
              is_active: false,
            },
            { transaction },
          );
        } else if (sameStoreByName) {
          shopifyTxStep = "revive_same_name_store_for_user";
          persistedStore = await sameStoreByName.update(
            {
              user_id: user.user_id,
              store_name: trimmedStoreName,
              store_url: incomingStoreDomain,
              access_token: trimmedAccessToken,
              scope: sameStoreByName.scope || "",
              installed_at: now,
              uninstalled_at: null,
              is_active: false,
            },
            { transaction },
          );
        } else {
          shopifyTxStep = "create_new_store";
          persistedStore = await ShopifyStore.create(
            {
              user_id: user.user_id,
              store_name: trimmedStoreName,
              store_url: incomingStoreDomain,
              access_token: trimmedAccessToken,
              scope: "",
              installed_at: now,
              uninstalled_at: null,
              is_active: false,
            },
            { transaction },
          );
        }

        shopifyTxStep = "normalize_active_store";
        await this.normalizeShopifyActiveStoreForUser(
          user.user_id,
          transaction,
        );
        shopifyTxStep = "sync_user_shopify_defaults";
        await this.syncUserShopifyDefaults(
          user.user_id,
          null,
          transaction,
        );

        shopifyTxStep = "transaction_completed";
        return persistedStore;
      });

      return res.status(200).json({
        success: true,
        message: "Shopify access token saved successfully",
        data: {
          storeId: shopifyStore.storeId,
          store_name: shopifyStore.store_name,
          store_url: shopifyStore.store_url,
          access_token: shopifyStore.access_token,
          is_active: false,
        },
      });
    } catch (error) {
      const safeError = this.getSafeShopifyStoreErrorResponse(
        error,
        "Failed to save Shopify store",
      );

      console.error("Error updating Shopify access token:", {
        message: error?.message,
        dbCode: safeError.dbCode,
        shopifyTxStep,
        detail: safeError.detail || null,
        stack: error?.stack,
      });
      return res
        .status(safeError.statusCode)
        .json({ success: false, error: safeError.clientMessage });
    }
  };

  updateShopifyStoreDetails = async (req, res) => {
    try {
      const user = await this.getAuthenticatedReseller(req);

      if (!user) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      if (await this.isShopifyAdminDisabledForUser(user.user_id)) {
        return res.status(403).json({
          success: false,
          code: "SHOPIFY_STORE_DISABLED_BY_ADMIN",
          error:
            "Your Shopify stores are currently disabled by admin. Please contact support.",
        });
      }

      const storeId = String(req.params?.storeId || "").trim();
      const storeNameRaw = req.body?.store_name;

      if (!storeId) {
        return res.status(400).json({
          success: false,
          error: "storeId is required",
        });
      }

      if (await this.isShopifyStoreAdminDisabled(user.user_id, storeId)) {
        return res.status(403).json({
          success: false,
          code: "SHOPIFY_STORE_DISABLED_BY_ADMIN",
          error:
            "This Shopify store is disabled by admin and cannot be activated from reseller panel.",
        });
      }

      const existingStore = await ShopifyStore.findOne({
        where: {
          storeId,
          user_id: user.user_id,
          uninstalled_at: null,
        },
      });

      if (!existingStore) {
        return res.status(404).json({
          success: false,
          error: "Shopify store not found",
        });
      }

      const trimmedStoreName =
        typeof storeNameRaw === "string" ? storeNameRaw.trim() : "";

      if (!trimmedStoreName) {
        return res.status(400).json({
          success: false,
          error: "store_name is required and cannot be empty",
        });
      }

      const sameNameStore = await ShopifyStore.findOne({
        where: {
          user_id: user.user_id,
          uninstalled_at: null,
          store_name: trimmedStoreName,
          storeId: { [Op.ne]: storeId },
        },
      });

      if (sameNameStore) {
        return res.status(400).json({
          success: false,
          error: "A store with this name already exists",
        });
      }

      const result = await ShopifyStore.sequelize.transaction(
        async (transaction) => {
          await existingStore.update(
            {
              store_name: trimmedStoreName,
              is_active: false,
            },
            { transaction },
          );

          await this.normalizeShopifyActiveStoreForUser(
            user.user_id,
            transaction,
          );
          await this.syncUserShopifyDefaults(
            user.user_id,
            null,
            transaction,
          );

          return (
            (await ShopifyStore.findOne({
              where: {
                storeId,
                user_id: user.user_id,
                uninstalled_at: null,
              },
              transaction,
            })) || existingStore
          );
        },
      );

      return res.status(200).json({
        success: true,
        message: "Shopify store updated successfully",
        data: {
          id: result.storeId,
          storeId: result.storeId,
          store_name: result.store_name,
          store_url: result.store_url,
          is_default: false,
          is_active: false,
          installed_at: result.installed_at,
          updatedAt: result.updatedAt,
        },
      });
    } catch (error) {
      console.error("Error updating Shopify store details:", error);
      return res.status(500).json({ success: false, error: error.message });
    }
  };

  removeShopifyStore = async (req, res) => {
    try {
      const user = await this.getAuthenticatedReseller(req);

      if (!user) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      if (await this.isShopifyAdminDisabledForUser(user.user_id)) {
        return res.status(403).json({
          success: false,
          code: "SHOPIFY_STORE_DISABLED_BY_ADMIN",
          error:
            "Your Shopify stores are currently disabled by admin. Please contact support.",
        });
      }

      const storeId = String(req.params?.storeId || "").trim();

      if (!storeId) {
        return res.status(400).json({
          success: false,
          error: "storeId is required",
        });
      }

      if (await this.isShopifyStoreAdminDisabled(user.user_id, storeId)) {
        return res.status(403).json({
          success: false,
          code: "SHOPIFY_STORE_DISABLED_BY_ADMIN",
          error:
            "This Shopify store is disabled by admin and cannot be modified from reseller panel.",
        });
      }

      const targetStore = await ShopifyStore.findOne({
        where: { storeId, user_id: user.user_id, uninstalled_at: null },
      });

      if (!targetStore) {
        return res.status(404).json({
          success: false,
          error: "Shopify store not found",
        });
      }

      await ShopifyStore.sequelize.transaction(async (transaction) => {
        await targetStore.update(
          {
            is_active: false,
            uninstalled_at: new Date(),
          },
          { transaction },
        );
        await this.normalizeShopifyActiveStoreForUser(
          user.user_id,
          transaction,
        );
        await this.syncUserShopifyDefaults(
          user.user_id,
          null,
          transaction,
        );
      });

      return res.status(200).json({
        success: true,
        message: "Shopify store removed successfully",
      });
    } catch (error) {
      console.error("Error removing Shopify store:", error);
      return res.status(500).json({ success: false, error: error.message });
    }
  };

  getShopifyManagerSettings = async (req, res) => {
    try {
      const user = await this.getAuthenticatedReseller(req);

      if (!user) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      const settingsRecord = await this.getShopifyManagerSettingsRecord();
      const settingValue =
        settingsRecord &&
        settingsRecord.setting_value &&
        typeof settingsRecord.setting_value === "object"
          ? settingsRecord.setting_value
          : {};
      const byUser =
        settingValue.byUser && typeof settingValue.byUser === "object"
          ? settingValue.byUser
          : {};
      const userSetting =
        byUser[user.user_id] && typeof byUser[user.user_id] === "object"
          ? byUser[user.user_id]
          : {};
      const autoConfirmOrders =
        typeof userSetting.autoConfirmOrders === "boolean"
          ? userSetting.autoConfirmOrders
          : true;

      return res.status(200).json({
        success: true,
        data: {
          autoConfirmOrders,
        },
      });
    } catch (error) {
      console.error("Error fetching Shopify manager settings:", error);
      return res.status(500).json({ success: false, error: error.message });
    }
  };

  updateShopifyManagerSettings = async (req, res) => {
    try {
      const user = await this.getAuthenticatedReseller(req);

      if (!user) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      const { hasUnexpected, unexpected } = this.hasUnexpectedFields(req.body, [
        "autoConfirmOrders",
      ]);
      if (hasUnexpected) {
        return res.status(400).json({
          success: false,
          error: `Unexpected field(s): ${unexpected.join(", ")}`,
        });
      }

      const { autoConfirmOrders } = req.body || {};
      if (typeof autoConfirmOrders !== "boolean") {
        return res.status(400).json({
          success: false,
          error: "autoConfirmOrders must be a boolean",
        });
      }

      const settingsRecord = await this.getShopifyManagerSettingsRecord();
      const existingValue =
        settingsRecord &&
        settingsRecord.setting_value &&
        typeof settingsRecord.setting_value === "object"
          ? settingsRecord.setting_value
          : {};
      const byUser =
        existingValue.byUser && typeof existingValue.byUser === "object"
          ? existingValue.byUser
          : {};
      const nextByUser = {
        ...byUser,
        [user.user_id]: {
          ...(byUser[user.user_id] && typeof byUser[user.user_id] === "object"
            ? byUser[user.user_id]
            : {}),
          autoConfirmOrders,
          updatedAt: new Date().toISOString(),
        },
      };
      const nextValue = {
        ...existingValue,
        byUser: nextByUser,
      };

      if (settingsRecord) {
        await settingsRecord.update({ setting_value: nextValue });
      } else {
        await PlatformSetting.create({
          setting_key: SHOPIFY_MANAGER_SETTINGS_KEY,
          setting_value: nextValue,
          description:
            "Per-reseller Shopify Store Manager preferences such as auto-confirm orders",
        });
      }

      return res.status(200).json({
        success: true,
        message: "Shopify manager settings updated successfully",
        data: {
          autoConfirmOrders,
        },
      });
    } catch (error) {
      console.error("Error updating Shopify manager settings:", error);
      return res.status(500).json({ success: false, error: error.message });
    }
  };

  getOrderAnalyticsOverview = async (req, res) => {
    try {
      const user = await this.getAuthenticatedReseller(req);
      if (!user) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      const dropshipperId = user.user_id;

      const allTimeRaw = req.query.allTime;
      const wantAllTime =
        allTimeRaw === "1" ||
        allTimeRaw === "true" ||
        String(allTimeRaw || "").toLowerCase() === "true";

      const rangeInput = { ...req.query };
      if (wantAllTime) {
        const todayUtc = new Date().toISOString().slice(0, 10);
        let fromStr = todayUtc;

        const [firstRows] = await ShopifyOrder.sequelize.query(
          `
            SELECT MIN(
              COALESCE(
                CASE
                  WHEN COALESCE("shopify_raw_payload"->>'created_at', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
                    THEN ("shopify_raw_payload"->>'created_at')::timestamptz
                  ELSE NULL
                END,
                "created_at"
              )
            ) AS "firstOrderAt"
            FROM "shopify_orders"
            WHERE "dropshipper_id" = :dropshipperId
          `,
          { replacements: { dropshipperId } },
        );
        const firstOrderAt = firstRows?.[0]?.firstOrderAt || null;
        if (firstOrderAt) {
          fromStr = new Date(firstOrderAt).toISOString().slice(0, 10);
        }

        rangeInput.from = fromStr;
        rangeInput.to = todayUtc;
      }

      let range;
      try {
        range = parseAnalyticsDateRange(rangeInput, {
          allowExceedMaxDays: wantAllTime,
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Invalid date range";
        return res.status(400).json({ success: false, error: message });
      }
      const analyticsFilters = resolveDropshipperAnalyticsFilters(req.query);

      const analytics = dropshipperId
        ? await getDropshipperBulkOrderAnalytics({
          dropshipperId,
          startDate: range.startDate,
          endDate: range.endDate,
          dayKeys: range.dayKeys,
          filters: analyticsFilters,
        })
        : emptyOrderAnalytics(range.dayKeys);

      const compareRaw = req.query.compare;
      const wantCompare =
        !wantAllTime &&
        (compareRaw === "1" ||
          compareRaw === "true" ||
          String(compareRaw || "").toLowerCase() === "true");

      let comparison = null;
      if (wantCompare && dropshipperId && range.dayKeys.length > 0) {
        const prev = getPreviousPeriodBounds(
          range.fromStr,
          range.dayKeys.length,
        );
        const prevData = await getDropshipperBulkOrderSummaryWithStatus({
          dropshipperId,
          startDate: prev.startDate,
          endDate: prev.endDate,
          filters: analyticsFilters,
        });
        comparison = {
          range: { from: prev.fromStr, to: prev.toStr },
          summary: prevData.summary,
          byStatus: prevData.byStatus,
        };
      }

      return res.status(200).json({
        success: true,
        data: {
          range: { from: range.fromStr, to: range.toStr },
          summary: analytics.summary,
          byStatus: analytics.byStatus,
          byPaymentMethod: analytics.byPaymentMethod,
          byPaymentStatus: analytics.byPaymentStatus,
          timeseries: analytics.timeseries,
          products: analytics.products,
          topProducts: analytics.topProducts,
          bySupplier: analytics.bySupplier,
          comparison,
        },
      });
    } catch (error) {
      console.error("getOrderAnalyticsOverview:", error);
      return res.status(500).json({
        success: false,
        error: error.message || "Failed to load analytics",
      });
    }
  };

  getShopifyOrdersAndSync = async (req, res) => {
    try {
      const userId = req.user.userId;

      // 1. Fetch Shopify store
      const selectedStoreId = String(
        req?.query?.store_id ||
          req?.query?.storeId ||
          req?.body?.store_id ||
          req?.body?.storeId ||
          "",
      ).trim();
      const storeWhere = {
        user_id: userId,
        uninstalled_at: null,
      };
      if (selectedStoreId) {
        storeWhere.storeId = selectedStoreId;
      }

      const store = await ShopifyStore.findOne({
        where: storeWhere,
        order: [
          ["updatedAt", "DESC"],
          ["createdAt", "DESC"],
        ],
        attributes: ["storeId", "store_url", "access_token"],
      });

      // 2. Validate
      if (!store) {
        return res.status(400).json({
          success: false,
          message: selectedStoreId
            ? "Selected Shopify store not connected"
            : "Shopify store not connected",
        });
      }

      const { adminDisabled, disabledStoreIds } =
        await this.getShopifyAdminControlForUser(userId);
      if (adminDisabled) {
        return res.status(403).json({
          success: false,
          code: "SHOPIFY_STORE_DISABLED_BY_ADMIN",
          message:
            "Your Shopify stores are currently disabled by admin. Please contact support.",
        });
      }
      if (disabledStoreIds.has(String(store.storeId || "").trim())) {
        return res.status(403).json({
          success: false,
          code: "SHOPIFY_STORE_DISABLED_BY_ADMIN",
          message:
            "This Shopify store is disabled by admin and cannot be synced.",
        });
      }

      // 3. Extract domain
      const shop = store.store_url.replace("https://", "");

      // return res.status(200).json({
      //   success: true,
      //   message: "Shopify store found. Fetching orders...",
      //   data: {
      //     shop: shop,
      //     store_url: store.store_url,
      //     access_token: store.access_token,
      //   },
      // });

      // 4. Call Shopify API
      const response = await axios.get(
        `https://${shop}/admin/api/2024-01/orders.json`,
        {
          headers: {
            "X-Shopify-Access-Token": store.access_token,
          },
          params: {
            status: "any",
            limit: 250,
          },
        }
      );

      // 5. Transform and process orders via createShopifyOrders
      const shopifyOrders = response.data?.orders || [];
      if (shopifyOrders.length === 0) {
        return res.status(200).json({
          success: true,
          message: "No orders found on Shopify",
          synced: 0,
        });
      }

      // 5a. Pre-filter: only process orders whose line items have SKUs or
      //     variant IDs that exist in our product_variants table.
      //     This avoids expensive per-order DB queries for non-Unicsi orders.
      const allSkus = new Set();
      const allVariantIds = new Set();
      for (const o of shopifyOrders) {
        for (const item of o.line_items || []) {
          if (item.sku) allSkus.add(String(item.sku).trim());
          if (item.variant_id) allVariantIds.add(String(item.variant_id).trim());
        }
      }

      const skuConditions = [];
      if (allSkus.size > 0) {
        skuConditions.push({ sku: { [Op.in]: [...allSkus] } });
      }
      if (allVariantIds.size > 0) {
        skuConditions.push({ shopify_variant_id: { [Op.in]: [...allVariantIds] } });
      }

      let knownSkus = new Set();
      let knownVariantIds = new Set();
      if (skuConditions.length > 0) {
        const matchingVariants = await ProductVariant.findAll({
          where: { [Op.or]: skuConditions },
          attributes: ["sku", "shopify_variant_id"],
          raw: true,
        });
        for (const v of matchingVariants) {
          if (v.sku) knownSkus.add(String(v.sku).trim());
          if (v.shopify_variant_id) knownVariantIds.add(String(v.shopify_variant_id).trim());
        }
      }

      // Also skip orders already in our DB (by shopify_order_id)
      const shopifyOrderIds = shopifyOrders.map((o) => String(o.id));
      const existingOrders = await ShopifyOrder.findAll({
        where: { shopify_order_id: { [Op.in]: shopifyOrderIds } },
        attributes: ["shopify_order_id"],
        raw: true,
      });
      const existingIds = new Set(existingOrders.map((o) => String(o.shopify_order_id)));

      const filteredShopifyOrders = shopifyOrders.filter((o) => {
        // Skip already-imported orders
        if (existingIds.has(String(o.id))) return false;
        // Keep only orders with at least one Unicsi product
        return (o.line_items || []).some((item) => {
          const sku = String(item.sku || "").trim();
          const vid = String(item.variant_id || "").trim();
          return (sku && knownSkus.has(sku)) || (vid && knownVariantIds.has(vid));
        });
      });

      console.log(`[Sync] Shopify returned ${shopifyOrders.length} orders, ${existingIds.size} already imported, ${filteredShopifyOrders.length} new Unicsi orders to process`);

      if (filteredShopifyOrders.length === 0) {
        return res.status(200).json({
          success: true,
          message: `No new Unicsi orders found (${shopifyOrders.length} Shopify orders checked, ${existingIds.size} already imported)`,
          synced: 0,
          skipped: existingIds.size,
          total: shopifyOrders.length,
        });
      }

      const normalizedStoreDomain = String(store.store_url || "")
        .trim()
        .replace(/^https?:\/\//i, "")
        .replace(/\/+$/, "")
        .toLowerCase();

      const formattedOrders = filteredShopifyOrders.map((o) => ({
        shopifyOrderId: o.id,
        shopifyOrderNumber: o.order_number,
        shopifyOrderName: o.name,
        customerEmail: o.email,
        phone: o.phone,
        total_price: o.total_price,
        currency: o.currency,
        note: o.note,
        financial_status: o.financial_status,
        shippingAddress: o.shipping_address,
        billing_address: o.billing_address,
        customer: o.customer,
        shipping_lines: o.shipping_lines,
        lineItems: (o.line_items || []).map((item) => ({
          id: item.id,
          variantId: item.variant_id,
          title: item.title,
          variant_title: item.variant_title,
          quantity: item.quantity,
          price: item.price,
          sku: item.sku,
        })),
      }));

      const results = await createShopifyOrders({
        shop: store.store_url,
        orders: formattedOrders,
        userId,
        storeId: store.storeId,
        storeDomain: normalizedStoreDomain,
      });

      const created = results.filter((r) => r.status === "created").length;
      const skipped = results.filter((r) => r.status === "skipped").length;

      return res.status(200).json({
        success: true,
        message: `Synced: ${created} new, ${skipped} already existed`,
        synced: created,
        skipped,
        total: shopifyOrders.length,
        results,
      });

    } catch (error) {
      console.error("Shopify Sync Error:", error.response?.data || error);

      return res.status(500).json({
        success: false,
        message: "Failed to fetch Shopify orders",
        error: error.response?.data || error.message,
      });
    }
  };

  getDropshipperShopifyOrders = async (req, res) => {
    try {
      const userId = req.user.userId;
      const page = Math.max(parseInt(req.query.page) || 1, 1);
      const limit = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 100);
      const offset = (page - 1) * limit;

      const where = { dropshipper_id: userId };
      const count = Number(await ShopifyOrder.count({ where })) || 0;
      const rows = await ShopifyOrder.findAll({
        where,
        order: [["created_at", "DESC"]],
        limit,
        offset,
      });

      return res.status(200).json({
        success: true,
        data: rows,
        pagination: {
          page,
          limit,
          totalItems: count,
          totalPages: Math.ceil(count / limit),
        },
      });
    } catch (error) {
      console.error("Get Shopify Orders Error:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to fetch orders",
      });
    }
  };

  confirmShopifyOrder = async (req, res) => {
    try {
      const userId = req.user.userId;
      const { orderId } = req.params;

      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (!orderId || !uuidRegex.test(orderId)) {
        return res.status(400).json({ success: false, message: "Invalid order ID format" });
      }

      const result = await ShopifyOrder.sequelize.transaction(async (transaction) => {
        const order = await ShopifyOrder.findOne({
          where: { order_id: orderId, dropshipper_id: userId },
          lock: transaction.LOCK.UPDATE,
          transaction,
        });

        if (!order) {
          return { status: 404, body: { success: false, message: "Order not found" } };
        }

        if (order.dropshipper_order_status === "Confirmed") {
          return { status: 200, body: { success: true, message: "Order already confirmed", data: order } };
        }

        if (order.dropshipper_order_status !== "Pending") {
          return { status: 400, body: { success: false, message: `Order cannot be confirmed from status: ${order.dropshipper_order_status}` } };
        }

        order.dropshipper_order_status = "Confirmed";
        await order.save({ transaction });
        await ShopifyOrderStatusHistory.create({
          orderId: order.order_id,
          status: "confirmed",
          note: `Order confirmed by dropshipper ${userId}`,
          changed_at: new Date(),
        }, { transaction });

        return { status: 200, body: { success: true, message: "Order confirmed successfully", data: order } };
      });

      return res.status(result.status).json(result.body);
    } catch (error) {
      console.error("Confirm Order Error:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to confirm order",
      });
    }
  };

  syncConfirmedOrders = async (req, res) => {
    try {
      const userId = req.user.userId;

      const confirmedOrders = await ShopifyOrder.findAll({
        where: { dropshipper_id: userId, dropshipper_order_status: "Confirmed" },
        order: [["created_at", "DESC"]],
      });

      if (confirmedOrders.length === 0) {
        return res.status(200).json({
          success: true,
          message: "No confirmed orders to sync",
          data: { synced: 0, orders: [] },
        });
      }

      // No status change here — orders stay Confirmed until supplier acts
      const orderIds = confirmedOrders.map((o) => o.order_id);

      const updatedOrders = await ShopifyOrder.findAll({
        where: { order_id: orderIds },
        order: [["created_at", "DESC"]],
      });

      return res.status(200).json({
        success: true,
        message: `${updatedOrders.length} confirmed order(s) synced to processing`,
        data: { synced: updatedOrders.length, orders: updatedOrders },
      });
    } catch (error) {
      console.error("Sync Confirmed Orders Error:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to sync confirmed orders",
      });
    }
  };

  async updateShopifyProductMRP(req, res) {
    try {
      const userId = req.user.userId;
      const { shopifyProductData } = req.body;

      if (!shopifyProductData) {
        return res.status(400).json({
          success: false,
          message: "shopifyProductData is required",
        });
      }

      const result = await saveShopifyProductHistory(shopifyProductData, userId);

      return res.status(200).json({
        success: true,
        message: "Shopify product MRP history saved successfully",
        data: result,
      });

    } catch (error) {
      console.error("Shopify Flow Error:", error);

      return res.status(500).json({
        success: false,
        message: error.message || "Something went wrong",
      });
    }
  };

  // async registerWebhook(req, res) {
  //   try {
  //     const userId = req.user.userId;
  //     const { shop, access_token } = req.body;

  //     if (!shop || !access_token) {
  //       return res.status(400).json({
  //         success: false,
  //         message: "shop and access_token are required",
  //       });
  //     }

  //     const registrationResult = await registerShopifyWebhook({
  //       shop,
  //       access_token,
  //       userId
  //     });

  //     if (registrationResult.success) {
  //       return res.status(200).json({
  //         success: true ,
  //         message: "Shopify webhooks registered successfully",
  //         data: registrationResult.data,
  //       });
  //     } else {
  //       throw new Error(registrationResult.message || "Webhook registration failed");
  //     }

  //   } 
  //   catch (error) {
  //     console.error("Shopify Webhook Registration Error:", error);
  //     return res.status(500).json({
  //       success: false,
  //       message: error.message || "Failed to register Shopify webhooks",
  //     });
  //   } 
  // }

  // controllers/dropshipperController.js

  async registerWebhook(req, res) {
    try {
      const userId = req.user.userId;
      const { shop, access_token } = req.body;

      if (!shop || !access_token) {
        return res.status(400).json({
          success: false,
          message: "shop and access_token are required",
        });
      }

      const result = await registerShopifyWebhook({ shop, access_token, userId });

      return res.status(200).json({
        success: true,
        message: "Shopify webhook registered successfully",
        data: result,
      });

    } catch (error) {
      // Log the FULL error object, not just message
      console.error("Shopify Webhook Registration Error:", {
        message: error.message,
        stack: error.stack,
        cause: error.cause,
      });

      return res.status(500).json({
        success: false,
        message: error.message || "Failed to register Shopify webhook",
      });
    }
  }

  // async createShopifyOrders(req, res) {
  //   try {
  //     const userId = req.user.userId;
  //     const { shop, access_token, orders } = req.body;

  //     // return res.status(200).json({
  //     //   success: true,
  //     //   message: "Received request to create Shopify orders",
  //     //   data: { shop, ordersCount: Array.isArray(orders) ? orders.length : 0 },
  //     // });

  //     if (!shop || !access_token || !orders) {
  //       return res.status(400).json({
  //         success: false,
  //         message: "shop, access_token and orders are required",
  //       });
  //     }

  //     const shopifyOrders = await createShopifyOrders({
  //       shop,
  //       access_token,
  //       orders,
  //       userId
  //     });

  //     return res.status(200).json({
  //       success: true,
  //       message: "Shopify orders created successfully",
  //       data: shopifyOrders,
  //     });

  //   } catch (error) {
  //     console.error("Shopify Order Creation Error:", error);
  //     return res.status(500).json({
  //       success: false,
  //       message: error.message || "Failed to create Shopify orders",
  //     });
  //   }
  // }

async createShopifyOrders(req, res) {
  try {
    const webhookOrder = req.body;
    const store = req.shopifyStore;
    const normalizedStoreDomain = String(store?.store_url || "")
      .trim()
      .replace(/^https?:\/\//i, "")
      .replace(/\/+$/, "")
      .toLowerCase();
    const topic = String(req.headers["x-shopify-topic"] || "orders/create")
      .trim()
      .toLowerCase();

    if (!webhookOrder || !store) {
      return res.status(400).json({
        success: false,
        message: "Invalid webhook payload",
      });
    }

    const formattedOrder = {
      shopifyOrderId: webhookOrder.id,
      shopifyOrderNumber: webhookOrder.order_number,
      shopifyOrderName: webhookOrder.name,
      customerEmail: webhookOrder.email,
      phone: webhookOrder.phone,
      total_price: webhookOrder.total_price,
      currency: webhookOrder.currency,
      note: webhookOrder.note,
      financial_status: webhookOrder.financial_status,
      shippingAddress: webhookOrder.shipping_address,
      billing_address: webhookOrder.billing_address,
      customer: webhookOrder.customer,
      shipping_lines: webhookOrder.shipping_lines,
      lineItems: webhookOrder?.line_items?.map((item) => ({
        id: item.id,
        variantId: item.variant_id,
        title: item.title,
        variant_title: item.variant_title,
        quantity: item.quantity,
        price: item.price,
        sku: item.sku,
      })),
    };

    if (topic === "orders/create") {
      const created = await createShopifyOrders({
        shop: store.store_url,
        access_token: store.access_token,
        orders: [formattedOrder],
        userId: store.user_id,
        storeId: store.storeId,
        storeDomain: normalizedStoreDomain,
      });

      return res.status(200).json({
        success: true,
        topic,
        mode: "created",
        data: created,
      });
    }

    const syncResult = await syncShopifyOrderFromWebhook({
      topic,
      payload: webhookOrder,
      store,
    });

    if (!syncResult?.found && topic !== "orders/cancelled") {
      const fallbackCreated = await createShopifyOrders({
        shop: store.store_url,
        access_token: store.access_token,
        orders: [formattedOrder],
        userId: store.user_id,
        storeId: store.storeId,
        storeDomain: normalizedStoreDomain,
      });

      return res.status(200).json({
        success: true,
        topic,
        mode: "created_on_fallback",
        sync: syncResult,
        data: fallbackCreated,
      });
    }

    return res.status(200).json({
      success: true,
      topic,
      mode: "synced",
      data: syncResult,
    });

  } catch (error) {
    console.error("Webhook Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Webhook processing failed",
    });
  }
}

  async unregisterWebhook(req, res) {
    try {
      const userId = req.user.userId;
      const { shop, access_token } = req.body;

      if (!shop || !access_token) {
        return res.status(400).json({
          success: false,
          message: "shop and access_token are required",
        });
      }

      const result = await unregisterShopifyWebhook({ shop, access_token, userId });

      return res.status(200).json({
        success: true,
        message: "Shopify webhooks unregistered successfully",
        data: result,
      });
    }

    catch (error) {
      console.error("Shopify Webhook Unregistration Error:", error);
      return res.status(500).json({
        success: false,
        message: error.message || "Failed to unregister Shopify webhooks",
      });
    }
  }

  async listWebhooks(req, res) {
    try {
      const userId = req.user.userId;
      const { shop, access_token } = req.body;

      if (!shop || !access_token) {
        return res.status(400).json({
          success: false,
          message: "shop and access_token are required",
        });
      }

      const webhooks = await listShopifyWebhooks({ shop, access_token, userId });

      return res.status(200).json({
        success: true,
        message: "Shopify webhooks fetched successfully",
        data: webhooks,
      });

    } catch (error) {
      console.error("Shopify List Webhooks Error:", error);
      return res.status(500).json({
        success: false,
        message: error.message || "Failed to list Shopify webhooks",
      });
    }
  }

  // get shopify product details
  async getShopifyProductHistory(req, res) {
    try {
      const userId = req.user.userId;

      // get all shopify product history for the user    
      const productHistory = await getShopifyProductHistoryService(userId);

      return res.status(200).json({
        success: true,
        message: "Shopify product history fetched successfully",
        data: productHistory,
      });

    } catch (error) {
      console.error("Shopify Product History Error:", error);
      return res.status(500).json({
        success: false,
        message: error.message || "Failed to fetch Shopify product history",
      });

    }

  }

  // get shopify orders
  async getShopifyOrders(req, res) {
    try {
      const userId = req.user.userId;

      // get shopify orders for the user    
      const orders = await getShopifyOrdersService(req, userId);

      return res.status(200).json({
        success: true,
        message: "Shopify orders fetched successfully",
        data: orders,
      });

    } catch (error) {
      console.error("Shopify Orders Fetch Error:", error);
      return res.status(500).json({
        success: false,
        message: error.message || "Failed to fetch Shopify orders",
      });
    }
  }

  async getShopifyOrdersByStatus(req, res) {
    try {
      const userId = req.user.userId;
      const { status } = req.params;

      if (!status) {
        return res.status(400).json({
          success: false,
          message: "Status is required",
        });
      }

      const page = Math.max(parseInt(req.query.page) || 1, 1);
      const limit = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 100);

      // get shopify orders for the user by status
      const result = await getShopifyOrdersByStatusService(userId, status, { page, limit });

      return res.status(200).json({
        success: true,
        message: "Shopify orders fetched successfully",
        ...result,
      });

    } catch (error) {
      console.error("Shopify Orders Fetch By Status Error:", error);
      return res.status(500).json({
        success: false,
        message: error.message || "Failed to fetch Shopify orders by status",
      });
    }
  }

  // ─── Track Order by Order ID ──────────────────────────────────────────────
  trackOrder = async (req, res) => {
    try {
      const userId = req.user.userId;
      const { orderId } = req.params;

      const order = await ShopifyOrder.findOne({
        where: { order_id: orderId, dropshipper_id: userId },
      });

      if (!order) {
        return res.status(404).json({ success: false, message: "Order not found" });
      }

      // If no AWB assigned yet, return current order status
      if (!order.awb_code && !order.tracking_number) {
        return res.status(200).json({
          success: true,
          data: {
            order_id: order.order_id,
            status: order.dropshipper_order_status,
            tracking_number: null,
            tracking_carrier: null,
            tracking_url: null,
            tracking_details: null,
            message: "Shipment not yet dispatched",
          },
        });
      }

      // Try Velocity tracking if we have an AWB
      const awb = order.awb_code || order.tracking_number;
      let trackingDetails = null;

      try {
        const { trackVelocityOrders } = await import("../services/velocityLogistics.js");
        const result = await trackVelocityOrders([awb]);
        trackingDetails = result;
      } catch (trackErr) {
        console.error("Velocity tracking error (non-fatal):", trackErr.message);
      }

      return res.status(200).json({
        success: true,
        data: {
          order_id: order.order_id,
          shopify_order_name: order.shopify_order_name,
          status: order.dropshipper_order_status,
          supplier_status: order.status,
          tracking_number: order.tracking_number,
          tracking_carrier: order.tracking_carrier,
          tracking_url: order.tracking_url,
          awb_code: order.awb_code,
          shipping_charges: order.shipping_charges,
          tracking_details: trackingDetails,
        },
      });
    } catch (error) {
      console.error("Track Order Error:", error);
      return res.status(500).json({ success: false, message: "Failed to track order" });
    }
  };

  // ─── Get NDR Cases for Dropshipper ────────────────────────────────────────
  getMyNdrCases = async (req, res) => {
    try {
      const userId = req.user.userId;

      // Get all orders for this dropshipper
      const orders = await ShopifyOrder.findAll({
        where: { dropshipper_id: userId },
        attributes: ["order_id"],
      });
      const orderIds = orders.map((o) => o.order_id);

      if (!orderIds.length) {
        return res.status(200).json({ success: true, data: [] });
      }

      // Get order items for these orders
      const items = await ShopifyOrderItem.findAll({
        where: { order_id: orderIds },
        include: [
          { model: NdrCase, as: "ndr_cases" },
          { model: ShopifyOrder, as: "shopify_order" },
        ],
      });

      const ndrCases = items
        .filter((i) => i.ndr_cases && i.ndr_cases.length > 0)
        .map((i) => ({
          order_id: i.order_id,
          order_name: i.shopify_order?.shopify_order_name,
          item: { item_id: i.item_id, sku: i.sku, title: i.title, quantity: i.quantity },
          ndr_cases: i.ndr_cases,
          customer: {
            name: `${i.shopify_order?.customer_first_name || ""} ${i.shopify_order?.customer_last_name || ""}`.trim(),
            phone: i.shopify_order?.customer_phone,
          },
          tracking: {
            awb: i.shopify_order?.awb_code,
            carrier: i.shopify_order?.tracking_carrier,
          },
        }));

      return res.status(200).json({ success: true, data: ndrCases });
    } catch (error) {
      console.error("Get NDR Cases Error:", error);
      return res.status(500).json({ success: false, message: "Failed to fetch NDR cases" });
    }
  };

  respondToNdr = async (req, res) => {
    try {
      const userId = req.user.userId;
      const { ndrId } = req.params;
      const { action, remarks, updated_phone, updated_address } = req.body;

      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (!ndrId || !uuidRegex.test(ndrId)) {
        return res.status(400).json({ success: false, message: "Invalid NDR ID format" });
      }

      const validActions = ["reattempt", "rto"];
      if (!action || !validActions.includes(action)) {
        return res.status(400).json({ success: false, message: "action must be 'reattempt' or 'rto'" });
      }

      const ndr = await NdrCase.findByPk(ndrId, {
        include: [{
          model: ShopifyOrderItem,
          as: "order_item",
          include: [{ model: ShopifyOrder, as: "shopify_order" }],
        }],
      });

      if (!ndr) {
        return res.status(404).json({ success: false, message: "NDR case not found" });
      }

      const order = ndr.order_item?.shopify_order;
      if (!order || order.dropshipper_id !== userId) {
        return res.status(403).json({ success: false, message: "Not authorized for this NDR case" });
      }

      if (["closed", "rto"].includes(ndr.status) && action !== "rto") {
        return res.status(400).json({ success: false, message: `NDR case already in '${ndr.status}' status` });
      }

      const updateData = {
        customer_response: action === "reattempt" ? "confirmed" : "cancelled",
      };

      if (remarks) updateData.remarks = remarks;

      if (action === "reattempt") {
        updateData.status = "reattempt";
        const noteLines = [`[${new Date().toISOString()}] Dropshipper requested reattempt`];
        if (updated_phone) noteLines.push(`Updated phone: ${updated_phone}`);
        if (updated_address) noteLines.push(`Updated address: ${updated_address}`);
        if (remarks) noteLines.push(`Remarks: ${remarks}`);
        updateData.remarks = [ndr.remarks, noteLines.join("\n")].filter(Boolean).join("\n---\n");
      } else {
        updateData.status = "rto";
        updateData.remarks = [ndr.remarks, `[${new Date().toISOString()}] Dropshipper accepted RTO${remarks ? `: ${remarks}` : ""}`].filter(Boolean).join("\n---\n");
      }

      await ndr.update(updateData);

      // Call carrier API (fire-and-forget with logging)
      const awb = ndr.awb || order.tracking_number;
      if (awb) {
        try {
          if (action === "reattempt") {
            await initiateVelocityReattempt(awb, {
              updated_address: updated_address || undefined,
              updated_phone_number: updated_phone || undefined,
              comments: remarks || "Dropshipper requested reattempt",
            });
          } else {
            await initiateVelocityRTO(awb);
          }
        } catch (carrierErr) {
          console.error("Carrier API call failed (non-fatal):", carrierErr.response?.data || carrierErr.message);
          // Don't fail the request — NDR status is already updated locally
        }
      }

      // Notify supplier + dropshipper
      const orderLabel = order.shopify_order_name || order.order_id;
      const ndrMsg = action === "reattempt"
        ? `Reattempt requested for order #${orderLabel} (AWB: ${awb || "N/A"})${updated_phone ? `. Updated phone: ${updated_phone}` : ""}${updated_address ? `. Updated address: ${updated_address}` : ""}`
        : `RTO accepted for order #${orderLabel} (AWB: ${awb || "N/A"})`;
      const notifications = [];
      if (order.supplier_id) {
        notifications.push({
          user_id: order.supplier_id,
          user_type: "SUPPLIER",
          title: action === "reattempt" ? "NDR – Reattempt Requested" : "NDR – RTO Accepted",
          message: ndrMsg,
          type: "NDR",
          reference_id: order.order_id,
          reference_type: "SHOPIFY_ORDER",
        });
      }
      notifications.push({
        user_id: userId,
        user_type: "RESELLER",
        title: action === "reattempt" ? "NDR – Reattempt Submitted" : "NDR – RTO Confirmed",
        message: ndrMsg,
        type: "NDR",
        reference_id: order.order_id,
        reference_type: "SHOPIFY_ORDER",
      });
      Notification.bulkCreate(notifications).catch(e => console.error("NDR notification error:", e.message));

      return res.status(200).json({
        success: true,
        message: action === "reattempt" ? "Reattempt requested successfully" : "RTO accepted",
        data: ndr,
      });
    } catch (error) {
      console.error("NDR Respond Error:", error);
      return res.status(500).json({ success: false, message: "Failed to process NDR response" });
    }
  };

}



export default new DropshipperController();


// updateShopifyProductMRP = async (req, res) => {
//   try {
//     const userId = req.user.userId;
//     const { productId, newMRP } = req.body;

//     if (!productId || newMRP === undefined) {
//       return res.status(400).json({
//         success: false,
//         message: "productId and newMRP are required",
//       });
//     }

//     const result = await updateShopifyMRPService({
//       userId,
//       productId,
//       newMRP,
//     });

//     return res.status(200).json({
//       success: true,
//       message: "Shopify product MRP updated successfully",
//       data: result,
//     });

//   } catch (error) {
//     console.error("MRP Update Error:", error);

//     return res.status(500).json({
//       success: false,
//       message: error.message || "Failed to update Shopify product MRP",
//     });
//   }
// };

