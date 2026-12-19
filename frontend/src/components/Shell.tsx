import { useState } from 'react'
import type { ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useWarmGrid } from '../context/useWarmGrid'
import type { UserRole } from '../types'
import { Logo } from './Logo'

interface NavItem {
  label: string
  path: string
  icon: string
  roles: UserRole[]
}

const ALL_NAV_ITEMS: NavItem[] = [
  {
    label: 'Overview',
    path: '/dashboard',
    icon: '▦',
    roles: ['NGO Admin', 'Shelter Manager', 'Volunteer'],
  },
  {
    label: 'Shelters',
    path: '/shelters',
    icon: '⌂',
    roles: ['NGO Admin', 'Shelter Manager'],
  },
  {
    label: 'Inventory',
    path: '/inventory',
    icon: '▤',
    roles: ['NGO Admin'],
  },
  {
    label: 'Weather & allocation',
    path: '/allocation',
    icon: '☁',
    roles: ['NGO Admin', 'Shelter Manager'],
  },
  {
    label: 'Volunteer',
    path: '/volunteer',
    icon: '✓',
    roles: ['NGO Admin', 'Volunteer'],
  },
  {
    label: 'Map',
    path: '/map',
    icon: '⌖',
    roles: ['NGO Admin', 'Shelter Manager', 'Volunteer'],
  },
]

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/)
  if (parts.length === 0) return 'WG'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export function Shell({ children }: { children: ReactNode }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { currentUser, isMockMode, logout, resetDemoData, loading, error, refresh } =
    useWarmGrid()
  const [open, setOpen] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [resetting, setResetting] = useState(false)

  const visibleNav = currentUser
    ? ALL_NAV_ITEMS.filter(item => item.roles.includes(currentUser.role))
    : ALL_NAV_ITEMS

  const currentLabel =
    ALL_NAV_ITEMS.find(item => item.path === location.pathname)?.label ?? 'Platform'
  const initials = currentUser ? getInitials(currentUser.name) : 'WG'

  async function handleResetConfirm() {
    setResetting(true)
    try {
      await resetDemoData()
      setConfirmReset(false)
    } finally {
      setResetting(false)
    }
  }

  function handleLogout() {
    logout()
    navigate('/login')
  }

  return (
    <div className="app-shell">
      <aside className={open ? 'sidebar open' : 'sidebar'}>
        <Logo light />
        <nav aria-label="Main navigation">
          {visibleNav.map(item => (
            <NavLink
              key={item.path}
              to={item.path}
              onClick={() => setOpen(false)}
              className={({ isActive }) => (isActive ? 'active' : '')}
            >
              <span>{item.icon}</span>
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-profile">
            <b>{initials}</b>
            <div>
              <strong>{currentUser ? currentUser.name : 'WarmGrid user'}</strong>
              <span>{currentUser ? currentUser.role : 'Not signed in'}</span>
            </div>
          </div>
          <div className="sidebar-actions">
            {isMockMode && (
              <button
                type="button"
                className="btn btn-sm btn-light-outline"
                onClick={() => {
                  setOpen(false)
                  setConfirmReset(true)
                }}
              >
                Reset demo
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm btn-light-outline"
              onClick={handleLogout}
            >
              Logout
            </button>
          </div>
        </div>
      </aside>

      {open && (
        <button
          type="button"
          className="sidebar-scrim"
          aria-label="Close navigation"
          onClick={() => setOpen(false)}
        />
      )}

      <div className="workspace">
        <header className="topbar">
          <button
            type="button"
            className="menu-button"
            onClick={() => setOpen(true)}
            aria-label="Open navigation"
          >
            ☰
          </button>
          <div>
            <span>WarmGrid operations</span>
            <strong>{currentLabel}</strong>
          </div>
          <div className="top-actions">
            <span className={`status-dot ${isMockMode ? 'demo' : ''}`}>
              {isMockMode ? 'Demo mode active' : 'Live API mode'}
            </span>
            <div className="topbar-controls">
              {currentUser && (
                <span className="badge badge-info">{currentUser.role}</span>
              )}
              <div className="avatar" title={currentUser?.name ?? 'WarmGrid user'}>
                {initials}
              </div>
            </div>
          </div>
        </header>

        <main className="page-content">
          {error && (
            <div className="message error" style={{ marginBottom: 16 }}>
              <strong>Unable to load workspace data:</strong> {error}{' '}
              <button
                type="button"
                className="btn btn-sm btn-outline"
                style={{ marginLeft: 10 }}
                onClick={() => void refresh()}
              >
                Retry
              </button>
            </div>
          )}
          {loading ? (
            <div className="panel">
              <p style={{ color: '#718793', margin: 0 }}>Loading WarmGrid workspace…</p>
            </div>
          ) : (
            children
          )}
        </main>
      </div>

      {confirmReset && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="reset-title">
          <div className="modal-card">
            <div className="modal-header">
              <h3 id="reset-title">Reset demonstration data?</h3>
              <button
                type="button"
                className="modal-close"
                onClick={() => setConfirmReset(false)}
              >
                ✕
              </button>
            </div>
            <p style={{ color: '#526978', fontSize: 14, marginTop: 0 }}>
              This will restore the initial 3 shelters, 1 collection centre, 300 blanket
              requests, 200 available blankets, and clear any added allocations or delivery tasks.
            </p>
            <div className="form-actions" style={{ marginTop: 20 }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setConfirmReset(false)}
                disabled={resetting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => void handleResetConfirm()}
                disabled={resetting}
              >
                {resetting ? 'Resetting…' : 'Confirm reset'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
