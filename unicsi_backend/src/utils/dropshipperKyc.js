import {
  DropshipperKyc,
  reseller_bank_details,
  reseller_gst_details,
} from "../models/index.js";

export const DROPSHIPPER_KYC_STATUS = {
  INCOMPLETE: "incomplete",
  PENDING: "pending",
  VERIFIED: "verified",
  REJECTED: "rejected",
};

const hasText = (value) =>
  typeof value === "string" && value.trim().length > 0;

export const hasCompletedBankDetails = (bankDetails) =>
  Boolean(
    bankDetails &&
      hasText(bankDetails.account_holder_name) &&
      hasText(bankDetails.account_number) &&
      hasText(bankDetails.ifsc_code) &&
      hasText(bankDetails.bank_detail_proof),
  );

export const hasCompletedGstDetails = (gstDetails) =>
  Boolean(
    gstDetails &&
      hasText(gstDetails.gst_number) &&
      hasText(gstDetails.pan_number) &&
      hasText(gstDetails.gst_image) &&
      hasText(gstDetails.pan_image),
  );

const normalizePersistedStatus = (rawStatus) => {
  if (rawStatus === "verified") return "verified";
  if (rawStatus === "pending") return "pending";
  if (rawStatus === "rejected") return "rejected";
  return null;
};

export const resolveDropshipperKycStatus = ({
  bankDetails,
  gstDetails,
  kycDetails,
}) => {
  const hasBankDetails = hasCompletedBankDetails(bankDetails);
  const hasGstDetails = hasCompletedGstDetails(gstDetails);
  const persistedStatus = normalizePersistedStatus(kycDetails?.status);

  let status = DROPSHIPPER_KYC_STATUS.INCOMPLETE;
  if (hasBankDetails) {
    if (persistedStatus === "verified") {
      status = DROPSHIPPER_KYC_STATUS.VERIFIED;
    } else if (persistedStatus === "rejected") {
      status = DROPSHIPPER_KYC_STATUS.REJECTED;
    } else if (persistedStatus === "pending") {
      status = DROPSHIPPER_KYC_STATUS.PENDING;
    }
  }

  const rejectionReason =
    status === DROPSHIPPER_KYC_STATUS.REJECTED && hasText(kycDetails?.rejection_reason)
      ? kycDetails.rejection_reason.trim()
      : null;

  const messageByStatus = {
    [DROPSHIPPER_KYC_STATUS.INCOMPLETE]:
      hasBankDetails
        ? "KYC documents are complete. Please submit KYC for review."
        : "KYC not complete. Please upload bank details.",
    [DROPSHIPPER_KYC_STATUS.PENDING]:
      "KYC submitted and pending super admin approval.",
    [DROPSHIPPER_KYC_STATUS.VERIFIED]:
      "KYC verified.",
    [DROPSHIPPER_KYC_STATUS.REJECTED]: rejectionReason
      ? `KYC rejected: ${rejectionReason}`
      : "KYC rejected. Please resubmit your documents.",
  };

  return {
    status,
    hasBankDetails,
    hasGstDetails,
    persistedStatus,
    rejectionReason,
    canAccessRestrictedFeatures: status === DROPSHIPPER_KYC_STATUS.VERIFIED,
    message: messageByStatus[status],
  };
};

export const getDropshipperKycSnapshot = async (userId) => {
  const [bankDetails, gstDetails, kycDetails] = await Promise.all([
    reseller_bank_details.findOne({ where: { user_id: userId } }),
    reseller_gst_details.findOne({ where: { user_id: userId } }),
    DropshipperKyc.findOne({ where: { user_id: userId } }),
  ]);

  const resolved = resolveDropshipperKycStatus({
    bankDetails,
    gstDetails,
    kycDetails,
  });

  return {
    ...resolved,
    bankDetails,
    gstDetails,
    kycDetails,
  };
};

export const upsertDropshipperKycAfterDocumentUpdate = async (userId) => {
  const snapshot = await getDropshipperKycSnapshot(userId);

  // Document updates should not auto-submit KYC.
  // Resellers must explicitly submit once all sections are complete.
  return snapshot;
};

export const submitDropshipperKycForReview = async (userId) => {
  const snapshot = await getDropshipperKycSnapshot(userId);

  if (!snapshot.hasBankDetails) {
    return {
      success: false,
      statusCode: 400,
      message: "Please complete bank details before submitting KYC.",
      snapshot,
    };
  }

  if (snapshot.kycDetails?.status === "verified") {
    return {
      success: true,
      message: "KYC already verified.",
      snapshot,
    };
  }

  if (!snapshot.kycDetails) {
    await DropshipperKyc.create({
      user_id: userId,
      status: "pending",
      rejection_reason: null,
      submitted_at: new Date(),
      reviewed_at: null,
      reviewed_by: null,
    });
  } else {
    await snapshot.kycDetails.update({
      status: "pending",
      rejection_reason: null,
      submitted_at: new Date(),
      reviewed_at: null,
      reviewed_by: null,
    });
  }

  const refreshedSnapshot = await getDropshipperKycSnapshot(userId);
  return {
    success: true,
    message: "KYC submitted successfully for review.",
    snapshot: refreshedSnapshot,
  };
};
