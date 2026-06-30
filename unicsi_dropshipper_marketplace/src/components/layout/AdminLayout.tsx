'use client'

import React, { useState, useEffect } from 'react'
import { AdminSidebar } from './AdminSidebar'
import { AdminHeader } from './AdminHeader'

export function AdminLayout({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  return (
    <div className="flex h-screen bg-background">
      {/* Sidebar — only toggle visibility after mount to avoid hydration mismatch */}
      <AdminSidebar open={mounted ? sidebarOpen : true} onClose={() => setSidebarOpen(false)} />

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <AdminHeader
          onMenuClick={() => setSidebarOpen(true)}
          sidebarOpen={mounted ? sidebarOpen : true}
        />
        <main className="min-w-0 flex-1 overflow-y-auto">
          <div className="min-w-0 max-w-full p-6">{children}</div>
        </main>
      </div>
    </div>
  )
}
