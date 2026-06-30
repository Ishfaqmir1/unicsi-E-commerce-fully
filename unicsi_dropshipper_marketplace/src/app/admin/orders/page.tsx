import { AdminOrdersDashboard } from "./_components/AdminOrdersDashboard"

export const metadata = {
  title: "Manage Orders - Admin Panel",
  description: "View and manage all orders on the platform",
}

export default function OrdersPage() {
  return (
    <AdminOrdersDashboard
      title="Manage Orders"
      description="Centralized order operations powered by real Shopify order data."
      initialStatus="all"
      lockStatus={false}
    />
  )
}
