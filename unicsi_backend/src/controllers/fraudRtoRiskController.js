import { QueryTypes } from "sequelize";
import sequelize from "../config/database.js";
import { PlatformSetting, Reseller, ShopifyStore, User } from "../models/index.js";

const SETTINGS_KEY = "FRAUD_RTO_RISK_ENGINE";

const DEFAULT_THRESHOLDS = Object.freeze({
  warnScore: 50,
  disableCodScore: 55,
  blockScore: 75,
  disableCodRto: 35,
  blockFakeRate: 60,
  restrictPincodeShare: 50,
  minVolume: 10,
});

const THRESHOLD_FIELD_ALIASES = Object.freeze({
  warnScore: ["warnScore", "warn_score", "warnAtRiskScore", "warn_at_risk_score"],
  disableCodScore: [
    "disableCodScore",
    "disable_cod_score",
    "disableCodAtRiskScore",
    "disable_cod_at_risk_score",
  ],
  blockScore: ["blockScore", "block_score", "blockAtRiskScore", "block_at_risk_score"],
  disableCodRto: [
    "disableCodRto",
    "disable_cod_rto",
    "disableCodWhenRto",
    "disable_cod_when_rto",
  ],
  blockFakeRate: [
    "blockFakeRate",
    "block_fake_rate",
    "blockWhenFakeOrderRate",
    "block_when_fake_order_rate",
  ],
  restrictPincodeShare: [
    "restrictPincodeShare",
    "restrict_pincode_share",
    "restrictPincodeWhenRiskyPinShare",
    "restrict_pincode_when_risky_pin_share",
  ],
  minVolume: [
    "minVolume",
    "min_volume",
    "minimum30dVolumeBeforeAutoEnforcement",
    "minimum_30d_volume_before_auto_enforcement",
  ],
});

const RISKY_PINCODE_RTO_THRESHOLD = 50;
const RISKY_PINCODE_MIN_ORDERS = 5;
const DEFAULT_LOOKBACK_DAYS = 30;
const MAX_LOOKBACK_DAYS = 365;
const OVERRIDE_BLOCK_SOURCE = "fraud_rto_risk_override";
const OVERRIDE_BLOCK_REASON = "blocklist";

const RISK_LEVELS = ["Low", "Medium", "High", "Critical"];
const ACTIONS = {
  monitor: "No action - monitored",
  warn: "Warn",
  disableCod: "Disable COD",
  block: "Block account",
};

function toFiniteNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function toPercent(value) {
  return Number(toFiniteNumber(value, 0).toFixed(2));
}

function normalizeIdentifier(value) {
  return String(value || "").trim().toLowerCase();
}

function normalizeShopDomainForRisk(value) {
  if (typeof value !== "string") return "";
  let normalized = value.trim().toLowerCase();
  if (!normalized || normalized === "null" || normalized === "undefined") {
    return "";
  }
  normalized = normalized.replace(/^https?:\/\//i, "");
  normalized = normalized.replace(/\/.*$/, "");
  normalized = normalized.replace(/\/+$/, "");
  return normalized.trim();
}

async function resolveStoreDomainFallbackMap(dropshipperIdsInput) {
  const dropshipperIds = Array.from(
    new Set(
      (dropshipperIdsInput || [])
        .map((value) => String(value || "").trim())
        .filter(Boolean),
    ),
  );
  if (dropshipperIds.length === 0) return {};

  try {
    const rows = await ShopifyStore.findAll({
      attributes: [
        "user_id",
        "store_name",
        "store_url",
        "is_active",
        "uninstalled_at",
        "updatedAt",
        "createdAt",
      ],
      where: { user_id: dropshipperIds },
    });

    const byDropshipper = {};
    const scoreByDropshipper = {};

    for (const row of rows || []) {
      const plain = row?.get ? row.get({ plain: true }) : row;
      const dropshipperId = String(plain?.user_id || "").trim();
      if (!dropshipperId) continue;

      const storeDomain =
        normalizeShopDomainForRisk(plain?.store_url) ||
        normalizeShopDomainForRisk(plain?.store_name);
      if (!storeDomain) continue;

      const updatedAtMs = Number(
        new Date(plain?.updatedAt || plain?.createdAt || 0).getTime(),
      );
      const safeUpdatedAt = Number.isFinite(updatedAtMs) ? updatedAtMs : 0;
      const score =
        (plain?.uninstalled_at ? 0 : 1_000_000_000_000) +
        (plain?.is_active ? 100_000_000_000 : 0) +
        safeUpdatedAt;

      if (
        scoreByDropshipper[dropshipperId] === undefined ||
        score > scoreByDropshipper[dropshipperId]
      ) {
        scoreByDropshipper[dropshipperId] = score;
        byDropshipper[dropshipperId] = storeDomain;
      }
    }

    return byDropshipper;
  } catch (error) {
    console.error("Failed to resolve Shopify store fallback map:", error);
    return {};
  }
}

function readThresholdField(source, key, fallback) {
  const aliases = THRESHOLD_FIELD_ALIASES[key] || [key];
  for (const alias of aliases) {
    if (Object.prototype.hasOwnProperty.call(source, alias)) {
      return source[alias];
    }
  }
  return fallback;
}

function hasAnyThresholdField(source) {
  return Object.keys(THRESHOLD_FIELD_ALIASES).some((key) => {
    const aliases = THRESHOLD_FIELD_ALIASES[key] || [key];
    return aliases.some((alias) =>
      Object.prototype.hasOwnProperty.call(source, alias),
    );
  });
}

function addDays(date, days) {
  const copy = new Date(date);
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

function formatDateOnly(date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateOnly(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const parsed = new Date(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function resolveDateRange(startDateInput, endDateInput) {
  const providedStart = parseDateOnly(startDateInput);
  const providedEnd = parseDateOnly(endDateInput);

  if ((startDateInput && !providedStart) || (endDateInput && !providedEnd)) {
    return { error: "start_date and end_date must use YYYY-MM-DD format." };
  }

  let endDate = providedEnd;
  let startDate = providedStart;
  const today = new Date();
  const todayUtc = new Date(
    Date.UTC(
      today.getUTCFullYear(),
      today.getUTCMonth(),
      today.getUTCDate(),
      0,
      0,
      0,
      0,
    ),
  );

  if (!endDate) {
    endDate = todayUtc;
  }
  if (!startDate) {
    startDate = addDays(endDate, -(DEFAULT_LOOKBACK_DAYS - 1));
  }

  if (startDate > endDate) {
    return { error: "start_date cannot be after end_date." };
  }

  const rangeDays =
    Math.floor((endDate.getTime() - startDate.getTime()) / 86_400_000) + 1;
  if (rangeDays > MAX_LOOKBACK_DAYS) {
    return { error: `Date range cannot exceed ${MAX_LOOKBACK_DAYS} days.` };
  }

  return {
    startDate,
    endDate,
    endDateExclusive: addDays(endDate, 1),
    startDateText: formatDateOnly(startDate),
    endDateText: formatDateOnly(endDate),
  };
}

function parsePaging(query) {
  const page = Math.max(1, Math.trunc(toFiniteNumber(query?.page, 1)));
  const limit = clamp(Math.trunc(toFiniteNumber(query?.limit, 20)), 1, 200);
  return { page, limit };
}

function parseSort(query) {
  const requestedSortBy =
    typeof query?.sort_by === "string" ? query.sort_by.trim() : "";
  const requestedSortOrder =
    typeof query?.sort_order === "string" ? query.sort_order.trim() : "";

  const validSortBy = new Set([
    "name",
    "total_orders",
    "risk_score",
    "rto",
    "fake_order_rate",
    "risky_pincodes",
    "auto_action",
    "override",
  ]);

  const sortBy = validSortBy.has(requestedSortBy) ? requestedSortBy : "risk_score";
  const sortOrder = requestedSortOrder.toLowerCase() === "asc" ? "asc" : "desc";

  return { sortBy, sortOrder };
}

function normalizeThresholds(input, base = DEFAULT_THRESHOLDS) {
  const source = input && typeof input === "object" ? input : {};
  const baseSource = base && typeof base === "object" ? base : DEFAULT_THRESHOLDS;
  const fallback = {
    warnScore: clamp(
      Math.trunc(
        toFiniteNumber(
          readThresholdField(
            baseSource,
            "warnScore",
            DEFAULT_THRESHOLDS.warnScore,
          ),
          DEFAULT_THRESHOLDS.warnScore,
        ),
      ),
      0,
      100,
    ),
    disableCodScore: clamp(
      Math.trunc(
        toFiniteNumber(
          readThresholdField(
            baseSource,
            "disableCodScore",
            DEFAULT_THRESHOLDS.disableCodScore,
          ),
          DEFAULT_THRESHOLDS.disableCodScore,
        ),
      ),
      0,
      100,
    ),
    blockScore: clamp(
      Math.trunc(
        toFiniteNumber(
          readThresholdField(
            baseSource,
            "blockScore",
            DEFAULT_THRESHOLDS.blockScore,
          ),
          DEFAULT_THRESHOLDS.blockScore,
        ),
      ),
      0,
      100,
    ),
    disableCodRto: clamp(
      toFiniteNumber(
        readThresholdField(
          baseSource,
          "disableCodRto",
          DEFAULT_THRESHOLDS.disableCodRto,
        ),
        DEFAULT_THRESHOLDS.disableCodRto,
      ),
      0,
      100,
    ),
    blockFakeRate: clamp(
      toFiniteNumber(
        readThresholdField(
          baseSource,
          "blockFakeRate",
          DEFAULT_THRESHOLDS.blockFakeRate,
        ),
        DEFAULT_THRESHOLDS.blockFakeRate,
      ),
      0,
      100,
    ),
    restrictPincodeShare: clamp(
      toFiniteNumber(
        readThresholdField(
          baseSource,
          "restrictPincodeShare",
          DEFAULT_THRESHOLDS.restrictPincodeShare,
        ),
        DEFAULT_THRESHOLDS.restrictPincodeShare,
      ),
      0,
      100,
    ),
    minVolume: clamp(
      Math.trunc(
        toFiniteNumber(
          readThresholdField(baseSource, "minVolume", DEFAULT_THRESHOLDS.minVolume),
          DEFAULT_THRESHOLDS.minVolume,
        ),
      ),
      0,
      100000,
    ),
  };
  const normalized = {
    warnScore: clamp(
      Math.trunc(
        toFiniteNumber(
          readThresholdField(source, "warnScore", fallback.warnScore),
          fallback.warnScore,
        ),
      ),
      0,
      100,
    ),
    disableCodScore: clamp(
      Math.trunc(
        toFiniteNumber(
          readThresholdField(
            source,
            "disableCodScore",
            fallback.disableCodScore,
          ),
          fallback.disableCodScore,
        ),
      ),
      0,
      100,
    ),
    blockScore: clamp(
      Math.trunc(
        toFiniteNumber(
          readThresholdField(source, "blockScore", fallback.blockScore),
          fallback.blockScore,
        ),
      ),
      0,
      100,
    ),
    disableCodRto: clamp(
      toFiniteNumber(
        readThresholdField(source, "disableCodRto", fallback.disableCodRto),
        fallback.disableCodRto,
      ),
      0,
      100,
    ),
    blockFakeRate: clamp(
      toFiniteNumber(
        readThresholdField(source, "blockFakeRate", fallback.blockFakeRate),
        fallback.blockFakeRate,
      ),
      0,
      100,
    ),
    restrictPincodeShare: clamp(
      toFiniteNumber(
        readThresholdField(
          source,
          "restrictPincodeShare",
          fallback.restrictPincodeShare,
        ),
        fallback.restrictPincodeShare,
      ),
      0,
      100,
    ),
    minVolume: clamp(
      Math.trunc(
        toFiniteNumber(
          readThresholdField(source, "minVolume", fallback.minVolume),
          fallback.minVolume,
        ),
      ),
      0,
      100000,
    ),
  };

  if (normalized.disableCodScore < normalized.warnScore) {
    normalized.disableCodScore = normalized.warnScore;
  }
  if (normalized.blockScore < normalized.disableCodScore) {
    normalized.blockScore = normalized.disableCodScore;
  }

  return normalized;
}

function validateThresholdPayload(payload, currentThresholds = DEFAULT_THRESHOLDS) {
  if (!payload || typeof payload !== "object") {
    return "Threshold payload is required.";
  }

  if (!hasAnyThresholdField(payload)) {
    return "At least one threshold field is required.";
  }

  const keys = Object.keys(THRESHOLD_FIELD_ALIASES);
  for (const key of keys) {
    const value = readThresholdField(payload, key, undefined);
    if (value !== undefined && !Number.isFinite(Number(value))) {
      return `Threshold field ${key} must be a number`;
    }
  }

  const warnRaw = readThresholdField(payload, "warnScore", undefined);
  const disableRaw = readThresholdField(payload, "disableCodScore", undefined);
  const blockRaw = readThresholdField(payload, "blockScore", undefined);

  if (
    warnRaw !== undefined &&
    disableRaw !== undefined &&
    Number(warnRaw) > Number(disableRaw)
  ) {
    return "warnScore cannot be greater than disableCodScore";
  }
  if (
    disableRaw !== undefined &&
    blockRaw !== undefined &&
    Number(disableRaw) > Number(blockRaw)
  ) {
    return "disableCodScore cannot be greater than blockScore";
  }

  const merged = normalizeThresholds(payload, currentThresholds);
  if (merged.warnScore > merged.disableCodScore) {
    return "warnScore cannot be greater than disableCodScore";
  }
  if (merged.disableCodScore > merged.blockScore) {
    return "disableCodScore cannot be greater than blockScore";
  }

  return null;
}

function normalizeOverrideMode(mode) {
  if (typeof mode !== "string") return "none";
  const normalized = mode.trim().toLowerCase();
  if (normalized === "whitelist") return "whitelist";
  if (normalized === "blocklist" || normalized === "blacklist") return "blocklist";
  return "none";
}

function getOverrideModeFromEntry(entry) {
  if (!entry || typeof entry !== "object") {
    return normalizeOverrideMode(entry);
  }
  return normalizeOverrideMode(
    entry.mode ??
      entry.override ??
      entry.value ??
      entry.status ??
      entry.action ??
      "",
  );
}

function getOverrideDropshipperIdFromEntry(entry) {
  if (!entry || typeof entry !== "object") return "";
  const candidates = [
    entry.dropshipper_id,
    entry.dropshipperId,
    entry.user_id,
    entry.userId,
    entry.reseller_user_id,
    entry.resellerUserId,
  ];
  for (const value of candidates) {
    const normalized = normalizeIdentifier(value);
    if (normalized) return normalized;
  }
  return "";
}

function normalizeOverrides(input) {
  const output = {};

  if (!input) return output;

  if (Array.isArray(input)) {
    for (const entry of input) {
      const dropshipperId = getOverrideDropshipperIdFromEntry(entry);
      const mode = getOverrideModeFromEntry(entry);
      if (dropshipperId && mode !== "none") {
        output[dropshipperId] = mode;
      }
    }
    return output;
  }

  if (typeof input === "object") {
    for (const [key, value] of Object.entries(input)) {
      const dropshipperId = normalizeIdentifier(key);
      const mode =
        value && typeof value === "object"
          ? getOverrideModeFromEntry(value)
          : normalizeOverrideMode(value);
      if (dropshipperId && mode !== "none") {
        output[dropshipperId] = mode;
      }
    }
  }

  return output;
}

function normalizeOverrideBlockState(input) {
  const output = {};
  if (!input || typeof input !== "object") return output;

  for (const [key, rawValue] of Object.entries(input)) {
    const dropshipperId = normalizeIdentifier(key);
    if (!dropshipperId || !rawValue || typeof rawValue !== "object") continue;

    const source = normalizeIdentifier(rawValue.source);
    const reason = normalizeIdentifier(rawValue.reason);
    if (!source || !reason) continue;

    output[dropshipperId] = {
      source,
      reason,
      blocked_at:
        typeof rawValue.blocked_at === "string" ? rawValue.blocked_at : null,
      blocked_by: rawValue.blocked_by || null,
      previous_status:
        typeof rawValue.previous_status === "string"
          ? rawValue.previous_status
          : null,
    };
  }

  return output;
}

function isFraudOwnedBlockState(entry) {
  return (
    normalizeIdentifier(entry?.source) === OVERRIDE_BLOCK_SOURCE &&
    normalizeIdentifier(entry?.reason) === OVERRIDE_BLOCK_REASON
  );
}

async function loadSettingRow({ transaction } = {}) {
  return PlatformSetting.findOne({
    where: { setting_key: SETTINGS_KEY },
    transaction,
  });
}

function parseSettingValue(row) {
  const value =
    row?.setting_value && typeof row.setting_value === "object"
      ? row.setting_value
      : {};
  const thresholds = normalizeThresholds(value?.thresholds, DEFAULT_THRESHOLDS);
  const overrides = normalizeOverrides(value?.overrides);
  const blockState = normalizeOverrideBlockState(value?.override_block_state);
  const meta = {
    updatedAt:
      typeof value.updated_at === "string" ? value.updated_at : row?.updatedAt?.toISOString?.() || null,
    updatedBy: value.updated_by || null,
  };
  return { thresholds, overrides, blockState, meta };
}

async function saveSettings({
  thresholds,
  overrides,
  blockState,
  userId,
  transaction,
  existingRow,
}) {
  const row = existingRow ?? (await loadSettingRow({ transaction }));
  const existingValue =
    row?.setting_value && typeof row.setting_value === "object"
      ? row.setting_value
      : {};
  const settingValue = {
    ...existingValue,
    thresholds: normalizeThresholds(thresholds, DEFAULT_THRESHOLDS),
    overrides: normalizeOverrides(overrides),
    override_block_state: normalizeOverrideBlockState(blockState),
    updated_at: new Date().toISOString(),
    updated_by: userId || null,
  };

  if (!row) {
    await PlatformSetting.create({
      setting_key: SETTINGS_KEY,
      setting_value: settingValue,
      description: "Fraud and RTO risk thresholds with manual override rules",
    }, { transaction });
    return settingValue;
  }

  row.setting_value = settingValue;
  row.description =
    row.description || "Fraud and RTO risk thresholds with manual override rules";
  await row.save({ transaction });
  return settingValue;
}

function computeRiskScore(row, thresholds) {
  const baseScore =
    toFiniteNumber(row.rto, 0) * 0.45 +
    toFiniteNumber(row.fakeOrderRate, 0) * 0.35 +
    toFiniteNumber(row.riskyPincodes, 0) * 0.2;

  if (thresholds.minVolume <= 0) {
    return Math.round(clamp(baseScore, 0, 100));
  }

  const confidence = clamp(
    toFiniteNumber(row.totalOrders, 0) / thresholds.minVolume,
    0,
    1,
  );
  return Math.round(clamp(baseScore * confidence, 0, 100));
}

function resolveRiskLevel(score, thresholds) {
  if (score >= thresholds.blockScore) return "Critical";
  if (score >= thresholds.disableCodScore) return "High";
  if (score >= thresholds.warnScore) return "Medium";
  return "Low";
}

function resolveAutoAction(row, thresholds) {
  const overrideMode = normalizeOverrideMode(row.override);
  if (overrideMode === "blocklist") return ACTIONS.block;
  if (overrideMode === "whitelist") return ACTIONS.monitor;

  if (row.totalOrders < thresholds.minVolume) {
    return ACTIONS.monitor;
  }

  if (row.riskScore >= thresholds.blockScore || row.fakeOrderRate >= thresholds.blockFakeRate) {
    return ACTIONS.block;
  }

  if (
    row.riskScore >= thresholds.disableCodScore ||
    row.rto >= thresholds.disableCodRto ||
    row.riskyPincodes >= thresholds.restrictPincodeShare
  ) {
    return ACTIONS.disableCod;
  }

  if (row.riskScore >= thresholds.warnScore) {
    return ACTIONS.warn;
  }

  return ACTIONS.monitor;
}

function actionKey(action) {
  if (action === ACTIONS.block) return "block";
  if (action === ACTIONS.disableCod) return "disable_cod";
  if (action === ACTIONS.warn) return "warn";
  return "monitor";
}

function computeLiveImpact(rows, thresholds) {
  const total = rows.length || 1;
  const blocked = rows.filter((row) => row.autoAction === ACTIONS.block).length;
  const codDisabled = rows.filter(
    (row) => row.autoAction === ACTIONS.disableCod,
  ).length;
  const warned = rows.filter((row) => row.autoAction === ACTIONS.warn).length;
  const pincodeRestricted = rows.filter((row) => {
    if (normalizeOverrideMode(row.override) === "whitelist") return false;
    return (
      row.totalOrders >= thresholds.minVolume &&
      row.riskyPincodes >= thresholds.restrictPincodeShare &&
      row.autoAction !== ACTIONS.block
    );
  }).length;
  const healthy = rows.filter((row) => row.autoAction === ACTIONS.monitor).length;

  const make = (key, label, count) => ({
    key,
    label,
    count,
    percentage: toPercent((count * 100) / total),
  });

  return [
    make("blocked", "Accounts blocked", blocked),
    make("cod_disabled", "COD disabled", codDisabled),
    make("pincode_restricted", "Pincode restricted", pincodeRestricted),
    make("warned", "Warned", warned),
    make("healthy", "Healthy / monitored", healthy),
  ];
}

function computeScoreDistribution(rows) {
  const total = rows.length || 1;
  const labels = {
    Critical: "Critical (>= block)",
    High: "High (disable COD to block)",
    Medium: "Medium (warn to disable COD)",
    Low: "Low (< warn)",
  };

  return RISK_LEVELS.map((level) => {
    const count = rows.filter((row) => row.riskLevel === level).length;
    return {
      level,
      label: labels[level],
      count,
      percentage: toPercent((count * 100) / total),
    };
  });
}

function applyFilters(rows, filters) {
  const search = String(filters.search || "").trim().toLowerCase();
  const riskLevel =
    typeof filters.risk_level === "string" ? filters.risk_level.trim().toLowerCase() : "all";
  const action =
    typeof filters.auto_action === "string"
      ? filters.auto_action.trim().toLowerCase()
      : "all";
  const override =
    typeof filters.override === "string" ? filters.override.trim().toLowerCase() : "all";
  const minOrders = Math.max(0, Math.trunc(toFiniteNumber(filters.min_orders, 0)));

  return rows.filter((row) => {
    if (search) {
      const text = [
        row.name,
        row.email,
        row.store,
        row.dropshipperId,
        row.resellerId,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!text.includes(search)) return false;
    }

    if (riskLevel !== "all") {
      if (row.riskLevel.toLowerCase() !== riskLevel) {
        return false;
      }
    }

    if (action !== "all") {
      if (actionKey(row.autoAction) !== action) {
        return false;
      }
    }

    if (override !== "all") {
      const normalized = normalizeOverrideMode(row.override);
      if (override === "none") {
        if (normalized !== "none") return false;
      } else if (normalized !== override) {
        return false;
      }
    }

    if (minOrders > 0 && row.totalOrders < minOrders) {
      return false;
    }

    return true;
  });
}

function sortRows(rows, sortBy, sortOrder) {
  const direction = sortOrder === "asc" ? 1 : -1;
  const copy = [...rows];

  copy.sort((a, b) => {
    const compareText = (x, y) => x.localeCompare(y, undefined, { sensitivity: "base" });
    const compareNum = (x, y) => x - y;

    let result = 0;
    if (sortBy === "name") {
      result = compareText(String(a.name || ""), String(b.name || ""));
    } else if (sortBy === "total_orders") {
      result = compareNum(a.totalOrders, b.totalOrders);
    } else if (sortBy === "rto") {
      result = compareNum(a.rto, b.rto);
    } else if (sortBy === "fake_order_rate") {
      result = compareNum(a.fakeOrderRate, b.fakeOrderRate);
    } else if (sortBy === "risky_pincodes") {
      result = compareNum(a.riskyPincodes, b.riskyPincodes);
    } else if (sortBy === "auto_action") {
      result = compareText(actionKey(a.autoAction), actionKey(b.autoAction));
    } else if (sortBy === "override") {
      result = compareText(normalizeOverrideMode(a.override), normalizeOverrideMode(b.override));
    } else {
      result = compareNum(a.riskScore, b.riskScore);
    }

    if (result !== 0) {
      return result * direction;
    }

    return compareText(String(a.name || ""), String(b.name || ""));
  });

  return copy;
}

async function fetchDropshipperMetrics({
  startDateIso,
  endDateExclusiveIso,
  riskyPincodeThreshold,
  riskyPincodeMinOrders,
}) {
  const rows = await sequelize.query(
    `
      WITH scoped_orders AS (
        SELECT
          o.order_id,
          o.dropshipper_id,
          COALESCE(NULLIF(TRIM(o.store_domain), ''), '') AS store_domain,
          COALESCE(
            NULLIF(TRIM(o.shipping_address->>'zip'), ''),
            NULLIF(TRIM(o.shipping_address->>'pincode'), ''),
            NULLIF(TRIM(o.shipping_address->>'postal_code'), '')
          ) AS pincode
        FROM shopify_orders o
        WHERE o.dropshipper_id IS NOT NULL
          AND o.created_at >= :startDate
          AND o.created_at < :endDateExclusive
      ),
      rto_orders AS (
        SELECT DISTINCT soi.order_id
        FROM ndr_cases n
        INNER JOIN shopify_order_items soi ON soi.item_id = n.order_item_id
        WHERE n.status = 'rto'
      ),
      fake_orders AS (
        SELECT DISTINCT soi.order_id
        FROM ndr_cases n
        INNER JOIN shopify_order_items soi ON soi.item_id = n.order_item_id
        WHERE n.reason = 'fake_order'
      ),
      pincode_stats AS (
        SELECT
          so.pincode,
          COUNT(*) AS total_orders,
          COUNT(*) FILTER (WHERE ro.order_id IS NOT NULL) AS rto_orders,
          ROUND(
            COUNT(*) FILTER (WHERE ro.order_id IS NOT NULL) * 100.0 / NULLIF(COUNT(*), 0),
            2
          ) AS rto_rate
        FROM scoped_orders so
        LEFT JOIN rto_orders ro ON ro.order_id = so.order_id
        WHERE so.pincode ~ '^[0-9]{6}$'
        GROUP BY so.pincode
      ),
      risky_pincodes AS (
        SELECT pincode
        FROM pincode_stats
        WHERE rto_rate >= :riskyPincodeThreshold
          AND total_orders >= :riskyPincodeMinOrders
      ),
      dropshipper_stats AS (
        SELECT
          so.dropshipper_id,
          COUNT(*) AS total_orders,
          COUNT(*) FILTER (WHERE ro.order_id IS NOT NULL) AS rto_orders,
          COUNT(*) FILTER (WHERE fo.order_id IS NOT NULL) AS fake_orders,
          COUNT(*) FILTER (WHERE rp.pincode IS NOT NULL) AS risky_pincode_orders,
          MAX(so.store_domain) AS store_domain
        FROM scoped_orders so
        LEFT JOIN rto_orders ro ON ro.order_id = so.order_id
        LEFT JOIN fake_orders fo ON fo.order_id = so.order_id
        LEFT JOIN risky_pincodes rp ON rp.pincode = so.pincode
        GROUP BY so.dropshipper_id
      )
      SELECT
        u.user_id AS dropshipper_id,
        r.reseller_id,
        u.name,
        u.email,
        COALESCE(ds.store_domain, '') AS store_domain,
        COALESCE(ds.total_orders, 0) AS total_orders,
        COALESCE(ds.rto_orders, 0) AS rto_orders,
        COALESCE(ds.fake_orders, 0) AS fake_orders,
        COALESCE(ds.risky_pincode_orders, 0) AS risky_pincode_orders,
        COALESCE(
          ROUND(COALESCE(ds.rto_orders, 0) * 100.0 / NULLIF(COALESCE(ds.total_orders, 0), 0), 2),
          0
        ) AS rto_rate,
        COALESCE(
          ROUND(COALESCE(ds.fake_orders, 0) * 100.0 / NULLIF(COALESCE(ds.total_orders, 0), 0), 2),
          0
        ) AS fake_order_rate,
        COALESCE(
          ROUND(COALESCE(ds.risky_pincode_orders, 0) * 100.0 / NULLIF(COALESCE(ds.total_orders, 0), 0), 2),
          0
        ) AS risky_pincode_share
      FROM "Users" u
      INNER JOIN dropshipper_kycs dk
        ON dk.user_id = u.user_id
       AND dk.status = 'verified'
      LEFT JOIN LATERAL (
        SELECT r1.reseller_id
        FROM resellers r1
        WHERE r1.user_id = u.user_id
        ORDER BY
          r1."updatedAt" DESC NULLS LAST,
          r1."createdAt" DESC NULLS LAST,
          r1.reseller_id DESC
        LIMIT 1
      ) r ON TRUE
      LEFT JOIN dropshipper_stats ds
        ON ds.dropshipper_id = u.user_id
      WHERE u.role = 'RESELLER'
    `,
    {
      replacements: {
        startDate: startDateIso,
        endDateExclusive: endDateExclusiveIso,
        riskyPincodeThreshold,
        riskyPincodeMinOrders,
      },
      type: QueryTypes.SELECT,
    },
  );

  return rows || [];
}

async function fetchHighRiskPincodes({
  startDateIso,
  endDateExclusiveIso,
  riskyPincodeThreshold,
  riskyPincodeMinOrders,
}) {
  const rows = await sequelize.query(
    `
      WITH scoped_orders AS (
        SELECT
          o.order_id,
          COALESCE(
            NULLIF(TRIM(o.shipping_address->>'zip'), ''),
            NULLIF(TRIM(o.shipping_address->>'pincode'), ''),
            NULLIF(TRIM(o.shipping_address->>'postal_code'), '')
          ) AS pincode,
          COALESCE(
            NULLIF(TRIM(o.shipping_address->>'city'), ''),
            NULLIF(TRIM(o.shipping_address->>'province'), ''),
            NULLIF(TRIM(o.shipping_address->>'state'), ''),
            'Unknown'
          ) AS city
        FROM shopify_orders o
        WHERE o.dropshipper_id IS NOT NULL
          AND o.created_at >= :startDate
          AND o.created_at < :endDateExclusive
      ),
      rto_orders AS (
        SELECT DISTINCT soi.order_id
        FROM ndr_cases n
        INNER JOIN shopify_order_items soi ON soi.item_id = n.order_item_id
        WHERE n.status = 'rto'
      )
      SELECT
        so.pincode,
        MAX(so.city) AS city,
        COUNT(*) AS total_orders,
        COUNT(*) FILTER (WHERE ro.order_id IS NOT NULL) AS rto_orders,
        ROUND(
          COUNT(*) FILTER (WHERE ro.order_id IS NOT NULL) * 100.0 / NULLIF(COUNT(*), 0),
          2
        ) AS rto_rate
      FROM scoped_orders so
      LEFT JOIN rto_orders ro ON ro.order_id = so.order_id
      WHERE so.pincode ~ '^[0-9]{6}$'
      GROUP BY so.pincode
      HAVING COUNT(*) >= :riskyPincodeMinOrders
         AND ROUND(
           COUNT(*) FILTER (WHERE ro.order_id IS NOT NULL) * 100.0 / NULLIF(COUNT(*), 0),
           2
         ) >= :riskyPincodeThreshold
      ORDER BY rto_rate DESC, total_orders DESC, so.pincode ASC
      LIMIT 40
    `,
    {
      replacements: {
        startDate: startDateIso,
        endDateExclusive: endDateExclusiveIso,
        riskyPincodeThreshold,
        riskyPincodeMinOrders,
      },
      type: QueryTypes.SELECT,
    },
  );

  return (rows || []).map((row) => ({
    pincode: String(row.pincode || ""),
    city: String(row.city || "Unknown"),
    totalOrders: Math.max(0, Math.trunc(toFiniteNumber(row.total_orders, 0))),
    rtoOrders: Math.max(0, Math.trunc(toFiniteNumber(row.rto_orders, 0))),
    rtoRate: toPercent(row.rto_rate),
  }));
}

function buildRiskRegisterRows(
  metricRows,
  thresholds,
  overrides,
  fallbackStoreDomains = {},
) {
  return (metricRows || []).map((row) => {
    const dropshipperId = String(row.dropshipper_id || "").trim();
    const overrideKey = normalizeIdentifier(dropshipperId);
    const override = normalizeOverrideMode(
      overrides[overrideKey] ?? overrides[dropshipperId],
    );
    const storeFromOrders = normalizeShopDomainForRisk(row.store_domain);
    const fallbackStore =
      normalizeShopDomainForRisk(fallbackStoreDomains[dropshipperId]) ||
      normalizeShopDomainForRisk(fallbackStoreDomains[overrideKey]);
    const resolvedStore = storeFromOrders || fallbackStore || "Unlinked";
    const totalOrders = Math.max(0, Math.trunc(toFiniteNumber(row.total_orders, 0)));
    const mapped = {
      dropshipperId,
      resellerId: String(row.reseller_id || ""),
      name: String(row.name || "Unknown"),
      email: String(row.email || ""),
      store: String(resolvedStore),
      totalOrders,
      rto: toPercent(row.rto_rate),
      fakeOrderRate: toPercent(row.fake_order_rate),
      riskyPincodes: toPercent(row.risky_pincode_share),
      override,
      riskScore: 0,
      riskLevel: "Low",
      autoAction: ACTIONS.monitor,
    };

    mapped.riskScore = computeRiskScore(mapped, thresholds);
    mapped.riskLevel = resolveRiskLevel(mapped.riskScore, thresholds);
    mapped.autoAction = resolveAutoAction(mapped, thresholds);
    return mapped;
  });
}

function paginate(rows, page, limit) {
  const totalItems = rows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / limit));
  const safePage = clamp(page, 1, totalPages);
  const start = (safePage - 1) * limit;
  const end = start + limit;
  return {
    data: rows.slice(start, end),
    pagination: {
      page: safePage,
      limit,
      totalItems,
      totalPages,
    },
  };
}

export async function getFraudRtoRiskOverview(req, res) {
  try {
    const range = resolveDateRange(req.query.start_date, req.query.end_date);
    if (range.error) {
      return res.status(400).json({ success: false, message: range.error });
    }

    const { page, limit } = parsePaging(req.query);
    const { sortBy, sortOrder } = parseSort(req.query);
    const rawSearch = typeof req.query.search === "string" ? req.query.search.trim() : "";

    const settingsRow = await loadSettingRow();
    const { thresholds, overrides, meta } = parseSettingValue(settingsRow);

    const [metricRows, highRiskPincodes] = await Promise.all([
      fetchDropshipperMetrics({
        startDateIso: range.startDate.toISOString(),
        endDateExclusiveIso: range.endDateExclusive.toISOString(),
        riskyPincodeThreshold: RISKY_PINCODE_RTO_THRESHOLD,
        riskyPincodeMinOrders: RISKY_PINCODE_MIN_ORDERS,
      }),
      fetchHighRiskPincodes({
        startDateIso: range.startDate.toISOString(),
        endDateExclusiveIso: range.endDateExclusive.toISOString(),
        riskyPincodeThreshold: RISKY_PINCODE_RTO_THRESHOLD,
        riskyPincodeMinOrders: RISKY_PINCODE_MIN_ORDERS,
      }),
    ]);

    const fallbackStoreDomains = await resolveStoreDomainFallbackMap(
      (metricRows || []).map((row) => row?.dropshipper_id),
    );

    const allRows = buildRiskRegisterRows(
      metricRows,
      thresholds,
      overrides,
      fallbackStoreDomains,
    );
    const liveImpact = computeLiveImpact(allRows, thresholds);
    const scoreDistribution = computeScoreDistribution(allRows);

    const filteredRows = applyFilters(allRows, {
      ...req.query,
      search: rawSearch,
    });
    const sortedRows = sortRows(filteredRows, sortBy, sortOrder);
    const paged = paginate(sortedRows, page, limit);

    const totalDropshippers = allRows.length;
    const avgRiskScore = totalDropshippers
      ? toPercent(
          allRows.reduce((sum, row) => sum + toFiniteNumber(row.riskScore, 0), 0) /
            totalDropshippers,
        )
      : 0;

    const getCount = (key) =>
      liveImpact.find((row) => row.key === key)?.count ?? 0;

    return res.status(200).json({
      success: true,
      data: {
        generated_at: new Date().toISOString(),
        range: {
          start_date: range.startDateText,
          end_date: range.endDateText,
        },
        settings_meta: {
          updated_at: meta.updatedAt,
          updated_by: meta.updatedBy,
        },
        thresholds,
        summary: {
          total_dropshippers: totalDropshippers,
          avg_risk_score: avgRiskScore,
          auto_blocked: getCount("blocked"),
          cod_disabled: getCount("cod_disabled"),
          warned: getCount("warned"),
          healthy: getCount("healthy"),
        },
        score_distribution: scoreDistribution,
        live_impact: liveImpact,
        high_risk_pincodes: highRiskPincodes,
        risk_register: {
          rows: paged.data,
          pagination: paged.pagination,
          filters: {
            search: rawSearch,
            risk_level: String(req.query.risk_level || "all"),
            auto_action: String(req.query.auto_action || "all"),
            override: String(req.query.override || "all"),
            min_orders: Math.max(
              0,
              Math.trunc(toFiniteNumber(req.query.min_orders, 0)),
            ),
            sort_by: sortBy,
            sort_order: sortOrder,
          },
          totals: {
            total_rows: allRows.length,
            filtered_rows: filteredRows.length,
          },
        },
      },
    });
  } catch (error) {
    console.error("getFraudRtoRiskOverview error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch Fraud & RTO risk data",
    });
  }
}

export async function updateFraudRtoRiskThresholds(req, res) {
  try {
    const userId = req.user?.userId || null;
    const thresholds = await sequelize.transaction(async (transaction) => {
      const settingsRow = await loadSettingRow({ transaction });
      const {
        thresholds: currentThresholds,
        overrides,
        blockState,
      } = parseSettingValue(settingsRow);
      const validationError = validateThresholdPayload(req.body, currentThresholds);
      if (validationError) {
        const error = new Error(validationError);
        error.statusCode = 400;
        throw error;
      }

      const nextThresholds = normalizeThresholds(req.body, currentThresholds);
      await saveSettings({
        thresholds: nextThresholds,
        overrides,
        blockState,
        userId,
        transaction,
        existingRow: settingsRow,
      });
      return nextThresholds;
    });

    return res.status(200).json({
      success: true,
      message: "Fraud & RTO thresholds updated successfully",
      data: { thresholds },
    });
  } catch (error) {
    if (error?.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    console.error("updateFraudRtoRiskThresholds error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update Fraud & RTO thresholds",
    });
  }
}

export async function updateFraudRtoRiskOverride(req, res) {
  try {
    const rawMode =
      typeof req.body?.mode === "string" ? req.body.mode.trim().toLowerCase() : "";
    if (!["none", "whitelist", "blocklist", "blacklist"].includes(rawMode)) {
      return res.status(400).json({
        success: false,
        message: "mode must be one of: none, whitelist, blocklist",
      });
    }
    const mode = normalizeOverrideMode(rawMode);
    const providedDropshipperId = normalizeIdentifier(
      req.body?.dropshipper_id ??
        req.body?.dropshipperId ??
        req.body?.user_id ??
        req.body?.userId,
    );
    const providedResellerId = String(
      req.body?.reseller_id ?? req.body?.resellerId ?? "",
    ).trim();

    if (!providedDropshipperId && !providedResellerId) {
      return res.status(400).json({
        success: false,
        message: "dropshipper_id or reseller_id is required",
      });
    }

    const userId = req.user?.userId || null;
    const result = await sequelize.transaction(async (transaction) => {
      const fail = (statusCode, message) => {
        const error = new Error(message);
        error.statusCode = statusCode;
        throw error;
      };

      let resolvedDropshipperId = providedDropshipperId;
      let resolvedResellerId = providedResellerId;

      if (!resolvedDropshipperId && resolvedResellerId) {
        const reseller = await Reseller.findOne({
          where: { reseller_id: resolvedResellerId },
          transaction,
        });
        if (!reseller?.user_id) {
          fail(404, "Reseller not found for override update");
        }
        resolvedDropshipperId = normalizeIdentifier(reseller.user_id);
      }

      const dropshipper = await User.findOne({
        where: { user_id: resolvedDropshipperId, role: "RESELLER" },
        attributes: ["user_id"],
        transaction,
      });
      if (!dropshipper) {
        fail(404, "Dropshipper not found for override update");
      }
      resolvedDropshipperId = normalizeIdentifier(dropshipper.user_id);

      if (resolvedResellerId) {
        const resellerById = await Reseller.findOne({
          where: { reseller_id: resolvedResellerId },
          attributes: ["user_id"],
          transaction,
        });
        if (!resellerById?.user_id) {
          fail(404, "Reseller not found for override update");
        }
        if (
          normalizeIdentifier(resellerById.user_id) !==
          normalizeIdentifier(dropshipper.user_id)
        ) {
          fail(
            400,
            "dropshipper_id and reseller_id do not belong to the same reseller",
          );
        }
      }

      const resellerRows = await Reseller.findAll({
        where: { user_id: dropshipper.user_id },
        attributes: ["reseller_id", "status"],
        order: [
          ["updatedAt", "DESC"],
          ["createdAt", "DESC"],
          ["reseller_id", "DESC"],
        ],
        transaction,
      });
      const latestReseller = resellerRows[0] || null;
      const previousResellerStatus = normalizeIdentifier(latestReseller?.status);
      if (!resolvedResellerId) {
        resolvedResellerId = String(latestReseller?.reseller_id || "");
      }

      const settingsRow = await loadSettingRow({ transaction });
      const { thresholds, overrides, blockState } = parseSettingValue(settingsRow);
      const nextOverrides = { ...overrides };
      const nextBlockState = { ...blockState };
      const canonicalKey = normalizeIdentifier(resolvedDropshipperId);
      const rawKey = String(dropshipper.user_id || "").trim();
      const previousMode = normalizeOverrideMode(
        overrides[canonicalKey] ?? (rawKey ? overrides[rawKey] : undefined),
      );
      const existingBlockState =
        nextBlockState[canonicalKey] ?? (rawKey ? nextBlockState[rawKey] : undefined);

      if (mode === "none") {
        delete nextOverrides[canonicalKey];
        if (rawKey) delete nextOverrides[rawKey];
      } else {
        nextOverrides[canonicalKey] = mode;
      }

      if (mode === "blocklist") {
        await Reseller.findOrCreate({
          where: { user_id: dropshipper.user_id },
          defaults: {
            user_id: dropshipper.user_id,
            status: "blocked",
          },
          transaction,
        });
        await Reseller.update(
          { status: "blocked" },
          {
            where: { user_id: dropshipper.user_id },
            transaction,
          },
        );

        const canMarkOwned =
          previousResellerStatus !== "blocked" ||
          isFraudOwnedBlockState(existingBlockState);
        if (canMarkOwned) {
          const ownership = {
            source: OVERRIDE_BLOCK_SOURCE,
            reason: OVERRIDE_BLOCK_REASON,
            blocked_at: new Date().toISOString(),
            blocked_by: userId,
            previous_status: previousResellerStatus || "active",
          };
          nextBlockState[canonicalKey] = ownership;
          if (rawKey) nextBlockState[rawKey] = ownership;
        } else {
          delete nextBlockState[canonicalKey];
          if (rawKey) delete nextBlockState[rawKey];
        }
      } else if (previousMode === "blocklist") {
        const shouldUnblock =
          previousResellerStatus === "blocked" &&
          isFraudOwnedBlockState(existingBlockState);

        if (shouldUnblock) {
          await Reseller.update(
            { status: "active" },
            {
              where: { user_id: dropshipper.user_id, status: "blocked" },
              transaction,
            },
          );
        }

        delete nextBlockState[canonicalKey];
        if (rawKey) delete nextBlockState[rawKey];
      }

      await saveSettings({
        thresholds,
        overrides: nextOverrides,
        blockState: nextBlockState,
        userId,
        transaction,
        existingRow: settingsRow,
      });

      return {
        dropshipper_id: resolvedDropshipperId,
        reseller_id: resolvedResellerId,
        mode,
      };
    });

    return res.status(200).json({
      success: true,
      message: "Override updated successfully",
      data: result,
    });
  } catch (error) {
    if (error?.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    console.error("updateFraudRtoRiskOverride error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update override",
    });
  }
}
