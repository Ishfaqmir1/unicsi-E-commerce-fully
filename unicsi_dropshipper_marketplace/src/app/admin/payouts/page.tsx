import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { DollarSign, Users, FileText, Wallet, ArrowRight, BarChart3 } from 'lucide-react'
import Link from 'next/link'

export const metadata = {
  title: 'Payouts - Admin Panel',
  description: 'Financial settlement control',
}

const sections = [
  {
    title: 'Supplier Payouts',
    description: 'Manage supplier payment settlements and bank transfers',
    href: '/admin/payouts/suppliers',
    icon: DollarSign,
    color: 'text-green-600',
    bg: 'bg-green-500/10',
  },
  {
    title: 'Partner Payouts',
    description: 'Manage logistics and service partner payments',
    href: '/admin/payouts/partners',
    icon: Users,
    color: 'text-blue-600',
    bg: 'bg-blue-500/10',
  },
  {
    title: 'Settlement Reports',
    description: 'Financial settlement and reconciliation reports',
    href: '/admin/payouts/settlement',
    icon: FileText,
    color: 'text-purple-600',
    bg: 'bg-purple-500/10',
  },
  {
    title: 'Transaction History',
    description: 'Complete payment and transaction ledger',
    href: '/admin/payouts/transactions',
    icon: BarChart3,
    color: 'text-orange-600',
    bg: 'bg-orange-500/10',
  },
  {
    title: 'Wallet Management',
    description: 'Manage supplier and partner wallet balances',
    href: '/admin/payouts/wallet',
    icon: Wallet,
    color: 'text-primary',
    bg: 'bg-primary/10',
  },
  {
    title: 'Platform Payment',
    description: 'Configure bank & UPI details for collecting payments',
    href: '/admin/payouts/platform-payment',
    icon: DollarSign,
    color: 'text-emerald-600',
    bg: 'bg-emerald-500/10',
  },
]

export default function PayoutsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground">Payouts & Wallet</h1>
        <p className="text-muted-foreground mt-1">
          Financial settlement, wallet management, and payment configuration
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {sections.map((section) => (
          <Link key={section.href} href={section.href}>
            <Card className="hover:shadow-md transition-shadow cursor-pointer h-full group">
              <CardContent className="pt-6 pb-5">
                <div className="flex items-start gap-4">
                  <div className={`rounded-lg ${section.bg} p-2.5 shrink-0`}>
                    <section.icon className={`h-5 w-5 ${section.color}`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-foreground">{section.title}</h3>
                      <ArrowRight className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                    </div>
                    <p className="text-sm text-muted-foreground mt-1">{section.description}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  )
}
