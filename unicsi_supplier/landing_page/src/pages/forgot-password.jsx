import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../api";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const STEPS = {
  EMAIL: "email",
  OTP: "otp",
  RESET: "reset",
  DONE: "done",
};

const ThemeLoader = () => (
  <div
    className="w-12 h-12 rounded-full border-4 border-solid animate-spin"
    style={{
      borderColor: "transparent",
      borderImage: "linear-gradient(135deg, #0097b2 0%, #7ed957 100%) 1",
    }}
  />
);

const readApiError = (error, fallback) => {
  const raw =
    error?.response?.data?.message ||
    error?.response?.data?.error ||
    error?.message ||
    fallback;
  if (/email not valid/i.test(String(raw)) || /invalid email format/i.test(String(raw))) {
    return "Email is not valid";
  }
  return String(raw);
};

const ForgotPassword = () => {
  const navigate = useNavigate();
  const [step, setStep] = useState(STEPS.EMAIL);
  const [email, setEmail] = useState("");
  const [emailTouched, setEmailTouched] = useState(false);
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("error");

  useEffect(() => {
    if (cooldownSeconds <= 0) return undefined;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  const normalizedEmail = useMemo(() => email.trim().toLowerCase(), [email]);
  const canSendOtp = useMemo(
    () => EMAIL_REGEX.test(normalizedEmail),
    [normalizedEmail],
  );
  const canVerifyOtp = useMemo(() => /^[0-9]{6}$/.test(otp.trim()), [otp]);

  const setErrorMessage = (value) => {
    setMessageType("error");
    setMessage(value);
  };

  const setSuccessMessage = (value) => {
    setMessageType("success");
    setMessage(value);
  };

  const handleSendOtp = async (event) => {
    event.preventDefault();
    setMessage("");

    if (!canSendOtp) {
      setErrorMessage("Email is not valid");
      return;
    }

    setLoading(true);
    try {
      const response = await api.post("/auth/forgot-password/send-otp", {
        email: normalizedEmail,
        loginAs: "SUPPLIER",
      });
      setOtp("");
      setResetToken("");
      const retryAfter =
        Number(response?.data?.data?.retryAfterSeconds || response?.data?.data?.retry_after_seconds) ||
        60;
      setCooldownSeconds(Math.max(0, retryAfter));
      setStep(STEPS.OTP);
      setSuccessMessage(response?.data?.message || "OTP sent successfully");
    } catch (error) {
      setErrorMessage(readApiError(error, "Failed to send OTP"));
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (loading || cooldownSeconds > 0) return;
    setMessage("");

    if (!canSendOtp) {
      setErrorMessage("Email is not valid");
      return;
    }

    setLoading(true);
    try {
      const response = await api.post("/auth/forgot-password/send-otp", {
        email: normalizedEmail,
        loginAs: "SUPPLIER",
      });
      setOtp("");
      setResetToken("");
      const retryAfter =
        Number(response?.data?.data?.retryAfterSeconds || response?.data?.data?.retry_after_seconds) ||
        60;
      setCooldownSeconds(Math.max(0, retryAfter));
      setSuccessMessage(response?.data?.message || "OTP resent successfully");
    } catch (error) {
      setErrorMessage(readApiError(error, "Failed to resend OTP"));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (event) => {
    event.preventDefault();
    setMessage("");

    if (!canVerifyOtp) {
      setErrorMessage("OTP must be 6 digits");
      return;
    }

    setLoading(true);
    try {
      const response = await api.post("/auth/forgot-password/verify-otp", {
        email: normalizedEmail,
        otp: otp.trim(),
        loginAs: "SUPPLIER",
      });
      setResetToken(String(response?.data?.data?.resetToken || ""));
      setStep(STEPS.RESET);
      setSuccessMessage(response?.data?.message || "OTP verified successfully");
    } catch (error) {
      setErrorMessage(readApiError(error, "Failed to verify OTP"));
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (event) => {
    event.preventDefault();
    setMessage("");

    if (newPassword.length < 8) {
      setErrorMessage("Password must be at least 8 characters");
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage("Passwords do not match");
      return;
    }

    setLoading(true);
    try {
      const response = await api.post("/auth/forgot-password/reset", {
        email: normalizedEmail,
        otp: otp.trim(),
        resetToken,
        newPassword,
        loginAs: "SUPPLIER",
      });
      setStep(STEPS.DONE);
      setSuccessMessage(
        response?.data?.message || "Password reset successful. Please login again.",
      );
      window.setTimeout(() => {
        navigate("/login", { replace: true });
      }, 1600);
    } catch (error) {
      setErrorMessage(readApiError(error, "Failed to reset password"));
    } finally {
      setLoading(false);
    }
  };

  const canResetPassword =
    newPassword.trim().length >= 8 &&
    confirmPassword.trim().length >= 8 &&
    newPassword === confirmPassword;

  return (
    <div className="flex justify-center items-center min-h-screen bg-gray-100 relative p-4">
      {loading && (
        <div className="absolute inset-0 bg-white bg-opacity-75 flex items-center justify-center z-10">
          <ThemeLoader />
        </div>
      )}

      <div className="bg-white shadow-lg p-8 rounded-xl w-full max-w-md">
        <h2 className="text-2xl font-bold text-center mb-2">Forgot Password</h2>
        <p className="text-center text-gray-500 mb-5">Reset your supplier account password</p>

        <div className="grid grid-cols-3 gap-2 mb-6">
          <div
            className={`text-xs text-center font-semibold rounded-md py-2 px-1 ${
              step === STEPS.EMAIL || step === STEPS.OTP || step === STEPS.RESET || step === STEPS.DONE
                ? "text-white"
                : "text-gray-500 bg-gray-100"
            }`}
            style={
              step === STEPS.EMAIL || step === STEPS.OTP || step === STEPS.RESET || step === STEPS.DONE
                ? { background: "linear-gradient(135deg, #0097b2 0%, #7ed957 100%)" }
                : undefined
            }
          >
            Email
          </div>
          <div
            className={`text-xs text-center font-semibold rounded-md py-2 px-1 ${
              step === STEPS.OTP || step === STEPS.RESET || step === STEPS.DONE
                ? "text-white"
                : "text-gray-500 bg-gray-100"
            }`}
            style={
              step === STEPS.OTP || step === STEPS.RESET || step === STEPS.DONE
                ? { background: "linear-gradient(135deg, #0097b2 0%, #7ed957 100%)" }
                : undefined
            }
          >
            OTP Verify
          </div>
          <div
            className={`text-xs text-center font-semibold rounded-md py-2 px-1 ${
              step === STEPS.RESET || step === STEPS.DONE
                ? "text-white"
                : "text-gray-500 bg-gray-100"
            }`}
            style={
              step === STEPS.RESET || step === STEPS.DONE
                ? { background: "linear-gradient(135deg, #0097b2 0%, #7ed957 100%)" }
                : undefined
            }
          >
            New Password
          </div>
        </div>

        {step === STEPS.EMAIL && (
          <form onSubmit={handleSendOtp}>
            <div className="flex flex-col mb-4">
              <label className="text-sm font-medium mb-1">Email</label>
              <input
                name="email"
                type="email"
                value={email}
                onChange={(event) => {
                  setEmailTouched(true);
                  setEmail(event.target.value);
                }}
                placeholder="Enter supplier email"
                className="border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-[#0097b2]"
              />
              {emailTouched && email.trim() && !canSendOtp ? (
                <p className="text-xs text-red-600 mt-1">Email is not valid</p>
              ) : null}
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full text-white font-medium py-2 rounded-lg transition-opacity disabled:opacity-70"
              style={{ background: "linear-gradient(135deg, #0097b2 0%, #7ed957 100%)" }}
            >
              {loading ? "Sending OTP..." : "Send OTP"}
            </button>
          </form>
        )}

        {step === STEPS.OTP && (
          <form onSubmit={handleVerifyOtp}>
            <div className="flex flex-col mb-3">
              <label className="text-sm font-medium mb-1">Email</label>
              <input
                type="email"
                value={normalizedEmail}
                disabled
                className="border rounded-lg px-3 py-2 bg-gray-100 text-gray-500 cursor-not-allowed"
              />
            </div>
            <div className="flex flex-col mb-4">
              <label className="text-sm font-medium mb-1">OTP</label>
              <input
                type="text"
                value={otp}
                onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="Enter 6-digit OTP"
                className="border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-[#0097b2]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full text-white font-medium py-2 rounded-lg transition-opacity disabled:opacity-70"
              style={{ background: "linear-gradient(135deg, #0097b2 0%, #7ed957 100%)" }}
            >
              {loading ? "Verifying..." : "Verify OTP"}
            </button>

            <button
              type="button"
              onClick={handleResendOtp}
              disabled={loading || cooldownSeconds > 0}
              className="w-full mt-3 border border-[#0097b2] text-[#0097b2] font-medium py-2 rounded-lg transition-opacity disabled:opacity-60"
            >
              {cooldownSeconds > 0 ? `Resend OTP in ${cooldownSeconds}s` : "Resend OTP"}
            </button>
          </form>
        )}

        {step === STEPS.RESET && (
          <form onSubmit={handleResetPassword}>
            <div className="flex flex-col mb-4 relative">
              <label className="text-sm font-medium mb-1">New Password</label>
              <input
                type={showNewPassword ? "text" : "password"}
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                placeholder="At least 8 characters"
                className="border rounded-lg px-3 py-2 pr-12 outline-none focus:ring-2 focus:ring-[#0097b2]"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((prev) => !prev)}
                className="absolute right-3 bottom-2 text-xs text-gray-500 font-semibold"
              >
                {showNewPassword ? "Hide" : "Show"}
              </button>
            </div>
            <div className="flex flex-col mb-4 relative">
              <label className="text-sm font-medium mb-1">Confirm Password</label>
              <input
                type={showConfirmPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="Re-enter new password"
                className="border rounded-lg px-3 py-2 pr-12 outline-none focus:ring-2 focus:ring-[#0097b2]"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                className="absolute right-3 bottom-2 text-xs text-gray-500 font-semibold"
              >
                {showConfirmPassword ? "Hide" : "Show"}
              </button>
            </div>
            <button
              type="submit"
              disabled={loading || !canResetPassword}
              className="w-full text-white font-medium py-2 rounded-lg transition-opacity disabled:opacity-60"
              style={{ background: "linear-gradient(135deg, #0097b2 0%, #7ed957 100%)" }}
            >
              {loading ? "Resetting..." : "Reset Password"}
            </button>
          </form>
        )}

        {step === STEPS.DONE && (
          <div className="text-center">
            <p className="text-green-600 font-medium mb-4">
              Password reset successful. Redirecting to login...
            </p>
            <button
              type="button"
              onClick={() => navigate("/login", { replace: true })}
              className="w-full text-white font-medium py-2 rounded-lg transition-opacity"
              style={{ background: "linear-gradient(135deg, #0097b2 0%, #7ed957 100%)" }}
            >
              Go to Login
            </button>
          </div>
        )}

        {message ? (
          <p
            className={`text-center text-sm mt-4 ${
              messageType === "success" ? "text-green-600" : "text-red-600"
            }`}
          >
            {message}
          </p>
        ) : null}

        <p className="text-center mt-4 text-sm">
          <Link
            to="/login"
            className="text-[#0097b2] font-semibold hover:text-[#7ed957] transition-colors"
          >
            Back to Sign in
          </Link>
        </p>
      </div>
    </div>
  );
};

export default ForgotPassword;
