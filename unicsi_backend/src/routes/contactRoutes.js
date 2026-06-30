import express from "express";
import { createContactQuery } from "../controllers/contactQueryController.js";

const router = express.Router();

router.post("/", createContactQuery);

export default router;
