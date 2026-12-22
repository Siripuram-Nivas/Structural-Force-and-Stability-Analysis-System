import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Sidebar } from '../components/layout/Sidebar'
import { Topbar } from '../components/layout/Topbar'
import { useStructure } from '../state/StructureContext'

export function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const location = useLocation()
  const { undo, redo } = useStructure()

  useEffect(() => {
    setSidebarOpen(false)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [location.pathname])

  // Global undo / redo, but never hijack text editing inside a field.
  useEffect(() => {
    const handler = (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') return
      const target = event.target
      if (target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"]')) return
      event.preventDefault()
      if (event.shiftKey) redo()
      else undo()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [undo, redo])

  return (
    <div className="min-h-screen lg:pl-[272px]">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <Topbar onOpenSidebar={() => setSidebarOpen(true)} />
      <main className="mx-auto w-full max-w-[1640px] px-4 pt-5 pb-16 sm:px-6 lg:px-8">
        <Outlet />
      </main>
      <footer className="mx-auto w-full max-w-[1640px] px-4 pb-8 sm:px-6 lg:px-8">
        <div className="section-rule mb-3" />
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-muted/70">
          <span>STRUCTURA · Structural Force and Stability Analysis System</span>
          <span className="mono">2D pin-jointed trusses · linear static equilibrium · NumPy-verified</span>
        </div>
      </footer>
    </div>
  )
}
