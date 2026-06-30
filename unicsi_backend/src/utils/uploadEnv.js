/** Bucket name: supports both env styles used in this repo */
export function s3BucketName() {
  return process.env.S3_BUCKET_NAME || process.env.AWS_BUCKET_NAME || "";
}

/** Use S3 for multipart uploads when bucket + credentials are set */
export function isS3UploadsEnabled() {
  return Boolean(
    s3BucketName() &&
      process.env.AWS_ACCESS_KEY_ID &&
      process.env.AWS_SECRET_ACCESS_KEY,
  );
}
