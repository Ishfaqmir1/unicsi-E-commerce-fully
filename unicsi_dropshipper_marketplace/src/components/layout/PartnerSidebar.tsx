"use client";

import React from "react";
import Link from "next/link";
import { useEffect, useMemo } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Home,
  Activity,
  BarChart3,
  ShoppingCart,
  Package,
  Truck,
  RotateCcw,
  DollarSign,
  TrendingUp,
  Store,
  Settings,
  Users,
  FileText,
  AlertCircle,
  ChevronRight,
  GraduationCap,
  MessageSquare,
  HelpCircle,
  ScrollText,
  Headphones,
} from "lucide-react";
import { cn } from "@/lib/utils";

const menuItems = [
  { icon: Home, label: "Home", href: "/marketplace" },
  {
    icon: BarChart3,
    label: "Analytics",
    href: "/marketplace/dashboard/analytics/overview",
  },
  {
    icon: Users,
    label: "Manage Orders",
    href: "/marketplace/order/manage",
  },
  {
    icon: Package,
    label: "Manage NDR",
    href: "/marketplace/manage-ndr",
  },
  {
    icon: DollarSign,
    label: "Supplier Re-Routing",
    href: "/marketplace/supplier-rerouting",
    // children: [
    //   { label: 'Global Commission', href: '/admin/pricing/global' },
    //   { label: 'Category-wise Pricing', href: '/admin/pricing/category' },
    //   { label: 'Supplier Overrides', href: '/admin/pricing/overrides' },
    //   { label: 'Margin Caps', href: '/admin/pricing/margins' },
    // ],
  },
  {
    icon: ShoppingCart,
    label: "Manage Products",
    href: "/marketplace/manage-products/pushedToShopify",
    // children: [
    //   // {
    //   //   label: "Inventory Request",
    //   //   href: "/marketplace/manage-products/inventoryRequest",
    //   // },
    //   {
    //     label: "Pushed To Shopify",
    //     href: "/marketplace/manage-products/pushedToShopify",
    //   },
    // ],
    // children: [
    //   { label: 'All Orders', href: '/admin/orders' },
    //   { label: 'Processing', href: '/admin/orders/processing' },
    //   { label: 'Shipped', href: '/admin/orders/shipped' },
    //   { label: 'Delivered', href: '/admin/orders/delivered' },
    //   { label: 'Cancelled', href: '/admin/orders/cancelled' },
    // ],
  },
  {
    icon: Truck,
    label: "Hunt Products",
    href: "/marketplace/hands-a-product",
    // children: [
    //   { label: 'Courier Partners', href: '/admin/logistics/partners' },
    //   { label: 'Serviceability', href: '/admin/logistics/serviceability' },
    //   { label: 'Rate Cards', href: '/admin/logistics/rates' },
    //   { label: 'COD Settings', href: '/admin/logistics/cod' },
    //   { label: 'AWB Management', href: '/admin/logistics/awb' },
    // ],
  },
  {
    icon: RotateCcw,
    label: "RTO Intelligence",
    href: "#",
    children: [
      {
        label: "High RTO Pin Codes",
        // href: "/marketplace/rto-intelligence/high-rto-pin-codes",
        href: "/marketplace/rto-intelligence/pincodes",
      },
      { label: "RTO FAQs", href: "/marketplace/rto-intelligence/faqs" },
    ],
  },
  {
    icon: DollarSign,
    label: "Reports",
    href: "/marketplace/reports",
  },
  {
    icon: TrendingUp,
    label: "Payments",
    href: "/marketplace/payments",
  },
  {
    icon: Store,
    label: "Shopify Store Manager",
    href: "/marketplace/shopify-store-manager",
  },
  // {
  //   icon: Settings,
  //   label: "GST Invoices",
  //   href: "/marketplace/gst-invoices",
  // },
  { icon: Headphones, label: "Support", href: "/marketplace/support" },
  {
    icon: HelpCircle,
    label: "FAQs",
    href: "/marketplace/faqs",
    openInNewTab: false,
  },
  // { icon: BarChart3, label: 'Value Added Services', href: '/marketplace/value-added-services' },
  // { icon: HelpCircle, label: 'Clout Training', href: '/marketplace/clout-training' },
  // { icon: HelpCircle, label: 'Clout Feedback', href: '/marketplace/clout-feedback' },
];

interface MenuItem {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  href: string;
  children?: Array<{ label: string; href: string }>;
  openInNewTab?: boolean;
}

export function PartnerSidebar({
  isMobileOpen,
  setIsMobileOpen,
}: {
  isMobileOpen: boolean;
  setIsMobileOpen: (val: boolean) => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [expandedItems, setExpandedItems] = React.useState<Set<string>>(
    new Set(),
  );

  const prefetchHrefs = useMemo(() => {
    const all = new Set<string>();
    menuItems.forEach((item) => {
      if (item.href && item.href !== "#" && !item.openInNewTab) {
        all.add(item.href);
      }
      item.children?.forEach((child) => {
        if (child.href && child.href !== "#") {
          all.add(child.href);
        }
      });
    });
    return Array.from(all);
  }, []);
  const primaryPrefetchHrefs = useMemo(
    () => prefetchHrefs.slice(0, 6),
    [prefetchHrefs],
  );
  const secondaryPrefetchHrefs = useMemo(
    () => prefetchHrefs.slice(6),
    [prefetchHrefs],
  );

  useEffect(() => {
    setIsMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    primaryPrefetchHrefs.forEach((href) => {
      router.prefetch(href);
    });

    if (secondaryPrefetchHrefs.length === 0) return;

    const win = window as Window & {
      requestIdleCallback?: (
        callback: (deadline: {
          didTimeout: boolean;
          timeRemaining: () => number;
        }) => void,
        options?: { timeout: number },
      ) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    let timeoutId: number | null = null;
    let idleId: number | null = null;

    const warmSecondary = () => {
      secondaryPrefetchHrefs.forEach((href) => {
        router.prefetch(href);
      });
    };

    if (typeof win.requestIdleCallback === "function") {
      idleId = win.requestIdleCallback(warmSecondary, {
        timeout: 1500,
      });
    } else {
      timeoutId = window.setTimeout(warmSecondary, 180);
    }

    return () => {
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }
      if (idleId !== null && typeof win.cancelIdleCallback === "function") {
        win.cancelIdleCallback(idleId);
      }
    };
  }, [primaryPrefetchHrefs, secondaryPrefetchHrefs, router]);

  useEffect(() => {
    const newExpanded = new Set<string>();

    menuItems.forEach((item) => {
      if (item.children?.some((child) => pathname.startsWith(child.href))) {
        newExpanded.add(item.label);
      }
    });

    setExpandedItems(newExpanded);
  }, [pathname]);

  const toggleExpand = (label: string) => {
    const newExpanded = new Set(expandedItems);
    if (newExpanded.has(label)) {
      newExpanded.delete(label);
    } else {
      newExpanded.add(label);
    }
    setExpandedItems(newExpanded);
  };

  const isActive = (href: string) => {
    if (href === "/marketplace") {
      return pathname === "/marketplace";
    }

    if (href === "/marketplace/faqs") {
      return pathname.startsWith("/marketplace/faqs");
    }

    return pathname === href;
  };

  const isAnyChildActive = (children?: Array<{ href: string }>) => {
    return children?.some((child) => pathname.startsWith(child.href));
  };

  return (
    <aside
      className={cn(
        "fixed lg:static top-0 left-0 z-400 h-screen w-48  md:w-72 bg-sidebar border-r border-sidebar-border flex flex-col transition-transform duration-300",

        // Desktop
        "lg:translate-x-0",

        // Mobile
        isMobileOpen ? "translate-x-0" : "-translate-x-full",
      )}
    >
      {/* Logo Section */}

      <div className="p-6 border-b border-sidebar-border">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-full my-button text-primary-foreground flex items-center justify-center">
            <span className="text-sm font-bold text-primary">
              <img src="/2.png" alt="" />
            </span>
          </div>
          <div>
            <p className="font-bold text-sidebar-foreground">UNICSI</p>
          </div>
          <div className="lg:hidden shadow-2xl bg-gray-200">
            <button
              className="text-green-600"
              onClick={() => setIsMobileOpen(false)}
            >
              ✕
            </button>
          </div>
        </div>
      </div>

      {/* Menu Items */}
      <nav className="flex-1 overflow-y-auto px-3 py-4">
        <ul className="space-y-2">
          {menuItems.map((item: MenuItem) => {
            const Icon = item.icon;
            const hasChildren = item.children && item.children.length > 0;
            const isExpanded = expandedItems.has(item.label);
            const active =
              isActive(item.href) || isAnyChildActive(item.children);

            return (
              <li key={item.label}>
                <div
                  className={cn(
                    "flex items-center justify-between px-4 py-3 rounded-lg cursor-pointer transition-all",
                    active
                      ? "my-button text-sidebar-primary-foreground"
                      : "text-sidebar-foreground hover:my-button",
                  )}
                  onClick={() => {
                    if (hasChildren) {
                      toggleExpand(item.label);
                    }
                  }}
                >
                  <Link
                    href={item.href !== "#" ? item.href : "#"}
                    className="flex items-center gap-3 flex-1 no-underline"
                    prefetch
                    target={item.openInNewTab ? "_blank" : undefined}
                    rel={item.openInNewTab ? "noopener noreferrer" : undefined}
                    onMouseEnter={() => {
                      if (item.href !== "#" && !item.openInNewTab) {
                        router.prefetch(item.href);
                      }
                    }}
                    onClick={(e) => {
                      if (item.href === "#") {
                        e.preventDefault();
                      }
                    }}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="text-sm font-medium">{item.label}</span>
                  </Link>
                  {hasChildren && (
                    <ChevronRight
                      className={cn(
                        "w-4 h-4 transition-transform",
                        isExpanded && "rotate-90",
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
                          href={child.href !== "#" ? child.href : "#"}
                          prefetch
                          className={cn(
                            "block px-4 py-2 rounded-lg text-sm transition-all no-underline",
                            pathname === child.href
                              ? "my-button text-sidebar-primary-foreground"
                              : "text-sidebar-foreground hover:my-button",
                          )}
                          onMouseEnter={() => {
                            if (child.href !== "#") {
                              router.prefetch(child.href);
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
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}
