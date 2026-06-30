import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";
import api from "../api";
import InputField from "../components/InputField";
import { login, isAuthenticated } from "../utils/auth";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ThemeLoader = () => (
  <div
    className="w-12 h-12 rounded-full border-4 border-solid animate-spin"
    style={{
      borderColor: "transparent",
      borderImage: "linear-gradient(135deg, #0097b2 0%, #7ed957 100%) 1",
    }}
  />
);

const Login = () => {
  const [form, setForm] = useState({ email: "", password: "" });
  const [message, setMessage] = useState("");
  const [emailTouched, setEmailTouched] = useState(false);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  useEffect(() => {
    if (searchParams.get("session_expired") === "true") {
      toast.error("Session expired. Please log in again.");
    } else if (searchParams.get("env_mismatch") === "true") {
      toast.error("Environment changed. Please log in again.");
    }
  }, [searchParams]);

  const handleChange = (e) => {
    if (e.target.name === "email") {
      setEmailTouched(true);
    }
    if (message) {
      setMessage("");
    }
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage("");
    const normalizedEmail = form.email.trim().toLowerCase();

    if (!EMAIL_REGEX.test(normalizedEmail)) {
      setLoading(false);
      setEmailTouched(true);
      setMessage("Email is not valid");
      return;
    }

    try {
      const res = await api.post("/auth/login", {
        email: normalizedEmail,
        password: form.password,
        loginAs: "SUPPLIER",
      });

      const { token, data } = res?.data || {};
      if (!token) {
        throw new Error("Login token missing.");
      }

      login(token, String(data?.role || "SUPPLIER").toUpperCase());
      window.location.href = "/profile";
    } catch (error) {
      setMessage(
        error?.response?.data?.message ||
          error?.response?.data?.error ||
          error?.message ||
          "Login failed",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAuthenticated()) {
      navigate("/profile", { replace: true });
    }
  }, [navigate]);

  return (
    <div className="flex justify-center items-center min-h-screen bg-gray-100 relative p-4">
      {loading && (
        <div className="absolute inset-0 bg-white bg-opacity-75 flex items-center justify-center z-10">
          <ThemeLoader />
        </div>
      )}
      <form
        onSubmit={handleSubmit}
        className="bg-white shadow-lg p-8 rounded-xl w-full max-w-md"
      >
        <h2 className="text-2xl font-bold text-center mb-4">Welcome Back</h2>
        <p className="text-center text-gray-500 mb-6">
          Login to your supplier account
        </p>

        <InputField
          label="Email"
          name="email"
          value={form.email}
          onChange={handleChange}
          placeholder="Enter email"
          type="email"
        />
        {emailTouched && form.email.trim() && !EMAIL_REGEX.test(form.email.trim()) ? (
          <p className="text-xs text-red-600 -mt-3 mb-3">Email is not valid</p>
        ) : null}
        <InputField
          label="Password"
          name="password"
          value={form.password}
          onChange={handleChange}
          placeholder="Enter password"
          type="password"
        />
        <div className="flex justify-end mb-4 -mt-1">
          <button
            type="button"
            onClick={() => navigate("/forgot-password")}
            className="text-sm text-[#0097b2] hover:text-[#7ed957] font-medium transition-colors"
          >
            Forgot password?
          </button>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full text-white font-medium py-2 rounded-lg transition-opacity flex items-center justify-center gap-2"
          style={{
            background: "linear-gradient(135deg, #0097b2 0%, #7ed957 100%)",
            opacity: loading ? 0.7 : 1,
          }}
        >
          {loading ? "Logging in..." : "Login"}
        </button>

        {message && (
          <p className="text-center text-sm mt-3 text-red-600">{message}</p>
        )}

        <p className="text-center mt-4 text-sm">
          Don&apos;t have an account?{" "}
          <span
            onClick={() => navigate("/signup")}
            className="text-[#0097b2] cursor-pointer font-semibold hover:text-[#7ed957] transition-colors"
          >
            Sign up
          </span>
        </p>
      </form>
    </div>
  );
};

export default Login;
