// components/layout/MainLayout.tsx
// import { useState } from "react"
// import Sidebar from "./Sidebar"
// import TopBar from "./TopBar"
// import SourceProduct from "../../products/SourceProduct"
// import ProductRequirementpage from "../../products/ProductRequirementPage"
// import ManageOrder from "../../products/ManageOrder"
// import ManageProduct from "../../products/ManageProducts"
// import AnalyticsPage from "../../products/AnalyticsPage"

// export default function MainLayout() {
//   const [activePage, setActivePage] = useState("Manage Products") // default
//   console.log("Active Page:", activePage)

//   const renderPage = () => {
//     switch (activePage) {

//       //profile completed the switch case
//       case "Home":
//         return <div>Home Page Content</div>
//       case "Manage Orders":
//         return <ManageOrder />
//       case "Source a Product":
//         return <SourceProduct />
//       case "Product Requirement":
//         return <ProductRequirementpage />
//       case "Manage Products":
//         return <ManageProduct />
//       case "Manage RTO / Returns":
//         return <AnalyticsPage />
//       default:
//         return <div>Select a menu from sidebar</div>
//     }
//   }

//   return (
//     <div className="flex bg-[#F3F4F8] h-screen overflow-hidden rounded-tl-[28px]">
//       {/* Sidebar scrolls independently */}
//       <Sidebar activePage={activePage} setActivePage={setActivePage} />

//       {/* Content area */}
//       <div className="flex flex-col flex-1 h-full ml-8">
//         <TopBar />

//         {/* Only main content scrolls */}
//         <main className="flex-1 overflow-y-auto p-4 hide-scrollbar mr-6" style={{ borderRadius: "24px", backgroundColor: "rgba(255, 255, 255, 0.7)", }}>
//           {renderPage()}
//         </main>
//       </div>
//     </div>
//   )
// }


// components/layout/MainLayout.tsx
import { useEffect, useMemo, useRef, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import Sidebar from "./Sidebar";
import TopBar from "./TopBar";
import { fetchSupplierKycStatus } from "../../services/prodile/profile.service";
import {
  beginGlobalLoad,
  endGlobalLoad,
  subscribeGlobalLoader,
} from "../../utils/globalLoader";

const MIN_ROUTE_VISIBLE_MS = 90;

const buildKycPopupModel = (kycStatus) => {
  const status = String(kycStatus?.status || "incomplete").toLowerCase();
  const reason = String(kycStatus?.rejectionReason || "").trim();

  if (status === "verified") return null;

  if (status === "pending") {
    return {
      key: `pending:${kycStatus?.submittedAt || ""}`,
      title: "KYC Pending Review",
      description: "Your KYC has been submitted. Super admin approval is pending.",
      ctaLabel: "View KYC Profile",
    };
  }

  if (status === "rejected") {
    return {
      key: `rejected:${reason}:${kycStatus?.reviewedAt || ""}`,
      title: "KYC Rejected",
      description: reason
        ? `Reason: ${reason}. Please update details and resubmit KYC.`
        : "Your KYC was rejected. Please update details and resubmit.",
      ctaLabel: "Resubmit KYC",
    };
  }

  return {
    key: "incomplete",
    title: "KYC Not Complete",
    description:
      "Some functionalities are currently unavailable. Please complete your verification to unlock full access.",
    ctaLabel: "Complete KYC",
  };
};

export default function MainLayout() {
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [kycStatus, setKycStatus] = useState(null);
  const [dismissedPopupKey, setDismissedPopupKey] = useState(null);
  const [globalLoaderState, setGlobalLoaderState] = useState({
    routePending: 0,
    apiPending: 0,
    totalPending: 0,
    active: false,
  });
  const location = useLocation();
  const firstRouteRenderRef = useRef(true);
  const navigate = useNavigate();

  useEffect(() => {
    const loadKycStatus = async () => {
      try {
        const res = await fetchSupplierKycStatus();
        setKycStatus(res?.data?.data || null);
      } catch {
        // ignore
      }
    };

    void loadKycStatus();
    const interval = setInterval(loadKycStatus, 120000);
    return () => clearInterval(interval);
  }, []);

  const popupViewModel = useMemo(() => buildKycPopupModel(kycStatus), [kycStatus]);

  useEffect(() => {
    if (!popupViewModel?.key) {
      setDismissedPopupKey(null);
      return;
    }

    if (dismissedPopupKey && dismissedPopupKey !== popupViewModel.key) {
      setDismissedPopupKey(null);
    }
  }, [popupViewModel, dismissedPopupKey]);

  const popupVisible = Boolean(popupViewModel) && dismissedPopupKey !== popupViewModel?.key;

  useEffect(() => {
    if (firstRouteRenderRef.current) {
      firstRouteRenderRef.current = false;
      return;
    }

    beginGlobalLoad("route");
    let completed = false;

    const finishRouteLoad = () => {
      if (completed) return;
      completed = true;
      endGlobalLoad("route");
    };

    const timer = window.setTimeout(finishRouteLoad, MIN_ROUTE_VISIBLE_MS);

    return () => {
      window.clearTimeout(timer);
      finishRouteLoad();
    };
  }, [location.pathname]);

  useEffect(() => {
    return subscribeGlobalLoader((state) => {
      setGlobalLoaderState({
        routePending: Number(state?.routePending || 0),
        apiPending: Number(state?.apiPending || 0),
        totalPending: Number(state?.totalPending || 0),
        active: Boolean(state?.active),
      });
    });
  }, []);

  return (
    <div
      className="flex min-h-0 min-w-0 bg-[#F3F4F8] h-screen overflow-hidden rounded-tl-[28px] max-sm:rounded-none"
    >
      {popupVisible ? (
        <div
          style={{
            position: "fixed",
            top: 14,
            right: 14,
            width: "min(92vw,420px)",
            border: "1px solid #fecaca",
            borderRadius: 12,
            background: "#fff",
            boxShadow: "0 20px 35px rgba(15, 23, 42, 0.2)",
            zIndex: 9999,
            padding: "14px 16px",
            paddingRight: 42,
          }}
        >
          <button
            type="button"
            onClick={() => setDismissedPopupKey(popupViewModel.key)}
            aria-label="Dismiss KYC popup"
            style={{
              position: "absolute",
              right: 8,
              top: 8,
              border: "none",
              borderRadius: 6,
              background: "transparent",
              color: "#dc2626",
              cursor: "pointer",
              fontWeight: 700,
              fontSize: 16,
            }}
          >
            X
          </button>
          <div style={{ fontWeight: 700, color: "#111827", marginBottom: 5 }}>
            {popupViewModel.title}
          </div>
          <div style={{ fontSize: "0.875rem", color: "#374151", lineHeight: 1.4 }}>
            {popupViewModel.description}
          </div>
          <button
            type="button"
            onClick={() => navigate("/profile")}
            style={{
              marginTop: 10,
              border: "1px solid #cbd5e1",
              borderRadius: 8,
              background: "#f8fafc",
              color: "#0f172a",
              fontSize: "0.75rem",
              fontWeight: 700,
              padding: "6px 10px",
              cursor: "pointer",
            }}
          >
            {popupViewModel.ctaLabel}
          </button>
        </div>
      ) : null}

      <Sidebar
        mobileDrawerOpen={mobileDrawerOpen}
        setMobileDrawerOpen={setMobileDrawerOpen}
      />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden px-2 pt-2 sm:ml-4 sm:px-0 sm:pt-0 md:ml-8">
        <TopBar onMobileMenuClick={() => setMobileDrawerOpen(true)} />

        <main
          className="relative min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-4 hide-scrollbar sm:mr-4 md:mr-6"
          style={{
            borderRadius: "24px",
            backgroundColor: "rgba(255, 255, 255, 0.7)",
          }}
        >
          {globalLoaderState.routePending > 0 ? (
            <div
              style={{
                position: "absolute",
                inset: 0,
                zIndex: 20,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "rgba(244, 251, 252, 0.72)",
                backdropFilter: "blur(1.5px)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 12,
                  borderRadius: 14,
                  border: "1px solid #b8e8f0",
                  background: "#ffffff",
                  padding: "14px 16px",
                  boxShadow: "0 10px 30px rgba(0, 151, 178, 0.12)",
                }}
                role="status"
                aria-live="polite"
                aria-label="Page loading"
              >
                <span
                  className="animate-spin"
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: "50%",
                    border: "2.5px solid #0097b2",
                    borderTopColor: "transparent",
                  }}
                />
                <div
                  style={{
                    width: 44,
                    height: 4,
                    borderRadius: 999,
                    background:
                      "linear-gradient(90deg, rgba(0,151,178,0.22), rgba(126,217,87,0.35), rgba(0,151,178,0.22))",
                  }}
                />
              </div>
            </div>
          ) : null}

          {globalLoaderState.routePending === 0 &&
          globalLoaderState.apiPending > 0 ? (
            <div
              style={{
                position: "absolute",
                right: 16,
                top: 16,
                zIndex: 30,
                pointerEvents: "none",
                borderRadius: 12,
                border: "1px solid #b8e8f0",
                background: "#ffffff",
                padding: "8px 10px",
                boxShadow: "0 10px 24px rgba(0, 151, 178, 0.14)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
              role="status"
              aria-live="polite"
              aria-label="Background loading"
            >
              <span
                className="animate-spin"
                style={{
                  width: 16,
                  height: 16,
                  borderRadius: "50%",
                  border: "2px solid #0097b2",
                  borderTopColor: "transparent",
                }}
              />
            </div>
          ) : null}
          <Outlet />
        </main>
      </div>
    </div>
  );
}

