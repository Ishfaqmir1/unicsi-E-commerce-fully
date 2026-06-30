import { Op, QueryTypes } from "sequelize";
import sequelize from "../config/database.js";
import { LedgerEntry, PlatformSetting, Reseller } from "../models/index.js";
import {
  applyLateDispatchPenaltyForOverduePendingOrders,
  LATE_DISPATCH_PENALTY_MARKER,
} from "../services/penaltyService.js";

const REVIEW_SETTING_KEY = "RTO_PENALTY_REVIEW_STATE";
const RULES_SETTING_KEY = "RTO_PENALTY_RULES_CONFIG";
const PAYMENT_CONFIG_KEY = "PAYMENT_CONFIG";
const MAX_LIMIT = 200;
const LATE_DISPATCH_RULE_KEY = "late_dispatch_penalty";
const LATE_DISPATCH_PENALTY_SEARCH = `%${LATE_DISPATCH_PENALTY_MARKER}%`;
let orderHistoryOrderIdSqlRefResolved = false;
let orderHistoryOrderIdSqlRef = null;

async function resolveOrderHistoryOrderIdSqlRef() {
  if (orderHistoryOrderIdSqlRefResolved) {
    return orderHistoryOrderIdSqlRef;
  }

  orderHistoryOrderIdSqlRefResolved = true;
  orderHistoryOrderIdSqlRef = null;

  try {
    const queryInterface = sequelize.getQueryInterface();
    const definition = await queryInterface.describeTable(
      "shopify_order_status_history",
    );

    if (definition?.order_id) {
      orderHistoryOrderIdSqlRef = "h.order_id";
    } else if (definition?.orderId) {
      orderHistoryOrderIdSqlRef = 'h."orderId"';
    }
  } catch {
    orderHistoryOrderIdSqlRef = null;
  }

  return orderHistoryOrderIdSqlRef;
}

const DEFAULT_PENALTY_RULES = Object.freeze({
  late_dispatch_penalty: {
    status: "active",
    penalty_amount: 120,
    dispatch_delay_hours: 48,
  },
});

function toFiniteNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function toPositiveInt(value, fallback) {
  return Math.max(1, Math.trunc(toFiniteNumber(value, fallback)));
}

function normalizeStatus(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (
    normalized === "auto_applied" ||
    normalized === "upheld" ||
    normalized === "disputed" ||
    normalized === "reversed"
  ) {
    return normalized;
  }
  return "all";
}

function normalizeText(value, fallback = "") {
  return String(value || fallback).trim();
}

function toMoney(value, fallback = 0) {
  return Math.round(toFiniteNumber(value, fallback) * 100) / 100;
}

function toRoundedHour(value, fallback = 0) {
  const numeric = toFiniteNumber(value, fallback);
  return Math.round(numeric * 10000) / 10000;
}

function normalizeRuleLifecycleStatus(value, fallback = "active") {
  const normalized = String(value || "").trim().toLowerCase();
  if (normalized === "active" || normalized === "on") {
    return "active";
  }
  if (
    normalized === "paused" ||
    normalized === "inactive" ||
    normalized === "off"
  ) {
    return "paused";
  }
  return fallback;
}

function formatRuleCurrency(value) {
  const numeric = toMoney(value, 0);
  return `\u20b9${numeric.toLocaleString("en-IN", {
    minimumFractionDigits: Number.isInteger(numeric) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatRuleDelay(hours) {
  const normalized = clamp(toRoundedHour(hours, 0), 0, 720);
  if (normalized > 0 && normalized < 1) {
    const minutes = Math.round(normalized * 60 * 100) / 100;
    return `${minutes}m`;
  }

  const display =
    Math.round(normalized * 100) / 100;
  return `${display}h`;
}

function normalizePenaltyRulesConfig(input, base = DEFAULT_PENALTY_RULES) {
  const source = input && typeof input === "object" ? input : {};
  const baseValue = base && typeof base === "object" ? base : DEFAULT_PENALTY_RULES;

  const lateDispatchBase =
    baseValue.late_dispatch_penalty || DEFAULT_PENALTY_RULES.late_dispatch_penalty;
  const lateDispatchSource =
    source.late_dispatch_penalty && typeof source.late_dispatch_penalty === "object"
      ? source.late_dispatch_penalty
      : {};
  const baseStatus = normalizeRuleLifecycleStatus(
    lateDispatchBase.status,
    DEFAULT_PENALTY_RULES.late_dispatch_penalty.status,
  );
  const resolvedStatus =
    lateDispatchSource.status === undefined
      ? baseStatus
      : normalizeRuleLifecycleStatus(lateDispatchSource.status, baseStatus);

  return {
    late_dispatch_penalty: {
      status: resolvedStatus,
      penalty_amount: clamp(
        toMoney(
          lateDispatchSource.penalty_amount ?? lateDispatchBase.penalty_amount,
          DEFAULT_PENALTY_RULES.late_dispatch_penalty.penalty_amount,
        ),
        0,
        10000000,
      ),
      dispatch_delay_hours: clamp(
        toRoundedHour(
          lateDispatchSource.dispatch_delay_hours ??
            lateDispatchBase.dispatch_delay_hours,
          DEFAULT_PENALTY_RULES.late_dispatch_penalty.dispatch_delay_hours,
        ),
        0.01,
        720,
      ),
    },
  };
}

function buildPenaltyRuleCards(config) {
  const safeConfig = normalizePenaltyRulesConfig(config, DEFAULT_PENALTY_RULES);

  return [
    {
      key: "late_dispatch_penalty",
      title: "Late dispatch penalty",
      status: safeConfig.late_dispatch_penalty.status,
      description: `${formatRuleCurrency(safeConfig.late_dispatch_penalty.penalty_amount)} per order if dispatched > ${formatRuleDelay(safeConfig.late_dispatch_penalty.dispatch_delay_hours)} after confirmation`,
      config: safeConfig.late_dispatch_penalty,
    },
  ];
}

function validateRuleUpdatePayload(ruleKey, payload) {
  if (!payload || typeof payload !== "object") {
    return "Rule payload is required";
  }

  if (ruleKey === "late_dispatch_penalty") {
    if (payload.status !== undefined) {
      const normalized = normalizeRuleLifecycleStatus(payload.status, "__invalid__");
      if (normalized === "__invalid__") {
        return "status must be active or inactive";
      }
    }
    if (
      payload.penalty_amount !== undefined &&
      !Number.isFinite(Number(payload.penalty_amount))
    ) {
      return "penalty_amount must be a number";
    }
    if (
      payload.dispatch_delay_hours !== undefined &&
      !Number.isFinite(Number(payload.dispatch_delay_hours))
    ) {
      return "dispatch_delay_hours must be a number";
    }
    return null;
  }

  return "Unsupported rule key";
}

function normalizeReviewState(input) {
  const value = input && typeof input === "object" ? input : {};
  const items = value.items && typeof value.items === "object" ? value.items : {};
  const normalizedItems = {};

  for (const [ledgerId, row] of Object.entries(items)) {
    if (!row || typeof row !== "object") continue;
    const status = normalizeStatus(row.status);
    if (status === "all" || status === "reversed") continue;
    normalizedItems[String(ledgerId).trim()] = {
      status,
      note: normalizeText(row.note),
      updated_at: normalizeText(row.updated_at) || new Date().toISOString(),
      updated_by: row.updated_by || null,
      reviewed_by_name: normalizeText(row.reviewed_by_name) || null,
    };
  }

  return {
    items: normalizedItems,
    updated_at:
      normalizeText(value.updated_at) || new Date("2000-01-01T00:00:00.000Z").toISOString(),
    updated_by: value.updated_by || null,
  };
}

async function loadReviewStateRow() {
  return PlatformSetting.findOne({ where: { setting_key: REVIEW_SETTING_KEY } });
}

async function loadReviewState() {
  const row = await loadReviewStateRow();
  return normalizeReviewState(row?.setting_value);
}

async function saveReviewState(nextState, userId, userName) {
  const row = await loadReviewStateRow();
  const normalized = normalizeReviewState(nextState);
  normalized.updated_at = new Date().toISOString();
  normalized.updated_by = userId || null;
  if (userName) {
    normalized.reviewed_by_name = userName;
  }

  if (!row) {
    await PlatformSetting.create({
      setting_key: REVIEW_SETTING_KEY,
      setting_value: normalized,
      description: "RTO penalty review state (disputed/upheld/reversed notes)",
    });
    return normalized;
  }

  row.setting_value = normalized;
  if (!row.description) {
    row.description = "RTO penalty review state (disputed/upheld/reversed notes)";
  }
  await row.save();
  return normalized;
}

async function loadPenaltyRulesRow() {
  return PlatformSetting.findOne({ where: { setting_key: RULES_SETTING_KEY } });
}

async function loadPenaltyRulesConfig() {
  const row = await loadPenaltyRulesRow();
  return normalizePenaltyRulesConfig(row?.setting_value, DEFAULT_PENALTY_RULES);
}

async function savePenaltyRulesConfig(nextConfig, userId) {
  const row = await loadPenaltyRulesRow();
  const normalized = normalizePenaltyRulesConfig(nextConfig, DEFAULT_PENALTY_RULES);
  const payload = {
    ...normalized,
    updated_at: new Date().toISOString(),
    updated_by: userId || null,
  };

  if (!row) {
    await PlatformSetting.create({
      setting_key: RULES_SETTING_KEY,
      setting_value: payload,
      description: "RTO penalties and operations rule settings",
    });
    return payload;
  }

  row.setting_value = payload;
  if (!row.description) {
    row.description = "RTO penalties and operations rule settings";
  }
  await row.save();
  return payload;
}

async function syncLateDispatchPenaltyToPaymentConfig(ruleConfig, userId) {
  const row = await PlatformSetting.findOne({ where: { setting_key: PAYMENT_CONFIG_KEY } });
  const existing = row?.setting_value && typeof row.setting_value === "object" ? row.setting_value : {};
  const normalizedStatus = normalizeRuleLifecycleStatus(
    ruleConfig?.status,
    DEFAULT_PENALTY_RULES.late_dispatch_penalty.status,
  );

  const nextValue = {
    ...existing,
    lateDispatchPenaltyEnabled: normalizedStatus === "active",
    lateDispatchPenaltyAmount: clamp(
      toMoney(ruleConfig.penalty_amount, 0),
      0,
      10000000,
    ),
    lateDispatchDelayHours: clamp(
      toRoundedHour(ruleConfig.dispatch_delay_hours, 48),
      0.01,
      720,
    ),
    updated_at: new Date().toISOString(),
    updated_by: userId || null,
  };

  if (!row) {
    await PlatformSetting.create({
      setting_key: PAYMENT_CONFIG_KEY,
      setting_value: nextValue,
      description: "Payment flow configuration",
    });
    return;
  }

  row.setting_value = nextValue;
  if (!row.description) {
    row.description = "Payment flow configuration";
  }
  await row.save();
}

function resolvePenaltyStatus(reviewRow, reversalExists) {
  if (reversalExists) return "reversed";
  const fromReview = normalizeStatus(reviewRow?.status);
  if (fromReview === "upheld" || fromReview === "disputed") {
    return fromReview;
  }
  return "auto_applied";
}

function toCurrencyNumber(value) {
  const numeric = toFiniteNumber(value, 0);
  return Math.round(numeric * 100) / 100;
}

function sanitizeSearchValue(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function filterRowsBySearch(rows, searchTerm) {
  if (!searchTerm) return rows;

  return rows.filter((row) => {
    const haystack = [
      row.penalty_id,
      row.party_name,
      row.party_email,
      row.reason,
      row.order_name,
      row.order_id,
      row.ledger_id,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(searchTerm);
  });
}

function filterRowsByStatus(rows, statusFilter) {
  if (statusFilter === "all") return rows;
  return rows.filter((row) => row.status === statusFilter);
}

function paginateRows(rows, page, limit) {
  const totalItems = rows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / limit));
  const safePage = clamp(page, 1, totalPages);
  const pagedRows = rows.slice((safePage - 1) * limit, safePage * limit);

  return {
    rows: pagedRows,
    pagination: {
      page: safePage,
      limit,
      totalItems,
      totalPages,
    },
  };
}

export async function getRtoPenaltyOverview(req, res) {
  try {
    const rangeDays = clamp(toPositiveInt(req.query.range_days, 30), 1, 120);
    const page = toPositiveInt(req.query.page, 1);
    const limit = clamp(toPositiveInt(req.query.limit, 20), 1, MAX_LIMIT);
    const statusFilter = normalizeStatus(req.query.status);
    const rawSearch = sanitizeSearchValue(req.query.search);
    const resellerSearch = sanitizeSearchValue(req.query.reseller_search ?? rawSearch);
    const supplierSearch = sanitizeSearchValue(req.query.supplier_search ?? rawSearch);
    const resellerPage = toPositiveInt(req.query.reseller_page, page);
    const resellerLimit = clamp(
      toPositiveInt(req.query.reseller_limit, limit),
      1,
      MAX_LIMIT,
    );
    const supplierPage = toPositiveInt(req.query.supplier_page, page);
    const supplierLimit = clamp(
      toPositiveInt(req.query.supplier_limit, limit),
      1,
      MAX_LIMIT,
    );
    const fromDate = new Date(Date.now() - rangeDays * 24 * 60 * 60 * 1000);

    try {
      await applyLateDispatchPenaltyForOverduePendingOrders({ limit: 250 });
    } catch (sweepError) {
      console.warn("late dispatch penalty sweep failed:", sweepError?.message || sweepError);
    }

    const [reviewState, rulesConfig] = await Promise.all([
      loadReviewState(),
      loadPenaltyRulesConfig(),
    ]);
    const reviewItems = reviewState.items || {};
    const orderHistoryOrderRef = await resolveOrderHistoryOrderIdSqlRef();
    const ndrRtoExistsSql = `
      EXISTS (
        SELECT 1
        FROM ndr_cases n
        INNER JOIN shopify_order_items soi ON soi.item_id = n.order_item_id
        WHERE soi.order_id = so.order_id AND n.status = 'rto'
      )
    `;
    const fakeOrderRtoExistsSql = `
      EXISTS (
        SELECT 1
        FROM ndr_cases n
        INNER JOIN shopify_order_items soi ON soi.item_id = n.order_item_id
        WHERE soi.order_id = so.order_id
          AND n.status = 'rto'
          AND n.reason = 'fake_order'
      )
    `;
    const systemRtoLedgerSignalSql = `
      (
        le.entity_type = 'reseller'
        AND le.reference_type = 'rto'
        AND le.transaction_type = 'debit'
        AND COALESCE(le.description, '') ILIKE 'RTO charge (INR %'
        AND so.status = 'Cancelled'
      )
    `;
    const historyRtoExistsSql = orderHistoryOrderRef
      ? `
      EXISTS (
        SELECT 1
        FROM shopify_order_status_history h
        WHERE ${orderHistoryOrderRef} = so.order_id
          AND h.status IN ('rto_initiated', 'rto_delivered')
      )
    `
      : "FALSE";

    const baseRows = await sequelize.query(
      `
        SELECT
          le.ledger_id,
          le.reference_id AS order_id,
          le.entity_id AS party_id,
          le.entity_type AS party_type,
          le.reference_type,
          le.amount,
          le.description,
          le.created_at,
          so.shopify_order_name,
          so.supplier_id AS order_supplier_id,
          so.payment_method,
          so.status AS order_status,
          so.dropshipper_order_status AS order_dropshipper_status,
          u.name AS dropshipper_name,
          u.email AS dropshipper_email,
          s.name AS supplier_name,
          s.email AS supplier_email,
          r.reseller_id,
          CASE
            WHEN so.order_id IS NULL THEN FALSE
            ELSE ${ndrRtoExistsSql}
          END AS has_ndr_rto_case,
          CASE
            WHEN so.order_id IS NULL THEN FALSE
            ELSE ${historyRtoExistsSql}
          END AS has_rto_history_event,
          CASE
            WHEN le.entity_type = 'supplier' THEN 'Late dispatch penalty'
            WHEN so.order_id IS NOT NULL THEN
              CASE
                WHEN (${fakeOrderRtoExistsSql}) THEN 'Fake order deduction'
                WHEN (${ndrRtoExistsSql} OR ${historyRtoExistsSql} OR ${systemRtoLedgerSignalSql}) THEN 'Order moved to RTO'
                ELSE 'Legacy RTO charge (verification missing)'
              END
            ELSE 'Legacy RTO charge (order missing)'
          END AS computed_reason,
          CASE
            WHEN le.entity_type = 'supplier' THEN 'late_dispatch_penalty'
            ELSE 'rto_penalty'
          END AS penalty_kind,
          CASE
            WHEN le.entity_type <> 'reseller' THEN FALSE
            WHEN so.order_id IS NULL THEN FALSE
            WHEN (
              ${ndrRtoExistsSql}
              OR ${historyRtoExistsSql}
              OR ${systemRtoLedgerSignalSql}
            ) THEN TRUE
            ELSE FALSE
          END AS is_verified_rto_order
        FROM ledger_entries le
        LEFT JOIN shopify_orders so
          ON so.order_id = le.reference_id
        LEFT JOIN "Users" u
          ON u.user_id = le.entity_id
          AND le.entity_type = 'reseller'
        LEFT JOIN suppliers s
          ON s.supplier_id = le.entity_id
          AND le.entity_type = 'supplier'
        LEFT JOIN LATERAL (
          SELECT r2.reseller_id
          FROM resellers r2
          WHERE r2.user_id = le.entity_id
            AND le.entity_type = 'reseller'
          ORDER BY r2."createdAt" DESC
          LIMIT 1
        ) r ON TRUE
        WHERE le.transaction_type = 'debit'
          AND (
            (le.entity_type = 'reseller' AND le.reference_type = 'rto')
            OR (
              le.entity_type = 'supplier'
              AND le.reference_type = 'order'
              AND le.description ILIKE :lateDispatchMarker
            )
          )
          AND le.created_at >= :fromDate
        ORDER BY le.created_at DESC
      `,
      {
        replacements: {
          fromDate: fromDate.toISOString(),
          lateDispatchMarker: LATE_DISPATCH_PENALTY_SEARCH,
        },
        type: QueryTypes.SELECT,
      },
    );

    const ledgerIds = baseRows
      .filter((row) => row.party_type === "reseller")
      .map((row) => String(row.ledger_id || "").trim())
      .filter(Boolean);
    let reversalMap = new Map();
    if (ledgerIds.length > 0) {
      const reversals = await LedgerEntry.findAll({
        where: {
          entity_type: "reseller",
          transaction_type: "credit",
          reference_type: "refund",
          reference_id: { [Op.in]: ledgerIds },
        },
        order: [["createdAt", "DESC"]],
        attributes: [
          "ledger_id",
          "reference_id",
          "amount",
          "createdAt",
          "description",
        ],
        raw: true,
      });

      const entries = new Map();
      for (const reversal of reversals) {
        const refId = String(reversal.reference_id || "").trim();
        if (!refId || entries.has(refId)) continue;
        entries.set(refId, reversal);
      }
      reversalMap = entries;
    }

    const rows = baseRows.map((row) => {
      const ledgerId = String(row.ledger_id || "").trim();
      const isResellerPenalty = row.party_type === "reseller";
      const reviewRow = isResellerPenalty ? reviewItems[ledgerId] : null;
      const reversal = isResellerPenalty ? reversalMap.get(ledgerId) || null : null;
      const status = isResellerPenalty
        ? resolvePenaltyStatus(reviewRow, Boolean(reversal))
        : "auto_applied";
      const amount = toCurrencyNumber(row.amount);
      const cleanedLateDispatchDescription = normalizeText(row.description)
        .replace(LATE_DISPATCH_PENALTY_MARKER, "")
        .trim();
      return {
        penalty_id: `PN-${ledgerId.slice(0, 8).toUpperCase()}`,
        ledger_id: ledgerId,
        penalty_type: row.penalty_kind || "rto_penalty",
        order_id: row.order_id || null,
        order_name: row.shopify_order_name || null,
        dropshipper_id: isResellerPenalty ? row.party_id || null : null,
        supplier_id: !isResellerPenalty ? row.party_id || null : null,
        reseller_id: row.reseller_id || null,
        party_name: isResellerPenalty
          ? row.dropshipper_name || "Unknown dropshipper"
          : row.supplier_name || "Unknown supplier",
        party_email: isResellerPenalty
          ? row.dropshipper_email || null
          : row.supplier_email || null,
        reason:
          (!isResellerPenalty
            ? cleanedLateDispatchDescription || normalizeText(row.computed_reason)
            : normalizeText(row.computed_reason) || normalizeText(row.description)) ||
          "RTO penalty",
        amount,
        amount_text: `-${Math.abs(amount).toLocaleString("en-IN", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`,
        date: row.created_at,
        status,
        raw_description: row.description || null,
        payment_method: row.payment_method || null,
        order_status: row.order_status || null,
        order_dropshipper_status: row.order_dropshipper_status || null,
        is_verified_rto_order: Boolean(row.is_verified_rto_order),
        has_ndr_rto_case: Boolean(row.has_ndr_rto_case),
        has_rto_history_event: Boolean(row.has_rto_history_event),
        reversed_at: reversal?.createdAt || null,
        reversal_ledger_id: reversal?.ledger_id || null,
        review_note: normalizeText(reviewRow?.note) || null,
        is_supplier_order_match: !isResellerPenalty
          ? String(row.order_supplier_id || "").trim() === String(row.party_id || "").trim()
          : true,
      };
    });

    const dedupedRows = [];
    const seenSupplierOrderPenalty = new Set();
    for (const row of rows) {
      if (row.penalty_type === "late_dispatch_penalty") {
        const dedupeKey = `${String(row.supplier_id || "").trim()}|${String(row.order_id || "").trim()}`;
        if (seenSupplierOrderPenalty.has(dedupeKey)) {
          continue;
        }
        seenSupplierOrderPenalty.add(dedupeKey);
      }
      dedupedRows.push(row);
    }

    const verifiedRows = dedupedRows.filter((row) => {
      if (row.penalty_type === "late_dispatch_penalty") {
        return (
          Boolean(row.order_id) &&
          Boolean(row.is_supplier_order_match) &&
          String(row.order_dropshipper_status || "").trim().toLowerCase() !== "pending"
        );
      }
      if (row.penalty_type !== "rto_penalty") return true;
      return Boolean(row.is_verified_rto_order);
    });

    const filteredBySearch = filterRowsBySearch(verifiedRows, rawSearch);
    const filteredRows = filterRowsByStatus(filteredBySearch, statusFilter);
    const pagedPenalties = paginateRows(filteredRows, page, limit);

    const resellerSourceRows = verifiedRows.filter(
      (row) => row.penalty_type === "rto_penalty",
    );
    const supplierSourceRows = verifiedRows.filter(
      (row) => row.penalty_type === "late_dispatch_penalty",
    );

    const filteredResellerRows = filterRowsByStatus(
      filterRowsBySearch(resellerSourceRows, resellerSearch),
      statusFilter,
    );
    const filteredSupplierRows = filterRowsByStatus(
      filterRowsBySearch(supplierSourceRows, supplierSearch),
      statusFilter,
    );
    const pagedResellerPenalties = paginateRows(
      filteredResellerRows,
      resellerPage,
      resellerLimit,
    );
    const pagedSupplierPenalties = paginateRows(
      filteredSupplierRows,
      supplierPage,
      supplierLimit,
    );

    const penalties7dCutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const penalties7d = verifiedRows.filter(
      (row) => new Date(row.date).getTime() >= penalties7dCutoff.getTime(),
    ).length;
    const autoApplied = verifiedRows.filter(
      (row) => row.status === "auto_applied" || row.status === "upheld",
    ).length;
    const disputed = verifiedRows.filter((row) => row.status === "disputed").length;
    const reversed = verifiedRows.filter((row) => row.status === "reversed").length;
    const totalAmount = verifiedRows.reduce(
      (sum, row) => sum + toCurrencyNumber(row.amount),
      0,
    );

    const blacklistedUsers = await Reseller.count({
      distinct: true,
      col: "user_id",
      where: { status: "blocked" },
    });

    return res.status(200).json({
      success: true,
      data: {
        generated_at: new Date().toISOString(),
        filters: {
          range_days: rangeDays,
          search: rawSearch,
          reseller_search: resellerSearch,
          supplier_search: supplierSearch,
          status: statusFilter,
        },
        summary: {
          penalties_7d: penalties7d,
          auto_applied: autoApplied,
          disputed,
          reversed,
          blacklisted_users: blacklistedUsers,
          total_penalty_amount: toCurrencyNumber(totalAmount),
        },
        rules: buildPenaltyRuleCards(rulesConfig),
        penalties: {
          rows: pagedPenalties.rows,
          pagination: pagedPenalties.pagination,
          totals: {
            total_rows: verifiedRows.length,
            filtered_rows: filteredRows.length,
          },
        },
        reseller_penalties: {
          rows: pagedResellerPenalties.rows,
          pagination: pagedResellerPenalties.pagination,
          totals: {
            total_rows: resellerSourceRows.length,
            filtered_rows: filteredResellerRows.length,
          },
        },
        supplier_penalties: {
          rows: pagedSupplierPenalties.rows,
          pagination: pagedSupplierPenalties.pagination,
          totals: {
            total_rows: supplierSourceRows.length,
            filtered_rows: filteredSupplierRows.length,
          },
        },
      },
    });
  } catch (error) {
    console.error("getRtoPenaltyOverview error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch RTO penalties data",
    });
  }
}

export async function updateRtoPenaltyRule(req, res) {
  try {
    const ruleKey = String(req.params.rule_key || "").trim().toLowerCase();
    if (ruleKey !== LATE_DISPATCH_RULE_KEY) {
      return res.status(404).json({
        success: false,
        message: "Rule not found",
      });
    }

    const validationError = validateRuleUpdatePayload(ruleKey, req.body);
    if (validationError) {
      return res.status(400).json({
        success: false,
        message: validationError,
      });
    }

    const current = await loadPenaltyRulesConfig();
    const mergedInput = {
      ...current,
      [LATE_DISPATCH_RULE_KEY]: {
        ...(current[LATE_DISPATCH_RULE_KEY] || {}),
        ...(req.body || {}),
      },
    };
    const merged = normalizePenaltyRulesConfig(mergedInput, current);

    const actorId = req.user?.userId || null;
    await savePenaltyRulesConfig(merged, actorId);
    await syncLateDispatchPenaltyToPaymentConfig(
      merged.late_dispatch_penalty,
      actorId,
    );

    const updatedRule = buildPenaltyRuleCards(merged).find(
      (item) => item.key === ruleKey,
    );

    return res.status(200).json({
      success: true,
      message: "Rule updated successfully",
      data: {
        rule: updatedRule || null,
        rules: buildPenaltyRuleCards(merged),
      },
    });
  } catch (error) {
    console.error("updateRtoPenaltyRule error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update penalty rule",
    });
  }
}

export async function updateRtoPenaltyAction(req, res) {
  return res.status(410).json({
    success: false,
    message:
      "Manual penalty actions are disabled. Penalties are now system-managed only.",
  });
}
