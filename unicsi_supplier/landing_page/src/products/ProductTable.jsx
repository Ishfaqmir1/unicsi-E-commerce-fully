import { useState } from "react";
import { DataGrid } from "@mui/x-data-grid";
import Paper from "@mui/material/Paper";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  CircularProgress,
} from "@mui/material";

const GRADIENT = "linear-gradient(135deg, #0097b2 0%, #7ed957 100%)";
const GRADIENT_HOVER = "linear-gradient(135deg, #007a91 0%, #65c040 100%)";
const currencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

const prettyStatus = (value) => {
  const normalized = String(value || "").toLowerCase();
  if (!normalized) return "Unknown";
  return normalized
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
};

const getStatusBadge = (approvalStatus, lifecycleStatus) => {
  if (approvalStatus === "approved") {
    return { label: "Approved", className: "bg-emerald-100 text-emerald-700" };
  }

  if (["draft", "submitted"].includes(approvalStatus)) {
    return { label: "Pending", className: "bg-amber-100 text-amber-700" };
  }

  if (
    approvalStatus === "rejected" ||
    ["inactive", "archived", "paused"].includes(lifecycleStatus)
  ) {
    return { label: "Closed", className: "bg-rose-100 text-rose-700" };
  }

  return { label: prettyStatus(approvalStatus), className: "bg-slate-100 text-slate-700" };
};

function GradientButton({
  children,
  onClick,
  secondary = false,
  size = "medium",
  disabled = false,
}) {
  const [hovered, setHovered] = useState(false);
  const pad = size === "small" ? "4px 14px" : "9px 22px";

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        padding: pad,
        borderRadius: "6px",
        border: secondary ? "1.5px solid #0097b2" : "none",
        background: secondary
          ? hovered
            ? GRADIENT
            : "transparent"
          : hovered
            ? GRADIENT_HOVER
            : GRADIENT,
        color: secondary ? (hovered ? "#fff" : "#0097b2") : "#fff",
        fontSize: "0.78rem",
        fontWeight: 600,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.65 : 1,
        whiteSpace: "nowrap",
        lineHeight: "1",
        height: "28px",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        boxShadow: secondary
          ? "none"
          : hovered
            ? "0 4px 14px rgba(0,151,178,0.3)"
            : "0 2px 8px rgba(0,151,178,0.2)",
        transition: "all 0.2s ease",
      }}
    >
      {children}
    </button>
  );
}

export default function ProductTable({
  rows = [],
  isLoading,
  error,
  onRetry,
  updateInventory,
  isUpdating = false,
}) {
  const [open, setOpen] = useState(false);
  const [selectedRow, setSelectedRow] = useState(null);
  const [stock, setStock] = useState("");

  const currentStock = Number(selectedRow?.QtyInStock ?? 0);
  const parsedStock = Number(stock);
  const nextStock =
    Number.isFinite(parsedStock) && parsedStock >= 0 ? Math.floor(parsedStock) : NaN;
  const hasValidStock = Number.isFinite(nextStock);
  const hasStockChange = Boolean(selectedRow) && hasValidStock && nextStock !== currentStock;

  const handleSave = async () => {
    if (!selectedRow || !hasStockChange) return;
    const quantity = Math.abs(nextStock - currentStock);
    const action = nextStock > currentStock ? "add" : "deduct";

    await updateInventory({ sku: selectedRow.skuId, quantity, action });
    setOpen(false);
  };

  const handleEdit = (row) => {
    setSelectedRow(row);
    setStock(String(row.QtyInStock ?? 0));
    setOpen(true);
  };

  const columns = [
    {
      field: "productDetails",
      headerName: "Product",
      minWidth: 250,
      flex: 1,
      renderCell: (params) => (
        <div className="flex min-w-0 flex-col py-1">
          <span className="truncate text-sm font-semibold text-slate-800">
            {params.row.productDetails || "Untitled Product"}
          </span>
          <span className="truncate text-xs text-slate-500">{params.row.skuId || "-"}</span>
        </div>
      ),
    },
    {
      field: "QtyInStock",
      headerName: "Stock",
      type: "number",
      width: 120,
      renderCell: (params) => {
        const quantity = Number(params.row.QtyInStock || 0);
        const toneClass =
          quantity <= 0
            ? "bg-rose-100 text-rose-700"
            : quantity <= 10
              ? "bg-amber-100 text-amber-700"
              : "bg-emerald-100 text-emerald-700";

        return (
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${toneClass}`}>
            {quantity}
          </span>
        );
      },
    },
    {
      field: "approvalStatus",
      headerName: "Status",
      width: 130,
      renderCell: (params) => {
        const badge = getStatusBadge(params.row.approvalStatus, params.row.lifecycleStatus);
        return (
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${badge.className}`}>
            {badge.label}
          </span>
        );
      },
    },
    {
      field: "costPrice",
      headerName: "Cost Price",
      width: 130,
      renderCell: (params) => currencyFormatter.format(Number(params.value || 0)),
    },
    {
      field: "salePrice",
      headerName: "Sale Price",
      width: 130,
      renderCell: (params) => currencyFormatter.format(Number(params.value || 0)),
    },
    {
      field: "compareAtPrice",
      headerName: "Compare At",
      width: 130,
      renderCell: (params) => currencyFormatter.format(Number(params.value || 0)),
    },
    {
      field: "inventoryManagement",
      headerName: "Inventory Management",
      width: 180,
      renderCell: (params) => (
        <span className="text-xs font-medium capitalize text-slate-600">
          {params.value || "-"}
        </span>
      ),
    },
    {
      field: "weightGrams",
      headerName: "Weight (g)",
      width: 120,
      renderCell: (params) => Number(params.value || 0),
    },
    {
      field: "actions",
      headerName: "Actions",
      width: 130,
      sortable: false,
      filterable: false,
      renderCell: (params) => (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: "100%",
            height: "100%",
          }}
        >
          <GradientButton size="small" onClick={() => handleEdit(params.row)}>
            Edit
          </GradientButton>
        </div>
      ),
    },
  ];

  if (isLoading)
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          minHeight: "220px",
          border: "1px dashed #c3e9ef",
          borderRadius: "14px",
          background: "#f8fdfe",
          gap: "12px",
        }}
      >
        <CircularProgress sx={{ color: "#0097b2" }} />
        <span style={{ color: "#0097b2", fontSize: "0.9rem", fontWeight: 500 }}>
          Loading products...
        </span>
      </div>
    );

  if (error)
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          minHeight: "150px",
          gap: "12px",
          border: "1px solid #fecaca",
          borderRadius: "14px",
          background: "#fff5f5",
          color: "#e53935",
          fontSize: "0.9rem",
          fontWeight: 500,
        }}
      >
        Error loading products. Please try again.
        {typeof onRetry === "function" ? (
          <button
            type="button"
            onClick={() => void onRetry()}
            className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
          >
            Retry
          </button>
        ) : null}
      </div>
    );

  if (!rows.length)
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          minHeight: "160px",
          color: "#334155",
          border: "1px dashed #d1eaf0",
          borderRadius: "14px",
          background: "#f8fcfd",
          fontSize: "0.9rem",
          fontWeight: 500,
        }}
      >
        No products found for selected filters.
      </div>
    );

  return (
    <>
      <Paper
        elevation={0}
        sx={{
          width: "100%",
          minWidth: 0,
          maxWidth: "100%",
          overflow: "auto",
          borderRadius: "16px",
          border: "1.5px solid #e0f4f7",
          boxShadow: "0 2px 16px rgba(0,151,178,0.08)",
        }}
      >
        <DataGrid
          rows={rows}
          columns={columns}
          disableRowSelectionOnClick
          disableColumnFilter
          disableColumnMenu
          disableColumnSelector
          disableDensitySelector
          autoHeight
          hideFooter
          rowHeight={56}
          headerHeight={48}
          sx={{
            minWidth: 0,
            border: 0,
            fontFamily: "inherit",
            fontSize: "0.875rem",
            "& .MuiDataGrid-columnHeaders": {
              background: GRADIENT,
              borderBottom: "none",
            },
            "& .MuiDataGrid-columnHeader": {
              background: "transparent",
            },
            "& .MuiDataGrid-columnHeaderTitle": {
              color: "#ffffff !important",
              fontWeight: 700,
              fontSize: "0.8rem",
              letterSpacing: "0.03em",
              textTransform: "uppercase",
            },
            "& .MuiDataGrid-columnSeparator svg": {
              color: "rgba(255,255,255,0.35)",
            },
            "& .MuiDataGrid-row": {
              color: "#0f172a",
              transition: "background 0.15s ease",
            },
            "& .MuiDataGrid-row:hover": {
              background: "#f0fafc",
            },
            "& .MuiDataGrid-cell": {
              borderColor: "#e8f6f9",
              fontSize: "0.875rem",
              display: "flex",
              alignItems: "center",
            },
            "& .MuiDataGrid-cell:focus, & .MuiDataGrid-cell:focus-within": {
              outline: "none",
            },
          }}
        />
      </Paper>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        PaperProps={{
          sx: {
            borderRadius: "16px",
            border: "1.5px solid #e0f4f7",
            boxShadow: "0 8px 40px rgba(0,151,178,0.15)",
            minWidth: { xs: "min(100%, 360px)", sm: 360 },
            maxWidth: "calc(100vw - 24px)",
            margin: { xs: "8px", sm: 0 },
            overflow: "hidden",
          },
        }}
      >
        <DialogTitle
          sx={{
            background: GRADIENT,
            color: "#fff",
            fontWeight: 700,
            fontSize: "1rem",
            py: 2,
            px: 3,
          }}
        >
          Edit Inventory
        </DialogTitle>

        <DialogContent sx={{ pt: 3, pb: 1, px: 3 }}>
          <div
            style={{
              background: "#f0fafc",
              border: "1.5px solid #d0eef3",
              borderRadius: "10px",
              padding: "10px 14px",
              marginBottom: "16px",
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            <span
              style={{
                fontSize: "0.75rem",
                color: "#0097b2",
                fontWeight: 700,
                letterSpacing: "0.05em",
              }}
            >
              SKU
            </span>
            <span style={{ fontSize: "0.9rem", fontWeight: 600, color: "#1a1a1a" }}>
              {selectedRow?.skuId || "-"}
            </span>
          </div>

          <div
            style={{
              marginBottom: "14px",
              fontSize: "0.82rem",
              fontWeight: 600,
              color: "#334155",
            }}
          >
            Current Stock: {currentStock}
          </div>

          <TextField
            label="New Stock"
            type="number"
            value={stock}
            onChange={(e) => setStock(e.target.value)}
            fullWidth
            variant="outlined"
            error={stock !== "" && !hasValidStock}
            helperText={
              stock !== "" && !hasValidStock
                ? "Enter a valid stock value (0 or more)."
                : "Set exact stock quantity for this SKU."
            }
            sx={{
              "& .MuiOutlinedInput-root": {
                borderRadius: "10px",
                "&:hover fieldset": { borderColor: "#0097b2" },
                "&.Mui-focused fieldset": {
                  borderColor: "#0097b2",
                  boxShadow: "0 0 0 3px rgba(0,151,178,0.12)",
                },
              },
              "& .MuiInputLabel-root.Mui-focused": { color: "#0097b2" },
            }}
          />
        </DialogContent>

        <DialogActions sx={{ px: 3, py: 2.5, gap: 1 }}>
          <GradientButton secondary onClick={() => setOpen(false)} disabled={isUpdating}>
            Cancel
          </GradientButton>
          <GradientButton onClick={handleSave} disabled={isUpdating || !hasStockChange}>
            {isUpdating ? "Saving..." : "Save Changes"}
          </GradientButton>
        </DialogActions>
      </Dialog>
    </>
  );
}
