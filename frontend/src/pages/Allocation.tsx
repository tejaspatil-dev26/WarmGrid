import { ForecastNotice } from '../components/ForecastNotice'
import { weatherSnapshot, weatherTime } from '../services/shelterWeather'
import { useMemo, useState } from 'react'
import { PageTitle } from '../components/PageTitle'
import { Shell } from '../components/Shell'
import { useWarmGrid } from '../context/useWarmGrid'
import type { AllocationPlan, PriorityLevel } from '../types'
import {
  ALLOCATION_RULES_SUMMARY,
  computeInventoryHash,
  computeRequestsHash,
} from '../utils/allocationEngine'
import { getRequestOutstandingShortage } from '../utils/priorityCalculator'

function badgeClass(level: PriorityLevel): string {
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

export function Allocation() {
  const {
    state,
    currentUser,
    priorityScores,
    forecast,
    generateAllocationDraft,
    approveAllocationPlan,
    cancelApprovedAllocation,
  } = useWarmGrid()

  const [draft, setDraft] = useState<AllocationPlan | null>(null)
  const [generating, setGenerating] = useState(false)
  const [approving, setApproving] = useState(false)
  const [cancellingId, setCancellingId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const isAdmin = currentUser?.role === 'NGO Admin'
  const shelters = state?.shelters ?? []
  const requests = useMemo(() => state?.requests ?? [], [state?.requests])
  const inventory = useMemo(() => state?.inventory ?? [], [state?.inventory])
  const weatherList = state?.weather ?? []
  const allocations = state?.allocations ?? []
  const deliveries = state?.deliveries ?? []

  const weatherMap = new Map(weatherList.map(w => [w.shelterId, w]))

  const isDraftStale = useMemo(() => {
    if (!draft) return false
    return (
      computeInventoryHash(inventory) !== draft.inventorySnapshotHash ||
      computeRequestsHash(requests) !== draft.requestsSnapshotHash ||
      (draft.weatherSnapshot !== undefined && !!state &&
        draft.weatherSnapshot !== weatherSnapshot(state.shelters, state.weather))
    )
  }, [draft, inventory, requests, state])

  async function handleGenerate() {
    setError('')
    setSuccess('')
    setGenerating(true)
    try {
      const plan = await generateAllocationDraft()
      setDraft(plan)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate allocation.')
    } finally {
      setGenerating(false)
    }
  }

  function handleQuantityChange(itemId: string, rawValue: string) {
    if (!draft) return
    const parsed = rawValue === '' ? 0 : Math.max(0, Math.floor(Number(rawValue)))
    if (!Number.isFinite(parsed)) return

    setDraft(prev => {
      if (!prev) return prev
      return {
        ...prev,
        items: prev.items.map(item => {
          if (item.id !== itemId) return item
          const clamped = Math.min(parsed, item.outstandingDemand)
          return {
            ...item,
            proposedQuantity: clamped,
            remainingShortage: Math.max(0, item.outstandingDemand - clamped),
          }
        }),
      }
    })
  }

  async function handleApprove() {
    if (!draft || approving) return
    setError('')
    setSuccess('')
    setApproving(true)
    try {
      await approveAllocationPlan(draft)
      setSuccess(
        'Allocation approved. Inventory has been reserved and volunteer delivery tasks have been created.',
      )
      setDraft(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not approve allocation.')
    } finally {
      setApproving(false)
    }
  }

  async function handleCancelApproved(planId: string) {
    setError('')
    setSuccess('')
    setCancellingId(planId)
    try {
      await cancelApprovedAllocation(planId)
      setSuccess('Approved allocation cancelled and reserved stock released.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel allocation.')
    } finally {
      setCancellingId(null)
    }
  }

  return (
    <Shell>
      <PageTitle
        title="Weather & allocation"
        description="Winter Priority Index (WPI) scoring and NGO-reviewed resource allocation"
        action={
          isAdmin ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void handleGenerate()}
              disabled={generating || forecast.loading}
            >
              {generating
                ? 'Calculating…'
                : draft
                  ? 'Recalculate allocation'
                  : 'Generate allocation'}
            </button>
          ) : undefined
        }
      />

      <section className="panel formula-panel">
        <h3>Winter Priority Index (Configurable Demonstration Heuristic)</h3>
        <code>WPI = (0.4 × C) + (0.3 × S) + (0.2 × V) + (0.1 × W)</code>
        <p>
          Levels: &lt;40 Low · 40–&lt;70 Moderate · ≥70 High. C = Cold Exposure, S = Supply
          Shortage, V = Vulnerable Occupants, W = Waiting Time (0–100 scale). This formula
          is a configurable demonstration heuristic, not a scientifically validated
          humanitarian model; NGO administrator review is mandatory before dispatch.
        </p>
      </section>

      {error && (
        <div className="message error" style={{ marginTop: 16 }}>
          {error}
        </div>
      )}
      {success && (
        <div className="message success" style={{ marginTop: 16 }}>
          {success}
        </div>
      )}

      {draft && (
        <section className="panel" style={{ marginTop: 16 }}>
          <div className="panel-heading" style={{ justifyContent: 'space-between' }}>
            <div>
              <b>Proposed allocation plan</b>
              <span>{ALLOCATION_RULES_SUMMARY}</span>
            </div>
            <span className="badge badge-info">Draft · Review required</span>
          </div>

          {isDraftStale && (
            <div className="message error">
              Weather, shelter details, inventory or requests changed. Click
              &ldquo;Recalculate allocation&rdquo; before approving.
            </div>
          )}

          {Object.keys(forecast.issues).length > 0 && <div className="message error">
            Review the missing forecasts before approval. Affected shelters use the fallback cold score of 50/100.
          </div>}
          {draft.items.length === 0 ? (
            <div className="data-notice">
              <b>No eligible outstanding requests</b>
              <span>All current supply requests are already allocated or fulfilled.</span>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Shelter name</th>
                    <th>Priority score</th>
                    <th>Supply type</th>
                    <th>Required</th>
                    <th>Eligible demand</th>
                    <th>Proposed quantity</th>
                    <th>Remaining shortage</th>
                  </tr>
                </thead>
                <tbody>
                  {draft.items.map(item => (
                    <tr key={item.id}>
                      <td>
                        <strong>{item.shelterName}</strong>
                      </td>
                      <td>
                        <span className={badgeClass(item.priorityLevel)}>
                          {item.priorityLevel} ({item.priorityScore})
                        </span>
                      </td>
                      <td>{item.category}</td>
                      <td>{item.requiredQuantity}</td>
                      <td>{item.outstandingDemand}</td>
                      <td>
                        {isAdmin ? (
                          <input
                            type="number"
                            min={0}
                            max={item.outstandingDemand}
                            step={1}
                            aria-label={`Proposed quantity for ${item.shelterName}`}
                            value={item.proposedQuantity}
                            onChange={e => handleQuantityChange(item.id, e.target.value)}
                          />
                        ) : (
                          <strong>{item.proposedQuantity}</strong>
                        )}
                      </td>
                      <td>{item.remainingShortage}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {isAdmin && (
            <div className="allocation-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleApprove()}
                disabled={approving || forecast.loading || isDraftStale || draft.items.length === 0}
              >
                {approving ? 'Approving…' : 'Approve allocation'}
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => void handleGenerate()}
                disabled={generating || approving || forecast.loading}
              >
                Recalculate
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => setDraft(null)}
                disabled={approving}
              >
                Cancel proposal
              </button>
            </div>
          )}
        </section>
      )}

      <div className="allocation-grid">
        <section className="panel">
          <h3>Shelter priority ranking</h3>
          {priorityScores.length === 0 ? (
            <div className="data-notice">
              <b>No shelters available</b>
              <span>Register shelters to compute Winter Priority Index scores.</span>
            </div>
          ) : (
            <div className="list-stack">
              {priorityScores.map(score => {
                const shelterReqs = requests.filter(r => r.shelterId === score.shelterId)
                const totalReq = shelterReqs.reduce((s, r) => s + r.requiredQuantity, 0)
                const totalShortage = shelterReqs.reduce(
                  (s, r) => s + getRequestOutstandingShortage(r),
                  0,
                )
                return (
                  <article className="wpi-card" key={score.shelterId}>
                    <div className="wpi-card-header">
                      <div>
                        <strong style={{ color: '#102b3f' }}>{score.shelterName}</strong>
                        <div style={{ fontSize: 12, color: '#718793' }}>
                          Required: {totalReq} · Outstanding shortage: {totalShortage}
                        </div>
                      </div>
                      <span className={badgeClass(score.level)}>
                        {score.level} · {score.wpiScore}
                      </span>
                    </div>
                    <div className="wpi-explanation">{score.explanation}</div>
                  </article>
                )
              })}
            </div>
          )}
        </section>

        <section className="panel">
          <h3>Weather conditions</h3>
          <ForecastNotice />
          {shelters.length === 0 ? (
            <div className="data-notice">
              <b>No shelter weather data</b>
              <span>Weather readings appear once shelters are registered.</span>
            </div>
          ) : (
            <div className="list-stack">
              {shelters.map(shelter => {
                const w = weatherMap.get(shelter.id)
                return (
                  <article className="wpi-card" key={shelter.id}>
                    <div className="wpi-card-header">
                      <div>
                        <strong style={{ color: '#102b3f' }}>{shelter.name}</strong>
                        <div style={{ fontSize: 12, color: '#718793' }}>
                          {shelter.city}, {shelter.state}
                        </div>
                      </div>
                      {w ? (
                        <span className="badge badge-info">
                          {w.temperatureCelsius}°C
                          {w.feelsLikeCelsius !== undefined && ' · Feels ' + w.feelsLikeCelsius + '°C'}
                        </span>
                      ) : (
                        <span className="badge badge-moderate">{forecast.loading ? 'Checking…' : 'Weather unavailable'}</span>
                      )}
                    </div>
                    {w ? (
                      <div className="wpi-card-meta">
                        <span>Condition: {w.condition}</span>
                        <span>Wind {w.windKph === null ? 'unavailable' : w.windKph + ' km/h'}</span>
                        <span>Overnight feels-like low {w.overnightFeelsLikeCelsius}°C</span>
                        <span>{w.overnightWindow}</span>
                        <span style={{gridColumn:'1/-1'}}>As of {weatherTime(w.updatedAt)}</span>
                      </div>
                    ) : (
                      <div className="wpi-explanation">
                        {forecast.loading ? 'Checking the overnight forecast…' :
                          (forecast.issues[shelter.id] ?? 'No reading.') + ' WPI uses a fallback cold score. Review before approval.'}
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          )}
        </section>
      </div>

      {allocations.length > 0 && (
        <section className="panel" style={{ marginTop: 16 }}>
          <h3>Allocation history</h3>
          <div className="list-stack">
            {allocations.map(plan => {
              const planTasks = deliveries.filter(t => t.allocationPlanId === plan.id)
              const canCancel =
                isAdmin &&
                plan.status === 'Approved' &&
                planTasks.every(t => t.status === 'Available')
              const totalUnits = plan.items.reduce((s, i) => s + i.proposedQuantity, 0)
              return (
                <div className="list-row" key={plan.id}>
                  <div>
                    <strong>
                      {plan.id} — {totalUnits} units across {plan.items.length} shelter(s)
                    </strong>
                    <small>
                      Approved by {plan.approvedBy ?? 'NGO Admin'} ·{' '}
                      {formatTime(plan.approvedAt ?? plan.createdAt)}
                    </small>
                  </div>
                  <div className="list-row-right">
                    <span
                      className={`badge ${
                        plan.status === 'Approved' ? 'badge-low' : 'badge-neutral'
                      }`}
                    >
                      {plan.status}
                    </span>
                    {canCancel && (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        disabled={cancellingId === plan.id}
                        onClick={() => void handleCancelApproved(plan.id)}
                      >
                        {cancellingId === plan.id ? 'Cancelling…' : 'Cancel & release'}
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}
    </Shell>
  )
}
