import {
  DROPSHIPPER_KYC_STATUS,
  getDropshipperKycSnapshot,
} from "../utils/dropshipperKyc.js";

export const requireDropshipperKycApproved = async (req, res, next) => {
  try {
    const { userId, role } = req.user || {};
    if (!userId) {
      return res.status(401).json({ success: false, error: "Unauthorized" });
    }

    // Only reseller-facing restrictions apply here.
    if (role !== "RESELLER") {
      return next();
    }

    const snapshot = await getDropshipperKycSnapshot(userId);
    if (snapshot.status === DROPSHIPPER_KYC_STATUS.VERIFIED) {
      return next();
    }

    const messageByStatus = {
      [DROPSHIPPER_KYC_STATUS.INCOMPLETE]:
        "KYC not complete. Please upload your bank details first.",
      [DROPSHIPPER_KYC_STATUS.PENDING]:
        "KYC verification is pending. Please wait for super admin approval.",
      [DROPSHIPPER_KYC_STATUS.REJECTED]: snapshot.rejectionReason
        ? `KYC rejected: ${snapshot.rejectionReason}. Please resubmit your documents.`
        : "KYC rejected. Please resubmit your documents.",
    };

    return res.status(403).json({
      success: false,
      code: "DROPSHIPPER_KYC_NOT_APPROVED",
      kycStatus: snapshot.status,
      rejectionReason: snapshot.rejectionReason,
      error: messageByStatus[snapshot.status] || "KYC verification required.",
    });
  } catch (error) {
    console.error("KYC approval middleware error:", error);
    return res.status(500).json({
      success: false,
      error: "Unable to verify dropshipper KYC status",
    });
  }
};

