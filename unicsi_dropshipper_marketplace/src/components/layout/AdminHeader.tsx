'use client'

import { Search, Bell, HelpCircle, LogOut, Menu } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useEffect } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { useUser, useLogout } from '@/hooks/useAuth'
import { NotificationDropdown } from '@/components/layout/NotificationDropdown'
import { useRouter } from "next/navigation";
import Link from "next/link";

interface AdminHeaderProps {
  onMenuClick?: () => void
  sidebarOpen?: boolean
}

export function AdminHeader({ onMenuClick, sidebarOpen = true }: AdminHeaderProps) {
  const { data: user } = useUser()
  const { mutate: logout } = useLogout()
  const router = useRouter()

  const userName = user?.data?.name
  const userEmail = user?.data?.email
  const userAvatarUrl =
    user?.data?.avatar_url ||
    user?.data?.profile_photo ||
    user?.data?.photo ||
    user?.data?.image ||
    undefined
  const userInitials = user?.data?.name?.substring(0, 2).toUpperCase()

  useEffect(() => {
    router.prefetch("/admin/change-password")
  }, [router])

  return (
    <header className="h-16 bg-background border-b border-border sticky top-0 z-40">
      <div className="h-full flex items-center justify-between px-6 gap-4">
        {/* Hamburger to open sidebar when closed */}
        {!sidebarOpen && onMenuClick ? (
          <Button
            variant="ghost"
            size="icon"
            onClick={onMenuClick}
            className="shrink-0 rounded-lg"
            aria-label="Open sidebar"
          >
            <Menu className="w-5 h-5" />
          </Button>
        ) : null}

        {/* Search Bar */}
        <div className="flex-1 max-w-md">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Find the product you're looking for"
              className="pl-10 bg-input border-border placeholder:text-muted-foreground"
            />
          </div>
        </div>

        {/* Right Section */}
        <div className="flex items-center gap-4">
          {/* Search Button */}
          <Button
            variant="default"
            className="my-button hover:bg-primary/90 text-primary-foreground rounded-full px-6"
          >
            Search
          </Button>

          {/* Help Icon */}
          <Button variant="ghost" size="icon" className="rounded-full">
            <HelpCircle className="w-5 h-5 text-foreground" />
          </Button>

          {/* Notifications */}
          <NotificationDropdown />

          {/* User Profile Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                className="flex items-center gap-3 px-3 py-2 h-auto rounded-lg hover:my-button"
              >
                <Avatar className="h-8 w-8">
                  <AvatarImage src={userAvatarUrl} alt={userName} />
                  <AvatarFallback className="my-button text-primary-foreground text-xs font-semibold">
                    {userInitials}
                  </AvatarFallback>
                </Avatar>
                <div className="text-left hidden sm:block">
                  <p className="text-sm font-medium text-foreground">{userName}</p>
                  <p className="text-xs text-muted-foreground">{userEmail}</p>
                </div>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <div className="px-2 py-1.5">
                <p className="text-sm font-medium text-foreground">{userName}</p>
                <p className="text-xs text-muted-foreground">{userEmail}</p>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link
                  href="/admin/change-password"
                  prefetch
                  onMouseEnter={() => router.prefetch("/admin/change-password")}
                >
                  Change Password
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-destructive focus:text-destructive flex items-center gap-2">
                <LogOut className="w-4 h-4" />
                <span onClick={() => logout()}>Logout</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  )
}

// test data for order payment tracker page
