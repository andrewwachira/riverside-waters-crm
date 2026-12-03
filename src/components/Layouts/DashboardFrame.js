"use client"
import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import Sidebar from "@/components/Sidebar"
import Header from "@/components/Header"

// The sidebar and header around every dashboard page. Used once, by the dashboard layout, so it stays
// in place while the page inside it changes.
export default function DashboardFrame({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false) // on phones, where the sidebar slides over the page
  const pathname = usePathname()
  useEffect(() => { setSidebarOpen(false) }, [pathname])

  return (
    <div className="flex">
      <Sidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
      {/* min-w-0: without it this flex item grows to its widest content and phones scroll sideways */}
      <div className="relative flex min-w-0 flex-1 flex-col motion-safe:transition-[margin] motion-safe:duration-200 lg:ml-[var(--sidebar-width)]">
        <Header sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
        <main className="dark:bg-boxdark-2 dark:text-bodydark max-h-full">
          <div className="mx-auto max-w-screen-2xl p-4 md:p-6 2xl:p-10">
            {children}
          </div>
        </main>
      </div>
    </div>
  )
}
