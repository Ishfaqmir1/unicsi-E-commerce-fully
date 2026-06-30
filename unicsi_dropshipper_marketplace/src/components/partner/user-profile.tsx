"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Save,
  ChevronLeft,
  ChevronRight,
  User,
  Home,
  FileText,
  Landmark,
  CheckCircle2,
  Circle,
  LockKeyhole,
  Eye,
  EyeOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useUser } from "@/hooks/useAuth";
import {
  useProfile,
  useUpdateProfile,
  useBankDetails,
  useCreateBankDetails,
  useUpdateBankDetails,
  useGstDetails,
  useCreateGstDetails,
  useUpdateGstDetails,
  useChangePassword,
  useSubmitDropshipperKyc,
} from "@/hooks/useProfile";

interface ProfileFormState {
  name: string;
  email: string;
  phone_number: string;
  store_id: string;
}

interface AddressFormState {
  addressLine1: string;
  addressLine2: string;
  pincode: string;
  city: string;
  state: string;
}

interface BankFormState {
  accountHolderName: string;
  accountHolderEmail: string;
  bankName: string;
  bankAccountNumber: string;
  ifscCode: string;
  proofFileName: string;
}

interface BankApiData {
  holderName: string | null;
  holderEmail?: string | null;
  accountNumber: string | null;
  ifsc: string | null;
  bankName?: string | null;
  bankDetailProof: string | null;
}

interface GstFormState {
  gstNumber: string;
  panCardNumber: string;
  legalName: string;
  tradeName: string;
  doorNumber: string;
  floorNumber: string;
  buildingName: string;
  street: string;
  locality: string;
  district: string;
  city: string;
  state: string;
  pincode: string;
  gstCertificateFileName: string;
  panCardFileName: string;
}

interface GstApiData {
  gstNumber: string | null;
  gstCertificate: string | null;
  panCardNumber: string | null;
  panCardNumberImage: string | null;
  legalName?: string | null;
  tradeName?: string | null;
}

interface PasswordFormState {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

interface PasswordVisibilityState {
  currentPassword: boolean;
  newPassword: boolean;
  confirmPassword: boolean;
}

type TabKey = "personal" | "address" | "gst" | "bank" | "password";
type FieldErrors = Record<string, string>;

type SectionConfig = {
  key: TabKey;
  label: string;
  description: string;
  icon: React.ReactNode;
};

const TABS: SectionConfig[] = [
  {
    key: "personal",
    label: "Personal Details",
    description: "Name, email and contact details",
    icon: <User className="h-4 w-4" />,
  },
  {
    key: "address",
    label: "Address",
    description: "Primary business address for account",
    icon: <Home className="h-4 w-4" />,
  },
  {
    key: "gst",
    label: "GST",
    description: "Tax identity and compliance documents (optional)",
    icon: <FileText className="h-4 w-4" />,
  },
  {
    key: "bank",
    label: "Bank Account",
    description: "Payout account and verification proof",
    icon: <Landmark className="h-4 w-4" />,
  },
];

const INDIAN_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry",
];

const NO_FILE = "No File Selected";
const MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_UPLOAD_EXTENSIONS = [".jpg", ".jpeg", ".png"];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[6-9]\d{9}$/;
const NAME_REGEX = /^[A-Za-z][A-Za-z.\s'-]{1,99}$/;
const CITY_REGEX = /^[A-Za-z][A-Za-z.\s'-]{1,79}$/;
const GST_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const BANK_ACCOUNT_REGEX = /^\d{9,18}$/;
const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z0-9]).{6,64}$/;

const createBlankBankForm = (): BankFormState => ({
  accountHolderName: "",
  accountHolderEmail: "",
  bankName: "",
  bankAccountNumber: "",
  ifscCode: "",
  proofFileName: NO_FILE,
});

const createBlankGstForm = (): GstFormState => ({
  gstNumber: "",
  panCardNumber: "",
  legalName: "",
  tradeName: "",
  doorNumber: "",
  floorNumber: "",
  buildingName: "",
  street: "",
  locality: "",
  district: "",
  city: "",
  state: "",
  pincode: "",
  gstCertificateFileName: NO_FILE,
  panCardFileName: NO_FILE,
});

const extractDisplayFileName = (
  value: string | null | undefined,
  fallback: string = NO_FILE,
) => {
  const raw = String(value || "").trim();
  if (!raw) return fallback;
  if (raw === NO_FILE) return NO_FILE;

  try {
    const parsed = new URL(raw);
    const path = parsed.pathname || "";
    const segments = path.split("/").filter(Boolean);
    const lastSegment = segments[segments.length - 1] || "";
    if (lastSegment) {
      return decodeURIComponent(lastSegment);
    }
  } catch {
    // Not a URL, return as-is below.
  }

  return raw;
};

const getFileExtension = (fileName: string) => {
  const index = fileName.lastIndexOf(".");
  if (index < 0) return "";
  return fileName.slice(index).toLowerCase();
};

const validateImageFile = (file: File) => {
  const ext = getFileExtension(file.name);
  if (!ALLOWED_UPLOAD_EXTENSIONS.includes(ext)) {
    return "Only JPG, JPEG and PNG files are allowed.";
  }
  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    return "File size must be less than 5MB.";
  }
  return "";
};

const getFirstErrorMessage = (errors: FieldErrors) => {
  const firstKey = Object.keys(errors)[0];
  return firstKey ? errors[firstKey] : "";
};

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

interface PersonalPanelProps {
  formData: ProfileFormState;
  onChange: (data: ProfileFormState) => void;
  error?: string;
  fieldErrors: FieldErrors;
}

const PersonalPanel = ({
  formData,
  onChange,
  error = "",
  fieldErrors,
}: PersonalPanelProps) => (
  <div className="rounded-2xl border border-slate-200 bg-white p-6">
    <div className="mb-6">
      <h2 className="text-lg font-semibold text-slate-900">Personal Information</h2>
      <p className="mt-1 text-sm text-slate-500">Update account owner details</p>
    </div>

    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
      <div className="space-y-2">
        <FieldLabel required>Name</FieldLabel>
        <Input
          value={formData.name}
          onChange={(e) => onChange({ ...formData, name: e.target.value })}
          className="h-11 border-slate-300 bg-white"
          placeholder="Enter full name"
        />
        <FieldError message={fieldErrors.name} />
      </div>

      <div className="space-y-2">
        <FieldLabel required>Email</FieldLabel>
        <Input
          type="email"
          value={formData.email}
          disabled
          className="h-11 border-slate-300 bg-white"
          placeholder="Enter business email"
        />
        <FieldError message={fieldErrors.email} />
      </div>

      <div className="space-y-2 md:col-span-2 lg:max-w-md">
        <FieldLabel required>Phone Number</FieldLabel>
        <Input
          value={formData.phone_number}
          onChange={(e) =>
            onChange({
              ...formData,
              phone_number: e.target.value.replace(/\D/g, "").slice(0, 10),
            })
          }
          className="h-11 border-slate-300 bg-white"
          placeholder="Enter 10-digit phone number"
        />
        <FieldError message={fieldErrors.phone_number} />
      </div>
    </div>

    {error && <p className="mt-4 text-xs font-medium text-red-600">{error}</p>}
  </div>
);

interface AddressPanelProps {
  formData: AddressFormState;
  onChange: (data: AddressFormState) => void;
  error?: string;
  fieldErrors: FieldErrors;
}

const AddressPanel = ({
  formData,
  onChange,
  error = "",
  fieldErrors,
}: AddressPanelProps) => (
  <div className="rounded-2xl border border-slate-200 bg-white p-6">
    <div className="mb-6">
      <h2 className="text-lg font-semibold text-slate-900">Address Details</h2>
      <p className="mt-1 text-sm text-slate-500">Maintain your official address for operations</p>
    </div>

    <div className="space-y-6">
      <div className="space-y-2">
        <FieldLabel required>Address Line 1</FieldLabel>
        <Input
          value={formData.addressLine1}
          onChange={(e) => onChange({ ...formData, addressLine1: e.target.value })}
          className="h-11 border-slate-300 bg-white"
          placeholder="Office / Building / Street"
        />
        <FieldError message={fieldErrors.addressLine1} />
      </div>

      <div className="space-y-2">
        <FieldLabel>Address Line 2</FieldLabel>
        <Input
          value={formData.addressLine2}
          onChange={(e) => onChange({ ...formData, addressLine2: e.target.value })}
          className="h-11 border-slate-300 bg-white"
          placeholder="Landmark / Area"
        />
        <FieldError message={fieldErrors.addressLine2} />
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <div className="space-y-2">
          <FieldLabel required>Pincode</FieldLabel>
          <Input
            value={formData.pincode}
            onChange={(e) =>
              onChange({
                ...formData,
                pincode: e.target.value.replace(/\D/g, "").slice(0, 6),
              })
            }
            className="h-11 border-slate-300 bg-white"
            placeholder="6-digit pincode"
          />
          <FieldError message={fieldErrors.pincode} />
        </div>

        <div className="space-y-2">
          <FieldLabel required>City</FieldLabel>
          <Input
            value={formData.city}
            onChange={(e) => onChange({ ...formData, city: e.target.value })}
            className="h-11 border-slate-300 bg-white"
            placeholder="Enter city"
          />
          <FieldError message={fieldErrors.city} />
        </div>

        <div className="space-y-2">
          <FieldLabel required>State</FieldLabel>
          <select
            value={formData.state}
            onChange={(e) => onChange({ ...formData, state: e.target.value })}
            className="h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">Select your state</option>
            {INDIAN_STATES.map((state) => (
              <option key={state} value={state}>
                {state}
              </option>
            ))}
          </select>
          <FieldError message={fieldErrors.state} />
        </div>
      </div>
    </div>

    {error && <p className="mt-4 text-xs font-medium text-red-600">{error}</p>}
  </div>
);

interface GstPanelProps {
  formData: GstFormState;
  onChange: (data: GstFormState) => void;
  error: string;
  fieldErrors: FieldErrors;
  gstFileInputRef: React.RefObject<HTMLInputElement | null>;
  panFileInputRef: React.RefObject<HTMLInputElement | null>;
  onGstFileChange: (file: File) => void;
  onPanFileChange: (file: File) => void;
}

const GST_ADDRESS_FIELDS: { label: string; key: keyof GstFormState }[] = [
  { label: "Door Number", key: "doorNumber" },
  { label: "Floor Number", key: "floorNumber" },
  { label: "Building Name", key: "buildingName" },
  { label: "Street", key: "street" },
  { label: "Locality", key: "locality" },
  { label: "District", key: "district" },
  { label: "City", key: "city" },
  { label: "State", key: "state" },
  { label: "Pincode", key: "pincode" },
];

const GstPanel = ({
  formData,
  onChange,
  error,
  fieldErrors,
  gstFileInputRef,
  panFileInputRef,
  onGstFileChange,
  onPanFileChange,
}: GstPanelProps) => (
  <div className="rounded-2xl border border-slate-200 bg-white p-6">
    <div className="mb-6 flex items-center gap-2">
      <FileText className="h-5 w-5 text-slate-600" />
      <h2 className="text-lg font-semibold text-slate-900">GST Details</h2>
    </div>

    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
      <div className="space-y-2">
        <FieldLabel>GST Number (Optional)</FieldLabel>
        <Input
          value={formData.gstNumber}
          onChange={(e) => onChange({ ...formData, gstNumber: e.target.value.toUpperCase() })}
          className="h-11 border-slate-300 bg-white"
          placeholder="Enter GST number"
        />
        <FieldError message={fieldErrors.gstNumber} />
      </div>

      <div className="space-y-2">
        <FieldLabel required>PAN Number</FieldLabel>
        <Input
          value={formData.panCardNumber}
          onChange={(e) => onChange({ ...formData, panCardNumber: e.target.value.toUpperCase() })}
          className="h-11 border-slate-300 bg-white"
          placeholder="Enter PAN number"
        />
        <FieldError message={fieldErrors.panCardNumber} />
      </div>

      <div className="space-y-2">
        <FieldLabel required>Legal Name</FieldLabel>
        <Input
          value={formData.legalName}
          onChange={(e) => onChange({ ...formData, legalName: e.target.value })}
          className="h-11 border-slate-300 bg-white"
          placeholder="Legal name as per GST"
        />
        <FieldError message={fieldErrors.legalName} />
      </div>

      <div className="space-y-2">
        <FieldLabel>Trade Name</FieldLabel>
        <Input
          value={formData.tradeName}
          onChange={(e) => onChange({ ...formData, tradeName: e.target.value })}
          className="h-11 border-slate-300 bg-white"
          placeholder="Trade name"
        />
        <FieldError message={fieldErrors.tradeName} />
      </div>
    </div>

    <div className="mt-6">
      <h3 className="mb-4 text-sm font-semibold text-slate-900">GST Address</h3>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {GST_ADDRESS_FIELDS.map(({ label, key }) => (
          <div key={key} className="space-y-2">
            <FieldLabel>{label}</FieldLabel>
            <Input
              value={formData[key] as string}
              onChange={(e) => onChange({ ...formData, [key]: e.target.value })}
              className="h-11 border-slate-300 bg-white"
              placeholder={label}
            />
            <FieldError message={fieldErrors[key]} />
          </div>
        ))}
      </div>
    </div>

    <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
      <div className="space-y-2">
        <FieldLabel>GST Certificate (Optional)</FieldLabel>
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full justify-start overflow-hidden border-slate-300"
          onClick={() => gstFileInputRef.current?.click()}
        >
          <span className="block w-full truncate text-left">
            {formData.gstCertificateFileName === NO_FILE
              ? "Upload GST Certificate"
              : formData.gstCertificateFileName}
          </span>
        </Button>
        <input
          ref={gstFileInputRef}
          type="file"
          accept=".jpg,.jpeg,.png"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onGstFileChange(file);
          }}
        />
        <FieldError message={fieldErrors.gstCertificateFileName} />
      </div>

      <div className="space-y-2">
        <FieldLabel required>PAN Card Image</FieldLabel>
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full justify-start overflow-hidden border-slate-300"
          onClick={() => panFileInputRef.current?.click()}
        >
          <span className="block w-full truncate text-left">
            {formData.panCardFileName === NO_FILE
              ? "Upload PAN Card Image"
              : formData.panCardFileName}
          </span>
        </Button>
        <input
          ref={panFileInputRef}
          type="file"
          accept=".jpg,.jpeg,.png"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onPanFileChange(file);
          }}
        />
        <FieldError message={fieldErrors.panCardFileName} />
      </div>
    </div>

    {error && <p className="mt-4 text-xs font-medium text-red-600">{error}</p>}
  </div>
);

interface BankPanelProps {
  formData: BankFormState;
  onChange: (data: BankFormState) => void;
  error: string;
  fieldErrors: FieldErrors;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onFileChange: (file: File) => void;
}

const BankPanel = ({
  formData,
  onChange,
  error,
  fieldErrors,
  fileInputRef,
  onFileChange,
}: BankPanelProps) => (
  <div className="rounded-2xl border border-slate-200 bg-white p-6">
    <div className="mb-6 flex items-center gap-2">
      <Landmark className="h-5 w-5 text-slate-600" />
      <h2 className="text-lg font-semibold text-slate-900">Bank Account Details</h2>
    </div>

    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
      <div className="space-y-2">
        <FieldLabel required>Account Holder Name</FieldLabel>
        <Input
          value={formData.accountHolderName}
          onChange={(e) =>
            onChange({ ...formData, accountHolderName: e.target.value })
          }
          className="h-11 border-slate-300 bg-white"
          placeholder="Enter account holder name"
        />
        <FieldError message={fieldErrors.accountHolderName} />
      </div>

      <div className="space-y-2">
        <FieldLabel>Account Holder Email</FieldLabel>
        <Input
          type="email"
          value={formData.accountHolderEmail}
          onChange={(e) =>
            onChange({ ...formData, accountHolderEmail: e.target.value })
          }
          className="h-11 border-slate-300 bg-white"
          placeholder="Enter account holder email"
        />
        <FieldError message={fieldErrors.accountHolderEmail} />
      </div>

      <div className="space-y-2">
        <FieldLabel>Bank Name</FieldLabel>
        <Input
          value={formData.bankName}
          onChange={(e) => onChange({ ...formData, bankName: e.target.value })}
          className="h-11 border-slate-300 bg-white"
          placeholder="Enter bank name"
        />
        <FieldError message={fieldErrors.bankName} />
      </div>

      <div className="space-y-2">
        <FieldLabel required>Account Number</FieldLabel>
        <Input
          value={formData.bankAccountNumber}
          onChange={(e) =>
            onChange({
              ...formData,
              bankAccountNumber: e.target.value.replace(/\D/g, "").slice(0, 18),
            })
          }
          className="h-11 border-slate-300 bg-white"
          placeholder="Enter account number"
        />
        <FieldError message={fieldErrors.bankAccountNumber} />
      </div>

      <div className="space-y-2">
        <FieldLabel required>IFSC Code</FieldLabel>
        <Input
          value={formData.ifscCode}
          onChange={(e) =>
            onChange({ ...formData, ifscCode: e.target.value.toUpperCase().replace(/\s/g, "") })
          }
          className="h-11 border-slate-300 bg-white"
          placeholder="Enter IFSC code"
        />
        <FieldError message={fieldErrors.ifscCode} />
      </div>

      <div className="space-y-2">
        <FieldLabel required>Bank Proof</FieldLabel>
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full justify-start overflow-hidden border-slate-300"
          onClick={() => fileInputRef.current?.click()}
        >
          <span className="block w-full truncate text-left">
            {formData.proofFileName === NO_FILE
              ? "Upload Bank Proof"
              : formData.proofFileName}
          </span>
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".jpg,.jpeg,.png"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onFileChange(file);
          }}
        />
        <FieldError message={fieldErrors.proofFileName} />
      </div>
    </div>

    {error && <p className="mt-4 text-xs font-medium text-red-600">{error}</p>}
  </div>
);

interface PasswordFieldProps {
  label: string;
  required?: boolean;
  value: string;
  placeholder: string;
  isVisible: boolean;
  onChange: (value: string) => void;
  onToggle: () => void;
  error?: string;
}

const PasswordField = ({
  label,
  required,
  value,
  placeholder,
  isVisible,
  onChange,
  onToggle,
  error,
}: PasswordFieldProps) => (
  <div className="space-y-2">
    <FieldLabel required={required}>{label}</FieldLabel>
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

interface ChangePasswordPanelProps {
  formData: PasswordFormState;
  onChange: (data: PasswordFormState) => void;
  fieldErrors: FieldErrors;
  error?: string;
  isSubmitting: boolean;
  visibility: PasswordVisibilityState;
  onToggleVisibility: (field: keyof PasswordVisibilityState) => void;
  onBack: () => void;
  onSubmit: () => void;
}

const ChangePasswordPanel = ({
  formData,
  onChange,
  fieldErrors,
  error,
  isSubmitting,
  visibility,
  onToggleVisibility,
  onBack,
  onSubmit,
}: ChangePasswordPanelProps) => (
  <div className="space-y-4">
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

    <div className="rounded-2xl border border-slate-200 bg-white p-6">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <PasswordField
          label="Old Password"
          required
          value={formData.currentPassword}
          placeholder="Old Password"
          isVisible={visibility.currentPassword}
          onChange={(value) => onChange({ ...formData, currentPassword: value })}
          onToggle={() => onToggleVisibility("currentPassword")}
          error={fieldErrors.currentPassword}
        />

        <PasswordField
          label="New Password"
          required
          value={formData.newPassword}
          placeholder="New Password"
          isVisible={visibility.newPassword}
          onChange={(value) => onChange({ ...formData, newPassword: value })}
          onToggle={() => onToggleVisibility("newPassword")}
          error={fieldErrors.newPassword}
        />

        <PasswordField
          label="Confirm Password"
          required
          value={formData.confirmPassword}
          placeholder="Confirm Password"
          isVisible={visibility.confirmPassword}
          onChange={(value) => onChange({ ...formData, confirmPassword: value })}
          onToggle={() => onToggleVisibility("confirmPassword")}
          error={fieldErrors.confirmPassword}
        />
      </div>

      {error && <p className="mt-4 text-xs font-medium text-red-600">{error}</p>}

      <div className="mt-6 flex items-center justify-between">
        <Button type="button" variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button
          type="button"
          className="bg-blue-600 text-white hover:bg-blue-700"
          onClick={onSubmit}
          disabled={isSubmitting}
        >
          {isSubmitting ? "Updating..." : "Submit"}
        </Button>
      </div>
    </div>
  </div>
);

const UserProfilePage = () => {
  useUser();

  const { data: profile } = useProfile();
  const { mutateAsync: updateProfile, isPending: isProfileSaving } =
    useUpdateProfile();

  const { data: bankDetails } = useBankDetails();
  const { mutateAsync: createBank, isPending: isCreatingBank } =
    useCreateBankDetails();
  const { mutateAsync: updateBank, isPending: isUpdatingBank } =
    useUpdateBankDetails();

  const { data: gstDetails } = useGstDetails();
  const { mutateAsync: createGst, isPending: isCreatingGst } =
    useCreateGstDetails();
  const { mutateAsync: updateGst, isPending: isUpdatingGst } =
    useUpdateGstDetails();

  const { mutateAsync: changePassword, isPending: isChangingPassword } =
    useChangePassword();
  const { mutateAsync: submitDropshipperKyc, isPending: isSubmittingKyc } =
    useSubmitDropshipperKyc();
  const currentKycStatus = String(
    profile?.data?.kycStatus?.status || "incomplete",
  ).toLowerCase();
  const isKycRejected = currentKycStatus === "rejected";
  const rejectedResetKey = useMemo(() => {
    if (!isKycRejected) return null;
    const reason = String(profile?.data?.kycStatus?.rejectionReason || "");
    const reviewedAt = String(profile?.data?.kycStatus?.reviewedAt || "");
    return `${reason}:${reviewedAt}`;
  }, [
    isKycRejected,
    profile?.data?.kycStatus?.rejectionReason,
    profile?.data?.kycStatus?.reviewedAt,
  ]);

  const [activeTab, setActiveTab] = useState<TabKey>("personal");
  const activeIndex = TABS.findIndex((tab) => tab.key === activeTab);

  const [profileError, setProfileError] = useState("");
  const [bankError, setBankError] = useState("");
  const [gstError, setGstError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [saveNotice, setSaveNotice] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [personalFieldErrors, setPersonalFieldErrors] = useState<FieldErrors>({});
  const [addressFieldErrors, setAddressFieldErrors] = useState<FieldErrors>({});
  const [bankFieldErrors, setBankFieldErrors] = useState<FieldErrors>({});
  const [gstFieldErrors, setGstFieldErrors] = useState<FieldErrors>({});
  const [passwordFieldErrors, setPasswordFieldErrors] = useState<FieldErrors>({});

  const bankFileInputRef = useRef<HTMLInputElement>(null);
  const gstFileInputRef = useRef<HTMLInputElement>(null);
  const panFileInputRef = useRef<HTMLInputElement>(null);
  const hasHydratedProfileForm = useRef(false);
  const hasHydratedAddressForm = useRef(false);
  const hasHydratedBankForm = useRef(false);
  const hasHydratedGstForm = useRef(false);
  const lastRejectedResetKeyRef = useRef<string | null>(null);

  const [bankProofFile, setBankProofFile] = useState<File | null>(null);
  const [gstCertificateFile, setGstCertificateFile] = useState<File | null>(
    null,
  );
  const [panCardFile, setPanCardFile] = useState<File | null>(null);

  const [passwordForm, setPasswordForm] = useState<PasswordFormState>({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });

  const [passwordVisibility, setPasswordVisibility] =
    useState<PasswordVisibilityState>({
      currentPassword: false,
      newPassword: false,
      confirmPassword: false,
    });

  const initialProfile = useMemo<ProfileFormState>(
    () => ({
      name: profile?.data?.name ?? "",
      email: profile?.data?.email ?? "",
      phone_number: profile?.data?.phone_number ?? "",
      store_id: profile?.data?.store_id?.toString() ?? "",
    }),
    [profile],
  );
  const [profileForm, setProfileForm] =
    useState<ProfileFormState>(initialProfile);
  useEffect(() => {
    if (!profile?.data || hasHydratedProfileForm.current) return;
    setProfileForm(initialProfile);
    hasHydratedProfileForm.current = true;
  }, [profile?.data, initialProfile]);

  const initialAddress = useMemo<AddressFormState>(
    () => ({
      addressLine1: profile?.data?.addressLine1 ?? "",
      addressLine2: profile?.data?.addressLine2 ?? "",
      pincode: profile?.data?.pincode ?? "",
      city: profile?.data?.city ?? "",
      state: profile?.data?.state ?? "",
    }),
    [profile],
  );
  const [addressForm, setAddressForm] =
    useState<AddressFormState>(initialAddress);
  useEffect(() => {
    if (!profile?.data || hasHydratedAddressForm.current) return;
    setAddressForm(initialAddress);
    hasHydratedAddressForm.current = true;
  }, [profile?.data, initialAddress]);

  const initialBank = useMemo<BankFormState>(
    () => ({
      accountHolderName: bankDetails?.data?.holderName ?? "",
      accountHolderEmail: bankDetails?.data?.holderEmail ?? "",
      bankName: bankDetails?.data?.bankName ?? "",
      bankAccountNumber: bankDetails?.data?.accountNumber ?? "",
      ifscCode: bankDetails?.data?.ifsc ?? "",
      proofFileName: extractDisplayFileName(bankDetails?.data?.bankDetailProof),
    }),
    [bankDetails],
  );
  const [bankForm, setBankForm] = useState<BankFormState>(initialBank);
  useEffect(() => {
    if (!bankDetails?.data || hasHydratedBankForm.current || isKycRejected) return;
    setBankForm(initialBank);
    hasHydratedBankForm.current = true;
  }, [bankDetails?.data, initialBank, isKycRejected]);

  const hasExistingBank = useMemo(() => {
    const data = bankDetails?.data as BankApiData | null | undefined;
    if (!data) return false;
    return [data.holderName, data.accountNumber, data.ifsc].some(
      (value) => typeof value === "string" && value.trim() !== "",
    );
  }, [bankDetails]);

  const initialGst = useMemo<GstFormState>(
    () => ({
      gstNumber: gstDetails?.data?.gstNumber ?? "",
      panCardNumber: gstDetails?.data?.panCardNumber ?? "",
      legalName: gstDetails?.data?.legalName ?? profile?.data?.name ?? "",
      tradeName: gstDetails?.data?.tradeName ?? "",
      doorNumber: gstDetails?.data?.doorNumber ?? "",
      floorNumber: gstDetails?.data?.floorNumber ?? "",
      buildingName: gstDetails?.data?.buildingName ?? "",
      street: gstDetails?.data?.street ?? "",
      locality: gstDetails?.data?.locality ?? "",
      district: gstDetails?.data?.district ?? "",
      city: gstDetails?.data?.city ?? "",
      state: gstDetails?.data?.state ?? "",
      pincode: gstDetails?.data?.pincode ?? "",
      gstCertificateFileName: extractDisplayFileName(
        gstDetails?.data?.gstCertificate,
      ),
      panCardFileName: extractDisplayFileName(
        gstDetails?.data?.panCardNumberImage,
      ),
    }),
    [gstDetails, profile?.data?.name],
  );
  const [gstForm, setGstForm] = useState<GstFormState>(initialGst);
  useEffect(() => {
    if (!gstDetails?.data || hasHydratedGstForm.current || isKycRejected) return;
    setGstForm(initialGst);
    hasHydratedGstForm.current = true;
  }, [gstDetails?.data, initialGst, isKycRejected]);

  const hasExistingGst = useMemo(() => {
    const data = gstDetails?.data as GstApiData | null | undefined;
    if (!data) return false;
    return [
      data.gstNumber,
      data.panCardNumber,
      data.gstCertificate,
      data.panCardNumberImage,
    ].some((value) => typeof value === "string" && value.trim() !== "");
  }, [gstDetails]);

  useEffect(() => {
    if (!rejectedResetKey) return;
    if (lastRejectedResetKeyRef.current === rejectedResetKey) return;

    setBankForm((prev) => ({
      ...createBlankBankForm(),
      accountHolderEmail: prev.accountHolderEmail || "",
    }));
    setGstForm(createBlankGstForm());
    setBankProofFile(null);
    setGstCertificateFile(null);
    setPanCardFile(null);
    hasHydratedBankForm.current = true;
    hasHydratedGstForm.current = true;
    setBankFieldErrors({});
    setGstFieldErrors({});
    setBankError("");
    setGstError("");
    lastRejectedResetKeyRef.current = rejectedResetKey;
  }, [rejectedResetKey]);

  const clearFieldErrors = () => {
    setPersonalFieldErrors({});
    setAddressFieldErrors({});
    setBankFieldErrors({});
    setGstFieldErrors({});
    setPasswordFieldErrors({});
  };

  const clearSectionErrors = () => {
    setProfileError("");
    setBankError("");
    setGstError("");
    setPasswordError("");
    clearFieldErrors();
  };

  const markSuccess = (message: string) => {
    setSaveNotice({ type: "success", message });
  };

  const markError = (message: string) => {
    setSaveNotice({ type: "error", message });
  };

  const validatePersonalForm = () => {
    const errors: FieldErrors = {};
    const name = profileForm.name.trim();
    const email = profileForm.email.trim();
    const phone = profileForm.phone_number.trim();

    if (!name) {
      errors.name = "Name is required.";
    } else if (!NAME_REGEX.test(name)) {
      errors.name = "Enter a valid name (2-100 characters).";
    }

    if (!email) {
      errors.email = "Email is required.";
    } else if (!EMAIL_REGEX.test(email)) {
      errors.email = "Please enter a valid email address.";
    }

    if (!phone) {
      errors.phone_number = "Phone number is required.";
    } else if (!PHONE_REGEX.test(phone)) {
      errors.phone_number = "Phone number must be a valid 10-digit Indian mobile number.";
    }

    return errors;
  };

  const validateAddressForm = () => {
    const errors: FieldErrors = {};
    const addressLine1 = addressForm.addressLine1.trim();
    const addressLine2 = addressForm.addressLine2.trim();
    const pincode = addressForm.pincode.trim();
    const city = addressForm.city.trim();
    const state = addressForm.state.trim();

    if (!addressLine1) {
      errors.addressLine1 = "Address line 1 is required.";
    } else if (addressLine1.length < 5 || addressLine1.length > 150) {
      errors.addressLine1 = "Address line 1 must be between 5 and 150 characters.";
    }

    if (addressLine2 && addressLine2.length > 150) {
      errors.addressLine2 = "Address line 2 must be 150 characters or less.";
    }

    if (!pincode) {
      errors.pincode = "Pincode is required.";
    } else if (!/^\d{6}$/.test(pincode)) {
      errors.pincode = "Pincode must be exactly 6 digits.";
    }

    if (!city) {
      errors.city = "City is required.";
    } else if (!CITY_REGEX.test(city)) {
      errors.city = "Enter a valid city name.";
    }

    if (!state) {
      errors.state = "State is required.";
    } else if (!INDIAN_STATES.includes(state)) {
      errors.state = "Please select a valid state from the list.";
    }

    return errors;
  };

  const validateBankForm = () => {
    const errors: FieldErrors = {};
    const holderName = bankForm.accountHolderName.trim();
    const holderEmail = bankForm.accountHolderEmail.trim();
    const bankName = bankForm.bankName.trim();
    const accountNumber = bankForm.bankAccountNumber.trim();
    const ifsc = bankForm.ifscCode.trim().toUpperCase();

    if (!holderName) {
      errors.accountHolderName = "Account holder name is required.";
    } else if (!NAME_REGEX.test(holderName)) {
      errors.accountHolderName = "Enter a valid account holder name.";
    }

    if (holderEmail && !EMAIL_REGEX.test(holderEmail)) {
      errors.accountHolderEmail = "Enter a valid account holder email address.";
    }

    if (bankName && bankName.length < 2) {
      errors.bankName = "Bank name must be at least 2 characters.";
    }

    if (!accountNumber) {
      errors.bankAccountNumber = "Account number is required.";
    } else if (!BANK_ACCOUNT_REGEX.test(accountNumber)) {
      errors.bankAccountNumber = "Account number must be 9 to 18 digits.";
    }

    if (!ifsc) {
      errors.ifscCode = "IFSC code is required.";
    } else if (!IFSC_REGEX.test(ifsc)) {
      errors.ifscCode = "Invalid IFSC format. Example: SBIN0001234.";
    }

    if (!bankProofFile && !hasExistingBank) {
      errors.proofFileName = "Bank detail proof is required.";
    }

    if (bankProofFile) {
      const fileError = validateImageFile(bankProofFile);
      if (fileError) {
        errors.proofFileName = fileError;
      }
    }

    return errors;
  };

  const validateGstForm = () => {
    const errors: FieldErrors = {};
    const gstNumber = gstForm.gstNumber.trim().toUpperCase();
    const panCardNumber = gstForm.panCardNumber.trim().toUpperCase();
    const legalName = gstForm.legalName.trim();
    const tradeName = gstForm.tradeName.trim();
    const city = gstForm.city.trim();
    const state = gstForm.state.trim();
    const pincode = gstForm.pincode.trim();
    const skipOptionalGstSection =
      !hasExistingGst &&
      !gstNumber &&
      !panCardNumber &&
      !tradeName &&
      !gstCertificateFile &&
      !panCardFile;

    if (skipOptionalGstSection) {
      return errors;
    }

    if (!gstNumber) {
      errors.gstNumber = "GST number is required.";
    } else if (!GST_REGEX.test(gstNumber)) {
      errors.gstNumber = "Invalid GST format. Example: 22ABCDE1234F1Z5.";
    }

    if (!panCardNumber) {
      errors.panCardNumber = "PAN number is required.";
    } else if (!PAN_REGEX.test(panCardNumber)) {
      errors.panCardNumber = "Invalid PAN format. Example: ABCDE1234F.";
    }

    if (!legalName) {
      errors.legalName = "Legal name is required.";
    } else if (legalName.length < 2 || legalName.length > 120) {
      errors.legalName = "Legal name must be between 2 and 120 characters.";
    }

    if (tradeName && tradeName.length > 120) {
      errors.tradeName = "Trade name must be 120 characters or less.";
    }

    if (city && !CITY_REGEX.test(city)) {
      errors.city = "Enter a valid city name.";
    }

    if (state && !INDIAN_STATES.includes(state)) {
      errors.state = "Please select a valid state from the list.";
    }

    if (pincode && !/^\d{6}$/.test(pincode)) {
      errors.pincode = "GST pincode must be exactly 6 digits.";
    }

    if (!panCardFile && !hasExistingGst) {
      errors.panCardFileName = "PAN card image is required.";
    }

    if (gstCertificateFile) {
      const fileError = validateImageFile(gstCertificateFile);
      if (fileError) {
        errors.gstCertificateFileName = fileError;
      }
    }

    if (panCardFile) {
      const fileError = validateImageFile(panCardFile);
      if (fileError) {
        errors.panCardFileName = fileError;
      }
    }

    return errors;
  };

  const validatePasswordForm = () => {
    const errors: FieldErrors = {};
    const currentPassword = passwordForm.currentPassword;
    const newPassword = passwordForm.newPassword;
    const confirmPassword = passwordForm.confirmPassword;

    if (!currentPassword) {
      errors.currentPassword = "Current password is required.";
    }

    if (!newPassword) {
      errors.newPassword = "New password is required.";
    } else if (!PASSWORD_REGEX.test(newPassword)) {
      errors.newPassword =
        "Password must be at least 6 characters with 1 letter, 1 number and 1 special character.";
    }

    if (!confirmPassword) {
      errors.confirmPassword = "Confirm password is required.";
    } else if (newPassword !== confirmPassword) {
      errors.confirmPassword = "New password and confirm password do not match.";
    }

    if (
      currentPassword &&
      newPassword &&
      currentPassword === newPassword &&
      !errors.newPassword
    ) {
      errors.newPassword = "New password must be different from old password.";
    }

    return errors;
  };

  const handleProfileSave = async () => {
    setProfileError("");
    setPersonalFieldErrors({});

    const errors = validatePersonalForm();
    if (Object.keys(errors).length > 0) {
      setPersonalFieldErrors(errors);
      const message = getFirstErrorMessage(errors) || "Please fix personal details errors.";
      setProfileError(message);
      markError(message);
      return false;
    }

    const name = profileForm.name.trim();
    const phone = profileForm.phone_number.trim();

    try {
      await updateProfile({ name, phoneNumber: phone });
      markSuccess("Personal details saved successfully.");
      return true;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to save personal details.";
      setProfileError(message);
      markError(message);
      return false;
    }
  };

  const handleAddressSave = async () => {
    setProfileError("");
    setAddressFieldErrors({});

    const errors = validateAddressForm();
    if (Object.keys(errors).length > 0) {
      setAddressFieldErrors(errors);
      const message = getFirstErrorMessage(errors) || "Please fix address errors.";
      setProfileError(message);
      markError(message);
      return false;
    }

    const addressLine1 = addressForm.addressLine1.trim();
    const addressLine2 = addressForm.addressLine2.trim();
    const pincode = addressForm.pincode.trim();
    const city = addressForm.city.trim();
    const state = addressForm.state.trim();

    try {
      await updateProfile({
        name: profileForm.name.trim(),
        phoneNumber: profileForm.phone_number.trim(),
        addressLine1,
        addressLine2,
        pincode,
        city,
        state,
      });
      markSuccess("Address details saved successfully.");
      return true;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to save address details.";
      setProfileError(message);
      markError(message);
      return false;
    }
  };

  const handleBankSave = async () => {
    setBankError("");
    setBankFieldErrors({});

    const errors = validateBankForm();
    if (Object.keys(errors).length > 0) {
      setBankFieldErrors(errors);
      const message = getFirstErrorMessage(errors) || "Please fix bank details errors.";
      setBankError(message);
      markError(message);
      return false;
    }

    const payload = new FormData();
    payload.append("holderName", bankForm.accountHolderName.trim());
    payload.append("accountNumber", bankForm.bankAccountNumber.trim());
    payload.append("ifsc", bankForm.ifscCode.trim().toUpperCase());

    if (bankForm.accountHolderEmail.trim()) {
      payload.append("holderEmail", bankForm.accountHolderEmail.trim());
    }
    if (bankForm.bankName.trim()) {
      payload.append("bankName", bankForm.bankName.trim());
    }
    if (bankProofFile) {
      payload.append("bankDetailProof", bankProofFile);
    }

    try {
      if (hasExistingBank) {
        await updateBank(payload);
      } else {
        await createBank(payload);
      }
      setBankProofFile(null);
      markSuccess("Bank account details saved successfully.");
      return true;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to save bank details.";
      setBankError(message);
      markError(message);
      return false;
    }
  };

  const handleGstSave = async () => {
    setGstError("");
    setGstFieldErrors({});
    const skipOptionalGstSection =
      !hasExistingGst &&
      !gstForm.gstNumber.trim() &&
      !gstForm.panCardNumber.trim() &&
      !gstForm.tradeName.trim() &&
      !gstCertificateFile &&
      !panCardFile;

    if (skipOptionalGstSection) {
      return true;
    }

    const errors = validateGstForm();
    if (Object.keys(errors).length > 0) {
      setGstFieldErrors(errors);
      const message = getFirstErrorMessage(errors) || "Please fix GST details errors.";
      setGstError(message);
      markError(message);
      return false;
    }

    const payload = new FormData();
    payload.append("gstNumber", gstForm.gstNumber.trim().toUpperCase());
    payload.append("panCardNumber", gstForm.panCardNumber.trim().toUpperCase());
    payload.append("legalName", gstForm.legalName.trim());
    if (gstForm.tradeName.trim()) {
      payload.append("tradeName", gstForm.tradeName.trim());
    }

    if (gstCertificateFile) {
      payload.append("gstCertificate", gstCertificateFile);
    }
    if (panCardFile) {
      payload.append("panCardNumberImage", panCardFile);
    }

    try {
      if (hasExistingGst) {
        await updateGst(payload);
      } else {
        await createGst(payload);
      }
      setGstCertificateFile(null);
      setPanCardFile(null);
      markSuccess("GST details saved successfully.");
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to save GST details.";
      setGstError(message);
      markError(message);
      return false;
    }
  };

  const handlePasswordSave = async () => {
    setPasswordError("");
    setPasswordFieldErrors({});

    const errors = validatePasswordForm();
    if (Object.keys(errors).length > 0) {
      setPasswordFieldErrors(errors);
      const message = getFirstErrorMessage(errors) || "Please fix password errors.";
      setPasswordError(message);
      markError(message);
      return false;
    }

    try {
      await changePassword({
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
        confirmPassword: passwordForm.confirmPassword,
      });
      setPasswordForm({
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
      });
      setPasswordVisibility({
        currentPassword: false,
        newPassword: false,
        confirmPassword: false,
      });
      markSuccess("Password changed successfully.");
      return true;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to change password.";
      setPasswordError(message);
      markError(message);
      return false;
    }
  };

  const saveAllKycSections = async () => {
    const orderedSections: TabKey[] = ["personal", "address", "gst", "bank"];
    for (const section of orderedSections) {
      const saved =
        section === "personal"
          ? await handleProfileSave()
          : section === "address"
          ? await handleAddressSave()
          : section === "gst"
          ? await handleGstSave()
          : await handleBankSave();

      if (!saved) {
        setActiveTab(section);
        return false;
      }
    }

    return true;
  };

  const handleSaveAndSubmitKyc = async () => {
    const isReadyForKycSubmit =
      sectionCompletion.personal &&
      sectionCompletion.address &&
      sectionCompletion.gst &&
      sectionCompletion.bank;

    if (!isReadyForKycSubmit) {
      markError("Please complete all required sections before submitting KYC.");
      return;
    }

    const allSaved = await saveAllKycSections();
    if (!allSaved) {
      markError("Please fix the highlighted section and save again.");
      return;
    }

    try {
      const response = (await submitDropshipperKyc()) as {
        message?: string;
        data?: { status?: string };
      };

      const status = String(response?.data?.status || "").toLowerCase();
      if (status === "pending") {
        markSuccess("KYC submitted successfully. Please wait for super admin approval.");
      } else if (status === "verified") {
        markSuccess("Your KYC is already verified.");
      } else {
        markSuccess(response?.message || "KYC submitted successfully.");
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to submit KYC.";
      markError(message);
    }
  };

  const saveCurrentSection = async () => {
    if (activeTab === "personal") return handleProfileSave();
    if (activeTab === "address") return handleAddressSave();
    if (activeTab === "gst") return handleGstSave();
    if (activeTab === "bank") return handleBankSave();
    return handlePasswordSave();
  };

  const goToTab = (tab: TabKey) => {
    const targetIndex = TABS.findIndex((section) => section.key === tab);
    if (targetIndex > activeIndex && !sectionCompletion[activeTab]) {
      markError("Please complete the current section before moving to the next one.");
      return;
    }

    clearSectionErrors();
    setSaveNotice(null);
    setActiveTab(tab);
  };

  const goNext = () => {
    if (!sectionCompletion[activeTab]) {
      markError("Please complete the current section before moving to the next one.");
      return;
    }

    if (activeIndex < TABS.length - 1) {
      goToTab(TABS[activeIndex + 1].key);
    }
  };

  const goPrev = () => {
    if (activeIndex > 0) {
      goToTab(TABS[activeIndex - 1].key);
    }
  };

  const handleSaveAndNext = async () => {
    const saved = await saveCurrentSection();
    if (saved && activeIndex < TABS.length - 1) {
      goNext();
    }
  };

  const isBankSaving = isCreatingBank || isUpdatingBank;
  const isGstSaving = isCreatingGst || isUpdatingGst;

  const isSectionSaving =
    activeTab === "personal" || activeTab === "address"
      ? isProfileSaving
      : activeTab === "gst"
      ? isGstSaving
      : activeTab === "bank"
      ? isBankSaving
      : isChangingPassword;

  const sectionCompletion: Record<TabKey, boolean> = {
    personal:
      NAME_REGEX.test(profileForm.name.trim()) &&
      EMAIL_REGEX.test(profileForm.email.trim()) &&
      PHONE_REGEX.test(profileForm.phone_number.trim()),
    address:
      addressForm.addressLine1.trim().length >= 5 &&
      /^\d{6}$/.test(addressForm.pincode.trim()) &&
      CITY_REGEX.test(addressForm.city.trim()) &&
      INDIAN_STATES.includes(addressForm.state.trim()),
    gst: true,
    bank:
      (!isKycRejected && hasExistingBank) ||
      (NAME_REGEX.test(bankForm.accountHolderName.trim()) &&
        BANK_ACCOUNT_REGEX.test(bankForm.bankAccountNumber.trim()) &&
        IFSC_REGEX.test(bankForm.ifscCode.trim().toUpperCase()) &&
        bankForm.proofFileName !== NO_FILE),
    password: true,
  };

  const allKycSectionsComplete =
    sectionCompletion.personal &&
    sectionCompletion.address &&
    sectionCompletion.gst &&
    sectionCompletion.bank;
  const isKycPending = currentKycStatus === "pending";
  const isKycVerified = currentKycStatus === "verified";
  const showSaveAndSubmitAction =
    allKycSectionsComplete && !isKycPending && !isKycVerified;
  const shouldShowKycAction =
    showSaveAndSubmitAction || isKycPending || isKycVerified;
  const canSubmitKycNow = showSaveAndSubmitAction && !isSubmittingKyc;
  const kycActionLabel = isSubmittingKyc
    ? "Submitting..."
    : isKycVerified
    ? "KYC Approved"
    : isKycPending
    ? "KYC Submitted"
    : isKycRejected
    ? "Save & Resubmit KYC"
    : "Save & Submit KYC";

  const progressSections = TABS;
  const completedSections = progressSections.filter(
    (section) => sectionCompletion[section.key],
  ).length;

  const activeSection = TABS[activeIndex];

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 px-4 py-4 backdrop-blur sm:px-6">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="rounded-md p-1 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
              onClick={() => history.back()}
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-lg font-semibold text-slate-900">Profile Settings</h1>
              <p className="text-xs text-slate-500">Configure your business account and compliance details</p>
            </div>
          </div>
          <Badge variant="secondary" className="hidden sm:inline-flex">
            {completedSections}/{progressSections.length} sections completed
          </Badge>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Setup Progress</p>
            <p className="mt-1 text-sm text-slate-600">Complete all sections to fully activate account operations.</p>

            <div className="mt-4 space-y-2">
              {TABS.map((section, index) => {
                const isActive = section.key === activeTab;
                const isComplete = sectionCompletion[section.key];

                return (
                  <button
                    key={section.key}
                    type="button"
                    onClick={() => goToTab(section.key)}
                    className={`w-full rounded-xl border px-3 py-3 text-left transition-colors ${
                      isActive
                        ? "border-blue-300 bg-blue-50"
                        : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-slate-500">SECTION {index + 1}</p>
                        <p className="mt-0.5 text-sm font-semibold text-slate-800">{section.label}</p>
                      </div>
                      {isComplete ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-600" />
                      ) : (
                        <Circle className="mt-0.5 h-4 w-4 text-slate-400" />
                      )}
                    </div>
                    <p className="mt-2 text-xs text-slate-500">{section.description}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        <main className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-slate-700">
                {activeSection.icon}
                <div>
                  <p className="text-sm font-semibold text-slate-900">{activeSection.label}</p>
                  <p className="text-xs text-slate-500">{activeSection.description}</p>
                </div>
              </div>
              <Badge
                className={sectionCompletion[activeTab] ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}
              >
                {sectionCompletion[activeTab] ? "Completed" : "Pending"}
              </Badge>
            </div>
          </div>

          {saveNotice && (
            <div
              className={`rounded-xl border px-4 py-3 text-sm ${
                saveNotice.type === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-red-200 bg-red-50 text-red-700"
              }`}
            >
              {saveNotice.message}
            </div>
          )}

          {activeTab === "personal" && (
            <PersonalPanel
              formData={profileForm}
              onChange={(data) => {
                setProfileForm(data);
                setPersonalFieldErrors({});
                setProfileError("");
              }}
              fieldErrors={personalFieldErrors}
              error={profileError}
            />
          )}

          {activeTab === "address" && (
            <AddressPanel
              formData={addressForm}
              onChange={(data) => {
                setAddressForm(data);
                setAddressFieldErrors({});
                setProfileError("");
              }}
              fieldErrors={addressFieldErrors}
              error={profileError}
            />
          )}

          {activeTab === "gst" && (
            <GstPanel
              formData={gstForm}
              onChange={(data) => {
                setGstForm(data);
                setGstFieldErrors({});
                setGstError("");
              }}
              error={gstError}
              fieldErrors={gstFieldErrors}
              gstFileInputRef={gstFileInputRef}
              panFileInputRef={panFileInputRef}
              onGstFileChange={(file) => {
                setGstCertificateFile(file);
                setGstForm((prev) => ({ ...prev, gstCertificateFileName: file.name }));
                setGstFieldErrors((prev) => ({ ...prev, gstCertificateFileName: "" }));
              }}
              onPanFileChange={(file) => {
                setPanCardFile(file);
                setGstForm((prev) => ({ ...prev, panCardFileName: file.name }));
                setGstFieldErrors((prev) => ({ ...prev, panCardFileName: "" }));
              }}
            />
          )}

          {activeTab === "bank" && (
            <BankPanel
              formData={bankForm}
              onChange={(data) => {
                setBankForm(data);
                setBankFieldErrors({});
                setBankError("");
              }}
              error={bankError}
              fieldErrors={bankFieldErrors}
              fileInputRef={bankFileInputRef}
              onFileChange={(file) => {
                setBankProofFile(file);
                setBankForm((prev) => ({ ...prev, proofFileName: file.name }));
                setBankFieldErrors((prev) => ({ ...prev, proofFileName: "" }));
              }}
            />
          )}

          {activeTab === "password" && (
            <ChangePasswordPanel
              formData={passwordForm}
              onChange={(data) => {
                setPasswordForm(data);
                setPasswordFieldErrors({});
                setPasswordError("");
              }}
              fieldErrors={passwordFieldErrors}
              error={passwordError}
              isSubmitting={isChangingPassword}
              visibility={passwordVisibility}
              onToggleVisibility={(field) =>
                setPasswordVisibility((prev) => ({ ...prev, [field]: !prev[field] }))
              }
              onBack={goPrev}
              onSubmit={saveCurrentSection}
            />
          )}

          {activeTab !== "password" && (
            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="gap-1.5"
                    onClick={goPrev}
                    disabled={activeIndex === 0}
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Previous Section
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {shouldShowKycAction ? (
                    <Button
                      type="button"
                      className="gap-1.5 bg-blue-600 text-white hover:bg-blue-700"
                      onClick={handleSaveAndSubmitKyc}
                      disabled={isSubmittingKyc || isKycPending || isKycVerified || !canSubmitKycNow}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {kycActionLabel}
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      className="gap-1.5 bg-blue-600 text-white hover:bg-blue-700"
                      onClick={handleSaveAndNext}
                      disabled={isSectionSaving}
                    >
                      <Save className="h-4 w-4" />
                      {isSectionSaving ? "Saving..." : "Save & Continue"}
                      {!isSectionSaving && activeIndex < TABS.length - 1 && (
                        <ChevronRight className="h-4 w-4" />
                      )}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

export default UserProfilePage;