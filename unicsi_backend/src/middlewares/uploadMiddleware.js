import multer from "multer";
import multerS3 from "multer-s3";
import path from "path";
import fs from "fs";
import s3 from "../config/s3.js";
import { isS3UploadsEnabled, s3BucketName } from "../utils/uploadEnv.js";

const ensureDir = (p) => {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
};

const UPLOADS_DIR = path.resolve("uploads");
ensureDir(UPLOADS_DIR);

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname || "").toLowerCase();
  const ok = [
    ".jpg",
    ".jpeg",
    ".png",
    ".gif",
    ".webp",
    ".mp4",
    ".mov",
    ".mkv",
    ".csv",
    ".xlsx",
    ".zip",
  ].includes(ext);
  if (!ok) return cb(new Error("Unsupported file type"));
  cb(null, true);
};

const multerLimits = { fileSize: 100 * 1024 * 1024 };

function classifySubfolder(file) {
  const mime = (file.mimetype || "").toLowerCase();
  const ext = path.extname(file.originalname || "").toLowerCase();
  if (mime.startsWith("image/")) return "images";
  if (mime.startsWith("video/")) return "videos";
  if (
    ext === ".csv" ||
    ext === ".xlsx" ||
    mime ===
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    mime === "text/csv"
  )
    return "bulk";
  if (
    ext === ".zip" ||
    mime === "application/zip" ||
    mime === "application/x-zip-compressed" ||
    mime === "multipart/x-zip" ||
    mime === "application/x-zip"
  )
    return "bulk";
  return "others";
}

function s3Key(req, file, cb) {
  const sub = classifySubfolder(file);
  const ext = path.extname(file.originalname || "");
  const name = `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
  cb(null, `uploads/${sub}/${name}`);
}

const diskStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const sub = classifySubfolder(file);
    const dest = path.join(UPLOADS_DIR, sub);
    ensureDir(dest);
    cb(null, dest);
  },
  filename: (req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${unique}${path.extname(file.originalname)}`);
  },
});

const s3Acl = (req, file, cb) => {
  if (process.env.S3_DISABLE_OBJECT_ACL === "1") return cb(null, undefined);
  cb(null, "public-read");
};

const upload = multer({
  storage: isS3UploadsEnabled()
    ? multerS3({
        s3,
        bucket: s3BucketName(),
        key: s3Key,
        contentType: multerS3.AUTO_CONTENT_TYPE,
        acl: s3Acl,
      })
    : diskStorage,
  limits: multerLimits,
  fileFilter,
});

/** Always local disk — required for CSV/ZIP flows that read `req.file.path`. */
const uploadLocal = multer({
  storage: diskStorage,
  limits: multerLimits,
  fileFilter,
});

export default upload;
export { uploadLocal };
