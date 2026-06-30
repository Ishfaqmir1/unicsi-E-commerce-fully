import Dropdown from "../ui/Dropdown";
import DateRangePicker from "../ui/DateRangePicker";

function DateFilter() {
  return (
    <div
      className="w-full min-w-0 sm:max-w-[min(100%,440px)] sm:flex-shrink-0"
      style={{
        border: "1.5px solid #d0eef3",
        borderRadius: "10px",
        overflow: "hidden",
        background: "#f0fafc",
        boxSizing: "border-box",
      }}
    >
      <DateRangePicker
        className="flex-wrap sm:flex-nowrap"
        onChange={() => {}}
      />
    </div>
  );
}

function DropdownFilter({ options, value, onChange, widthClass = "sm:max-w-[200px]" }) {
  return (
    <div className={`relative w-full min-w-0 sm:w-auto ${widthClass}`}>
      <Dropdown
        options={options}
        value={value}
        onChange={onChange}
        className="cursor-pointer border-[#cdeaf0] bg-white font-medium text-[#1f2937] outline-none focus:ring-[#0097b2]"
        style={{
          borderWidth: "1.5px",
          borderRadius: "10px",
          padding: "9px 14px",
          fontSize: "0.875rem",
          appearance: "none",
        }}
      />
    </div>
  );
}

function SearchBox({ value = "", onChange, placeholder = "Search..." }) {
  return (
    <div className="relative flex min-w-0 w-full max-w-full items-center sm:max-w-[360px] sm:flex-shrink-0">
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#0097b2"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ position: "absolute", left: "11px", pointerEvents: "none" }}
      >
        <circle cx="11" cy="11" r="8" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        className="min-w-0 w-full max-w-full rounded-[10px] border-[1.5px] border-[#cdeaf0] bg-white py-[9px] pl-[34px] pr-[14px] text-sm text-[#1f2937] outline-none transition-all focus:border-[#0097b2] focus:shadow-[0_0_0_3px_rgba(0,151,178,0.12)]"
        style={{
          width: "100%",
        }}
      />
    </div>
  );
}

function OutlineButton({ children, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex w-full items-center justify-center rounded-[10px] border-[1.5px] border-[#0097b2] bg-white px-4 py-[9px] text-sm font-semibold text-[#0097b2] transition-colors hover:bg-[#0097b2] hover:text-white sm:w-auto"
      style={{
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </button>
  );
}

export default function FiltersBar({
  type,
  searchValue = "",
  onSearchChange,
  dateFilter = "All Time",
  onDateFilterChange,
  stockFilter = "All Stock",
  onStockFilterChange,
  inventoryStatusFilter = "All",
  onInventoryStatusFilterChange,
  inventoryStatusOptions = ["All", "Pending", "Approved", "Closed"],
  requirementStatusFilter = "All Status",
  onRequirementStatusFilterChange,
  requirementStatusOptions = [
    "All Status",
    "Pending",
    "In Review",
    "Fulfilled",
    "Rejected",
  ],
  activeFilterCount = 0,
  onClearFilters,
}) {
  return (
    <div
      className="mb-4 w-full min-w-0 max-w-full rounded-2xl border-[1.5px] border-[#d9eef2] bg-white p-3 shadow-[0_4px_18px_rgba(15,23,42,0.05)] sm:p-4"
      style={{
        boxSizing: "border-box",
      }}
    >
      {type === "manage-product" && (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Filters
              </p>
              <p className="text-xs text-slate-500 sm:text-sm">
                Refine products by status, stock and created date.
              </p>
            </div>
            {activeFilterCount > 0 ? (
              <span className="rounded-full border border-[#d7edf2] bg-[#f2fbfd] px-2.5 py-1 text-xs font-semibold text-[#0f728c]">
                {activeFilterCount} active
              </span>
            ) : null}
          </div>

          <div className="flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
            <SearchBox
              value={searchValue}
              onChange={onSearchChange}
              placeholder="Search by product or SKU"
            />
            <DropdownFilter
              options={inventoryStatusOptions}
              value={inventoryStatusFilter}
              onChange={onInventoryStatusFilterChange}
              widthClass="sm:max-w-[170px]"
            />
            <DropdownFilter
              options={["All Time", "Today", "Last 7 Days", "Last 30 Days"]}
              value={dateFilter}
              onChange={onDateFilterChange}
              widthClass="sm:max-w-[170px]"
            />
            <DropdownFilter
              options={["All Stock", "In Stock", "Low Stock", "Out of Stock"]}
              value={stockFilter}
              onChange={onStockFilterChange}
              widthClass="sm:max-w-[170px]"
            />
            <div className="w-full sm:ml-auto sm:w-auto">
              <OutlineButton onClick={onClearFilters}>Reset Filters</OutlineButton>
            </div>
          </div>
        </>
      )}

      {type === "manage-product-requirements" && (
        <>
          <div className="flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
            <SearchBox
              value={searchValue}
              onChange={onSearchChange}
              placeholder="Search by request ID, product or category"
            />
            <DropdownFilter
              options={["All Time", "Today", "Last 7 Days", "Last 30 Days"]}
              value={dateFilter}
              onChange={onDateFilterChange}
              widthClass="sm:max-w-[170px]"
            />
            <DropdownFilter
              options={requirementStatusOptions}
              value={requirementStatusFilter}
              onChange={onRequirementStatusFilterChange}
              widthClass="sm:max-w-[190px]"
            />
            <div className="w-full sm:ml-auto sm:w-auto">
              <OutlineButton onClick={onClearFilters}>Reset Filters</OutlineButton>
            </div>
          </div>
        </>
      )}

      {["order", "manage-product-2", "analytics"].includes(type) && (
        <>
          <div className="flex w-full min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <DateFilter />
            <div className="flex w-full min-w-0 flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
              <DropdownFilter
                options={["NDR Date", "Today", "Last 7 Days"]}
                value="NDR Date"
                onChange={() => {}}
                widthClass="sm:max-w-[150px]"
              />
              <SearchBox />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
