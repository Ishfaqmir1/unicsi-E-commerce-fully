'use client'

import React from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname, useRouter } from 'next/navigation'
import {
  Home,
  BarChart3,
  ShoppingCart,
  Package,
  Truck,
  RotateCcw,
  DollarSign,
  TrendingUp,
  Settings,
  Users,
  Store,
  ChevronRight,
  HelpCircle,
  Menu,
  Shield,
} from 'lucide-react'
import { cn } from '@/lib/utils'

interface MenuItem {
  icon: React.ComponentType<{ className?: string }>
  label: string
  href: string
  children?: Array<{ label: string; href: string }>
}

interface AdminSidebarProps {
  open?: boolean
  onClose?: () => void
}

const SIDEBAR_MENU: MenuItem[] = [
  { icon: Home, label: 'Dashboard', href: '/admin/dashboard' },
  {
    icon: Users,
    label: 'Supplier Management',
    href: '#',
    children: [
      { label: 'All Suppliers', href: '/admin/suppliers' },
      { label: 'KYC Verification', href: '/admin/suppliers/kyc' },
    ],
  },
  {
    icon: Store,
    label: 'Dropshipper Management',
    href: '#',
    children: [
      { label: 'All Dropshippers', href: '/admin/dropshippers' },
      { label: 'KYC Verification', href: '/admin/dropshippers/kyc' },
      { label: 'Shopify Stores', href: '/admin/dropshippers/shopify-stores' },
    ],
  },
  {
    icon: Package,
    label: 'Product Management',
    href: '#',
    children: [
      { label: 'Pending Approvals', href: '/admin/products/pending' },
      { label: 'Live Products', href: '/admin/products/live' },
      { label: 'Rejected Products', href: '/admin/products/rejected' },
      { label: 'Product Categories', href: '/admin/products/categories' },
    ],
  },
  {
    icon: DollarSign,
    label: 'Pricing & Commission',
    href: '#',
    children: [
      { label: 'Global Commission', href: '/admin/pricing/global' },
      { label: 'Smart Pricing', href: '/admin/pricing/smart' },
    ],
  },
  {
    icon: ShoppingCart,
    label: 'Order Management',
    href: '#',
    children: [
      { label: 'All Orders', href: '/admin/orders' },
      { label: 'Processing', href: '/admin/orders/processing' },
      { label: 'Shipped', href: '/admin/orders/shipped' },
      { label: 'Delivered', href: '/admin/orders/delivered' },
      { label: 'Cancelled', href: '/admin/orders/cancelled' },
      { label: 'Bulk order configuration', href: '/admin/orders/bulk-config' },
      { label: 'Bulk payment queue', href: '/admin/orders/bulk-review' },
    ],
  },
  {
    icon: Truck,
    label: 'Logistics & Courier',
    href: '#',
    children: [
      { label: 'Courier Partners', href: '/admin/logistics/partners' },
      { label: 'Serviceability', href: '/admin/logistics/serviceability' },
      { label: 'Rate Cards', href: '/admin/logistics/rates' },
      { label: 'COD Settings', href: '/admin/logistics/cod' },
      { label: 'AWB Management', href: '/admin/logistics/awb' },
    ],
  },
  {
    icon: RotateCcw,
    label: 'RTO & Disputes',
    href: '#',
    children: [
      { label: 'Support Tickets', href: '/admin/rto/tickets' },
      { label: 'Penalties', href: '/admin/rto/penalties' },
      { label: 'Fraud & RTO Risk', href: '/admin/rto/fraudrtorisk' },
    ],
  },
  {
    icon: DollarSign,
    label: 'Payouts & Wallet',
    href: '#',
    children: [
      { label: 'Supplier Payouts', href: '/admin/payouts/suppliers' },
      { label: 'Partner Payouts', href: '/admin/payouts/partners' },
      { label: 'Settlement Reports', href: '/admin/payouts/settlement' },
      { label: 'Transaction History', href: '/admin/payouts/transactions' },
      { label: 'Wallet Management', href: '/admin/payouts/wallet' },
      { label: 'Platform payment', href: '/admin/payouts/platform-payment' },
    ],
  },
  {
    icon: TrendingUp,
    label: 'Analytics & Reports',
    href: '#',
    children: [
      { label: 'Analytics Dashboard', href: '/admin/analytics' },
      { label: 'Custom Reports', href: '/admin/analytics/custom' },
    ],
  },
  // {
  //   icon: Settings,
  //   label: 'Compliance & Settings',
  //   href: '#',
  //   children: [
  //     { label: 'KYC Management', href: '/admin/compliance/kyc' },
  //     { label: 'Tax Configuration', href: '/admin/compliance/tax' },
  //     { label: 'Audit Logs', href: '/admin/compliance/audit' },
  //     { label: 'User Roles', href: '/admin/compliance/roles' },
  //     { label: 'Feature Flags', href: '/admin/compliance/flags' },
  //     { label: 'API Keys', href: '/admin/compliance/api-keys' },
  //   ],
  // },
    {
    icon: Shield,
    label: 'Governance',
    href: '#',
    children: [
      { label: 'Team & Roles', href: '/admin/team' },
      { label: 'Audit Log', href: '/admin/audit-log' },
    ],
  },
  // { icon: BarChart3, label: 'Activity', href: '/admin/activity' },
  // { icon: HelpCircle, label: 'Help & Support', href: '/admin/support' },
]

export function AdminSidebar({ open = true, onClose }: AdminSidebarProps) {
  const pathname = usePathname()
  const router = useRouter()
  const [expandedItems, setExpandedItems] = React.useState<Set<string>>(new Set())

  const prefetchHrefs = React.useMemo(() => {
    const all = new Set<string>()
    SIDEBAR_MENU.forEach((item) => {
      if (item.href && item.href !== '#') {
        all.add(item.href)
      }
      item.children?.forEach((child) => {
        if (child.href && child.href !== '#') {
          all.add(child.href)
        }
      })
    })
    return Array.from(all)
  }, [])

  React.useEffect(() => {
    const openLabels = SIDEBAR_MENU.filter((item) =>
      item.children?.some((child) => pathname.startsWith(child.href)),
    ).map((item) => item.label)
    if (openLabels.length === 0) return
    setExpandedItems((prev) => {
      const next = new Set(prev)
      for (const label of openLabels) next.add(label)
      return next
    })
  }, [pathname])

  React.useEffect(() => {
    prefetchHrefs.forEach((href) => {
      router.prefetch(href)
    })
  }, [prefetchHrefs, router])

  const toggleExpand = (label: string) => {
    const newExpanded = new Set(expandedItems)
    if (newExpanded.has(label)) {
      newExpanded.delete(label)
    } else {
      newExpanded.add(label)
    }
    setExpandedItems(newExpanded)
  }

  const isActive = (href: string) => {
    return pathname.startsWith(href) && href !== '#'
  }

  const isAnyChildActive = (children?: Array<{ href: string }>) => {
    return children?.some((child) => pathname.startsWith(child.href))
  }

  if (!open) return null

  return (
    <aside className="w-64 bg-sidebar border-r border-sidebar-border h-screen overflow-y-auto flex flex-col sticky top-0 shrink-0">
      {/* Logo Section + Hamburger */}
      <div className="p-6 border-b border-sidebar-border">
        <div className="flex items-center justify-between gap-2">
          <Link href="/admin/dashboard" className="flex items-center min-w-0">
            <Image
              src="/images/logoWithoutBg.png"
              alt="UNICSI"
              width={140}
              height={44}
              className="object-contain h-11 w-auto max-w-[180px]"
            />
          </Link>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-sidebar-foreground hover:bg-sidebar-border hover:text-sidebar-foreground transition-colors shrink-0"
              aria-label="Close sidebar"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Menu Items */}
      <nav className="flex-1 overflow-y-auto px-3 py-4">
        <ul className="space-y-2">
          {SIDEBAR_MENU.map((item: MenuItem) => {
            const Icon = item.icon
            const hasChildren = item.children && item.children.length > 0
            const isExpanded = expandedItems.has(item.label)
            const active =
              isActive(item.href) || isAnyChildActive(item.children)

            return (
              <li key={item.label}>
                <div
                  className={cn(
                    'flex items-center justify-between px-4 py-3 rounded-lg cursor-pointer transition-all',
                    active
                      ? 'my-button text-sidebar-primary-foreground'
                      : 'text-sidebar-foreground hover:my-button'
                  )}
                  onClick={() => {
                    if (hasChildren) {
                      toggleExpand(item.label)
                    }
                  }}
                >
                  <Link
                    href={item.href !== '#' ? item.href : '#'}
                    prefetch
                    className="flex items-center gap-3 flex-1 no-underline"
                    onMouseEnter={() => {
                      if (item.href !== '#') {
                        router.prefetch(item.href)
                      }
                    }}
                    onClick={(e) => {
                      if (item.href === '#') {
                        e.preventDefault()
                      }
                    }}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="text-sm font-medium">{item.label}</span>
                  </Link>
                  {hasChildren && (
                    <ChevronRight
                      className={cn(
                        'w-4 h-4 transition-transform',
                        isExpanded && 'rotate-90'
                      )}
                    />
                  )}
                </div>

                {/* Sub Items */}
                {hasChildren && isExpanded && (
                  <ul className="ml-4 mt-2 space-y-1 border-l border-sidebar-border pl-3">
                    {item.children?.map((child) => (
                      <li key={child.label}>
                        <Link
                          href={child.href !== '#' ? child.href : '#'}
                          prefetch
                          className={cn(
                            'block px-4 py-2 rounded-lg text-sm transition-all no-underline',
                            pathname === child.href
                              ? 'my-button text-sidebar-primary-foreground'
                              : 'text-sidebar-foreground hover:my-button'
                          )}
                          onMouseEnter={() => {
                            if (child.href !== '#') {
                              router.prefetch(child.href)
                            }
                          }}
                        >
                          {child.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      </nav>
    </aside>
  )
}