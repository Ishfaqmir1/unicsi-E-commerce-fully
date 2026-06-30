"use client";

import { useState } from "react";
import { ChevronLeft, Eye, EyeOff, LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useUser } from "@/hooks/useAuth";
import { useChangePassword } from "@/hooks/useProfile";

type FieldErrors = Record<string, string>;

type PasswordFormState = {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
};

type PasswordVisibilityState = {
  currentPassword: boolean;
  newPassword: boolean;
  confirmPassword: boolean;
};

const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z0-9]).{6,64}$/;

const FieldLabel = ({
  children,
  required,
}: {
  children: React.ReactNode;
  required?: boolean;
}) => (
  <label className="text-sm font-medium text-gray-700">
    {required && <span className="mr-1 text-red-500">*</span>}
    {children}
  </label>
);

const FieldError = ({ message }: { message?: string }) =>
  message ? <p className="text-xs font-medium text-red-600">{message}</p> : null;

const PasswordField = ({
  label,
  value,
  placeholder,
  isVisible,
  onChange,
  onToggle,
  error,
}: {
  label: string;
  value: string;
  placeholder: string;
  isVisible: boolean;
  onChange: (value: string) => void;
  onToggle: () => void;
  error?: string;
}) => (
  <div className="space-y-2">
    <FieldLabel required>{label}</FieldLabel>
    <div className="relative">
      <Input
        type={isVisible ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 border-slate-300 bg-white pr-11"
        placeholder={placeholder}
      />
      <button
        type="button"
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-500 hover:text-slate-700"
        onClick={onToggle}
      >
        {isVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
    <FieldError message={error} />
  </div>
);

export default function ChangePasswordPage() {
  useUser();

  const { mutateAsync: changePassword, isPending } = useChangePassword();

  const [form, setForm] = useState<PasswordFormState>({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [visibility, setVisibility] = useState<PasswordVisibilityState>({
    currentPassword: false,
    newPassword: false,
    confirmPassword: false,
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const validate = () => {
    const nextErrors: FieldErrors = {};

    if (!form.currentPassword) {
      nextErrors.currentPassword = "Current password is required.";
    }

    if (!form.newPassword) {
      nextErrors.newPassword = "New password is required.";
    } else if (!PASSWORD_REGEX.test(form.newPassword)) {
      nextErrors.newPassword =
        "Password must be at least 6 characters with 1 letter, 1 number and 1 special character.";
    }

    if (!form.confirmPassword) {
      nextErrors.confirmPassword = "Confirm password is required.";
    } else if (form.newPassword !== form.confirmPassword) {
      nextErrors.confirmPassword = "New password and confirm password do not match.";
    }

    if (form.currentPassword && form.newPassword && form.currentPassword === form.newPassword) {
      nextErrors.newPassword = "New password must be different from old password.";
    }

    return nextErrors;
  };

  const handleSubmit = async () => {
    setNotice(null);
    const nextErrors = validate();
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      const firstKey = Object.keys(nextErrors)[0];
      setNotice({ type: "error", message: nextErrors[firstKey] });
      return;
    }

    try {
      await changePassword({
        currentPassword: form.currentPassword,
        newPassword: form.newPassword,
        confirmPassword: form.confirmPassword,
      });
      setForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      setVisibility({ currentPassword: false, newPassword: false, confirmPassword: false });
      setNotice({ type: "success", message: "Password changed successfully." });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to change password.";
      setNotice({ type: "error", message });
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 px-4 py-4 backdrop-blur sm:px-6">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-3">
          <button
            type="button"
            className="rounded-md p-1 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
            onClick={() => history.back()}
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-lg font-semibold text-slate-900">Change Password</h1>
            <p className="text-xs text-slate-500">Update your account password securely</p>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-6xl space-y-4 px-4 py-6 sm:px-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100">
              <LockKeyhole className="h-5 w-5 text-slate-700" />
            </div>
            <h2 className="text-2xl font-semibold text-slate-900">Change Password</h2>
          </div>
          <p className="mt-4 text-sm font-medium text-red-600">
            Password must contain at least 6 characters, at least one number and one special character.
          </p>
        </div>

        {notice && (
          <div
            className={`rounded-xl border px-4 py-3 text-sm ${
              notice.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-red-200 bg-red-50 text-red-700"
            }`}
          >
            {notice.message}
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            <PasswordField
              label="Old Password"
              value={form.currentPassword}
              placeholder="Old Password"
              isVisible={visibility.currentPassword}
              onChange={(value) => setForm((prev) => ({ ...prev, currentPassword: value }))}
              onToggle={() =>
                setVisibility((prev) => ({ ...prev, currentPassword: !prev.currentPassword }))
              }
              error={errors.currentPassword}
            />

            <PasswordField
              label="New Password"
              value={form.newPassword}
              placeholder="New Password"
              isVisible={visibility.newPassword}
              onChange={(value) => setForm((prev) => ({ ...prev, newPassword: value }))}
              onToggle={() =>
                setVisibility((prev) => ({ ...prev, newPassword: !prev.newPassword }))
              }
              error={errors.newPassword}
            />

            <PasswordField
              label="Confirm Password"
              value={form.confirmPassword}
              placeholder="Confirm Password"
              isVisible={visibility.confirmPassword}
              onChange={(value) => setForm((prev) => ({ ...prev, confirmPassword: value }))}
              onToggle={() =>
                setVisibility((prev) => ({
                  ...prev,
                  confirmPassword: !prev.confirmPassword,
                }))
              }
              error={errors.confirmPassword}
            />
          </div>

          <div className="mt-6 flex items-center justify-between">
            <Button type="button" variant="outline" onClick={() => history.back()}>
              Back
            </Button>
            <Button
              type="button"
              className="bg-blue-600 text-white hover:bg-blue-700"
              onClick={handleSubmit}
              disabled={isPending}
            >
              {isPending ? "Updating..." : "Submit"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
