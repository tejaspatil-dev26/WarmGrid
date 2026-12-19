import { CityLookup } from '../components/CityLookup'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { PageTitle } from '../components/PageTitle'
import { Shell } from '../components/Shell'
import { useWarmGrid } from '../context/useWarmGrid'
import type { PriorityLevel, Shelter, SupplyCategory, SupplyRequest } from '../types'
import { getRequestOutstandingShortage } from '../utils/priorityCalculator'

const CATEGORIES: SupplyCategory[] = ['Blankets', 'Winter jackets', 'Warm clothing']

interface ShelterFormState {
  name: string
  managerName: string
  contactNumber: string
  address: string
  city: string
  state: string
  latitude: string
  longitude: string
  totalOccupants: string
  vulnerableOccupants: string
  capacity: string
}

const EMPTY_SHELTER_FORM: ShelterFormState = {
  name: '',
  managerName: '',
  contactNumber: '',
  address: '',
  city: '',
  state: '',
  latitude: '',
  longitude: '',
  totalOccupants: '50',
  vulnerableOccupants: '15',
  capacity: '80',
}

function priorityBadge(level: PriorityLevel): string {
  if (level === 'High') return 'badge badge-high'
  if (level === 'Moderate') return 'badge badge-moderate'
  return 'badge badge-low'
}

export function Shelters() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const initialAction = searchParams.get('action')
  const {
    state,
    priorityScores,
    createShelter,
    updateShelter,
    createRequest,
    updateRequest,
  } = useWarmGrid()

  const [showShelterForm, setShowShelterForm] = useState(
    initialAction === 'add-shelter',
  )
  const [editingShelterId, setEditingShelterId] = useState<string | null>(null)
  const [shelterForm, setShelterForm] = useState<ShelterFormState>(EMPTY_SHELTER_FORM)
  const [shelterError, setShelterError] = useState('')
  const [shelterSuccess, setShelterSuccess] = useState('')
  const [submittingShelter, setSubmittingShelter] = useState(false)

  const [showRequestForm, setShowRequestForm] = useState(
    initialAction === 'new-request',
  )
  const [editingRequestId, setEditingRequestId] = useState<string | null>(null)
  const [reqShelterId, setReqShelterId] = useState(
    () => state?.shelters[0]?.id ?? '',
  )
  const [reqCategory, setReqCategory] = useState<SupplyCategory>('Blankets')
  const [reqRequired, setReqRequired] = useState('60')
  const [reqAvailable, setReqAvailable] = useState('0')
  const [reqNotes, setReqNotes] = useState('')
  const [reqError, setReqError] = useState('')
  const [reqSuccess, setReqSuccess] = useState('')
  const [submittingReq, setSubmittingReq] = useState(false)

  const [viewingShelter, setViewingShelter] = useState<Shelter | null>(null)
  const [search, setSearch] = useState('')
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | PriorityLevel>('ALL')
  const [statusFilter, setStatusFilter] = useState<string>('ALL')

  const shelters = state?.shelters ?? []
  const requests = state?.requests ?? []
  const priorityMap = new Map(priorityScores.map(p => [p.shelterId, p]))

  function openAddShelter() {
    setEditingShelterId(null)
    setShelterForm(EMPTY_SHELTER_FORM)
    setShelterError('')
    setShelterSuccess('')
    setShowShelterForm(v => !v)
    setShowRequestForm(false)
  }

  function openEditShelter(shelter: Shelter) {
    setEditingShelterId(shelter.id)
    setShelterForm({
      name: shelter.name,
      managerName: shelter.managerName,
      contactNumber: shelter.contactNumber,
      address: shelter.address,
      city: shelter.city,
      state: shelter.state,
      latitude: String(shelter.latitude),
      longitude: String(shelter.longitude),
      totalOccupants: String(shelter.totalOccupants),
      vulnerableOccupants: String(shelter.vulnerableOccupants),
      capacity: String(shelter.capacity),
    })
    setShelterError('')
    setShelterSuccess('')
    setShowShelterForm(true)
    setShowRequestForm(false)
  }

  function openNewRequest(forShelterId?: string) {
    setEditingRequestId(null)
    setReqShelterId(forShelterId ?? shelters[0]?.id ?? '')
    setReqCategory('Blankets')
    setReqRequired('60')
    setReqAvailable('0')
    setReqNotes('')
    setReqError('')
    setReqSuccess('')
    setShowRequestForm(true)
    setShowShelterForm(false)
  }

  function openUpdateRequestForShelter(shelterId: string) {
    const existingReq = requests.find(
      r => r.shelterId === shelterId && getRequestOutstandingShortage(r) > 0,
    )
    if (existingReq) {
      setEditingRequestId(existingReq.id)
      setReqShelterId(existingReq.shelterId)
      setReqCategory(existingReq.category)
      setReqRequired(String(existingReq.requiredQuantity))
      setReqAvailable(String(existingReq.currentlyAvailableQuantity))
      setReqNotes(existingReq.notes)
      setReqError('')
      setReqSuccess('')
      setShowRequestForm(true)
      setShowShelterForm(false)
    } else {
      openNewRequest(shelterId)
    }
  }

  async function handleShelterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submittingShelter) return
    setShelterError('')
    setShelterSuccess('')

    const lat = Number(shelterForm.latitude)
    const lng = Number(shelterForm.longitude)
    const total = Number(shelterForm.totalOccupants)
    const vulnerable = Number(shelterForm.vulnerableOccupants)
    const capacity = Number(shelterForm.capacity)

    if (!Number.isInteger(total) || total < 0 || !Number.isInteger(vulnerable) || vulnerable < 0) {
      setShelterError('Occupant counts must be non-negative whole numbers.')
      return
    }
    if (vulnerable > total) {
      setShelterError('Vulnerable occupants cannot exceed total occupants.')
      return
    }
    if (!Number.isInteger(capacity) || capacity < 1) {
      setShelterError('Shelter capacity must be at least 1.')
      return
    }
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      setShelterError('Enter valid latitude (-90 to 90) and longitude (-180 to 180).')
      return
    }

    setSubmittingShelter(true)
    try {
      const payload = {
        name: shelterForm.name,
        managerName: shelterForm.managerName,
        contactNumber: shelterForm.contactNumber,
        address: shelterForm.address,
        city: shelterForm.city,
        state: shelterForm.state,
        latitude: lat,
        longitude: lng,
        totalOccupants: total,
        vulnerableOccupants: vulnerable,
        capacity,
      }
      if (editingShelterId) {
        await updateShelter(editingShelterId, payload)
        setShelterSuccess(`Updated shelter "${payload.name}".`)
      } else {
        await createShelter(payload)
        setShelterSuccess(`Registered shelter "${payload.name}".`)
      }
      setShowShelterForm(false)
      setEditingShelterId(null)
      setShelterForm(EMPTY_SHELTER_FORM)
    } catch (err) {
      setShelterError(err instanceof Error ? err.message : 'Unable to save shelter.')
    } finally {
      setSubmittingShelter(false)
    }
  }

  async function handleRequestSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submittingReq) return
    setReqError('')
    setReqSuccess('')

    const requiredQty = Number(reqRequired)
    const availableQty = Number(reqAvailable)
    if (!Number.isInteger(requiredQty) || requiredQty <= 0) {
      setReqError('Total required quantity must be a positive whole number.')
      return
    }
    if (!Number.isInteger(availableQty) || availableQty < 0) {
      setReqError('Currently available quantity must be 0 or greater.')
      return
    }

    setSubmittingReq(true)
    try {
      if (editingRequestId) {
        await updateRequest(editingRequestId, {
          requiredQuantity: requiredQty,
          currentlyAvailableQuantity: availableQty,
          notes: reqNotes,
        })
        setReqSuccess('Supply request updated.')
      } else {
        await createRequest({
          shelterId: reqShelterId,
          category: reqCategory,
          requiredQuantity: requiredQty,
          currentlyAvailableQuantity: availableQty,
          notes: reqNotes,
        })
        setReqSuccess('Supply request submitted.')
      }
      setShowRequestForm(false)
      setEditingRequestId(null)
    } catch (err) {
      setReqError(err instanceof Error ? err.message : 'Unable to submit supply request.')
    } finally {
      setSubmittingReq(false)
    }
  }

  const calculatedShortagePreview = Math.max(
    0,
    (Number.isFinite(Number(reqRequired)) ? Number(reqRequired) : 0) -
      (Number.isFinite(Number(reqAvailable)) ? Number(reqAvailable) : 0),
  )

  function getShelterRequestSummary(shelterId: string): {
    outstanding: number
    statusLabel: string
    requests: SupplyRequest[]
  } {
    const shelterReqs = requests.filter(r => r.shelterId === shelterId)
    const outstanding = shelterReqs.reduce(
      (sum, r) => sum + getRequestOutstandingShortage(r),
      0,
    )
    if (shelterReqs.length === 0) {
      return { outstanding: 0, statusLabel: 'No requests', requests: [] }
    }
    const latest = shelterReqs[0]
    return { outstanding, statusLabel: latest.status, requests: shelterReqs }
  }

  const filteredShelters = shelters.filter(shelter => {
    const q = search.trim().toLowerCase()
    if (q) {
      const hay = `${shelter.name} ${shelter.city} ${shelter.state} ${shelter.managerName}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    const score = priorityMap.get(shelter.id)
    if (priorityFilter !== 'ALL' && score?.level !== priorityFilter) {
      return false
    }
    const reqInfo = getShelterRequestSummary(shelter.id)
    if (statusFilter !== 'ALL' && reqInfo.statusLabel !== statusFilter) {
      return false
    }
    return true
  })

  return (
    <Shell>
      <PageTitle
        title="Shelter management"
        description="Registered shelters and winter supply requests"
        action={
          <div className="page-actions">
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => openNewRequest()}
              disabled={shelters.length === 0}
            >
              + Supply request
            </button>
            <button type="button" className="btn btn-primary" onClick={openAddShelter}>
              + Add shelter
            </button>
          </div>
        }
      />

      {shelterSuccess && (
        <div className="message success" style={{ marginBottom: 16 }}>
          {shelterSuccess}
        </div>
      )}
      {reqSuccess && (
        <div className="message success" style={{ marginBottom: 16 }}>
          {reqSuccess}
        </div>
      )}

      {showShelterForm && (
        <form className="inline-form panel" onSubmit={e => void handleShelterSubmit(e)}>
          <h3>{editingShelterId ? 'Edit shelter' : 'Add shelter'}</h3>
          <div className="form-grid">
            <label>
              Shelter name
              <input
                required
                value={shelterForm.name}
                onChange={e => setShelterForm(f => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Asha Kiran Night Shelter"
              />
            </label>
            <label>
              Manager name
              <input
                required
                value={shelterForm.managerName}
                onChange={e =>
                  setShelterForm(f => ({ ...f, managerName: e.target.value }))
                }
                placeholder="e.g. Sunita Verma"
              />
            </label>
            <label>
              Contact number
              <input
                required
                value={shelterForm.contactNumber}
                onChange={e =>
                  setShelterForm(f => ({ ...f, contactNumber: e.target.value }))
                }
                placeholder="+91-98000-00104"
              />
            </label>
            <label className="form-span-full">
              Address
              <input
                required
                value={shelterForm.address}
                onChange={e => setShelterForm(f => ({ ...f, address: e.target.value }))}
                placeholder="Street address"
              />
            </label>
            <div>
              <label>
                City
                <input
                  required
                  value={shelterForm.city}
                  onChange={e => setShelterForm(f => ({ ...f, city: e.target.value }))}
                />
              </label>
              <CityLookup key={shelterForm.city} query={shelterForm.city}
                select={c => setShelterForm(f => ({...f, city:c.name, state:c.state || f.state}))} />
            </div>
            <label>
              State
              <input
                required
                value={shelterForm.state}
                onChange={e => setShelterForm(f => ({ ...f, state: e.target.value }))}
              />
            </label>
            <label>
              Latitude
              <input
                type="number"
                step="any"
                min={-90}
                max={90}
                required
                value={shelterForm.latitude}
                onChange={e => setShelterForm(f => ({ ...f, latitude: e.target.value }))}
              />
            </label>
            <label>
              Longitude
              <input
                type="number"
                step="any"
                min={-180}
                max={180}
                required
                value={shelterForm.longitude}
                onChange={e =>
                  setShelterForm(f => ({ ...f, longitude: e.target.value }))
                }
              />
            </label>
            <label>
              Total occupants
              <input
                type="number"
                min={0}
                step={1}
                required
                value={shelterForm.totalOccupants}
                onChange={e =>
                  setShelterForm(f => ({ ...f, totalOccupants: e.target.value }))
                }
              />
            </label>
            <label>
              Vulnerable occupants
              <input
                type="number"
                min={0}
                step={1}
                required
                value={shelterForm.vulnerableOccupants}
                onChange={e =>
                  setShelterForm(f => ({ ...f, vulnerableOccupants: e.target.value }))
                }
              />
            </label>
            <label>
              Shelter capacity
              <input
                type="number"
                min={1}
                step={1}
                required
                value={shelterForm.capacity}
                onChange={e => setShelterForm(f => ({ ...f, capacity: e.target.value }))}
              />
            </label>
          </div>
          {shelterError && <div className="message error">{shelterError}</div>}
          <div className="form-actions" style={{ marginTop: 16 }}>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setShowShelterForm(false)
                setEditingShelterId(null)
              }}
              disabled={submittingShelter}
            >
              Cancel
            </button>
            <button
              className="btn btn-primary"
              type="submit"
              disabled={submittingShelter}
            >
              {submittingShelter
                ? 'Saving…'
                : editingShelterId
                  ? 'Save changes'
                  : 'Register shelter'}
            </button>
          </div>
        </form>
      )}

      {showRequestForm && (
        <form className="inline-form panel" onSubmit={e => void handleRequestSubmit(e)}>
          <h3>{editingRequestId ? 'Update supply request' : 'Submit supply request'}</h3>
          <div className="form-grid">
            <label>
              Shelter
              <select
                value={reqShelterId}
                onChange={e => setReqShelterId(e.target.value)}
                disabled={Boolean(editingRequestId)}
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
                value={reqCategory}
                onChange={e => setReqCategory(e.target.value as SupplyCategory)}
                disabled={Boolean(editingRequestId)}
              >
                {CATEGORIES.map(c => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Total required quantity
              <input
                type="number"
                min={1}
                step={1}
                required
                value={reqRequired}
                onChange={e => setReqRequired(e.target.value)}
              />
            </label>
            <label>
              Currently available quantity
              <input
                type="number"
                min={0}
                step={1}
                required
                value={reqAvailable}
                onChange={e => setReqAvailable(e.target.value)}
              />
            </label>
            <label>
              Calculated initial shortage
              <input readOnly value={`${calculatedShortagePreview} units`} />
            </label>
            <label>
              Request status
              <input
                readOnly
                value={calculatedShortagePreview > 0 ? 'Pending' : 'Fulfilled'}
              />
            </label>
            <label className="form-span-full">
              Additional notes
              <textarea
                value={reqNotes}
                onChange={e => setReqNotes(e.target.value)}
                placeholder="Describe occupant vulnerability, urgency, or access notes"
              />
            </label>
          </div>
          {reqError && <div className="message error">{reqError}</div>}
          <div className="form-actions" style={{ marginTop: 16 }}>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setShowRequestForm(false)
                setEditingRequestId(null)
              }}
              disabled={submittingReq}
            >
              Cancel
            </button>
            <button className="btn btn-primary" type="submit" disabled={submittingReq}>
              {submittingReq
                ? 'Submitting…'
                : editingRequestId
                  ? 'Update request'
                  : 'Submit request'}
            </button>
          </div>
        </form>
      )}

      <section className="panel table-panel">
        <div className="table-toolbar">
          <b>Shelters ({filteredShelters.length})</b>
          <div className="toolbar-filters">
            <select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={e => setPriorityFilter(e.target.value as 'ALL' | PriorityLevel)}
            >
              <option value="ALL">All priorities</option>
              <option value="High">High priority</option>
              <option value="Moderate">Moderate priority</option>
              <option value="Low">Low priority</option>
            </select>
            <select
              aria-label="Filter by request status"
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
            >
              <option value="ALL">All statuses</option>
              <option value="Pending">Pending</option>
              <option value="Partially Allocated">Partially Allocated</option>
              <option value="Allocated">Allocated</option>
              <option value="Fulfilled">Fulfilled</option>
            </select>
            <input
              aria-label="Search shelters"
              placeholder="Search shelters…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>

        {filteredShelters.length === 0 ? (
          <div className="data-notice">
            <b>No matching shelters</b>
            <span>Adjust your search or add a new shelter to begin coordination.</span>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Shelter name</th>
                  <th>Location</th>
                  <th>Occupants</th>
                  <th>Outstanding shortage</th>
                  <th>Priority</th>
                  <th>Request status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredShelters.map(shelter => {
                  const score = priorityMap.get(shelter.id)
                  const reqInfo = getShelterRequestSummary(shelter.id)
                  return (
                    <tr key={shelter.id}>
                      <td>
                        <strong>{shelter.name}</strong>
                        <div style={{ fontSize: 12, color: '#718793' }}>
                          Mgr: {shelter.managerName}
                        </div>
                      </td>
                      <td>
                        {shelter.city}, {shelter.state}
                      </td>
                      <td>
                        {shelter.totalOccupants} / {shelter.capacity}
                        <div style={{ fontSize: 12, color: '#718793' }}>
                          {shelter.vulnerableOccupants} vulnerable
                        </div>
                      </td>
                      <td>
                        <strong>{reqInfo.outstanding} units</strong>
                      </td>
                      <td>
                        {score ? (
                          <span className={priorityBadge(score.level)}>
                            {score.level} ({score.wpiScore})
                          </span>
                        ) : (
                          <span className="badge badge-neutral">Unscored</span>
                        )}
                      </td>
                      <td>
                        <span className="badge badge-info">{reqInfo.statusLabel}</span>
                      </td>
                      <td>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn btn-sm btn-outline"
                            onClick={() => setViewingShelter(shelter)}
                          >
                            View details
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline"
                            onClick={() => openEditShelter(shelter)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline"
                            onClick={() => openUpdateRequestForShelter(shelter.id)}
                          >
                            Update request
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() =>
                              navigate(`/map?focus=${encodeURIComponent(shelter.id)}`)
                            }
                          >
                            View on map
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {viewingShelter && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shelter-detail-title"
        >
          <div className="modal-card">
            <div className="modal-header">
              <h3 id="shelter-detail-title">{viewingShelter.name}</h3>
              <button
                type="button"
                className="modal-close"
                onClick={() => setViewingShelter(null)}
              >
                ✕
              </button>
            </div>
            <div className="detail-grid">
              <div>
                <span>Manager</span>
                <strong>{viewingShelter.managerName}</strong>
              </div>
              <div>
                <span>Contact</span>
                <strong>{viewingShelter.contactNumber}</strong>
              </div>
              <div>
                <span>Address</span>
                <strong>
                  {viewingShelter.address}, {viewingShelter.city}, {viewingShelter.state}
                </strong>
              </div>
              <div>
                <span>Coordinates</span>
                <strong>
                  {viewingShelter.latitude.toFixed(4)},{' '}
                  {viewingShelter.longitude.toFixed(4)}
                </strong>
              </div>
              <div>
                <span>Occupants / Capacity</span>
                <strong>
                  {viewingShelter.totalOccupants} / {viewingShelter.capacity}
                </strong>
              </div>
              <div>
                <span>Vulnerable occupants</span>
                <strong>{viewingShelter.vulnerableOccupants}</strong>
              </div>
            </div>

            <h4 style={{ color: '#102b3f', marginTop: 18, marginBottom: 8 }}>
              Supply requests
            </h4>
            {requests.filter(r => r.shelterId === viewingShelter.id).length === 0 ? (
              <p style={{ color: '#718793', fontSize: 13 }}>
                No supply requests recorded for this shelter.
              </p>
            ) : (
              <div className="list-stack">
                {requests
                  .filter(r => r.shelterId === viewingShelter.id)
                  .map(req => (
                    <div className="list-row" key={req.id}>
                      <div>
                        <strong>
                          {req.category}: {getRequestOutstandingShortage(req)} remaining
                        </strong>
                        <small>
                          Required: {req.requiredQuantity} · In-flight:{' '}
                          {req.allocatedQuantity} · Delivered: {req.deliveredQuantity}
                        </small>
                        {req.notes && <small>{req.notes}</small>}
                      </div>
                      <span className="badge badge-info">{req.status}</span>
                    </div>
                  ))}
              </div>
            )}

            <div className="form-actions" style={{ marginTop: 18 }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  const target = viewingShelter
                  setViewingShelter(null)
                  openNewRequest(target.id)
                }}
              >
                + New request
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setViewingShelter(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </Shell>
  )
}
