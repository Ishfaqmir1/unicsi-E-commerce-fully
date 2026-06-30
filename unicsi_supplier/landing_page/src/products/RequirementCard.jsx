import { useMemo, useState } from "react";

const GRADIENT = "linear-gradient(135deg, #0097b2 0%, #7ed957 100%)";
const GRADIENT_HOVER = "linear-gradient(135deg, #007a91 0%, #65c040 100%)";
const FALLBACK_IMAGE =
  "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=900&q=80";

const STATUS_STYLES = {
  pending: {
    background: "rgba(245, 158, 11, 0.14)",
    color: "#b45309",
    border: "1px solid rgba(245, 158, 11, 0.32)",
  },
  in_review: {
    background: "rgba(59, 130, 246, 0.14)",
    color: "#1d4ed8",
    border: "1px solid rgba(59, 130, 246, 0.32)",
  },
  fulfilled: {
    background: "rgba(34, 197, 94, 0.14)",
    color: "#166534",
    border: "1px solid rgba(34, 197, 94, 0.32)",
  },
  rejected: {
    background: "rgba(239, 68, 68, 0.14)",
    color: "#b91c1c",
    border: "1px solid rgba(239, 68, 68, 0.32)",
  },
  unknown: {
    background: "rgba(100, 116, 139, 0.14)",
    color: "#334155",
    border: "1px solid rgba(100, 116, 139, 0.32)",
  },
};

const formatStatusKey = (status) =>
  String(status || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");

const formatStatusLabel = (status) => {
  const normalized = String(status || "")
    .replace(/_/g, " ")
    .trim()
    .toLowerCase();

  if (!normalized) return "Unknown";
  return normalized.replace(/\b\w/g, (char) => char.toUpperCase());
};

const formatDate = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "N/A";
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

export default function RequirementCard({ request, onStartSelling }) {
  const [hovered, setHovered] = useState(false);
  const [imageError, setImageError] = useState(false);

  const statusKey = formatStatusKey(request?.status);
  const statusStyle = STATUS_STYLES[statusKey] || STATUS_STYLES.unknown;
  const statusLabel = formatStatusLabel(request?.status);
  const imageSrc =
    !imageError && request?.imageUrl ? request.imageUrl : FALLBACK_IMAGE;

  const isActionDisabled = useMemo(
    () => ["fulfilled", "rejected"].includes(statusKey),
    [statusKey],
  );

  return (
    <article
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        width: "100%",
        borderRadius: "16px",
        border: hovered ? "1.5px solid #0097b2" : "1.5px solid #e0f4f7",
        background: "#fff",
        boxShadow: hovered
          ? "0 8px 28px rgba(0,151,178,0.18)"
          : "0 2px 12px rgba(0,151,178,0.08)",
        overflow: "hidden",
        transition: "all 0.2s ease",
      }}
    >
      <div style={{ position: "relative", width: "100%", aspectRatio: "16 / 10" }}>
        <img
          src={imageSrc}
          alt={request?.title || "Product requirement"}
          onError={() => setImageError(true)}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
        <div
          style={{
            position: "absolute",
            top: 10,
            right: 10,
            borderRadius: 999,
            padding: "4px 10px",
            fontSize: "0.72rem",
            fontWeight: 700,
            letterSpacing: "0.02em",
            ...statusStyle,
          }}
        >
          {statusLabel}
        </div>
      </div>

      <div style={{ padding: "12px 14px 14px" }}>
        <div style={{ marginBottom: 6, color: "#0097b2", fontSize: "0.8rem", fontWeight: 700 }}>
          Req ID: {request?.requestId || "N/A"}
        </div>
        <h3
          style={{
            margin: "0 0 10px",
            fontSize: "0.95rem",
            fontWeight: 700,
            color: "#111827",
            lineHeight: 1.35,
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {request?.title || "Untitled Product Requirement"}
        </h3>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 8,
            marginBottom: 12,
            fontSize: "0.78rem",
            color: "#475569",
          }}
        >
          <div>
            <div style={{ fontWeight: 600, color: "#1e293b", marginBottom: 2 }}>Expected TP</div>
            <div style={{ fontWeight: 700, color: "#0f172a" }}>
              Rs. {Number(request?.expectedPrice || 0).toLocaleString("en-IN")}
            </div>
          </div>
          <div>
            <div style={{ fontWeight: 600, color: "#1e293b", marginBottom: 2 }}>Daily Orders</div>
            <div style={{ fontWeight: 700, color: "#0f172a" }}>
              {request?.expectedDailyOrders ?? "N/A"}
            </div>
          </div>
          <div>
            <div style={{ fontWeight: 600, color: "#1e293b", marginBottom: 2 }}>Category</div>
            <div style={{ fontWeight: 700, color: "#0f172a" }}>
              {request?.category || "N/A"}
            </div>
          </div>
          <div>
            <div style={{ fontWeight: 600, color: "#1e293b", marginBottom: 2 }}>Submitted</div>
            <div style={{ fontWeight: 700, color: "#0f172a" }}>{formatDate(request?.submittedAt)}</div>
          </div>
        </div>

        <button
          type="button"
          disabled={isActionDisabled}
          onClick={() => onStartSelling?.(request)}
          style={{
            width: "100%",
            padding: "9px 12px",
            borderRadius: "10px",
            border: "none",
            background: isActionDisabled ? "#94a3b8" : hovered ? GRADIENT_HOVER : GRADIENT,
            color: "#fff",
            fontWeight: 700,
            fontSize: "0.84rem",
            cursor: isActionDisabled ? "not-allowed" : "pointer",
            transition: "all 0.2s ease",
            boxShadow: isActionDisabled ? "none" : "0 2px 10px rgba(0,151,178,0.24)",
          }}
        >
          {isActionDisabled ? "Closed Requirement" : "Start Selling"}
        </button>
      </div>
    </article>
  );
}
