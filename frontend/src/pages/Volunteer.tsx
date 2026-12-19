import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PageTitle } from '../components/PageTitle'
import { Shell } from '../components/Shell'
import { useWarmGrid } from '../context/useWarmGrid'
import type { DeliveryStatus, DeliveryTask, PriorityLevel } from '../types'

function priorityBadge(level: PriorityLevel): string {
  if (level === 'High') return 'badge badge-high'
  if (level === 'Moderate') return 'badge badge-moderate'
  return 'badge badge-low'
}

function statusBadge(status: DeliveryStatus): string {
  if (status === 'Delivered') return 'badge badge-low'
  if (status === 'In transit' || status === 'Picked up') return 'badge badge-moderate'
  if (status === 'Claimed') return 'badge badge-info'
  return 'badge badge-neutral'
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

export function Volunteer() {
  const navigate = useNavigate()
  const { state, currentUser, claimDeliveryTask, updateDeliveryStatus } = useWarmGrid()

  const [busyTaskId, setBusyTaskId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | DeliveryStatus>('ALL')

  const deliveries = state?.deliveries ?? []
  const isVolunteer = currentUser?.role === 'Volunteer'

  const filteredTasks = deliveries.filter(task =>
    statusFilter === 'ALL' ? true : task.status === statusFilter,
  )

  async function handleClaim(task: DeliveryTask) {
    if (busyTaskId) return
    setError('')
    setSuccess('')
    setBusyTaskId(task.id)
    try {
      await claimDeliveryTask(task.id, task.version)
      setSuccess(`Claimed task ${task.id} for ${task.shelterName}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to claim task.')
    } finally {
      setBusyTaskId(null)
    }
  }

  async function handleAdvance(task: DeliveryTask, nextStatus: DeliveryStatus) {
    if (busyTaskId) return
    setError('')
    setSuccess('')
    setBusyTaskId(task.id)
    try {
      await updateDeliveryStatus(task.id, nextStatus, task.version)
      setSuccess(`Updated ${task.id} to "${nextStatus}".`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update delivery status.')
    } finally {
      setBusyTaskId(null)
    }
  }

  return (
    <Shell>
      <PageTitle
        title="Volunteer tasks"
        description="Claim approved allocations and confirm pickup, transit, and delivery"
        action={
          <div className="toolbar-filters">
            <select
              aria-label="Filter tasks by status"
              value={statusFilter}
              onChange={e =>
                setStatusFilter(e.target.value as 'ALL' | DeliveryStatus)
              }
            >
              <option value="ALL">All statuses</option>
              <option value="Available">Available</option>
              <option value="Claimed">Claimed</option>
              <option value="Picked up">Picked up</option>
              <option value="In transit">In transit</option>
              <option value="Delivered">Delivered</option>
            </select>
          </div>
        }
      />

      {!isVolunteer && (
        <div className="data-notice" style={{ marginTop: 0, marginBottom: 16 }}>
          <b>Viewing as {currentUser?.role ?? 'Guest'}</b>
          <span>
            Task claiming and delivery status updates are restricted to signed-in
            Volunteers. Switch to a Volunteer demo account on the Login page to execute
            deliveries.
          </span>
        </div>
      )}

      {error && (
        <div className="message error" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}
      {success && (
        <div className="message success" style={{ marginBottom: 16 }}>
          {success}
        </div>
      )}

      {filteredTasks.length === 0 ? (
        <section className="panel">
          <div className="task-placeholder">
            <span>◆</span>
            <h3>No delivery tasks yet</h3>
            <p>
              Approved allocations from the Weather &amp; allocation page appear here for
              volunteers to claim and deliver.
            </p>
          </div>
        </section>
      ) : (
        <div className="task-grid">
          {filteredTasks.map(task => {
            const isAssignedToMe =
              Boolean(currentUser?.id) && task.assignedVolunteerId === currentUser?.id
            const isClaimedByOther =
              Boolean(task.assignedVolunteerId) && !isAssignedToMe
            const isBusy = busyTaskId === task.id

            return (
              <article className="panel task-card" key={task.id}>
                <div className="task-card-header">
                  <div>
                    <span style={{ fontSize: 11, color: '#718793' }}>{task.id}</span>
                    <h3 style={{ margin: '2px 0 0' }}>{task.shelterName}</h3>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <span className={priorityBadge(task.priorityLevel)}>
                      {task.priorityLevel}
                    </span>
                    <span className={statusBadge(task.status)}>{task.status}</span>
                  </div>
                </div>

                <div className="task-meta">
                  <div>
                    <span>Supply &amp; quantity</span>
                    <strong>
                      {task.quantity} {task.category}
                    </strong>
                  </div>
                  <div>
                    <span>Pickup centre</span>
                    <strong>{task.collectionCentreName}</strong>
                  </div>
                  <div>
                    <span>Assigned volunteer</span>
                    <strong>{task.assignedVolunteerName ?? 'Unassigned'}</strong>
                  </div>
                  <div>
                    <span>Created</span>
                    <strong>{formatTime(task.createdAt)}</strong>
                  </div>
                </div>

                {isClaimedByOther && task.status !== 'Delivered' && (
                  <div style={{ fontSize: 12, color: '#718793' }}>
                    Already claimed by {task.assignedVolunteerName}.
                  </div>
                )}

                <div className="task-actions">
                  {isVolunteer && task.status === 'Available' && (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={isBusy}
                      onClick={() => void handleClaim(task)}
                    >
                      {isBusy ? 'Claiming…' : 'Claim task'}
                    </button>
                  )}

                  {isVolunteer && isAssignedToMe && task.status === 'Claimed' && (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={isBusy}
                      onClick={() => void handleAdvance(task, 'Picked up')}
                    >
                      {isBusy ? 'Updating…' : 'Confirm pickup'}
                    </button>
                  )}

                  {isVolunteer && isAssignedToMe && task.status === 'Picked up' && (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={isBusy}
                      onClick={() => void handleAdvance(task, 'In transit')}
                    >
                      {isBusy ? 'Updating…' : 'Start delivery'}
                    </button>
                  )}

                  {isVolunteer && isAssignedToMe && task.status === 'In transit' && (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={isBusy}
                      onClick={() => void handleAdvance(task, 'Delivered')}
                    >
                      {isBusy ? 'Confirming…' : 'Confirm delivery'}
                    </button>
                  )}

                  <button
                    type="button"
                    className="btn btn-sm btn-outline"
                    onClick={() =>
                      navigate(`/map?focus=${encodeURIComponent(task.shelterId)}`)
                    }
                  >
                    View location
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </Shell>
  )
}
