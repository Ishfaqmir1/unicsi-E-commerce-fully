import express from "express";
import authRoutes from "./authRoutes.js";
import productRoutes from "./productRoutes.js";
import adminRoutes from "./adminRoutes.js";
import marketplaceRoutes from "./marketplaceRoutes.js";
import orderRoutes from "./orderRoutes.js";
import supplierRoutes from "./supplierRoutes.js";
import dropshipperRoutes from "./dropshipperRoutes.js";
import categoryRoutes from "./categoryRoutes.js";
import velocityRoutes from "./velocityLogistics/Velocityroutes.js";
import webhookRoutes from "./webhookRoutes.js";
import notificationRoutes from "./notificationRoutes.js";
import logisticsRoutes from "./logisticsRoutes.js";
import contactRoutes from "./contactRoutes.js";
import { auth, requireRole } from "../middlewares/auth.js";
import shopifyRoute from "./shopifyAuth.js"
const router = express.Router();

router.use("/auth", authRoutes);
router.use("/products", productRoutes);
router.use("/marketplace", marketplaceRoutes);
router.use("/suppliers", supplierRoutes);
router.use("/admin", adminRoutes);
router.use("/categories", categoryRoutes);
router.use("/dropshipper", dropshipperRoutes);
router.use("/velocity", auth, requireRole("SUPPLIER"), velocityRoutes);
router.use("/notifications", notificationRoutes);
router.use("/webhooks", webhookRoutes);
router.use("/logistics", auth, logisticsRoutes);
router.use("/contact", contactRoutes);

// shopify app
router.use("/app", shopifyRoute)

export default router;
