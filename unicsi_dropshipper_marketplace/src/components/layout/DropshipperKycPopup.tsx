"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AlertCircle, Clock3, ShieldCheck, X, XCircle } from "lucide-react";
import { useDropshipperKycStatus } from "@/hooks/useDropshipperKycStatus";
import { DROPSHIPPER_KYC_BLOCKED_EVENT } from "@/lib/api-client";

type Props = {
  enabled?: boolean;
};

export function DropshipperKycPopup({ enabled = true }: Props) {
  const { data, isLoading, isError, refetch } = useDropshipperKycStatus(enabled);
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const [blockedMessage, setBlockedMessage] = useState<string>("");
  const [actionAttemptNonce, setActionAttemptNonce] = useState(0);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return undefined;

    const onKycBlocked = (event: Event) => {
      const detail = (event as CustomEvent<any>).detail || {};
      const messageFromAction = String(
        detail?.error || detail?.message || "",
      ).trim();

      if (messageFromAction) {
        setBlockedMessage(messageFromAction);
      }
      setDismissedKey(null);
      setActionAttemptNonce((prev) => prev + 1);
      void refetch();
    };

    window.addEventListener(DROPSHIPPER_KYC_BLOCKED_EVENT, onKycBlocked);
    return () => {
      window.removeEventListener(DROPSHIPPER_KYC_BLOCKED_EVENT, onKycBlocked);
    };
  }, [enabled, refetch]);

  useEffect(() => {
    if (data?.status === "verified") {
      setBlockedMessage("");
    }
  }, [data?.status]);

  const viewModel = useMemo(() => {
    if (!data) return null;

    if (data.status === "verified") {
      return null;
    }

    if (data.status === "pending") {
      return {
        status: data.status,
        title: "KYC Pending Review",
        description:
          blockedMessage ||
          "Your KYC has been submitted. Super admin approval is pending.",
        icon: <Clock3 className="h-5 w-5 text-amber-600" />,
        ctaLabel: "View KYC Profile",
      };
    }

    if (data.status === "rejected") {
      const reason = data.rejectionReason?.trim();
      return {
        status: data.status,
        title: "KYC Rejected",
        description:
          blockedMessage ||
          (reason
            ? `Reason: ${reason}. Please update your documents in Profile and resubmit KYC.`
            : "Your KYC was rejected. Please update your documents in Profile and resubmit."),
        icon: <XCircle className="h-5 w-5 text-red-600" />,
        ctaLabel: "Resubmit KYC",
      };
    }

    return {
      status: "incomplete" as const,
      title: "KYC Not Complete",
      description:
        blockedMessage ||
        "Some functionalities are currently unavailable. Please complete your verification to unlock full access.",
      icon: <AlertCircle className="h-5 w-5 text-red-600" />,
      ctaLabel: "Complete KYC",
    };
  }, [blockedMessage, data]);

  const popupKey = useMemo(() => {
    if (!data || !viewModel) return null;
    return `${data.status}:${data.rejectionReason || ""}:${data.submittedAt || ""}:${actionAttemptNonce}`;
  }, [actionAttemptNonce, data, viewModel]);

  useEffect(() => {
    if (!popupKey) {
      setDismissedKey(null);
      return;
    }
    if (dismissedKey && dismissedKey !== popupKey) {
      setDismissedKey(null);
    }
  }, [popupKey, dismissedKey]);

  if (!enabled || isLoading || isError || !viewModel || !popupKey) {
    return null;
  }

  if (dismissedKey === popupKey) {
    return null;
  }

  return (
    <div className="fixed right-4 top-4 z-50 w-[min(92vw,420px)] rounded-xl border border-red-200 bg-white shadow-xl">
      <div className="flex items-start gap-3 p-4 pr-11">
        <div className="mt-0.5">{viewModel.icon}</div>
        <div className="space-y-1">
          <p className="text-sm font-semibold text-slate-900">{viewModel.title}</p>
          <p className="text-sm text-slate-700">{viewModel.description}</p>
          <Link
            href="/marketplace/profile"
            className="mt-2 inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {viewModel.ctaLabel}
          </Link>
        </div>
      </div>

      <button
        type="button"
        aria-label="Dismiss KYC popup"
        onClick={() => setDismissedKey(popupKey)}
        className="absolute right-2 top-2 rounded p-1 text-red-600 hover:bg-red-50"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
