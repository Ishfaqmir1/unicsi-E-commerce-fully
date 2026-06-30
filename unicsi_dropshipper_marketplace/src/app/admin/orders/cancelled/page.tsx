import { AdminOrdersDashboard } from "../_components/AdminOrdersDashboard"

export default function CancelledOrdersPage() {
  return (
    <AdminOrdersDashboard
      title="Cancelled Orders"
      description="Orders cancelled across the platform with supplier-wise insights."
      initialStatus="cancelled"
      lockStatus
    />
  )
}