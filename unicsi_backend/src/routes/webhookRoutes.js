import express from "express";
import { processTrackingUpdate, processShipfastWebhook } from "../services/trackingWebhookService.js";

const router = express.Router();

// ─── Shipfast IP whitelist ────────────────────────────────────────────────────
const SHIPFAST_ALLOWED_IPS = [
  "15.207.255.190",
  "13.202.145.74",
];

/**
 * Verify Shipfast webhook authentication.
 * Supports API Key via Authorization header or x-api-key header.
 * Also validates source IP against Shipfast's published IPs.
 */
function verifyShipfastWebhook(req, res, next) {
  // IP whitelist check (skip in development)
  if (process.env.NODE_ENV === "production") {
    const clientIp = req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || req.ip;
    if (!SHIPFAST_ALLOWED_IPS.includes(clientIp)) {
      console.warn(`Shipfast webhook rejected — IP ${clientIp} not whitelisted`);
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
  }

  // API Key verification
  const configuredKey = process.env.SHIPFAST_WEBHOOK_SECRET;
  if (configuredKey) {
    const providedKey =
      req.headers["x-api-key"] ||
      req.headers["authorization"]?.replace(/^Bearer\s+/i, "");

    if (!providedKey || providedKey !== configuredKey) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }
  }

  next();
}

/**
 * POST /api/v1/webhooks/shipfast
 *
 * Receives Shipfast webhook events: status_change, tracking_addition, qc_update.
 * Auth: API key (x-api-key or Authorization: Bearer <key>) + IP whitelist.
 * Must respond 200 within 10 seconds. Shipfast retries up to 3 times on failure.
 */
router.post("/shipfast", verifyShipfastWebhook, async (req, res) => {
  try {
    const result = await processShipfastWebhook(req.body);
    return res.status(200).json(result);
  } catch (error) {
    console.error("Shipfast webhook error:", error);
    return res.status(200).json({
      success: false,
      message: error.message || "Failed to process webhook",
    });
  }
});

/**
 * Middleware: verify that the request comes from a trusted courier partner.
 *
 * Couriers must include the header:  x-webhook-secret: <COURIER_WEBHOOK_SECRET>
 *
 * Set COURIER_WEBHOOK_SECRET in your .env file.
 * If the env var is not set, verification is skipped in development (logs a warning).
 */
function verifyCourierWebhook(req, res, next) {
  const secret = process.env.COURIER_WEBHOOK_SECRET;

  // If no secret is configured, warn and allow (dev/local fallback only)
  if (!secret) {
    console.warn("⚠️  COURIER_WEBHOOK_SECRET not set — webhook verification skipped");
    return next();
  }

  const incoming = req.headers["x-webhook-secret"];
  if (!incoming || incoming !== secret) {
    return res.status(401).json({
      success: false,
      message: "Unauthorized — invalid or missing webhook secret",
    });
  }

  next();
}

/**
 * POST /api/v1/webhooks/courier-tracking
 *
 * Receives push-based tracking updates from courier partners (Velocity, Delhivery, etc.)
 * Configure this URL in your courier partner's webhook settings.
 *
 * Required header:  x-webhook-secret: <COURIER_WEBHOOK_SECRET>
 *
 * Expected body:
 * {
 *   awb: "AWB123456",
 *   courier_status: "delivered" | "in_transit" | "ndr" | "rto_delivered" | etc.,
 *   courier_name: "Velocity",
 *   location: "Delhi Hub",
 *   timestamp: "2026-04-23T10:00:00Z",
 *   remarks: "Delivered to customer",
 *   ndr_reason: "customer_not_reachable" (optional, only for NDR)
 * }
 *
 * Also supports Velocity's native webhook format:
 * {
 *   awb_number: "AWB123456",
 *   current_status: "Delivered",
 *   current_timestamp: "...",
 *   ...
 * }
 */
router.post("/courier-tracking", verifyCourierWebhook, async (req, res) => {
  try {
    // API key check
    const configuredKey = process.env.COURIER_WEBHOOK_SECRET;
    if (configuredKey) {
      const providedKey =
        req.headers["x-api-key"] ||
        req.headers["authorization"]?.replace(/^Bearer\s+/i, "");
      if (!providedKey || providedKey !== configuredKey) {
        return res.status(401).json({ success: false, message: "Unauthorized" });
      }
    }

    // Normalize payload — support both generic and Velocity formats
    const body = req.body;
    const payload = {
      awb:            body.awb || body.awb_number || body.awb_code,
      courier_status: body.courier_status || body.current_status || body.status,
      courier_name:   body.courier_name || body.courier_company || "Unknown",
      location:       body.location || body.current_location || "",
      timestamp:      body.timestamp || body.current_timestamp || new Date().toISOString(),
      remarks:        body.remarks || body.comment || "",
      ndr_reason:     body.ndr_reason || body.ndr_status_description || null,
    };

    if (!payload.awb || !payload.courier_status) {
      return res.status(400).json({
        success: false,
        message: "awb and courier_status are required",
      });
    }

    const result = await processTrackingUpdate(payload);
    return res.status(200).json(result);
  } catch (error) {
    console.error("Courier tracking webhook error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to process tracking update",
    });
  }
});

/**
 * POST /api/v1/webhooks/courier-tracking/bulk
 *
 * Process multiple tracking updates at once.
 * Required header:  x-webhook-secret: <COURIER_WEBHOOK_SECRET>
 * Body: { updates: [ { awb, courier_status, ... }, ... ] }
 */
router.post("/courier-tracking/bulk", verifyCourierWebhook, async (req, res) => {
  try {
    const configuredKey = process.env.COURIER_WEBHOOK_SECRET;
    if (configuredKey) {
      const providedKey =
        req.headers["x-api-key"] ||
        req.headers["authorization"]?.replace(/^Bearer\s+/i, "");
      if (!providedKey || providedKey !== configuredKey) {
        return res.status(401).json({ success: false, message: "Unauthorized" });
      }
    }

    const { updates } = req.body;

    if (!Array.isArray(updates) || updates.length === 0) {
      return res.status(400).json({
        success: false,
        message: "updates must be a non-empty array",
      });
    }

    const results = [];
    for (const update of updates) {
      try {
        const payload = {
          awb:            update.awb || update.awb_number || update.awb_code,
          courier_status: update.courier_status || update.current_status || update.status,
          courier_name:   update.courier_name || update.courier_company || "Unknown",
          location:       update.location || update.current_location || "",
          timestamp:      update.timestamp || update.current_timestamp || new Date().toISOString(),
          remarks:        update.remarks || update.comment || "",
          ndr_reason:     update.ndr_reason || update.ndr_status_description || null,
        };
        const result = await processTrackingUpdate(payload);
        results.push(result);
      } catch (err) {
        results.push({ success: false, awb: update.awb, message: err.message });
      }
    }

    return res.status(200).json({
      success: true,
      processed: results.length,
      results,
    });
  } catch (error) {
    console.error("Bulk tracking webhook error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to process bulk tracking updates",
    });
  }
});

export default router;
