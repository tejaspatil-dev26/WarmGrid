import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import './App.css'
import { WarmGridProvider } from './context/WarmGridContext'
import { useWarmGrid } from './context/useWarmGrid'
import { Allocation } from './pages/Allocation'
import { AuthPage } from './pages/AuthPage'
import { Dashboard } from './pages/Dashboard'
import { Inventory } from './pages/Inventory'
import { Landing } from './pages/Landing'
import { Shelters } from './pages/Shelters'
import { Volunteer } from './pages/Volunteer'
import type { UserRole } from './types'

const MapPage = lazy(() => import('./pages/MapPage').then(m => ({ default: m.MapPage })))

function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles: UserRole[]
  children: ReactNode
}) {
  const { currentUser } = useWarmGrid()
  if (!currentUser) {
    return <Navigate to="/login" replace />
  }
  if (!allowedRoles.includes(currentUser.role)) {
    return <Navigate to="/dashboard" replace />
  }
  return <>{children}</>
}

export default function App() {
  return (
    <WarmGridProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<AuthPage />} />
          <Route path="/register" element={<AuthPage register />} />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute allowedRoles={['NGO Admin', 'Shelter Manager', 'Volunteer']}>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/shelters"
            element={
              <ProtectedRoute allowedRoles={['NGO Admin', 'Shelter Manager']}>
                <Shelters />
              </ProtectedRoute>
            }
          />
          <Route
            path="/inventory"
            element={
              <ProtectedRoute allowedRoles={['NGO Admin']}>
                <Inventory />
              </ProtectedRoute>
            }
          />
          <Route
            path="/allocation"
            element={
              <ProtectedRoute allowedRoles={['NGO Admin', 'Shelter Manager']}>
                <Allocation />
              </ProtectedRoute>
            }
          />
          <Route
            path="/volunteer"
            element={
              <ProtectedRoute allowedRoles={['NGO Admin', 'Volunteer']}>
                <Volunteer />
              </ProtectedRoute>
            }
          />
          <Route
            path="/map"
            element={
              <ProtectedRoute allowedRoles={['NGO Admin', 'Shelter Manager', 'Volunteer']}>
                <Suspense fallback={<div role="status" className="data-notice">Loading map…</div>}>
                  <MapPage />
                </Suspense>
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </WarmGridProvider>
  )
}
