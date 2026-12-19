import { ForecastNotice } from '../components/ForecastNotice'
import { weatherTime } from '../services/shelterWeather'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { PageTitle } from '../components/PageTitle'
import { Shell } from '../components/Shell'
import { useWarmGrid } from '../context/useWarmGrid'
import type { PriorityLevel, SupplyCategory } from '../types'
import { getRequestOutstandingShortage } from '../utils/priorityCalculator'

const CATEGORIES: SupplyCategory[] = ['Blankets', 'Winter jackets', 'Warm clothing']

function priorityBadgeClass(level: PriorityLevel): string {
  if (level === 'High') return 'badge badge-high'
  if (level === 'Moderate') return 'badge badge-moderate'
  return 'badge badge-low'
}

function formatTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function Dashboard() {
  const navigate = useNavigate()
  const { state, summary, priorityScores, forecast, currentUser, createRequest } = useWarmGrid()

  const [showRequestModal, setShowRequestModal] = useState(false)
  const [shelterId, setShelterId] = useState('')
  const [category, setCategory] = useState<SupplyCategory>('Blankets')
  const [requiredQuantity, setRequiredQuantity] = useState('50')
  const [currentlyAvailableQuantity, setCurrentlyAvailableQuantity] = useState('0')
  const [notes, setNotes] = useState('')
  const [formError, setFormError] = useState('')
  const [formSuccess, setFormSuccess] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const canCreateRequest =
    currentUser?.role === 'NGO Admin' || currentUser?.role === 'Shelter Manager'

  function openNewRequestModal() {
    setShelterId(state?.shelters[0]?.id ?? '')
    setCategory('Blankets')
    setRequiredQuantity('50')
    setCurrentlyAvailableQuantity('0')
    setNotes('')
    setFormError('')
    setFormSuccess('')
    setShowRequestModal(true)
  }

  async function handleRequestSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')
    setFormSuccess('')

    const reqQty = Number(requiredQuantity)
    const availQty = Number(currentlyAvailableQuantity)
    if (!shelterId) {
      setFormError('Please select a shelter.')
      return
    }
    if (!Number.isInteger(reqQty) || reqQty <= 0) {
      setFormError('Required quantity must be a positive whole number.')
      return
    }
    if (!Number.isInteger(availQty) || availQty < 0) {
      setFormError('Currently available quantity must be 0 or greater.')
      return
    }

    setSubmitting(true)
    try {
      await createRequest({
        shelterId,
        category,
        requiredQuantity: reqQty,
        currentlyAvailableQuantity: availQty,
        notes,
      })
      setFormSuccess('Supply request submitted.')
      setShowRequestModal(false)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not create supply request.')
    } finally {
      setSubmitting(false)
    }
  }

  const shelters = state?.shelters ?? []
  const requests = state?.requests ?? []
  const weatherList = state?.weather ?? []
  const activity = state?.activity ?? []
  const shelterMap = new Map(shelters.map(s => [s.id, s]))

  return (
    <Shell>
      <PageTitle
        title="Operations overview"
        description="Weather-aware winter relief coordination"
        action={
          canCreateRequest ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={openNewRequestModal}
            >
              New request
            </button>
          ) : (
            <Link className="btn btn-primary" to="/volunteer">
              View tasks
            </Link>
          )
        }
      />

      {formSuccess && (
        <div className="message success" style={{ marginBottom: 16 }}>
          {formSuccess}
        </div>
      )}

      <div className="stats-grid">
        <article className="stat-card">
          <span>Available blankets</span>
          <strong>{summary.availableBlankets}</strong>
          <small>Ready at collection centre</small>
        </article>
        <article className="stat-card">
          <span>Registered shelters</span>
          <strong>{summary.registeredShelters}</strong>
          <small>Active winter shelters</small>
        </article>
        <article className="stat-card">
          <span>Pending requests</span>
          <strong>{summary.pendingRequests}</strong>
          <small>Requests with open shortage</small>
        </article>
        <article className="stat-card">
          <span>Active volunteers</span>
          <strong>{summary.activeVolunteers}</strong>
          <small>Available for dispatch</small>
        </article>
      </div>

      <div className="dashboard-grid">
        <section className="panel wide">
          <div className="panel-heading">
            <div>
              <b>High-priority shelters</b>
              <span>Ranked by Winter Priority Index (WPI)</span>
            </div>
          </div>
          {priorityScores.length === 0 ? (
            <div className="data-notice">
              <b>No shelters registered</b>
              <span>Add a shelter to begin tracking priority scores.</span>
            </div>
          ) : (
            <div className="list-stack">
              {priorityScores.slice(0, 4).map(score => {
                const shelter = shelterMap.get(score.shelterId)
                const outstanding = requests
                  .filter(r => r.shelterId === score.shelterId)
                  .reduce((sum, r) => sum + getRequestOutstandingShortage(r), 0)
                return (
                  <div className="list-row" key={score.shelterId}>
                    <div>
                      <strong>{score.shelterName}</strong>
                      <small>
                        {shelter ? `${shelter.city}, ${shelter.state}` : 'Location pending'} ·{' '}
                        {outstanding} units outstanding
                      </small>
                    </div>
                    <div className="list-row-right">
                      <span className={priorityBadgeClass(score.level)}>
                        {score.level} ({score.wpiScore})
                      </span>
                      <Link
                        to={`/map?focus=${encodeURIComponent(score.shelterId)}`}
                        style={{ fontSize: 12, color: '#26759a', fontWeight: 700 }}
                      >
                        View on map
                      </Link>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div>
              <b>Weather</b>
              <span>Current shelter conditions</span>
            </div>
          </div>
          <ForecastNotice />
          {weatherList.length === 0 ? (
            <div className="data-notice">
              <b>{forecast.loading ? 'Loading weather…' : 'No shelter forecasts available'}</b>
            </div>
          ) : (
            <div className="list-stack">
              {weatherList.map(w => {
                const shelter = shelterMap.get(w.shelterId)
                return (
                  <div className="list-row" key={w.shelterId}>
                    <div>
                      <strong>{shelter?.city ?? w.shelterId}</strong>
                      <small>{w.condition}</small>
                      <small>{weatherTime(w.updatedAt).split(', ').pop()}</small>
                    </div>
                    <div className="list-row-right">
                      <strong style={{ color: '#102b3f', fontSize: 14 }}>
                        {w.temperatureCelsius}°C
                      </strong>
                      <small>Overnight feels-like low {w.overnightFeelsLikeCelsius}°C</small>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        <section className="panel wide">
          <div className="panel-heading">
            <div>
              <b>Recent activity</b>
              <span>Confirmed operational events</span>
            </div>
          </div>
          {activity.length === 0 ? (
            <div className="data-notice">
              <b>No activity yet</b>
              <span>Operational updates will appear here as actions occur.</span>
            </div>
          ) : (
            <div className="list-stack">
              {activity.slice(0, 6).map(item => (
                <div className="list-row" key={item.id}>
                  <div>
                    <strong>{item.message}</strong>
                    <small>
                      {item.actorName} ({item.actorRole})
                    </small>
                  </div>
                  <div className="list-row-right">
                    <small>{formatTime(item.timestamp)}</small>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div>
              <b>Quick actions</b>
              <span>Navigate to operations</span>
            </div>
          </div>
          <div className="quick-actions">
            {canCreateRequest && (
              <button
                type="button"
                onClick={() => navigate('/shelters?action=add-shelter')}
              >
                Add shelter
              </button>
            )}
            {currentUser?.role === 'NGO Admin' && (
              <Link to="/inventory">Update inventory</Link>
            )}
            {canCreateRequest && <Link to="/allocation">Review allocation</Link>}
            {(currentUser?.role === 'NGO Admin' || currentUser?.role === 'Volunteer') && (
              <Link to="/volunteer">Volunteer deliveries</Link>
            )}
            <Link to="/map">Open operations map</Link>
          </div>
        </section>
      </div>

      {showRequestModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dash-req-title"
        >
          <div className="modal-card">
            <div className="modal-header">
              <h3 id="dash-req-title">New supply request</h3>
              <button
                type="button"
                className="modal-close"
                onClick={() => setShowRequestModal(false)}
              >
                ✕
              </button>
            </div>
            <form className="form-grid" onSubmit={e => void handleRequestSubmit(e)}>
              <label className="form-span-full">
                Shelter
                <select
                  value={shelterId}
                  onChange={e => setShelterId(e.target.value)}
                  required
                >
                  {shelters.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.city})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Supply category
                <select
                  value={category}
                  onChange={e => setCategory(e.target.value as SupplyCategory)}
                >
                  {CATEGORIES.map(c => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Total required
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={requiredQuantity}
                  onChange={e => setRequiredQuantity(e.target.value)}
                  required
                />
              </label>
              <label>
                Currently available
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={currentlyAvailableQuantity}
                  onChange={e => setCurrentlyAvailableQuantity(e.target.value)}
                  required
                />
              </label>
              <label className="form-span-full">
                Additional notes
                <textarea
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  placeholder="Urgency details or occupant needs"
                />
              </label>
              {formError && (
                <div className="message error form-span-full">{formError}</div>
              )}
              <div className="form-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setShowRequestModal(false)}
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submitting}
                >
                  {submitting ? 'Submitting…' : 'Submit request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Shell>
  )
}
