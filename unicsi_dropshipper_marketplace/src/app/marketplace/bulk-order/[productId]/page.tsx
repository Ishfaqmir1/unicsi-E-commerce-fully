"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams, useParams } from "next/navigation";
import { useGetProductById } from "@/hooks/marketplace/useProduct";
import {
  CheckCircle2,
  CreditCard,
  IndianRupee,
  MapPin,
  Package,
  ReceiptText,
  ShieldCheck,
  Upload,
  User,
  WalletCards,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useOrder } from "@/hooks/useOrder";
import { useAdminBankDetails } from "@/hooks/useAdminBankDetail";

const MOQ = 10;
const DEFAULT_MARGIN = 8;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LEGACY_PRODUCT_ID_MAP: Record<string, string> = {
  "1": "8f7b8d8f-3c2f-4d7a-9c2a-4c8f9d24a101",
  "2": "2c3de35c-7e1e-4b0c-b82f-3e5957d9b202",
  "3": "b9b64e2e-2c94-4e31-8f09-12e41b16c303",
  "4": "4d90f6d3-c8f9-45f8-a9bd-7dd8f4c4d404",
};

const PAYMENT_MODE_OPTIONS = [
  { value: "UPI", label: "UPI" },
  { value: "BANK_TRANSFER", label: "Bank Transfer" },
  { value: "NEFT", label: "NEFT" },
  { value: "RTGS", label: "RTGS" },
  { value: "IMPS", label: "IMPS" },
];

function BulkOrderPageContent() {
  const { createBulkOrder } = useOrder();
  const searchParams = useSearchParams();
  const params = useParams();

  // ── Product ID: path segment > query param ──────────────────────────────
  const pathProductId = (params?.productId || params?.id || "") as string;
  const rawProductId =
    pathProductId ||
    searchParams.get("productId") ||
    searchParams.get("id") ||
    "";
  const productId =
    LEGACY_PRODUCT_ID_MAP[rawProductId.trim()] || rawProductId.trim();
  const isValidProductId = UUID_REGEX.test(productId);
  const productIdDisplay = productId || "N/A";

  // ── Fetch product from API ───────────────────────────────────────────────
  const { data: productData, isLoading: isProductLoading } =
    useGetProductById(productId);
  const product = productData?.data;

  // ── Prefill name from API title ──────────────────────────────────────────
  const productName =
    product?.title ||
    searchParams.get("productName") ||
    "Selected Marketplace Product";

  // ── Admin bank details ───────────────────────────────────────────────────
  const {
    data: adminBankDetailsResponse,
    isLoading: isAdminBankLoading,
    error: adminBankError,
  } = useAdminBankDetails();

  // ── Form state ───────────────────────────────────────────────────────────
  const [quantity, setQuantity] = useState(MOQ);
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [paymentMode, setPaymentMode] = useState("");
  const [transactionId, setTransactionId] = useState("");
  const [paymentScreenshot, setPaymentScreenshot] = useState<File | null>(null);

  // ── UI state ─────────────────────────────────────────────────────────────
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isOrderPlacedModalOpen, setIsOrderPlacedModalOpen] = useState(false);
  const [orderError, setOrderError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [gstNumber, setGstNumber] = useState("");
  const [tradeName, setTradeName] = useState("");

  // ── Admin payment details ────────────────────────────────────────────────
  const adminPaymentDetails = useMemo(() => {
    const data = adminBankDetailsResponse?.data;
    const companyBank = data?.companyBankDetails || data;
    return {
      upiId: companyBank?.upi_id ?? companyBank?.upiId ?? "Not available",
      accountName:
        companyBank?.account_holder_name ??
        companyBank?.accountHolderName ??
        "Not available",
      accountNumber:
        companyBank?.account_number ??
        companyBank?.accountNumber ??
        "Not available",
      ifsc: companyBank?.ifsc_code ?? companyBank?.ifscCode ?? "Not available",
      bankName:
        companyBank?.bank_name ?? companyBank?.bankName ?? "Not available",
      qrCode: companyBank?.qr_code ?? companyBank?.qrCode ?? "",
    };
  }, [adminBankDetailsResponse]);

  // ── Pricing ──────────────────────────────────────────────────────────────
  const pricing = useMemo(() => {
    const sellingPriceInput =
      (product?.bulk_price ? parseFloat(product.bulk_price) : 0) ||
      Number(searchParams.get("sellingPrice") || 100);

    const sellingPrice =
      Number.isFinite(sellingPriceInput) && sellingPriceInput > 0
        ? sellingPriceInput
        : 100;

    const supplierPrice = Math.max(1, sellingPrice - DEFAULT_MARGIN);
    const platformMargin = sellingPrice - supplierPrice;

    const productTotal = sellingPrice * quantity;

    const gstRate = Number(product?.gst_rate || 0.18); // default 18%
    const gstAmount = productTotal * gstRate;

    const totalAmount = productTotal + gstAmount;

    const supplierPayout = supplierPrice * quantity;
    const platformProfit = platformMargin * quantity;

    return {
      sellingPrice,
      supplierPrice,
      platformMargin,
      productTotal,
      gstRate,
      gstAmount,
      totalAmount,
      supplierPayout,
      platformProfit,
    };
  }, [quantity, product, searchParams]);

  // ── Guards ───────────────────────────────────────────────────────────────
  const isQuantityValid = quantity >= MOQ;

  // Step 1: can open the payment modal (all order details filled)
  const canOpenPaymentModal =
    isValidProductId &&
    isQuantityValid &&
    customerName.trim() !== "" &&
    phone.trim() !== "" &&
    deliveryAddress.trim() !== "" &&
    paymentMode !== "";

  // Step 2: can submit the final order (payment proof provided)
  const canSubmitOrder =
    canOpenPaymentModal &&
    transactionId.trim() !== "" &&
    paymentScreenshot !== null;

  // ── Final submission ─────────────────────────────────────────────────────
  const handleSubmitOrder = async () => {
    if (!canSubmitOrder || !paymentScreenshot) return;

    setOrderError("");
    setIsSubmitting(true);

    try {
      await createBulkOrder.mutateAsync({
        productId,
        quantity,
        customerName: customerName.trim(),
        customerPhone: phone.trim(),
        customerEmail: email.trim() || undefined,
        deliveryAddress: deliveryAddress.trim(),
        paymentMode,
        transactionReference: transactionId.trim(),
        amount: pricing.totalAmount,
        paymentScreenshot,
        gstNumber,
      });

      setIsPaymentModalOpen(false);
      setIsOrderPlacedModalOpen(true);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unable to create bulk order";
      setOrderError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="bg-slate-50/70 px-2 py-3 sm:px-3">
      <div className="mx-auto w-full max-w-7xl space-y-5">
        {/* ── Hero Banner ─────────────────────────────────────────────────── */}
        <section className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-sm">
          <div className="h-1.5 bg-linear-to-r from-[#0097b2] to-[#7ed957]" />
          <div className="p-4 sm:p-5">
            <p className="inline-flex items-center gap-2 rounded-full bg-[#e8fbff] px-3 py-1 text-xs font-bold uppercase tracking-wide text-[#007d96] ring-1 ring-[#0097b2]/10">
              <Package className="h-3.5 w-3.5" />
              Bulk order
            </p>
            <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
              Create Bulk Order
            </h1>
            <p className="mt-1 max-w-3xl text-sm text-slate-500">
              Add customer and payment details, then upload proof after transfer.
            </p>
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Product ID</p>
                <p className="mt-1 truncate text-sm font-bold text-slate-900">
                  {productIdDisplay !== "N/A"
                    ? `${productIdDisplay.slice(0, 8)}`
                    : "N/A"}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Product Name</p>
                <p className="mt-1 truncate text-sm font-bold text-slate-900">
                  {isProductLoading ? "Loading..." : productName}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Selling Price</p>
                <p className="mt-1 flex items-center gap-0.5 text-sm font-bold text-slate-900">
                  <IndianRupee className="w-4 h-4" strokeWidth={3} />
                  {isProductLoading
                    ? "..."
                    : pricing.sellingPrice.toLocaleString()}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ── Order Details Form ───────────────────────────────────────────── */}
        <section>
          <Card className="gap-0 overflow-hidden border-slate-200/80 shadow-sm">
            <CardHeader className="border-b border-slate-100 p-4 sm:p-5">
              <CardTitle className="flex items-center gap-2 text-base font-bold text-slate-950">
                <User className="h-4 w-4 text-[#0097b2]" />
                Order Details
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5 p-4 sm:p-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="quantity">Quantity (MOQ {MOQ})</Label>
                  <Input
                    id="quantity"
                    type="number"
                    min={MOQ}
                    value={quantity}
                    onChange={(e) => setQuantity(Number(e.target.value) || MOQ)}
                    className="focus-visible:ring-[#0097b2]/25"
                  />
                  {!isQuantityValid && (
                    <p className="text-xs font-medium text-red-600">
                      Minimum quantity is {MOQ}.
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="paymentMode">Payment Mode</Label>
                  <Select value={paymentMode} onValueChange={setPaymentMode}>
                    <SelectTrigger id="paymentMode" className="focus:ring-[#0097b2]/25">
                      <SelectValue placeholder="Select payment mode" />
                    </SelectTrigger>
                    <SelectContent>
                      {PAYMENT_MODE_OPTIONS.map((opt) => (
                        <SelectItem
                          key={opt.value}
                          value={opt.value.toLocaleLowerCase()}
                        >
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="customerName">Full Name</Label>
                  <Input
                    id="customerName"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Customer name"
                    className="focus-visible:ring-[#0097b2]/25"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="phone">Phone</Label>
                  <Input
                    id="phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Phone number"
                    className="focus-visible:ring-[#0097b2]/25"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="email">Email (Optional)</Label>
                  <Input
                    id="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email address"
                    className="focus-visible:ring-[#0097b2]/25"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="address" className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-[#0097b2]" />
                  Delivery Address
                </Label>
                <Textarea
                  id="address"
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder="House, street, city, state, pincode"
                  rows={4}
                  className="resize-none focus-visible:ring-[#0097b2]/25"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="gstNumber">GST Number</Label>
                <Input
                  id="gstNumber"
                  value={gstNumber}
                  onChange={(e) => setGstNumber(e.target.value)}
                  placeholder="GST number"
                  className="focus-visible:ring-[#0097b2]/25"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="tradeName">Trade Name</Label>
                <Input
                  id="tradeName"
                  value={tradeName}
                  onChange={(e) => setTradeName(e.target.value)}
                  placeholder="Business or trade name"
                  className="focus-visible:ring-[#0097b2]/25"
                />
              </div>

              {!isValidProductId && (
                <p className="rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-xs font-medium text-red-600">
                  Invalid product ID. Please open bulk order from a real product
                  card (GUID required).
                </p>
              )}

              <Button
                className="h-11 w-full cursor-pointer rounded-lg bg-linear-to-r from-[#0097b2] to-[#7ed957] text-sm font-bold text-white shadow-md shadow-[#0097b2]/20 transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={!canOpenPaymentModal}
                onClick={() => setIsPaymentModalOpen(true)}
              >
                <CreditCard className="h-4 w-4" />
                Proceed to Payment
              </Button>
            </CardContent>
          </Card>
        </section>

        {/* ── Pricing Summary Cards ────────────────────────────────────────── */}
        <section className="grid gap-4 lg:grid-cols-[1fr_1fr_1fr]">
          <Card className="gap-0 overflow-hidden border-slate-200/80 shadow-sm lg:col-span-2">
            <CardHeader className="border-b border-slate-100 p-4">
              <CardTitle className="flex items-center gap-2 text-base font-bold text-slate-950">
                <ReceiptText className="h-4 w-4 text-[#0097b2]" />
                Payment Summary
              </CardTitle>
            </CardHeader>

            <CardContent className="grid gap-4 p-4 sm:grid-cols-[240px_1fr]">
              <div className="rounded-xl bg-[#e8fbff] p-4 ring-1 ring-[#0097b2]/10">
                <p className="text-xs font-bold uppercase tracking-wide text-[#007d96]">
                  Customer Pays
                </p>
                <p className="mt-2 flex items-center text-3xl font-extrabold text-slate-950">
                  <IndianRupee className="h-6 w-6" strokeWidth={3} />
                  {pricing.totalAmount.toLocaleString()}
                </p>
              </div>

              <div className="grid gap-2 text-sm sm:grid-cols-2">
                <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                  <p className="text-xs font-semibold text-slate-500">Selling price</p>
                  <p className="mt-1 font-bold text-slate-900">
                    Rs {pricing.sellingPrice.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                  <p className="text-xs font-semibold text-slate-500">Quantity</p>
                  <p className="mt-1 font-bold text-slate-900">{quantity}</p>
                </div>
                <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                  <p className="text-xs font-semibold text-slate-500">Product total</p>
                  <p className="mt-1 font-bold text-slate-900">
                    Rs {pricing.productTotal.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                  <p className="text-xs font-semibold text-slate-500">
                    GST ({(pricing.gstRate * 100).toFixed(0)}%)
                  </p>
                  <p className="mt-1 font-bold text-slate-900">
                    Rs {pricing.gstAmount.toLocaleString()}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
          <div className="grid gap-3 rounded-xl border border-slate-200/80 bg-white p-4 text-sm shadow-sm">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#ebf8e5] text-[#2f9700]">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <div>
                <p className="font-bold text-slate-900">Admin verification</p>
                <p className="text-xs text-slate-500">Order starts after payment proof is checked.</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#e8fbff] text-[#007d96]">
                <WalletCards className="h-4 w-4" />
              </span>
              <div>
                <p className="font-bold text-slate-900">Payment proof needed</p>
                <p className="text-xs text-slate-500">Upload screenshot and transaction ID.</p>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* ── Payment Modal ──────────────────────────────────────────────────── */}
      <Dialog open={isPaymentModalOpen} onOpenChange={setIsPaymentModalOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-950">
              <CreditCard className="h-5 w-5 text-[#0097b2]" />
              Pay to Unicsi Admin Account
            </DialogTitle>
            <DialogDescription className="text-slate-500">
              Transfer <strong>Rs {pricing.totalAmount.toLocaleString()}</strong>{" "}
              to the account below, then upload your transaction ID and
              screenshot to complete the order.
            </DialogDescription>
          </DialogHeader>

          {/* Bank / UPI Details */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-[#0097b2]/10 bg-[#e8fbff] p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-[#007d96]">
                UPI Payment
              </p>
              <p className="mt-2 text-sm text-slate-700">UPI ID</p>
              <p className="break-all font-bold text-slate-900">
                {adminPaymentDetails.upiId}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Bank Transfer
              </p>
              <p className="mt-2 text-sm text-slate-700">
                Account Name:{" "}
                <span className="font-semibold text-slate-900">
                  {adminPaymentDetails.accountName}
                </span>
              </p>
              <p className="text-sm text-slate-700">
                Account Number:{" "}
                <span className="font-semibold text-slate-900">
                  {adminPaymentDetails.accountNumber}
                </span>
              </p>
              <p className="text-sm text-slate-700">
                IFSC:{" "}
                <span className="font-semibold text-slate-900">
                  {adminPaymentDetails.ifsc}
                </span>
              </p>
              <p className="text-sm text-slate-700">
                Bank:{" "}
                <span className="font-semibold text-slate-900">
                  {adminPaymentDetails.bankName}
                </span>
              </p>
            </div>
          </div>

          {isAdminBankLoading && (
            <p className="text-xs font-medium text-slate-500">
              Loading admin bank details...
            </p>
          )}
          {adminBankError && (
            <p className="text-xs font-medium text-red-600">
              {adminBankError instanceof Error
                ? adminBankError.message
                : "Unable to load admin bank details from API."}
            </p>
          )}
          {adminPaymentDetails.qrCode && (
            <p className="text-xs text-slate-600">
              QR Code:{" "}
              <a
                href={adminPaymentDetails.qrCode}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-[#007d96] underline"
              >
                View QR
              </a>
            </p>
          )}

          {/* Payment Proof Fields — inside the modal so they're filled after payment */}
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
            <p className="flex items-center gap-2 text-sm font-bold text-slate-800">
              <Upload className="h-4 w-4 text-[#0097b2]" />
              After payment, upload your proof:
            </p>
            <div className="space-y-2">
              <Label htmlFor="transactionId">Transaction ID / UTR</Label>
              <Input
                id="transactionId"
                value={transactionId}
                onChange={(e) => setTransactionId(e.target.value)}
                placeholder="UPI reference / bank UTR number"
                className="focus-visible:ring-[#0097b2]/25"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="paymentScreenshot">Payment Screenshot</Label>
              <Input
                id="paymentScreenshot"
                type="file"
                accept="image/*"
                onChange={(e) =>
                  setPaymentScreenshot(e.target.files?.[0] || null)
                }
                className="cursor-pointer focus-visible:ring-[#0097b2]/25"
              />
              <p className="text-xs text-slate-500">
                Upload screenshot for admin verification.
              </p>
            </div>
          </div>

          {orderError && (
            <p className="text-xs font-medium text-red-600">{orderError}</p>
          )}

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => setIsPaymentModalOpen(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              className="bg-linear-to-r from-[#0097b2] to-[#7ed957] font-bold text-white hover:opacity-95"
              disabled={!canSubmitOrder || isSubmitting}
              onClick={handleSubmitOrder}
            >
              {isSubmitting ? (
                "Placing Order..."
              ) : (
                <>
                  <CheckCircle2 className="mr-2 h-4 w-4" />
                  Place Order
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Order Placed Modal ─────────────────────────────────────────────── */}
      <Dialog
        open={isOrderPlacedModalOpen}
        onOpenChange={setIsOrderPlacedModalOpen}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Order Placed Successfully!</DialogTitle>
            <DialogDescription>
              Your order has been confirmed and will be processed after admin
              verification.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              onClick={() => setIsOrderPlacedModalOpen(false)}
              className="cursor-pointer bg-linear-to-r from-[#0097b2] to-[#7ed957] font-bold text-white shadow-md shadow-[#0097b2]/20 hover:opacity-95"
            >
              OK
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}

export default function BulkOrderPage() {
  return (
    <Suspense fallback={null}>
      <BulkOrderPageContent />
    </Suspense>
  );
}
