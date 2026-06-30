import express from "express";
import {
  listNdrCases,
  getNdrById,
  createNdrCase,
  updateNdrCase,
  getNdrByAwb,
  getNdrByOrderId,
  getNdrStats,
} from "../utils/ndrFnc.js";
import { auth, requireRole } from "../middlewares/auth.js";

const router = express.Router();

// All NDR routes require admin auth (mounted under /admin/ndr)
router.use(auth, requireRole("ADMIN"));

// GET /ndr/stats
router.get("/stats", async (req, res) => {
  try {
    const result = await getNdrStats();
    return res.status(result.success ? 200 : 400).json(result);
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to fetch NDR stats" });
  }
});

// GET /ndr?status=created&page=1&limit=50
router.get("/", async (req, res) => {
  try {
    const result = await listNdrCases(req.query);
    return res.status(result.success ? 200 : 400).json(result);
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to fetch NDR cases" });
  }
});

// GET /ndr/awb/:awb
router.get("/awb/:awb", async (req, res) => {
  try {
    const result = await getNdrByAwb(req.params.awb);
    return res.status(result.success ? 200 : 400).json(result);
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to fetch NDR by AWB" });
  }
});

// GET /ndr/order/:orderId
router.get("/order/:orderId", async (req, res) => {
  try {
    const result = await getNdrByOrderId(req.params.orderId);
    return res.status(result.success ? 200 : 400).json(result);
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to fetch NDR by order" });
  }
});

// GET /ndr/:ndr_id
router.get("/:ndr_id", async (req, res) => {
  try {
    const result = await getNdrById(req.params.ndr_id);
    return res.status(result.success ? 200 : 404).json(result);
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to fetch NDR case" });
  }
});

// POST /ndr
router.post("/", async (req, res) => {
  try {
    const result = await createNdrCase(req.body);
    return res.status(result.success ? 201 : 400).json(result);
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to create NDR case" });
  }
});

// PUT /ndr/:ndr_id
router.put("/:ndr_id", async (req, res) => {
  try {
    const result = await updateNdrCase(req.params.ndr_id, req.body);
    return res.status(result.success ? 200 : 400).json(result);
  } catch (error) {
    return res.status(500).json({ success: false, message: "Failed to update NDR case" });
  }
});

export default router;
