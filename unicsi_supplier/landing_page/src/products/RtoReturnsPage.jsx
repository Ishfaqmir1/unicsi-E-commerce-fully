import { useState, useEffect, useCallback } from "react";
import { toast } from "react-toastify";
import {
  fetchNdrCases,
  trackShipment,
} from "../services/prodile/profile.service";
import Pagination from "../ui/Pagination";

const NDR_STATUS_MAP = {
  created: "FAILED_DELIVERY",
  action_pending: "FAILED_DELIVERY",
  reattempt: "OUT_FOR_DELIVERY",
  rto: "RTO",
  closed: "DELIVERED",
};

const STATUS_TABS = [
  { key: "All", label: "All" },
  { key: "FAILED_DELIVERY", label: "Failed Delivery" },
  { key: "OUT_FOR_DELIVERY", label: "Out for Delivery" },
  { key: "DELIVERED", label: "Delivered" },
  { key: "RTO", label: "RTO" },
];

const STATUS_COLORS = {
  FAILED_DELIVERY: "bg-orange-100 text-orange-800",
  OUT_FOR_DELIVERY: "bg-blue-100 text-blue-800",
  RTO: "bg-red-100 text-red-800",
  DELIVERED: "bg-green-100 text-green-800",
};

export default function RtoReturnsPage() {
  const [activeTab, setActiveTab] = useState("All");
  const [cases, setCases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [trackingModal, setTrackingModal] = useState(null);
  const [trackingData, setTrackingData] = useState(null);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  const loadCases = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchNdrCases({});
      setCases(res.data?.data || []);
    } catch (err) {
      console.error("Failed to load NDR cases:", err);
      toast.error("Failed to load NDR cases");
      setCases([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCases();
  }, [loadCases]);

  const getMappedStatus = (status) => NDR_STATUS_MAP[status] || "FAILED_DELIVERY";

  const filteredCases = activeTab === "All"
    ? cases
    : cases.filter((ndr) => getMappedStatus(ndr.status) === activeTab);

  const handleTrack = async (awb) => {
    if (!awb) return;
    setTrackingModal(awb);
    setTrackingLoading(true);
    setTrackingData(null);
    try {
      const res = await trackShipment([awb]);
      setTrackingData(res.data?.data || res.data);
    } catch (err) {
      console.error("Tracking failed:", err);
      setTrackingData({ error: err.response?.data?.message || err.message });
    } finally {
      setTrackingLoading(false);
    }
  };

  const getOrderInfo = (ndr) => {
    const order = ndr.order_item?.shopify_order;
    return {
      orderName: order?.shopify_order_name || order?.order_id || "—",
      product: ndr.order_item?.title || "—",
      sku: ndr.order_item?.sku || "—",
    };
  };

  return (
    <div className="w-full min-w-0 max-w-full space-y-4 pb-6">
      <div className="min-w-0">
        <h1 className="text-base font-semibold text-[#111] sm:text-lg">
          NDR Cases
        </h1>
        <h2 className="mt-1 text-sm leading-snug text-gray-600 sm:text-base">
          Track non-delivery reports and shipment status for your orders. Actions are managed by the dropshipper.
        </h2>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-gray-200">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => { setActiveTab(tab.key); setPage(1); }}
            className={`px-3 py-2 text-sm font-medium transition-colors ${
              activeTab === tab.key
                ? "border-b-2 border-blue-600 text-blue-600"
                : "text-gray-500 hover:text-gray-700"
            }`}
          >
            {tab.label}
            {tab.key !== "All" && (
              <span className="ml-1.5 rounded-full bg-gray-100 px-1.5 py-0.5 text-xs text-gray-500">
                {cases.filter((c) => getMappedStatus(c.status) === tab.key).length}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Table */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
        </div>
      ) : filteredCases.length === 0 ? (
        <div className="rounded-lg border border-gray-200 bg-white py-12 text-center text-gray-500">
          No NDR cases found{activeTab !== "All" ? ` in "${STATUS_TABS.find(t => t.key === activeTab)?.label}"` : ""}.
        </div>
      ) : (
        <>
          {(() => {
            const totalPages = Math.ceil(filteredCases.length / limit) || 1;
            const paginatedCases = filteredCases.slice((page - 1) * limit, page * limit);
            return (
            <>
          {/* Desktop table */}
          <div className="hidden overflow-x-auto rounded-lg border border-gray-200 bg-white md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-xs font-semibold uppercase text-gray-500">
                  <th className="px-3 py-3">Order</th>
                  <th className="px-3 py-3">Product</th>
                  <th className="px-3 py-3">AWB</th>
                  <th className="px-3 py-3">Reason</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Remarks</th>
                  <th className="px-3 py-3">Created</th>
                  <th className="px-3 py-3">Track</th>
                </tr>
              </thead>
              <tbody>
                {paginatedCases.map((ndr) => {
                  const info = getOrderInfo(ndr);
                  const mappedStatus = getMappedStatus(ndr.status);
                  return (
                    <tr key={ndr.ndr_id} className="border-t border-gray-100 hover:bg-gray-50">
                      <td className="px-3 py-3 font-medium text-gray-800">{info.orderName}</td>
                      <td className="max-w-[10rem] px-3 py-3">
                        <div className="truncate text-gray-700">{info.product}</div>
                        <div className="text-xs text-gray-400">{info.sku}</div>
                      </td>
                      <td className="px-3 py-3">
                        {ndr.awb ? (
                          <button
                            onClick={() => handleTrack(ndr.awb)}
                            className="text-blue-600 hover:underline font-medium"
                          >
                            {ndr.awb}
                          </button>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-gray-600 capitalize">
                        {ndr.reason?.replace(/_/g, " ") || "—"}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            STATUS_COLORS[mappedStatus] || "bg-gray-100 text-gray-800"
                          }`}
                        >
                          {STATUS_TABS.find(t => t.key === mappedStatus)?.label || ndr.status?.replace(/_/g, " ")}
                        </span>
                      </td>
                      <td className="max-w-[8rem] px-3 py-3 text-gray-500 truncate">
                        {ndr.remarks || "—"}
                      </td>
                      <td className="px-3 py-3 text-xs text-gray-400">
                        {ndr.createdAt
                          ? new Date(ndr.createdAt).toLocaleDateString()
                          : "—"}
                      </td>
                      <td className="px-3 py-3">
                        {ndr.awb && (
                          <button
                            onClick={() => handleTrack(ndr.awb)}
                            className="rounded bg-gray-100 px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-200"
                          >
                            Track
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="space-y-3 md:hidden">
            {paginatedCases.map((ndr) => {
              const info = getOrderInfo(ndr);
              const mappedStatus = getMappedStatus(ndr.status);
              return (
                <div key={ndr.ndr_id} className="rounded-lg border border-gray-200 bg-white p-4 space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-medium text-gray-800">{info.orderName}</p>
                      <p className="text-sm text-gray-500">{info.product}</p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        STATUS_COLORS[mappedStatus] || "bg-gray-100 text-gray-800"
                      }`}
                    >
                      {STATUS_TABS.find(t => t.key === mappedStatus)?.label || ndr.status?.replace(/_/g, " ")}
                    </span>
                  </div>
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                    <div>
                      <dt className="text-gray-400">AWB</dt>
                      <dd className="font-medium text-blue-600">
                        {ndr.awb ? (
                          <button onClick={() => handleTrack(ndr.awb)} className="hover:underline">
                            {ndr.awb}
                          </button>
                        ) : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-gray-400">Reason</dt>
                      <dd className="font-medium text-gray-700 capitalize">
                        {ndr.reason?.replace(/_/g, " ") || "—"}
                      </dd>
                    </div>
                    {ndr.remarks && (
                      <div className="col-span-2">
                        <dt className="text-gray-400">Remarks</dt>
                        <dd className="text-gray-600">{ndr.remarks}</dd>
                      </div>
                    )}
                  </dl>
                  {ndr.awb && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        onClick={() => handleTrack(ndr.awb)}
                        className="rounded bg-gray-100 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-200"
                      >
                        Track
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <Pagination
            page={page}
            totalPages={totalPages}
            total={filteredCases.length}
            limit={limit}
            onPageChange={(p) => setPage(p)}
            onLimitChange={(l) => { setLimit(l); setPage(1); }}
          />
            </>
            );
          })()}
        </>
      )}

      {/* Tracking Modal */}
      {trackingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b px-5 py-4">
              <h3 className="text-lg font-semibold text-gray-800">
                Tracking — {trackingModal}
              </h3>
              <button
                onClick={() => { setTrackingModal(null); setTrackingData(null); }}
                className="text-2xl text-gray-400 hover:text-gray-600"
              >
                ×
              </button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto p-5">
              {trackingLoading ? (
                <div className="flex items-center justify-center py-8">
                  <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
                </div>
              ) : trackingData?.error ? (
                <p className="text-center text-red-500">{trackingData.error}</p>
              ) : trackingData ? (
                <TrackingTimeline data={trackingData} />
              ) : (
                <p className="text-center text-gray-500">No tracking data available.</p>
              )}
            </div>
            <div className="border-t px-5 py-3 text-right">
              <button
                onClick={() => { setTrackingModal(null); setTrackingData(null); }}
                className="rounded bg-gray-100 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-200"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Tracking Timeline Sub-component ────────────────────────────────────────── */
function TrackingTimeline({ data }) {
  let events = [];
  let shipmentInfo = null;

  if (data?.result) {
    const awbKey = Object.keys(data.result)[0];
    const awbData = data.result[awbKey]?.tracking_data;
    if (awbData) {
      events = awbData.shipment_track_activities || [];
      shipmentInfo = awbData.shipment_track?.[0] || null;
    }
  } else if (Array.isArray(data)) {
    events = data;
  } else if (data?.tracking_data?.shipment_track_activities) {
    events = data.tracking_data.shipment_track_activities;
    shipmentInfo = data.tracking_data.shipment_track?.[0] || null;
  }

  if (events.length === 0 && !shipmentInfo) {
    return <p className="text-center text-gray-500">No tracking events found.</p>;
  }

  return (
    <div className="space-y-4">
      {shipmentInfo && (
        <div className="rounded-lg bg-gray-50 p-3 text-sm space-y-1">
          <p><span className="font-medium text-gray-600">Status:</span> <span className="capitalize font-semibold text-gray-800">{shipmentInfo.current_status?.replace(/_/g, " ")}</span></p>
          {shipmentInfo.origin && <p><span className="font-medium text-gray-600">Origin:</span> {shipmentInfo.origin}</p>}
          {shipmentInfo.destination && <p><span className="font-medium text-gray-600">Destination:</span> {shipmentInfo.destination}</p>}
          {shipmentInfo.consignee_name && <p><span className="font-medium text-gray-600">Consignee:</span> {shipmentInfo.consignee_name}</p>}
        </div>
      )}
      <ol className="relative border-l-2 border-blue-200 ml-3">
        {events.map((ev, i) => (
          <li key={i} className="mb-6 ml-6">
            <span className="absolute -left-2 flex h-4 w-4 items-center justify-center rounded-full bg-blue-600 ring-4 ring-white">
              <span className="h-2 w-2 rounded-full bg-white" />
            </span>
            <div className="text-sm">
              <p className="font-medium text-gray-800">
                {ev.activity || ev.status || ev.Status || "Update"}
              </p>
              {(ev.location || ev.Location) && (
                <p className="text-xs text-gray-500">{ev.location || ev.Location}</p>
              )}
              {(ev.date || ev.Date || ev["sr-status-date"]) && (
                <p className="text-xs text-gray-400">
                  {new Date(ev.date || ev.Date || ev["sr-status-date"]).toLocaleString()}
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
