"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ToastContainer, toast } from "react-toastify";

type Step = "email" | "otp" | "reset" | "done";

interface ApiResponse {
  success?: boolean;
  message?: string;
  data?: {
    retryAfterSeconds?: number;
    expiresInSeconds?: number;
  };
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  const canSendOtp = useMemo(() => EMAIL_REGEX.test(email.trim()), [email]);
  const canVerifyOtp = useMemo(() => /^[0-9]{6}$/.test(otp.trim()), [otp]);
  const canResetPassword = useMemo(
    () => newPassword.trim().length >= 8 && newPassword === confirmPassword,
    [newPassword, confirmPassword],
  );

  const callApi = async (path: string, payload: Record<string, unknown>) => {
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}${path}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data: ApiResponse = await res.json();
    if (!res.ok || data?.success === false) {
      throw new Error(data?.message || "Request failed");
    }
    return data;
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSendOtp) {
      toast.error("Please enter a valid email");
      return;
    }

    setLoading(true);
    try {
      const data = await callApi("auth/forgot-password/send-otp", {
        email: email.trim(),
        loginAs: "RESELLER",
      });
      setStep("otp");
      setCooldownSeconds(Number(data?.data?.retryAfterSeconds || 60));
      toast.success(data?.message || "If account exists, OTP has been sent.");
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Failed to send OTP";
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (cooldownSeconds > 0 || !canSendOtp) return;
    setLoading(true);
    try {
      const data = await callApi("auth/forgot-password/send-otp", {
        email: email.trim(),
        loginAs: "RESELLER",
      });
      setCooldownSeconds(Number(data?.data?.retryAfterSeconds || 60));
      toast.success(data?.message || "OTP resend requested.");
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Failed to resend OTP";
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canVerifyOtp) {
      toast.error("Enter a valid 6-digit OTP");
      return;
    }

    setLoading(true);
    try {
      await callApi("auth/forgot-password/verify-otp", {
        email: email.trim(),
        otp: otp.trim(),
        loginAs: "RESELLER",
      });
      setStep("reset");
      toast.success("OTP verified. Please set a new password.");
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "OTP verification failed";
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();

    if (newPassword.trim().length < 8) {
      toast.error("Password must be at least 8 characters");
      return;
    }

    if (newPassword !== confirmPassword) {
      toast.error("Passwords do not match");
      return;
    }

    setLoading(true);
    try {
      await callApi("auth/forgot-password/reset", {
        email: email.trim(),
        otp: otp.trim(),
        newPassword,
        loginAs: "RESELLER",
      });
      setStep("done");
      toast.success("Password reset successful");
      window.setTimeout(() => router.push("/auth/login"), 1600);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Reset password failed";
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <style>{`
        * { margin: 0; padding: 0; box-sizing: border-box; }

        .forgot-bg {
          width: 100vw;
          min-height: 100vh;
          background:
            radial-gradient(circle at 15% 20%, rgba(126,217,87,0.35), transparent 40%),
            radial-gradient(circle at 80% 0%, rgba(0,151,178,0.25), transparent 45%),
            linear-gradient(135deg, #f4fff0 0%, #e8faff 100%);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 24px;
          font-family: "Segoe UI", sans-serif;
        }

        .forgot-card {
          background: #ffffff;
          border-radius: 20px;
          padding: 36px;
          width: 100%;
          max-width: 520px;
          box-shadow: 0 20px 50px rgba(15, 23, 42, 0.14);
          border: 1px solid rgba(14, 165, 233, 0.12);
        }

        .head-title {
          font-size: 28px;
          font-weight: 700;
          color: #0f172a;
          margin-bottom: 8px;
          text-align: center;
        }

        .head-sub {
          font-size: 14px;
          color: #475569;
          text-align: center;
          margin-bottom: 24px;
          line-height: 1.5;
        }

        .stepper {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 8px;
          margin-bottom: 22px;
        }

        .step-pill {
          border: 1px solid #e2e8f0;
          border-radius: 10px;
          font-size: 12px;
          font-weight: 600;
          padding: 9px 8px;
          text-align: center;
          color: #64748b;
          background: #f8fafc;
          transition: all 0.2s;
        }

        .step-pill.active {
          background: linear-gradient(135deg, #7ed957 0%, #0097b2 100%);
          color: #fff;
          border-color: transparent;
          box-shadow: 0 8px 22px rgba(0, 151, 178, 0.25);
        }

        .field-group { margin-bottom: 18px; }

        .field-label {
          display: block;
          font-size: 13px;
          font-weight: 600;
          color: #334155;
          margin-bottom: 8px;
        }

        .field-wrap { position: relative; }

        .field-input {
          width: 100%;
          border: 1.5px solid #cbd5e1;
          border-radius: 10px;
          padding: 12px 42px 12px 12px;
          font-size: 15px;
          color: #0f172a;
          background: #fff;
          outline: none;
          transition: border-color 0.2s, box-shadow 0.2s;
        }

        .field-input:focus {
          border-color: #0097b2;
          box-shadow: 0 0 0 3px rgba(0, 151, 178, 0.14);
        }

        .toggle-pw {
          position: absolute;
          right: 10px;
          top: 50%;
          transform: translateY(-50%);
          border: none;
          background: transparent;
          color: #64748b;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
        }

        .submit-btn {
          width: 100%;
          border: none;
          border-radius: 10px;
          padding: 14px;
          font-size: 15px;
          font-weight: 700;
          color: #fff;
          background: linear-gradient(135deg, #7ed957 0%, #0097b2 100%);
          cursor: pointer;
          transition: transform 0.15s, opacity 0.2s;
          margin-top: 4px;
        }

        .submit-btn:hover:not(:disabled) {
          transform: translateY(-1px);
          opacity: 0.95;
        }

        .submit-btn:disabled {
          opacity: 0.7;
          cursor: not-allowed;
        }

        .secondary-btn {
          width: 100%;
          border: 1px solid #cbd5e1;
          border-radius: 10px;
          padding: 11px;
          font-size: 14px;
          font-weight: 600;
          color: #0f172a;
          background: #fff;
          cursor: pointer;
          margin-top: 10px;
          transition: background 0.2s;
        }

        .secondary-btn:hover:not(:disabled) {
          background: #f8fafc;
        }

        .secondary-btn:disabled {
          opacity: 0.65;
          cursor: not-allowed;
        }

        .helper-row {
          margin-top: 14px;
          font-size: 13px;
          color: #475569;
          text-align: center;
          line-height: 1.5;
        }

        .resend-btn {
          border: none;
          background: transparent;
          color: #0097b2;
          font-weight: 700;
          cursor: pointer;
          padding: 0;
          margin-left: 6px;
        }

        .resend-btn:disabled {
          color: #94a3b8;
          cursor: not-allowed;
        }

        .success-box {
          border: 1px solid #bbf7d0;
          background: #f0fdf4;
          color: #166534;
          border-radius: 12px;
          padding: 14px;
          text-align: center;
          font-size: 14px;
          margin-bottom: 14px;
          line-height: 1.5;
        }

        .back-link {
          display: inline-block;
          margin-top: 14px;
          color: #0097b2;
          font-size: 14px;
          font-weight: 600;
          text-decoration: none;
        }

        .back-link:hover { text-decoration: underline; }
      `}</style>

      <div className="forgot-bg">
        <div className="forgot-card">
          <h1 className="head-title">Forgot Password</h1>
          <p className="head-sub">
            Secure recovery with email OTP verification.
          </p>

          <div className="stepper">
            <div className={`step-pill ${step === "email" ? "active" : ""}`}>1. Email</div>
            <div className={`step-pill ${step === "otp" ? "active" : ""}`}>2. OTP</div>
            <div className={`step-pill ${step === "reset" || step === "done" ? "active" : ""}`}>
              3. New Password
            </div>
          </div>

          {step === "email" && (
            <form onSubmit={handleSendOtp}>
              <div className="field-group">
                <label htmlFor="email" className="field-label">Email Address</label>
                <div className="field-wrap">
                  <input
                    id="email"
                    type="email"
                    className="field-input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    required
                  />
                </div>
              </div>

              <button type="submit" className="submit-btn" disabled={loading || !canSendOtp}>
                {loading ? "Sending OTP..." : "Send OTP"}
              </button>

              <div className="helper-row">
                We will send OTP only if this email is registered for dropshipper login.
              </div>
            </form>
          )}

          {step === "otp" && (
            <form onSubmit={handleVerifyOtp}>
              <div className="field-group">
                <label htmlFor="otp" className="field-label">Enter 6-digit OTP</label>
                <div className="field-wrap">
                  <input
                    id="otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    className="field-input"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                    placeholder="123456"
                    autoComplete="one-time-code"
                    required
                  />
                </div>
              </div>

              <button type="submit" className="submit-btn" disabled={loading || !canVerifyOtp}>
                {loading ? "Verifying..." : "Verify OTP"}
              </button>

              <button
                type="button"
                className="secondary-btn"
                onClick={() => setStep("email")}
                disabled={loading}
              >
                Change Email
              </button>

              <div className="helper-row">
                Didn&apos;t receive OTP?
                <button
                  type="button"
                  className="resend-btn"
                  onClick={handleResendOtp}
                  disabled={loading || cooldownSeconds > 0}
                >
                  {cooldownSeconds > 0 ? `Resend in ${cooldownSeconds}s` : "Resend OTP"}
                </button>
              </div>
            </form>
          )}

          {step === "reset" && (
            <form onSubmit={handleResetPassword}>
              <div className="field-group">
                <label htmlFor="newPassword" className="field-label">New Password</label>
                <div className="field-wrap">
                  <input
                    id="newPassword"
                    type={showNewPassword ? "text" : "password"}
                    className="field-input"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    autoComplete="new-password"
                    required
                  />
                  <button
                    type="button"
                    className="toggle-pw"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                  >
                    {showNewPassword ? "HIDE" : "SHOW"}
                  </button>
                </div>
              </div>

              <div className="field-group">
                <label htmlFor="confirmPassword" className="field-label">Confirm Password</label>
                <div className="field-wrap">
                  <input
                    id="confirmPassword"
                    type={showConfirmPassword ? "text" : "password"}
                    className="field-input"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    autoComplete="new-password"
                    required
                  />
                  <button
                    type="button"
                    className="toggle-pw"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                  >
                    {showConfirmPassword ? "HIDE" : "SHOW"}
                  </button>
                </div>
              </div>

              <button type="submit" className="submit-btn" disabled={loading || !canResetPassword}>
                {loading ? "Resetting..." : "Reset Password"}
              </button>
            </form>
          )}

          {step === "done" && (
            <>
              <div className="success-box">
                Password reset successful. Redirecting you to login.
              </div>
              <button type="button" className="submit-btn" onClick={() => router.push("/auth/login")}>
                Go to Login
              </button>
            </>
          )}

          <Link href="/auth/login" className="back-link">Back to Sign in</Link>
        </div>
      </div>

      <ToastContainer
        position="top-right"
        autoClose={4000}
        hideProgressBar={false}
        newestOnTop={false}
        closeOnClick
        rtl={false}
        pauseOnFocusLoss
        draggable
        pauseOnHover
      />
    </>
  );
}
