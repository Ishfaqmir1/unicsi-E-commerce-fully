import { readFileSync } from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import s3 from "../config/s3.js";
import { s3BucketName } from "../utils/uploadEnv.js";

const extMime = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".mkv": "video/x-matroska",
};

function guessContentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return extMime[ext] || "application/octet-stream";
}

function objectUrl(key) {
  const bucket = s3BucketName();
  const region = process.env.AWS_REGION || "ap-south-1";
  return `https://${bucket}.s3.${region}.amazonaws.com/${key}`;
}

function putParams(key, body, contentType) {
  const base = {
    Bucket: s3BucketName(),
    Key: key,
    Body: body,
    ContentType: contentType,
  };
  if (process.env.S3_DISABLE_OBJECT_ACL !== "1") {
    base.ACL = "public-read";
  }
  return base;
}

/** Read a local file (e.g. from ZIP extract) and put it in S3 when bulk ZIP runs with S3 enabled. */
export async function uploadFileFromDisk(absPath, folder = "uploads/products") {
  const buf = readFileSync(absPath);
  const ext = path.extname(absPath);
  const key = `${folder}/${randomUUID()}${ext}`;
  await s3.send(
    new PutObjectCommand(putParams(key, buf, guessContentType(absPath))),
  );
  return objectUrl(key);
}

/** Upload raw buffer (e.g. after multer diskStorage) to S3. */
export async function uploadBufferToS3(
  buffer,
  originalname,
  contentType,
  folder = "uploads/images",
) {
  const ext = path.extname(originalname || "") || ".jpg";
  const key = `${folder}/${randomUUID()}${ext}`;
  const ct =
    contentType ||
    guessContentType(`x${ext}`);
  await s3.send(new PutObjectCommand(putParams(key, buffer, ct)));
  return objectUrl(key);
}
