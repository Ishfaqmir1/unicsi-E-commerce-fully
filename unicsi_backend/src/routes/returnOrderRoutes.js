import express from "express";
import {
  createReturnRequest,
  listReturnOrders,
  getReturnStats,
  getReturnById,
  approveReturn,
  rejectReturn,
  updateReturnStatus,
  processRefund,
  completeRefund,
  cancelReturn,
} from "../controllers/returnOrderController.js";
import { auth, requireRole } from "../middlewares/auth.js";

const router = express.Router();

// All return routes require admin auth (mounted under /admin/returns)
router.use(auth, requireRole("ADMIN"));

// GET /returns/stats — Dashboard statistics
router.get("/stats", getReturnStats);

// GET /returns — List all returns (with filters & pagination)
router.get("/", listReturnOrders);

// GET /returns/:return_id — Get single return
router.get("/:return_id", getReturnById);

// POST /returns — Create a new return request
router.post("/", createReturnRequest);

// PUT /returns/:return_id/approve — Approve return
router.put("/:return_id/approve", approveReturn);

// PUT /returns/:return_id/reject — Reject return
router.put("/:return_id/reject", rejectReturn);

// PUT /returns/:return_id/status — Generic status update
router.put("/:return_id/status", updateReturnStatus);

// PUT /returns/:return_id/refund — Initiate refund
router.put("/:return_id/refund", processRefund);

// PUT /returns/:return_id/refund-complete — Complete refund
router.put("/:return_id/refund-complete", completeRefund);

// PUT /returns/:return_id/cancel — Cancel return
router.put("/:return_id/cancel", cancelReturn);

export default router;
