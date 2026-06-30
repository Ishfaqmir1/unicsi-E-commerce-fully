import { AdminOrdersDashboard } from "../_components/AdminOrdersDashboard"

export default function ProcessingOrdersPage() {
  return (
    <AdminOrdersDashboard
      title="Processing Orders"
      description="Orders that are waiting for dispatch or currently on hold."
      initialStatus="processing"
      lockStatus
    />
  )
}