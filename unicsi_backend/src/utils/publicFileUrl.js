import path from "path";

const UPLOADS_DIR = path.resolve("uploads");

/**
 * Absolute public URL for a multer file (S3 via multer-s3, or local disk under /uploads).
 */
export function publicFileUrl(req, file) {
  if (!file) return null;
  if (file.location) return file.location;
  if (file.path) {
    const rel = path.relative(UPLOADS_DIR, file.path).replace(/\\/g, "/");
    if (rel.startsWith("..") || !rel) return null;
    const proto = req.get("x-forwarded-proto") || req.protocol;
    const host = req.get("host");
    return `${proto}://${host}/uploads/${rel}`;
  }
  return null;
}
