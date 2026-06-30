import { useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";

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

const Signup = () => {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: "",
    email: "",
    otp: "",
    password: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otpLoading, setOtpLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleSendOtp = async () => {
    setMessage("");
    const email = form.email.trim().toLowerCase();

    if (!EMAIL_REGEX.test(email)) {
      setMessage("Please enter a valid email address.");
      return;
    }

    setOtpLoading(true);
    try {
      const res = await api.post("/auth/send-otp", { email });
      const successMessage = res?.data?.message || "OTP sent successfully.";
      setOtpSent(true);
      setMessage(successMessage);
    } catch (error) {
      setMessage(
        error?.response?.data?.message ||
          error?.response?.data?.error ||
          error?.message ||
          "Failed to send OTP.",
      );
    } finally {
      setOtpLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage("");

    const name = form.name.trim();
    const email = form.email.trim().toLowerCase();
    const otp = form.otp.trim();
    const password = form.password;

    if (name.length < 2) {
      setMessage("Please enter your full name.");
      return;
    }

    if (!EMAIL_REGEX.test(email)) {
      setMessage("Please enter a valid email address.");
      return;
    }

    if (!otp) {
      setMessage("Please enter OTP sent to your email.");
      return;
    }

    if (password.length < 8) {
      setMessage("Password must be at least 8 characters.");
      return;
    }

    setLoading(true);
    try {
      await api.post("/auth/signup", {
        name,
        email,
        password,
        otp,
        role: "SUPPLIER",
      });
      setMessage("Account created successfully. Please sign in.");
      navigate("/login", { replace: true });
    } catch (error) {
      setMessage(
        error?.response?.data?.message ||
          error?.response?.data?.error ||
          error?.message ||
          "Signup failed.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex justify-center items-center min-h-screen bg-gray-100 relative p-4">
      {(loading || otpLoading) && (
        <div className="absolute inset-0 bg-white bg-opacity-75 flex items-center justify-center z-10">
          <ThemeLoader />
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="bg-white shadow-lg p-8 rounded-xl w-full max-w-md"
      >
        <h2 className="text-2xl font-bold text-center mb-2">Create Supplier Account</h2>
        <p className="text-center text-gray-500 mb-6">
          Sign up with email OTP verification
        </p>

        <div className="flex flex-col mb-4">
          <label className="text-sm font-medium mb-1">Role</label>
          <input
            type="text"
            value="SUPPLIER"
            disabled
            className="border rounded-lg px-3 py-2 bg-gray-100 text-gray-600 cursor-not-allowed"
          />
        </div>

        <div className="flex flex-col mb-4">
          <label className="text-sm font-medium mb-1">Full Name</label>
          <input
            name="name"
            type="text"
            value={form.name}
            onChange={handleChange}
            placeholder="Enter full name"
            className="border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-[#0097b2]"
          />
        </div>

        <div className="flex flex-col mb-4">
          <label className="text-sm font-medium mb-1">Email</label>
          <input
            name="email"
            type="email"
            value={form.email}
            onChange={handleChange}
            placeholder="Enter email address"
            className="border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-[#0097b2]"
          />
        </div>

        <div className="flex items-end gap-2 mb-4">
          <div className="flex-1">
            <label className="text-sm font-medium mb-1 block">OTP</label>
            <input
              name="otp"
              type="text"
              value={form.otp}
              onChange={handleChange}
              placeholder="Enter OTP"
              className="w-full border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-[#0097b2]"
            />
          </div>

          <button
            type="button"
            onClick={handleSendOtp}
            disabled={otpLoading || !form.email.trim()}
            className="text-white font-medium px-4 py-2 rounded-lg transition-opacity disabled:opacity-60"
            style={{ background: "linear-gradient(135deg, #0097b2 0%, #7ed957 100%)" }}
          >
            {otpLoading ? "Sending..." : otpSent ? "Resend OTP" : "Send OTP"}
          </button>
        </div>

        <div className="flex flex-col mb-5 relative">
          <label className="text-sm font-medium mb-1">Password</label>
          <input
            name="password"
            type={showPassword ? "text" : "password"}
            value={form.password}
            onChange={handleChange}
            placeholder="At least 8 characters"
            className="border rounded-lg px-3 py-2 pr-10 outline-none focus:ring-2 focus:ring-[#0097b2]"
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            className="absolute right-3 bottom-2 text-xs text-gray-500"
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full text-white font-medium py-2 rounded-lg transition-opacity disabled:opacity-60"
          style={{ background: "linear-gradient(135deg, #0097b2 0%, #7ed957 100%)" }}
        >
          {loading ? "Creating account..." : "Sign up"}
        </button>

        {message ? (
          <p
            className={`text-center text-sm mt-3 ${
              message.toLowerCase().includes("success") || message.toLowerCase().includes("created")
                ? "text-green-600"
                : "text-red-600"
            }`}
          >
            {message}
          </p>
        ) : null}

        <p className="text-center mt-4 text-sm">
          Already have an account?{" "}
          <span
            onClick={() => navigate("/login")}
            className="text-[#0097b2] cursor-pointer font-semibold hover:text-[#7ed957] transition-colors"
          >
            Sign in
          </span>
        </p>
      </form>
    </div>
  );
};

export default Signup;
