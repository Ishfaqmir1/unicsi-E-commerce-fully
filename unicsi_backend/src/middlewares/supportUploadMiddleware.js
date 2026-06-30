import multer from "multer";
import multerS3 from "multer-s3";
import path from "path";
import fs from "fs";
import s3 from "../config/s3.js";
import { isS3UploadsEnabled, s3BucketName } from "../utils/uploadEnv.js";

const ensureDir = (targetPath) => {
  if (!fs.existsSync(targetPath)) {
    fs.mkdirSync(targetPath, { recursive: true });
  }
};

const uploadsRoot = path.resolve("uploads");
ensureDir(uploadsRoot);

const allowedExtensions = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".gif",
  ".webp",
  ".pdf",
  ".txt",
  ".csv",
  ".xlsx",
  ".zip",
]);

const supportFileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname || "").toLowerCase();
  if (!allowedExtensions.has(ext)) {
    return cb(
      new Error(
        "Unsupported attachment type. Allowed: JPG, JPEG, PNG, GIF, WEBP, PDF, TXT, CSV, XLSX, ZIP.",
      ),
    );
  }
  cb(null, true);
};

const buildSupportKey = (req, file, cb) => {
  const ext = path.extname(file.originalname || "");
  const fileName = `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
  cb(null, `uploads/support-attachments/${fileName}`);
};

const diskStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const destinationPath = path.join(uploadsRoot, "support-attachments");
    ensureDir(destinationPath);
    cb(null, destinationPath);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || "");
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  },
});

const uploadSupport = multer({
  storage: isS3UploadsEnabled()
    ? multerS3({
        s3,
        bucket: s3BucketName(),
        key: buildSupportKey,
        contentType: multerS3.AUTO_CONTENT_TYPE,
      })
    : diskStorage,
  limits: {
    fileSize: 20 * 1024 * 1024,
  },
  fileFilter: supportFileFilter,
});

export default uploadSupport;
