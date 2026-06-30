"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Grid,
  Paper,
  Stack,
  TextField,
  CircularProgress,
} from "@mui/material";
import { toast } from "react-toastify";
import {
  AddBankDetails,
  AddGstDetails,
  fetchBankDetails,
  fetchProfile,
  fetchSupplierKycStatus,
  getGstDetails,
  submitSupplierKyc,
  updateBankDetails,
  updatePersonalDetails,
} from "../../services/prodile/profile.service";

const GRADIENT = "linear-gradient(135deg, #0097b2 0%, #7ed957 100%)";
const GRADIENT_HOVER = "linear-gradient(135deg, #007a91 0%, #65c040 100%)";

const GST_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const AADHAAR_REGEX = /^[0-9]{12}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

const SECTIONS = [
  {
    key: "personal",
    label: "Personal Details",
    description: "Store identity and contact number",
  },
  {
    key: "bank",
    label: "Bank Details",
    description: "Payout account information",
  },
  {
    key: "gst",
    label: "GST Details",
    description: "Tax and compliance documents",
  },
];

const getFileNameFromValue = (value) => {
  if (!value) return "";
  if (value instanceof File) return value.name;
  if (typeof value === "string") {
    const parts = value.split("/");
    return parts[parts.length - 1] || "Uploaded file";
  }
  return "";
};

const inputSx = {
  "& .MuiOutlinedInput-root": {
    borderRadius: "10px",
    background: "#fff",
    "&:hover fieldset": { borderColor: "#0097b2" },
    "&.Mui-focused fieldset": {
      borderColor: "#0097b2",
      boxShadow: "0 0 0 3px rgba(0,151,178,0.1)",
    },
  },
};

const isSyntheticOtpEmail = (value) =>
  String(value || "").toLowerCase().endsWith("@otp.unicsi.local");

const getApiErrorMessage = (responseData, fallback) =>
  responseData?.error ||
  responseData?.msg ||
  responseData?.message ||
  fallback;

const assertApiSuccess = (response, fallbackMessage) => {
  const responseData = response?.data || {};
  if (responseData?.success === false) {
    throw new Error(getApiErrorMessage(responseData, fallbackMessage));
  }
  return responseData;
};

function GradientButton({
  children,
  onClick,
  disabled = false,
  secondary = false,
}) {
  const [hovered, setHovered] = useState(false);

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        padding: "10px 20px",
        borderRadius: "10px",
        fontSize: "0.875rem",
        fontWeight: 600,
        border: secondary ? "1.5px solid #0097b2" : "none",
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.6 : 1,
        transition: "all 0.2s ease",
        background: secondary
          ? hovered && !disabled
            ? GRADIENT
            : "transparent"
          : hovered && !disabled
            ? GRADIENT_HOVER
            : GRADIENT,
        color: secondary ? (hovered && !disabled ? "#fff" : "#0097b2") : "#fff",
      }}
    >
      {children}
    </button>
  );
}

function FileUpload({ label, value, onChange, error }) {
  return (
    <Box>
      <Box
        sx={{
          fontSize: "0.75rem",
          fontWeight: 600,
          color: "#0097b2",
          mb: 0.6,
          textTransform: "uppercase",
          letterSpacing: "0.04em",
        }}
      >
        {label}
      </Box>
      <label style={{ display: "block", cursor: "pointer" }}>
        <Box
          sx={{
            border: `1.5px dashed ${error ? "#ef4444" : "#b8e8f0"}`,
            borderRadius: "10px",
            px: 2,
            py: 1.2,
            background: error ? "#fff5f5" : "#f8fdfe",
            minHeight: 42,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Box
            sx={{
              fontSize: "0.8rem",
              color: value ? "#2e7d1e" : "#64748b",
              fontWeight: value ? 700 : 500,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {value ? getFileNameFromValue(value) : "Click to upload file"}
          </Box>
        </Box>
        <input
          hidden
          type="file"
          accept="image/png,image/jpeg"
          onChange={(e) => onChange(e.target.files?.[0] || "")}
        />
      </label>
      {error ? (
        <Box sx={{ fontSize: "0.75rem", color: "#dc2626", mt: 0.5 }}>{error}</Box>
      ) : null}
    </Box>
  );
}

export default function ProfileTabs() {
  const [loading, setLoading] = useState(true);
  const [activeSection, setActiveSection] = useState("personal");
  const [isSaving, setIsSaving] = useState(false);
  const [isSubmittingKyc, setIsSubmittingKyc] = useState(false);

  const [kycStatus, setKycStatus] = useState({
    status: "incomplete",
    rejectionReason: "",
    submittedAt: null,
    reviewedAt: null,
    completedDocuments: { personal: false, bank: false, gst: false },
  });

  const [personalForm, setPersonalForm] = useState({
    supplierId: "",
    role: "SUPPLIER",
    phoneNumber: "",
    storeName: "",
    storeEmail: "",
  });

  const [bankForm, setBankForm] = useState({
    holderName: "",
    accountNumber: "",
    reAccountNumber: "",
    ifsc: "",
    exists: false,
  });

  const [gstForm, setGstForm] = useState({
    gstName: "",
    gstNumber: "",
    panCardNumber: "",
    adharCardNumber: "",
    gstCertificate: "",
    panCardFrontImage: "",
    adharCardFrontImage: "",
    adharCardBackImage: "",
    exists: false,
  });

  const [errors, setErrors] = useState({
    personal: {},
    bank: {},
    gst: {},
  });
  const lastRejectedResetKeyRef = useRef(null);

  const resetRejectedKycSections = () => {
    setBankForm((prev) => ({
      ...prev,
      holderName: "",
      accountNumber: "",
      reAccountNumber: "",
      ifsc: "",
    }));

    setGstForm((prev) => ({
      ...prev,
      gstName: "",
      gstNumber: "",
      panCardNumber: "",
      adharCardNumber: "",
      gstCertificate: "",
      panCardFrontImage: "",
      adharCardFrontImage: "",
      adharCardBackImage: "",
    }));

    setErrors((prev) => ({
      ...prev,
      bank: {},
      gst: {},
    }));
  };

  const applyKycPayload = (kycPayload, { resetRejected = true } = {}) => {
    const normalizedStatus = String(kycPayload?.status || "incomplete").toLowerCase();
    const rejectionReason = String(kycPayload?.rejectionReason || "");
    const reviewedAt = String(kycPayload?.reviewedAt || "");
    const rejectResetKey = `${rejectionReason}:${reviewedAt}`;

    setKycStatus({
      status: normalizedStatus,
      rejectionReason,
      submittedAt: kycPayload?.submittedAt || null,
      reviewedAt: kycPayload?.reviewedAt || null,
      completedDocuments: {
        personal: Boolean(kycPayload?.completedDocuments?.personal),
        bank: Boolean(kycPayload?.completedDocuments?.bank),
        gst: Boolean(kycPayload?.completedDocuments?.gst),
      },
    });

    if (normalizedStatus === "rejected") {
      if (resetRejected && lastRejectedResetKeyRef.current !== rejectResetKey) {
        resetRejectedKycSections();
        lastRejectedResetKeyRef.current = rejectResetKey;
      }
    }
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const [profileRes, bankRes, gstRes, kycRes] = await Promise.all([
        fetchProfile(),
        fetchBankDetails().catch(() => null),
        getGstDetails().catch(() => null),
        fetchSupplierKycStatus().catch(() => null),
      ]);

      const profileData = profileRes?.data?.data || {};
      const supplierId = String(profileData?.supplier_id || "");
      const supplierSuffix = supplierId
        ? supplierId.substring(supplierId.lastIndexOf("-") + 1).slice(0, 3)
        : "XXX";

      setPersonalForm((prev) => ({
        ...prev,
        supplierId: `SUP-${supplierSuffix}`,
        role: String(profileData?.role || "SUPPLIER").toUpperCase(),
        phoneNumber: profileData?.number || "",
        storeName: profileData?.name || "",
        storeEmail: isSyntheticOtpEmail(profileData?.email) ? "" : profileData?.email || "",
      }));

      if (bankRes?.data?.success && bankRes?.data?.data) {
        const bankData = bankRes.data.data;
        setBankForm({
          holderName: bankData?.account_holder_name || "",
          accountNumber: bankData?.account_number || "",
          reAccountNumber: bankData?.account_number || "",
          ifsc: bankData?.ifsc_code || "",
          exists: true,
        });
      }

      if (gstRes?.data?.success && gstRes?.data?.data) {
        const gstData = gstRes.data.data;
        const panImage =
          gstData?.pan_image ||
          gstData?.pan_front_image ||
          gstData?.pan_back_image ||
          "";
        const aadhaarImage =
          gstData?.andhar_image ||
          gstData?.andhar_front_image ||
          gstData?.andhar_back_image ||
          "";
        setGstForm({
          gstName: gstData?.gst_name || "",
          gstNumber: gstData?.gst_number || "",
          panCardNumber: gstData?.pan_number || "",
          adharCardNumber: gstData?.andhar_number || "",
          gstCertificate: gstData?.gst_image || "",
          panCardFrontImage: gstData?.pan_front_image || panImage,
          adharCardFrontImage: gstData?.andhar_front_image || aadhaarImage,
          adharCardBackImage: gstData?.andhar_back_image || aadhaarImage,
          exists: true,
        });
      }

      const kycPayload =
        kycRes?.data?.data || profileData?.kycStatus || { status: "incomplete" };
      applyKycPayload(kycPayload, { resetRejected: true });
    } catch {
      toast.error("Failed to load profile details.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const sectionCompletion = useMemo(
    () => ({
      personal:
        personalForm.storeName.trim().length >= 2 &&
        String(personalForm.phoneNumber || "").replace(/\D/g, "").length === 10,
      bank:
        bankForm.holderName.trim().length >= 2 &&
        bankForm.accountNumber.trim().length >= 6 &&
        bankForm.accountNumber.trim() === bankForm.reAccountNumber.trim() &&
        IFSC_REGEX.test(bankForm.ifsc.trim().toUpperCase()),
      gst:
        gstForm.gstName.trim().length >= 2 &&
        GST_REGEX.test(gstForm.gstNumber.trim().toUpperCase()) &&
        PAN_REGEX.test(gstForm.panCardNumber.trim().toUpperCase()) &&
        AADHAAR_REGEX.test(gstForm.adharCardNumber.replace(/\D/g, "")) &&
        Boolean(gstForm.gstCertificate) &&
        Boolean(gstForm.panCardFrontImage) &&
        Boolean(gstForm.adharCardFrontImage) &&
        Boolean(gstForm.adharCardBackImage),
    }),
    [personalForm, bankForm, gstForm],
  );

  const activeIndex = SECTIONS.findIndex((item) => item.key === activeSection);
  const completedCount = Object.values(sectionCompletion).filter(Boolean).length;
  const allSectionsComplete = completedCount === SECTIONS.length;
  const currentKycStatus = String(kycStatus?.status || "incomplete");
  const isKycPending = currentKycStatus === "pending";
  const isKycVerified = currentKycStatus === "verified";
  const isKycRejected = currentKycStatus === "rejected";

  const shouldShowKycAction = allSectionsComplete || isKycPending || isKycVerified;
  const kycActionLabel = isSubmittingKyc
    ? "Submitting..."
    : isKycVerified
      ? "KYC Approved"
      : isKycPending
        ? "KYC Submitted"
        : isKycRejected
          ? "Save & Resubmit KYC"
          : "Save & Submit KYC";

  const setSectionError = (sectionKey, payload) => {
    setErrors((prev) => ({
      ...prev,
      [sectionKey]: payload,
    }));
  };

  const clearSectionErrors = (sectionKey) => {
    setErrors((prev) => ({
      ...prev,
      [sectionKey]: {},
    }));
  };

  const validatePersonal = () => {
    const sectionErrors = {};
    if (personalForm.storeName.trim().length < 2) {
      sectionErrors.storeName = "Store name is required";
    }
    if (String(personalForm.phoneNumber || "").replace(/\D/g, "").length !== 10) {
      sectionErrors.phoneNumber = "Enter valid 10-digit mobile number";
    }
    setSectionError("personal", sectionErrors);
    return sectionErrors;
  };

  const validateBank = () => {
    const sectionErrors = {};
    if (bankForm.holderName.trim().length < 2) {
      sectionErrors.holderName = "Account holder name is required";
    }
    if (bankForm.accountNumber.trim().length < 6) {
      sectionErrors.accountNumber = "Enter valid account number";
    }
    if (bankForm.accountNumber.trim() !== bankForm.reAccountNumber.trim()) {
      sectionErrors.reAccountNumber = "Account numbers do not match";
    }
    if (!IFSC_REGEX.test(bankForm.ifsc.trim().toUpperCase())) {
      sectionErrors.ifsc = "Enter valid IFSC code";
    }
    setSectionError("bank", sectionErrors);
    return sectionErrors;
  };

  const validateGst = () => {
    const sectionErrors = {};
    if (gstForm.gstName.trim().length < 2) {
      sectionErrors.gstName = "GST name is required";
    }
    if (!GST_REGEX.test(gstForm.gstNumber.trim().toUpperCase())) {
      sectionErrors.gstNumber = "Enter a valid GST number";
    }
    if (!PAN_REGEX.test(gstForm.panCardNumber.trim().toUpperCase())) {
      sectionErrors.panCardNumber = "Enter a valid PAN number";
    }
    if (!AADHAAR_REGEX.test(gstForm.adharCardNumber.replace(/\D/g, ""))) {
      sectionErrors.adharCardNumber = "Aadhaar number must be 12 digits";
    }
    if (!gstForm.gstCertificate) sectionErrors.gstCertificate = "GST document is required";
    if (!gstForm.panCardFrontImage) {
      sectionErrors.panCardFrontImage = "PAN image is required";
    }
    if (!gstForm.adharCardFrontImage) {
      sectionErrors.adharCardFrontImage = "Aadhaar front image is required";
    }
    if (!gstForm.adharCardBackImage) {
      sectionErrors.adharCardBackImage = "Aadhaar back image is required";
    }
    setSectionError("gst", sectionErrors);
    return sectionErrors;
  };

  const refreshKyc = async (fallbackFromResponse = null) => {
    if (fallbackFromResponse?.status) {
      applyKycPayload(fallbackFromResponse, { resetRejected: true });
    }
    try {
      const res = await fetchSupplierKycStatus();
      const payload = res?.data?.data || {};
      applyKycPayload(payload, { resetRejected: true });
    } catch {
      // silent
    }
  };

  const savePersonal = async () => {
    const validation = validatePersonal();
    if (Object.keys(validation).length > 0) {
      toast.error(Object.values(validation)[0]);
      return false;
    }

    const payload = {
      phoneNumber: String(personalForm.phoneNumber || "").replace(/\D/g, "").slice(0, 10),
      storeName: personalForm.storeName.trim(),
    };

    const res = await updatePersonalDetails(payload);
    assertApiSuccess(res, "Unable to save personal details.");
    await refreshKyc();
    return true;
  };

  const saveBank = async () => {
    const validation = validateBank();
    if (Object.keys(validation).length > 0) {
      toast.error(Object.values(validation)[0]);
      return false;
    }

    const payload = {
      holderName: bankForm.holderName.trim(),
      accountNumber: bankForm.accountNumber.trim(),
      reAccountNumber: bankForm.reAccountNumber.trim(),
      ifsc: bankForm.ifsc.trim().toUpperCase(),
    };

    if (bankForm.exists) {
      const res = await updateBankDetails(payload);
      assertApiSuccess(res, "Unable to update bank details.");
    } else {
      const res = await AddBankDetails(payload);
      assertApiSuccess(res, "Unable to save bank details.");
      setBankForm((prev) => ({ ...prev, exists: true }));
    }

    await refreshKyc();
    return true;
  };

  const saveGst = async () => {
    const validation = validateGst();
    if (Object.keys(validation).length > 0) {
      toast.error(Object.values(validation)[0]);
      return false;
    }

    const payload = new FormData();
    payload.append("gstName", gstForm.gstName.trim());
    payload.append("gstNumber", gstForm.gstNumber.trim().toUpperCase());
    payload.append("panCardNumber", gstForm.panCardNumber.trim().toUpperCase());
    payload.append("adharCardNumber", gstForm.adharCardNumber.replace(/\D/g, ""));

    if (gstForm.gstCertificate instanceof File) {
      payload.append("gstCertificate", gstForm.gstCertificate);
    }
    if (gstForm.panCardFrontImage instanceof File) {
      payload.append("panCardFrontImage", gstForm.panCardFrontImage);
    }
    if (gstForm.adharCardFrontImage instanceof File) {
      payload.append("adharCardFrontImage", gstForm.adharCardFrontImage);
    }
    if (gstForm.adharCardBackImage instanceof File) {
      payload.append("adharCardBackImage", gstForm.adharCardBackImage);
    }

    const res = await AddGstDetails(payload);
    assertApiSuccess(res, "Unable to save GST details.");
    setGstForm((prev) => ({ ...prev, exists: true }));
    await refreshKyc();
    return true;
  };

  const saveCurrentSection = async () => {
    setIsSaving(true);
    try {
      if (activeSection === "personal") return await savePersonal();
      if (activeSection === "bank") return await saveBank();
      return await saveGst();
    } catch (error) {
      toast.error(
        error?.response?.data?.error ||
          error?.message ||
          "Unable to save this section.",
      );
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const saveAllSections = async () => {
    const sections = ["personal", "bank", "gst"];
    const sectionHandlers = {
      personal: savePersonal,
      bank: saveBank,
      gst: saveGst,
    };

    for (const section of sections) {
      setActiveSection(section);
      try {
        const ok = await sectionHandlers[section]();
        if (!ok) return false;
      } catch (error) {
        toast.error(
          error?.response?.data?.error ||
            error?.response?.data?.message ||
            error?.message ||
            "Unable to save one or more sections.",
        );
        return false;
      }
    }
    return true;
  };

  const goToSection = (sectionKey) => {
    const targetIndex = SECTIONS.findIndex((s) => s.key === sectionKey);
    if (targetIndex > activeIndex && !sectionCompletion[activeSection]) {
      toast.error("Please complete the current section before moving forward.");
      return;
    }
    clearSectionErrors(activeSection);
    setActiveSection(sectionKey);
  };

  const goPrev = () => {
    if (activeIndex <= 0) return;
    setActiveSection(SECTIONS[activeIndex - 1].key);
  };

  const handleSaveAndContinue = async () => {
    const saved = await saveCurrentSection();
    if (!saved) return;

    if (activeIndex < SECTIONS.length - 1) {
      setActiveSection(SECTIONS[activeIndex + 1].key);
      toast.success("Section saved.");
    } else {
      toast.success("Section saved.");
    }
  };

  const handleSaveAndSubmitKyc = async () => {
    if (!allSectionsComplete) {
      toast.error("Please complete all sections before submitting KYC.");
      return;
    }

    setIsSubmittingKyc(true);
    try {
      const allSaved = await saveAllSections();
      if (!allSaved) return;

      const res = await submitSupplierKyc();
      const payload = res?.data?.data || {};
      await refreshKyc(payload);
      toast.success(res?.data?.message || "KYC submitted successfully.");
    } catch (error) {
      const msg =
        error?.response?.data?.error ||
        error?.response?.data?.message ||
        "Unable to submit KYC.";
      toast.error(msg);
    } finally {
      setIsSubmittingKyc(false);
    }
  };

  if (loading) {
    return (
      <Paper
        elevation={0}
        sx={{
          width: "100%",
          borderRadius: "18px",
          border: "1.5px solid #e0f4f7",
          boxShadow: "0 2px 20px rgba(0,151,178,0.08)",
          py: 8,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Stack direction="row" alignItems="center" spacing={1.5}>
          <CircularProgress size={22} sx={{ color: "#0097b2" }} />
          <Box sx={{ color: "#0f172a", fontWeight: 600 }}>Loading profile settings...</Box>
        </Stack>
      </Paper>
    );
  }

  return (
      <Paper
        elevation={0}
        sx={{
          width: "100%",
          borderRadius: "18px",
          border: "1.5px solid #e0f4f7",
          overflow: "hidden",
          boxShadow: "0 2px 20px rgba(0,151,178,0.08)",
        }}
      >
        <Box sx={{ p: 2.5, borderBottom: "1px solid #e0f4f7", background: "#f8fdfe" }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Box>
              <Box sx={{ fontWeight: 700, color: "#111827" }}>Profile Settings</Box>
              <Box sx={{ fontSize: "0.82rem", color: "#64748b" }}>
                Complete all sections to submit KYC
              </Box>
            </Box>
            <Box
              sx={{
                px: 1.5,
                py: 0.4,
                fontSize: "0.78rem",
                borderRadius: "999px",
                color: "#0c4a6e",
                background: "rgba(0,151,178,0.12)",
                fontWeight: 700,
              }}
            >
              {completedCount}/{SECTIONS.length} sections completed
            </Box>
          </Stack>
        </Box>

        <Box sx={{ p: 2.5 }}>
          <Grid container spacing={2.5}>
            <Grid size={{ xs: 12, md: 4 }}>
              <Stack spacing={1.2}>
                {SECTIONS.map((section, index) => {
                  const isActive = section.key === activeSection;
                  const isComplete = sectionCompletion[section.key];

                  return (
                    <Box
                      key={section.key}
                      onClick={() => goToSection(section.key)}
                      sx={{
                        border: "1px solid",
                        borderColor: isActive ? "#93c5fd" : "#e2e8f0",
                        borderRadius: "12px",
                        p: 1.5,
                        cursor: "pointer",
                        background: isActive ? "#eff6ff" : "#fff",
                      }}
                    >
                      <Stack direction="row" justifyContent="space-between">
                        <Box sx={{ fontSize: "0.72rem", color: "#64748b", fontWeight: 700 }}>
                          SECTION {index + 1}
                        </Box>
                        <Box sx={{ fontSize: "0.82rem", color: isComplete ? "#16a34a" : "#64748b" }}>
                          {isComplete ? "Done" : "Pending"}
                        </Box>
                      </Stack>
                      <Box sx={{ mt: 0.3, fontWeight: 700, color: "#0f172a", fontSize: "0.92rem" }}>
                        {section.label}
                      </Box>
                      <Box sx={{ mt: 0.2, color: "#64748b", fontSize: "0.76rem" }}>
                        {section.description}
                      </Box>
                    </Box>
                  );
                })}
              </Stack>
            </Grid>

            <Grid size={{ xs: 12, md: 8 }}>
              <Paper
                elevation={0}
                sx={{
                  border: "1px solid #e2e8f0",
                  borderRadius: "14px",
                  p: 2,
                }}
              >
                {activeSection === "personal" ? (
                  <Grid container spacing={2}>
                    <Grid size={{ xs: 12, sm: 6, md: 4 }}>
                      <Box sx={{ fontSize: "0.74rem", color: "#0097b2", fontWeight: 700, mb: 0.6 }}>
                        Supplier ID
                      </Box>
                      <TextField
                        fullWidth
                        size="small"
                        value={personalForm.supplierId}
                        disabled
                        sx={inputSx}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6, md: 4 }}>
                      <Box sx={{ fontSize: "0.74rem", color: "#0097b2", fontWeight: 700, mb: 0.6 }}>
                        Role
                      </Box>
                      <TextField
                        fullWidth
                        size="small"
                        value={personalForm.role}
                        disabled
                        sx={inputSx}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6, md: 4 }}>
                      <Box sx={{ fontSize: "0.74rem", color: "#0097b2", fontWeight: 700, mb: 0.6 }}>
                        Mobile Number
                      </Box>
                      <TextField
                        fullWidth
                        size="small"
                        value={personalForm.phoneNumber}
                        onChange={(e) =>
                          setPersonalForm((prev) => ({
                            ...prev,
                            phoneNumber: e.target.value.replace(/\D/g, "").slice(0, 10),
                          }))
                        }
                        error={Boolean(errors.personal.phoneNumber)}
                        helperText={errors.personal.phoneNumber || ""}
                        sx={inputSx}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6, md: 6 }}>
                      <Box sx={{ fontSize: "0.74rem", color: "#0097b2", fontWeight: 700, mb: 0.6 }}>
                        Store Name
                      </Box>
                      <TextField
                        fullWidth
                        size="small"
                        value={personalForm.storeName}
                        onChange={(e) =>
                          setPersonalForm((prev) => ({ ...prev, storeName: e.target.value }))
                        }
                        error={Boolean(errors.personal.storeName)}
                        helperText={errors.personal.storeName || ""}
                        sx={inputSx}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6, md: 6 }}>
                      <Box sx={{ fontSize: "0.74rem", color: "#0097b2", fontWeight: 700, mb: 0.6 }}>
                        Store Email
                      </Box>
                      <TextField
                        fullWidth
                        size="small"
                        value={personalForm.storeEmail}
                        disabled
                        error={Boolean(errors.personal.storeEmail)}
                        helperText={errors.personal.storeEmail || ""}
                        placeholder="name@domain.com"
                        sx={inputSx}
                      />
                    </Grid>
                  </Grid>
                ) : null}

                {activeSection === "bank" ? (
                  <Grid container spacing={2}>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <Box sx={{ fontSize: "0.74rem", color: "#0097b2", fontWeight: 700, mb: 0.6 }}>
                        Account Holder Name
                      </Box>
                      <TextField
                        fullWidth
                        size="small"
                        value={bankForm.holderName}
                        onChange={(e) =>
                          setBankForm((prev) => ({ ...prev, holderName: e.target.value }))
                        }
                        error={Boolean(errors.bank.holderName)}
                        helperText={errors.bank.holderName || ""}
                        sx={inputSx}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <Box sx={{ fontSize: "0.74rem", color: "#0097b2", fontWeight: 700, mb: 0.6 }}>
                        Account Number
                      </Box>
                      <TextField
                        fullWidth
                        size="small"
                        value={bankForm.accountNumber}
                        onChange={(e) =>
                          setBankForm((prev) => ({ ...prev, accountNumber: e.target.value }))
                        }
                        error={Boolean(errors.bank.accountNumber)}
                        helperText={errors.bank.accountNumber || ""}
                        sx={inputSx}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <Box sx={{ fontSize: "0.74rem", color: "#0097b2", fontWeight: 700, mb: 0.6 }}>
                        Re-enter Account Number
                      </Box>
                      <TextField
                        fullWidth
                        size="small"
                        value={bankForm.reAccountNumber}
                        onChange={(e) =>
                          setBankForm((prev) => ({ ...prev, reAccountNumber: e.target.value }))
                        }
                        error={Boolean(errors.bank.reAccountNumber)}
                        helperText={errors.bank.reAccountNumber || ""}
                        sx={inputSx}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <Box sx={{ fontSize: "0.74rem", color: "#0097b2", fontWeight: 700, mb: 0.6 }}>
                        IFSC Code
                      </Box>
                      <TextField
                        fullWidth
                        size="small"
                        value={bankForm.ifsc}
                        onChange={(e) =>
                          setBankForm((prev) => ({
                            ...prev,
                            ifsc: e.target.value.toUpperCase(),
                          }))
                        }
                        error={Boolean(errors.bank.ifsc)}
                        helperText={errors.bank.ifsc || ""}
                        sx={inputSx}
                      />
                    </Grid>
                  </Grid>
                ) : null}

                {activeSection === "gst" ? (
                  <Grid container spacing={2}>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <Box sx={{ fontSize: "0.74rem", color: "#0097b2", fontWeight: 700, mb: 0.6 }}>
                        GST Name
                      </Box>
                      <TextField
                        fullWidth
                        size="small"
                        value={gstForm.gstName}
                        onChange={(e) =>
                          setGstForm((prev) => ({ ...prev, gstName: e.target.value }))
                        }
                        error={Boolean(errors.gst.gstName)}
                        helperText={errors.gst.gstName || ""}
                        sx={inputSx}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <Box sx={{ fontSize: "0.74rem", color: "#0097b2", fontWeight: 700, mb: 0.6 }}>
                        GST Number
                      </Box>
                      <TextField
                        fullWidth
                        size="small"
                        value={gstForm.gstNumber}
                        onChange={(e) =>
                          setGstForm((prev) => ({
                            ...prev,
                            gstNumber: e.target.value.toUpperCase(),
                          }))
                        }
                        error={Boolean(errors.gst.gstNumber)}
                        helperText={errors.gst.gstNumber || ""}
                        sx={inputSx}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <Box sx={{ fontSize: "0.74rem", color: "#0097b2", fontWeight: 700, mb: 0.6 }}>
                        PAN Card Number
                      </Box>
                      <TextField
                        fullWidth
                        size="small"
                        value={gstForm.panCardNumber}
                        onChange={(e) =>
                          setGstForm((prev) => ({
                            ...prev,
                            panCardNumber: e.target.value.toUpperCase(),
                          }))
                        }
                        error={Boolean(errors.gst.panCardNumber)}
                        helperText={errors.gst.panCardNumber || ""}
                        sx={inputSx}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <Box sx={{ fontSize: "0.74rem", color: "#0097b2", fontWeight: 700, mb: 0.6 }}>
                        Aadhaar Number
                      </Box>
                      <TextField
                        fullWidth
                        size="small"
                        value={gstForm.adharCardNumber}
                        onChange={(e) =>
                          setGstForm((prev) => ({
                            ...prev,
                            adharCardNumber: e.target.value.replace(/\D/g, "").slice(0, 12),
                          }))
                        }
                        error={Boolean(errors.gst.adharCardNumber)}
                        helperText={errors.gst.adharCardNumber || ""}
                        sx={inputSx}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <FileUpload
                        label="GST Certificate"
                        value={gstForm.gstCertificate}
                        onChange={(value) =>
                          setGstForm((prev) => ({ ...prev, gstCertificate: value }))
                        }
                        error={errors.gst.gstCertificate}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 3 }}>
                      <FileUpload
                        label="PAN Image"
                        value={gstForm.panCardFrontImage}
                        onChange={(value) =>
                          setGstForm((prev) => ({ ...prev, panCardFrontImage: value }))
                        }
                        error={errors.gst.panCardFrontImage}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 3 }}>
                      <FileUpload
                        label="Aadhaar Front"
                        value={gstForm.adharCardFrontImage}
                        onChange={(value) =>
                          setGstForm((prev) => ({ ...prev, adharCardFrontImage: value }))
                        }
                        error={errors.gst.adharCardFrontImage}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 3 }}>
                      <FileUpload
                        label="Aadhaar Back"
                        value={gstForm.adharCardBackImage}
                        onChange={(value) =>
                          setGstForm((prev) => ({ ...prev, adharCardBackImage: value }))
                        }
                        error={errors.gst.adharCardBackImage}
                      />
                    </Grid>
                  </Grid>
                ) : null}
              </Paper>

              <Paper
                elevation={0}
                sx={{
                  mt: 2,
                  p: 1.5,
                  border: "1px solid #e2e8f0",
                  borderRadius: "12px",
                }}
              >
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <GradientButton secondary onClick={goPrev} disabled={activeIndex === 0 || isSaving}>
                    Previous Section
                  </GradientButton>

                  {shouldShowKycAction ? (
                    <GradientButton
                      onClick={handleSaveAndSubmitKyc}
                      disabled={isSaving || isSubmittingKyc || isKycPending || isKycVerified}
                    >
                      {kycActionLabel}
                    </GradientButton>
                  ) : (
                    <GradientButton onClick={handleSaveAndContinue} disabled={isSaving}>
                      {isSaving ? "Saving..." : "Save & Continue"}
                    </GradientButton>
                  )}
                </Stack>
              </Paper>
            </Grid>
          </Grid>
        </Box>
      </Paper>
  );
}
