"use client";

import { useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AlertCircle, CheckCircle, Clock3, XCircle } from "lucide-react";
import type { DropshipperKycDocument } from "@/hooks/useDropshipperKycVerifications";

interface Props {
  document: DropshipperKycDocument | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onVerify: (userId: string) => Promise<void>;
  onReject: (userId: string, reason: string) => Promise<void>;
  loading: boolean;
}

const getStatusBadge = (status: DropshipperKycDocument["status"]) => {
  if (status === "verified") {
    return {
      icon: <CheckCircle className="h-4 w-4 text-green-600" />,
      badge: "default" as const,
    };
  }
  if (status === "rejected") {
    return {
      icon: <XCircle className="h-4 w-4 text-red-600" />,
      badge: "destructive" as const,
    };
  }
  if (status === "pending") {
    return {
      icon: <Clock3 className="h-4 w-4 text-amber-600" />,
      badge: "outline" as const,
    };
  }
  return {
    icon: <AlertCircle className="h-4 w-4 text-slate-500" />,
    badge: "secondary" as const,
  };
};

const sanitizeFilename = (value: string) =>
  String(value || "")
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, "_")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 120);

const deriveExtensionFromUrl = (url: string) => {
  try {
    const parsedUrl = new URL(url);
    const path = parsedUrl.pathname || "";
    const lastDot = path.lastIndexOf(".");
    if (lastDot < 0) return ".jpg";
    const ext = path.slice(lastDot).toLowerCase();
    return /^\.[a-z0-9]{2,6}$/.test(ext) ? ext : ".jpg";
  } catch {
    return ".jpg";
  }
};

export function DropshipperKycDocumentModal({
  document,
  open,
  onOpenChange,
  onVerify,
  onReject,
  loading,
}: Props) {
  const [rejectionReason, setRejectionReason] = useState("");
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<"verify" | "reject" | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  const statusUi = useMemo(
    () => getStatusBadge(document?.status || "incomplete"),
    [document?.status],
  );

  if (!document) return null;

  const canReview = document.status === "pending";

  const handleDownloadDocument = async (
    fileUrl: string,
    fileLabel: string,
    key: string,
  ) => {
    if (!fileUrl) return;

    const safeBaseName = sanitizeFilename(
      `${document.dropshipperName || "dropshipper"}_${fileLabel || "document"}`,
    );
    const extension = deriveExtensionFromUrl(fileUrl);
    const finalFilename = safeBaseName.endsWith(extension)
      ? safeBaseName
      : `${safeBaseName}${extension}`;

    setDownloadingKey(key);
    try {
      const response = await fetch(fileUrl, { credentials: "omit" });
      if (!response.ok) throw new Error("Unable to fetch document");

      const blob = await response.blob();
      const objectUrl = window.URL.createObjectURL(blob);
      const domDocument = window.document;
      const link = domDocument.createElement("a");
      link.href = objectUrl;
      link.download = finalFilename;
      domDocument.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(objectUrl);
    } catch {
      const domDocument = window.document;
      const fallbackLink = domDocument.createElement("a");
      fallbackLink.href = fileUrl;
      fallbackLink.download = finalFilename;
      fallbackLink.target = "_blank";
      fallbackLink.rel = "noopener noreferrer";
      domDocument.body.appendChild(fallbackLink);
      fallbackLink.click();
      fallbackLink.remove();
    } finally {
      setDownloadingKey(null);
    }
  };

  const openConfirmation = (action: "verify" | "reject") => {
    setPendingAction(action);
    setConfirmOpen(true);
  };

  const handleConfirmAction = async () => {
    if (pendingAction === "verify") {
      await onVerify(document.userId);
      setConfirmOpen(false);
      setPendingAction(null);
      onOpenChange(false);
      return;
    }

    if (pendingAction === "reject") {
      const reason = rejectionReason.trim();
      if (!reason) return;
      await onReject(document.userId, reason);
      setConfirmOpen(false);
      setPendingAction(null);
      setRejectionReason("");
      setShowRejectForm(false);
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] max-w-5xl flex-col gap-0 overflow-hidden p-0">
        <div className="shrink-0 border-b px-6 py-4">
          <DialogHeader className="space-y-2 text-left">
            <DialogTitle className="flex items-center gap-2">
              {statusUi.icon}
              <span>{document.dropshipperName}</span>
            </DialogTitle>
            <DialogDescription>
              Dropshipper KYC verification and document review
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-4">
          <div className="grid grid-cols-1 gap-4 rounded-lg border bg-slate-50 p-4 sm:grid-cols-2">
            <div>
              <p className="text-xs text-muted-foreground">Email</p>
              <p className="font-medium [overflow-wrap:anywhere]">{document.email}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Phone</p>
              <p className="font-medium">{document.phone}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Account Status</p>
              <Badge variant="outline" className="mt-1">
                {document.accountStatus}
              </Badge>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">KYC Status</p>
              <div className="mt-1 flex items-center gap-2">
                {statusUi.icon}
                <Badge variant={statusUi.badge}>{document.status}</Badge>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-base font-semibold">GST Documents</h3>
            {document.gstDetails ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="rounded-lg border p-3">
                  <p className="mb-2 text-sm font-medium">GST Certificate</p>
                  <button
                    type="button"
                    onClick={() =>
                      document.gstDetails?.gst_image
                        ? handleDownloadDocument(
                            document.gstDetails.gst_image,
                            "gst_certificate",
                            "gst_certificate",
                          )
                        : undefined
                    }
                    disabled={!document.gstDetails?.gst_image || downloadingKey === "gst_certificate"}
                    className="mb-2 flex h-32 w-full items-center justify-center overflow-hidden rounded bg-muted disabled:cursor-not-allowed"
                    title={
                      document.gstDetails?.gst_image
                        ? "Click to download GST certificate"
                        : "No image available"
                    }
                  >
                    {document.gstDetails.gst_image ? (
                      <img
                        src={document.gstDetails.gst_image}
                        alt="GST Certificate"
                        className="h-full w-full object-contain transition-transform duration-200 hover:scale-[1.02]"
                      />
                    ) : (
                      <p className="text-xs text-muted-foreground">No image</p>
                    )}
                  </button>
                  <p className="text-xs text-muted-foreground">GST Number</p>
                  <p className="text-sm font-medium [overflow-wrap:anywhere]">
                    {document.gstDetails.gst_number || "N/A"}
                  </p>
                </div>

                <div className="rounded-lg border p-3">
                  <p className="mb-2 text-sm font-medium">PAN Image</p>
                  <button
                    type="button"
                    onClick={() =>
                      document.gstDetails?.pan_image
                        ? handleDownloadDocument(
                            document.gstDetails.pan_image,
                            "pan_image",
                            "pan_image",
                          )
                        : undefined
                    }
                    disabled={!document.gstDetails?.pan_image || downloadingKey === "pan_image"}
                    className="mb-2 flex h-32 w-full items-center justify-center overflow-hidden rounded bg-muted disabled:cursor-not-allowed"
                    title={
                      document.gstDetails?.pan_image
                        ? "Click to download PAN image"
                        : "No image available"
                    }
                  >
                    {document.gstDetails.pan_image ? (
                      <img
                        src={document.gstDetails.pan_image}
                        alt="PAN"
                        className="h-full w-full object-contain transition-transform duration-200 hover:scale-[1.02]"
                      />
                    ) : (
                      <p className="text-xs text-muted-foreground">No image</p>
                    )}
                  </button>
                  <p className="text-xs text-muted-foreground">PAN Number</p>
                  <p className="text-sm font-medium [overflow-wrap:anywhere]">
                    {document.gstDetails.pan_number || "N/A"}
                  </p>
                </div>

                <div className="rounded-lg border p-3">
                  <p className="mb-2 text-sm font-medium">Legal Name</p>
                  <p className="text-sm font-medium [overflow-wrap:anywhere]">
                    {document.gstDetails.gst_name || "N/A"}
                  </p>
                </div>
              </div>
            ) : (
              <p className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                GST details not submitted.
              </p>
            )}
          </div>

          <div className="space-y-3">
            <h3 className="text-base font-semibold">Bank Documents</h3>
            {document.bankDetails ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="rounded-lg border p-3">
                  <p className="mb-2 text-sm font-medium">Bank Proof</p>
                  <button
                    type="button"
                    onClick={() =>
                      document.bankDetails?.bank_detail_proof
                        ? handleDownloadDocument(
                            document.bankDetails.bank_detail_proof,
                            "bank_proof",
                            "bank_proof",
                          )
                        : undefined
                    }
                    disabled={!document.bankDetails?.bank_detail_proof || downloadingKey === "bank_proof"}
                    className="mb-2 flex h-32 w-full items-center justify-center overflow-hidden rounded bg-muted disabled:cursor-not-allowed"
                    title={
                      document.bankDetails?.bank_detail_proof
                        ? "Click to download bank proof"
                        : "No image available"
                    }
                  >
                    {document.bankDetails.bank_detail_proof ? (
                      <img
                        src={document.bankDetails.bank_detail_proof}
                        alt="Bank Proof"
                        className="h-full w-full object-contain transition-transform duration-200 hover:scale-[1.02]"
                      />
                    ) : (
                      <p className="text-xs text-muted-foreground">No image</p>
                    )}
                  </button>
                </div>

                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">Holder Name</p>
                  <p className="mb-2 text-sm font-medium [overflow-wrap:anywhere]">
                    {document.bankDetails.account_holder_name || "N/A"}
                  </p>
                  <p className="text-xs text-muted-foreground">Account Number</p>
                  <p className="text-sm font-medium [overflow-wrap:anywhere]">
                    {document.bankDetails.account_number || "N/A"}
                  </p>
                </div>

                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">IFSC</p>
                  <p className="mb-2 text-sm font-medium">
                    {document.bankDetails.ifsc_code || "N/A"}
                  </p>
                  <p className="text-xs text-muted-foreground">Bank Name</p>
                  <p className="text-sm font-medium [overflow-wrap:anywhere]">
                    {document.bankDetails.bank_name || "N/A"}
                  </p>
                </div>
              </div>
            ) : (
              <p className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                Bank details not submitted.
              </p>
            )}
          </div>

          {document.rejectionReason ? (
            <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              <p className="font-semibold">Rejection Reason</p>
              <p className="mt-1 [overflow-wrap:anywhere]">{document.rejectionReason}</p>
            </div>
          ) : null}

          {showRejectForm && canReview ? (
            <div className="space-y-2 rounded border border-red-200 bg-red-50 p-3">
              <p className="text-sm font-semibold text-red-800">
                Reject with reason
              </p>
              <Textarea
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="Enter rejection reason..."
                className="min-h-24"
              />
            </div>
          ) : null}
        </div>

        {canReview ? (
          <div className="shrink-0 border-t px-6 py-4">
            <div className="flex flex-wrap justify-end gap-2">
              {!showRejectForm ? (
                <>
                  <Button
                    variant="outline"
                    onClick={() => setShowRejectForm(true)}
                    disabled={loading}
                  >
                    Reject
                  </Button>
                  <Button
                    className="bg-green-600 hover:bg-green-700"
                    onClick={() => openConfirmation("verify")}
                    disabled={loading}
                  >
                    Verify & Approve
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    variant="outline"
                    onClick={() => setShowRejectForm(false)}
                    disabled={loading}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="destructive"
                    onClick={() => openConfirmation("reject")}
                    disabled={!rejectionReason.trim() || loading}
                  >
                    Confirm Reject
                  </Button>
                </>
              )}
            </div>
          </div>
        ) : null}
      </DialogContent>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingAction === "verify" ? "Approve KYC?" : "Reject KYC?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingAction === "verify"
                ? "Yes dabane par KYC approve ho jayega."
                : "Yes dabane par KYC reject ho jayega."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={loading}>No</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmAction} disabled={loading}>
              Yes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}