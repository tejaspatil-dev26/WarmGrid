import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Logo } from '../components/Logo'
import { useWarmGrid } from '../context/useWarmGrid'
import type { UserRole } from '../types'

const ROLES: UserRole[] = ['NGO Admin', 'Shelter Manager', 'Volunteer']

export function AuthPage({ register = false }: { register?: boolean }) {
  const navigate = useNavigate()
  const { demoUsers, currentUser, loginAsDemoUser, logout } = useWarmGrid()

  const [selectedUserId, setSelectedUserId] = useState<string>(
    currentUser?.id ?? demoUsers[0]?.id ?? '',
  )
  const [role, setRole] = useState<UserRole>('Volunteer')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  function handleDemoLogin() {
    if (!selectedUserId) {
      setError('Select a demo profile to continue.')
      return
    }
    setError('')
    loginAsDemoUser(selectedUserId)
    navigate('/dashboard')
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setNotice('')

    if (register) {
      if (!name.trim() || !email.trim()) {
        setError('Please enter your full name and email address.')
        return
      }
      if (!email.includes('@')) {
        setError('Please enter a valid email address.')
        return
      }
      const matchingDemo = demoUsers.find(u => u.role === role)
      if (role === 'NGO Admin') {
        setNotice(
          'Registration preview validated. Self-selected NGO Admin roles require Amazon Cognito verification in production; use the Demo Access selector below to explore the NGO Admin workspace.',
        )
        return
      }
      if (matchingDemo) {
        loginAsDemoUser(matchingDemo.id)
        navigate('/dashboard')
      }
      return
    }

    // Login mode: allow signing in via selected demo profile
    handleDemoLogin()
  }

  return (
    <div className="auth-page">
      <Link className="auth-brand" to="/">
        <Logo />
      </Link>

      <form className="auth-card" onSubmit={handleFormSubmit} noValidate>
        <span className="eyebrow">
          {register ? 'Create an account' : 'Demo workspace access'}
        </span>
        <h1>{register ? 'Join WarmGrid' : 'Sign in'}</h1>
        <p>
          {register
            ? 'Prepare your organization profile. Production accounts will use Amazon Cognito.'
            : 'Select a demonstration profile to explore WarmGrid without entering real passwords.'}
        </p>

        {currentUser && (
          <div className="message success">
            Signed in as <strong>{currentUser.name}</strong> ({currentUser.role}).{' '}
            <Link to="/dashboard">Go to dashboard</Link> or{' '}
            <button
              type="button"
              className="btn btn-sm btn-outline"
              style={{ marginLeft: 6 }}
              onClick={logout}
            >
              Sign out
            </button>
          </div>
        )}

        {register ? (
          <>
            <label>
              Full name
              <input
                name="name"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="e.g. Ananya Sharma"
                required
              />
            </label>
            <label>
              Email address
              <input
                name="email"
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@organization.org"
                required
              />
            </label>
            <fieldset>
              <legend
                style={{ fontSize: 13, fontWeight: 800, color: '#405967', marginBottom: 8 }}
              >
                Requested platform role
              </legend>
              <div className="role-options">
                {ROLES.map(r => (
                  <button
                    type="button"
                    className={role === r ? 'selected' : ''}
                    onClick={() => setRole(r)}
                    key={r}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </fieldset>
          </>
        ) : (
          <fieldset>
            <legend
              style={{ fontSize: 13, fontWeight: 800, color: '#405967', marginBottom: 4 }}
            >
              Choose a demo user
            </legend>
            <div className="demo-user-list">
              {demoUsers.map(user => (
                <button
                  key={user.id}
                  type="button"
                  className={`demo-user-btn ${selectedUserId === user.id ? 'selected' : ''}`}
                  onClick={() => {
                    setSelectedUserId(user.id)
                    setError('')
                  }}
                >
                  <div>
                    <strong>{user.name}</strong>
                    <small>{user.organization}</small>
                  </div>
                  <span className="badge badge-info">{user.role}</span>
                </button>
              ))}
            </div>
          </fieldset>
        )}

        {error && <div className="message error">{error}</div>}
        {notice && <div className="message success">{notice}</div>}

        <button className="btn btn-primary auth-submit" type="submit">
          {register ? 'Continue registration preview' : 'Enter demo workspace'}
        </button>

        {register && (
          <button
            type="button"
            className="btn btn-outline auth-submit"
            style={{ marginTop: 10 }}
            onClick={() => navigate('/login')}
          >
            Use existing demo profile
          </button>
        )}

        <p className="auth-switch">
          {register ? 'Already have an account?' : 'New to WarmGrid?'}{' '}
          <Link to={register ? '/login' : '/register'}>
            {register ? 'Sign in' : 'Register'}
          </Link>
        </p>
      </form>
    </div>
  )
}
