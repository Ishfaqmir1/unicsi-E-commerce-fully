// components/products/Tabs.jsx
import { useState } from "react";

export default function Tabs({ tabItems, activeTab, onChange }) {
  const [internalActive, setInternalActive] = useState(tabItems[0]);
  const active = activeTab ?? internalActive;

  const handleTabClick = (tab) => {
    if (activeTab === undefined) {
      setInternalActive(tab);
    }
    onChange?.(tab);
  };

  return (
    <div
      className="flex min-w-0 w-full max-w-full flex-wrap gap-1.5 rounded-xl border border-[#d4ebf1] bg-[#f8fdfe] p-1.5 sm:w-fit sm:flex-nowrap"
      style={{
        boxSizing: "border-box",
      }}
    >
      {tabItems.map((tab) => {
        const isActive = active === tab;
        return (
          <button
            type="button"
            key={tab}
            onClick={() => handleTabClick(tab)}
            className="min-h-[38px] min-w-0 flex-1 rounded-[10px] px-3 py-2 sm:flex-none sm:px-5"
            style={{
              fontSize: "0.86rem",
              fontWeight: isActive ? 700 : 500,
              border: "none",
              cursor: "pointer",
              transition: "all 0.22s ease",
              background: isActive
                ? "linear-gradient(135deg, #0097b2 0%, #7ed957 100%)"
                : "#ffffff",
              color: isActive ? "#ffffff" : "#334155",
              boxShadow: isActive
                ? "0 3px 12px rgba(0,151,178,0.28)"
                : "0 1px 4px rgba(15,23,42,0.05)",
              whiteSpace: "nowrap",
              letterSpacing: isActive ? "0.01em" : "normal",
            }}
            onMouseEnter={(e) => {
              if (!isActive) {
                e.currentTarget.style.background = "#eef9fb";
                e.currentTarget.style.color = "#007d93";
              }
            }}
            onMouseLeave={(e) => {
              if (!isActive) {
                e.currentTarget.style.background = "#ffffff";
                e.currentTarget.style.color = "#334155";
              }
            }}
          >
            {tab}
          </button>
        );
      })}
    </div>
  );
}
