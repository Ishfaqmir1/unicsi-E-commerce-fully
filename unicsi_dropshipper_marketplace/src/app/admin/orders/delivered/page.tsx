import { AdminOrdersDashboard } from "../_components/AdminOrdersDashboard"

export default function DeliveredOrdersPage() {
  return (
    <AdminOrdersDashboard
      title="Delivered Orders"
      description="Orders successfully delivered to customers."
      initialStatus="delivered"
      lockStatus
    />
  )
}