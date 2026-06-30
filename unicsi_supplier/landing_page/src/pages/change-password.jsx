import { useMemo, useState } from "react";
import {
  Box,
  CircularProgress,
  IconButton,
  InputAdornment,
  Paper,
  Stack,
  TextField,
} from "@mui/material";
import VisibilityIcon from "@mui/icons-material/Visibility";
import VisibilityOffIcon from "@mui/icons-material/VisibilityOff";
import { toast } from "react-toastify";
import { changeSupplierPassword } from "../services/prodile/profile.service";

const GRADIENT = "linear-gradient(135deg, #0097b2 0%, #7ed957 100%)";
const GRADIENT_HOVER = "linear-gradient(135deg, #007a91 0%, #65c040 100%)";
const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z0-9]).{6,64}$/;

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

function GradientButton({ children, onClick, disabled = false, secondary = false }) {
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

function PasswordField({
  label,
  value,
  onChange,
  visible,
  onToggle,
  error,
  helperText,
}) {
  return (
    <Box>
      <Box sx={{ fontSize: "0.75rem", color: "#0097b2", fontWeight: 700, mb: 0.8 }}>
        {label}
      </Box>
      <TextField
        fullWidth
        size="small"
        type={visible ? "text" : "password"}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        error={error}
        helperText={helperText}
        sx={inputSx}
        InputProps={{
          endAdornment: (
            <InputAdornment position="end">
              <IconButton size="small" onClick={onToggle} edge="end" aria-label={`${label} visibility`}>
                {visible ? <VisibilityOffIcon fontSize="small" /> : <VisibilityIcon fontSize="small" />}
              </IconButton>
            </InputAdornment>
          ),
        }}
      />
    </Box>
  );
}

export default function ChangePasswordPage() {
  const [form, setForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [visible, setVisible] = useState({
    currentPassword: false,
    newPassword: false,
    confirmPassword: false,
  });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const hasChanges = useMemo(
    () =>
      Boolean(
        form.currentPassword.trim() ||
          form.newPassword.trim() ||
          form.confirmPassword.trim(),
      ),
    [form],
  );

  const resetForm = () => {
    setForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    setErrors({});
    setVisible({
      currentPassword: false,
      newPassword: false,
      confirmPassword: false,
    });
  };

  const validate = () => {
    const nextErrors = {};

    if (!form.currentPassword) {
      nextErrors.currentPassword = "Current password is required";
    }

    if (!form.newPassword) {
      nextErrors.newPassword = "New password is required";
    } else if (!PASSWORD_REGEX.test(form.newPassword)) {
      nextErrors.newPassword =
        "Password must be 6+ characters with letter, number and special character";
    }

    if (!form.confirmPassword) {
      nextErrors.confirmPassword = "Confirm password is required";
    } else if (form.newPassword !== form.confirmPassword) {
      nextErrors.confirmPassword = "Confirm password does not match new password";
    }

    if (form.currentPassword && form.currentPassword === form.newPassword) {
      nextErrors.newPassword = "New password must be different from current password";
    }

    return nextErrors;
  };

  const getApiError = (error) => {
    const responseData = error?.response?.data || {};
    if (Array.isArray(responseData?.errors) && responseData.errors.length > 0) {
      return responseData.errors[0]?.message || "Invalid input";
    }
    return (
      responseData?.error ||
      responseData?.message ||
      error?.message ||
      "Unable to change password"
    );
  };

  const handleSubmit = async () => {
    const nextErrors = validate();
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      toast.error(Object.values(nextErrors)[0]);
      return;
    }

    setSubmitting(true);
    try {
      const response = await changeSupplierPassword(form);
      if (response?.data?.success === false) {
        throw new Error(response.data?.error || "Unable to change password");
      }

      toast.success(response?.data?.message || "Password changed successfully");
      resetForm();
    } catch (error) {
      toast.error(getApiError(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box className="box-border w-full min-w-0 max-w-full px-3 py-4 sm:px-4 sm:py-5 md:p-6 lg:p-8">
      <header className="mb-4 min-w-0 sm:mb-6 md:mb-8">
        <h1 className="break-words text-xl font-semibold tracking-tight text-gray-900 sm:text-2xl lg:text-3xl">
          Change Password
        </h1>
        <p className="mt-2 text-sm text-gray-600 sm:text-base">
          Use a strong password with letters, numbers, and special characters.
        </p>
      </header>

      <Paper
        elevation={0}
        sx={{
          width: "100%",
          maxWidth: "900px",
          borderRadius: "18px",
          border: "1.5px solid #e0f4f7",
          boxShadow: "0 2px 20px rgba(0,151,178,0.08)",
          p: { xs: 2, sm: 3 },
        }}
      >
        <Stack spacing={2}>
          <PasswordField
            label="Current Password"
            value={form.currentPassword}
            onChange={(value) =>
              setForm((prev) => ({ ...prev, currentPassword: value }))
            }
            visible={visible.currentPassword}
            onToggle={() =>
              setVisible((prev) => ({
                ...prev,
                currentPassword: !prev.currentPassword,
              }))
            }
            error={Boolean(errors.currentPassword)}
            helperText={errors.currentPassword || ""}
          />

          <PasswordField
            label="New Password"
            value={form.newPassword}
            onChange={(value) => setForm((prev) => ({ ...prev, newPassword: value }))}
            visible={visible.newPassword}
            onToggle={() =>
              setVisible((prev) => ({
                ...prev,
                newPassword: !prev.newPassword,
              }))
            }
            error={Boolean(errors.newPassword)}
            helperText={errors.newPassword || ""}
          />

          <PasswordField
            label="Confirm New Password"
            value={form.confirmPassword}
            onChange={(value) =>
              setForm((prev) => ({ ...prev, confirmPassword: value }))
            }
            visible={visible.confirmPassword}
            onToggle={() =>
              setVisible((prev) => ({
                ...prev,
                confirmPassword: !prev.confirmPassword,
              }))
            }
            error={Boolean(errors.confirmPassword)}
            helperText={errors.confirmPassword || ""}
          />
        </Stack>

        <Stack
          direction={{ xs: "column-reverse", sm: "row" }}
          spacing={1.5}
          sx={{ mt: 3, justifyContent: "flex-end" }}
        >
          <GradientButton secondary onClick={resetForm} disabled={!hasChanges || submitting}>
            Reset
          </GradientButton>
          <GradientButton onClick={handleSubmit} disabled={submitting}>
            {submitting ? (
              <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <CircularProgress size={16} sx={{ color: "#fff" }} />
                Updating...
              </span>
            ) : (
              "Update Password"
            )}
          </GradientButton>
        </Stack>
      </Paper>
    </Box>
  );
}
