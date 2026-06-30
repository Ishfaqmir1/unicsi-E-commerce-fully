import fs from "fs/promises";
import path from "path";
import { uploadBufferToS3 } from "../services/s3Uploader.js";
import { isS3UploadsEnabled } from "./uploadEnv.js";

const UPLOADS_DIR = path.resolve("uploads");

/** Same bucket/credentials gate as multer S3 — use for buffer uploads after disk save. */
export function isS3ProductImagesEnabled() {
  return isS3UploadsEnabled();
}

function localImageUrl(req, file) {
  if (!file?.path) return null;
  const rel = path.relative(UPLOADS_DIR, file.path).replace(/\\/g, "/");
  if (rel.startsWith("..") || !rel) return null;
  const proto = req.get("x-forwarded-proto") || req.protocol;
  const host = req.get("host");
  return `${proto}://${host}/uploads/${rel}`;
}

/**
 * Persist a multer disk file to S3 when configured; on failure fall back to local URL.
 * Deletes local temp file after successful S3 upload.
 */
export async function persistProductImageFile(req, file) {
  if (!isS3ProductImagesEnabled()) {
    return localImageUrl(req, file);
  }
  try {
    const buffer = await fs.readFile(file.path);
    const url = await uploadBufferToS3(
      buffer,
      file.originalname,
      file.mimetype,
    );
    await fs.unlink(file.path).catch(() => {});
    return url;
  } catch (err) {
    console.warn(
      "[product images] S3 upload failed, serving from disk:",
      err?.Code || err?.name || err?.message,
    );
    return localImageUrl(req, file);
  }
}
