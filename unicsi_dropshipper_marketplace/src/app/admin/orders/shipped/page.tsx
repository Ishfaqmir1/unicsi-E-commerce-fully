import { AdminOrdersDashboard } from "../_components/AdminOrdersDashboard"

export default function ShippedOrdersPage() {
  return (
    <AdminOrdersDashboard
      title="Shipped Orders"
      description="Orders that are dispatched and currently in transit."
      initialStatus="shipped"
      lockStatus
    />
  )
}