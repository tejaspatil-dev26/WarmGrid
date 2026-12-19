import { useState } from 'react'
import type { FormEvent } from 'react'
import { PageTitle } from '../components/PageTitle'
import { Shell } from '../components/Shell'
import { useWarmGrid } from '../context/useWarmGrid'
import type { SupplyCategory } from '../types'

const CATEGORIES: SupplyCategory[] = ['Blankets', 'Winter jackets', 'Warm clothing']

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

export function Inventory() {
  const { state, addDonation } = useWarmGrid()

  const inventory = state?.inventory ?? []
  const donations = state?.donations ?? []
  const centres = state?.collectionCentres ?? []

  const [category, setCategory] = useState<SupplyCategory>('Blankets')
  const [quantity, setQuantity] = useState('25')
  const [donor, setDonor] = useState('')
  const [collectionCentreId, setCollectionCentreId] = useState(
    () => centres[0]?.id ?? 'centre-1',
  )
  const [formError, setFormError] = useState('')
  const [formSuccess, setFormSuccess] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | SupplyCategory>('ALL')

  async function handleDonationSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    setFormError('')
    setFormSuccess('')

    const qty = Number(quantity)
    if (!Number.isInteger(qty) || qty <= 0) {
      setFormError('Quantity must be a positive whole number.')
      return
    }
    if (!donor.trim()) {
      setFormError('Please enter a donor or source name.')
      return
    }
    const targetCentre = collectionCentreId || centres[0]?.id
    if (!targetCentre) {
      setFormError('Select a collection centre.')
      return
    }

    setSubmitting(true)
    try {
      await addDonation({
        category,
        quantity: qty,
        donor: donor.trim(),
        collectionCentreId: targetCentre,
      })
      setFormSuccess(`Recorded donation of ${qty} ${category} from ${donor.trim()}.`)
      setDonor('')
      setQuantity('25')
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to record donation.')
    } finally {
      setSubmitting(false)
    }
  }

  const centreMap = new Map(centres.map(c => [c.id, c.name]))
  const filteredDonations = donations.filter(d => {
    if (categoryFilter !== 'ALL' && d.category !== categoryFilter) return false
    const q = search.trim().toLowerCase()
    if (q) {
      const centreName = centreMap.get(d.collectionCentreId) ?? ''
      const hay = `${d.donor} ${d.category} ${centreName}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

  return (
    <Shell>
      <PageTitle
        title="Donation & inventory"
        description="Track available, reserved, and delivered winter relief stock"
      />

      <div className="inventory-grid">
        {CATEGORIES.map(cat => {
          const item = inventory.find(i => i.category === cat)
          const available = item?.availableQuantity ?? 0
          const reserved = item?.reservedQuantity ?? 0
          const delivered = item?.deliveredQuantity ?? 0
          return (
            <article className="panel inventory-card" key={cat}>
              <span>{cat}</span>
              <strong>{available}</strong>
              <small>Available at collection centre</small>
              <div className="inventory-meta">
                <span>
                  Reserved: <b>{reserved}</b>
                </span>
                <span>
                  Delivered: <b>{delivered}</b>
                </span>
                <span>
                  Total handled: <b>{available + reserved + delivered}</b>
                </span>
              </div>
            </article>
          )
        })}
      </div>

      <section className="panel">
        <h3>Add donation</h3>
        <form className="form-grid" onSubmit={e => void handleDonationSubmit(e)}>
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
            Quantity
            <input
              type="number"
              min={1}
              step={1}
              required
              value={quantity}
              onChange={e => setQuantity(e.target.value)}
            />
          </label>
          <label>
            Donor / source
            <input
              required
              value={donor}
              onChange={e => setDonor(e.target.value)}
              placeholder="e.g. Civic Winter Drive"
            />
          </label>
          <label>
            Collection centre
            <select
              value={collectionCentreId || centres[0]?.id || ''}
              onChange={e => setCollectionCentreId(e.target.value)}
              required
            >
              {centres.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.city})
                </option>
              ))}
            </select>
          </label>
          {formError && (
            <div className="message error form-span-full">{formError}</div>
          )}
          {formSuccess && (
            <div className="message success form-span-full">{formSuccess}</div>
          )}
          <div className="form-actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? 'Submitting…' : 'Submit donation'}
            </button>
          </div>
        </form>
      </section>

      <section className="panel table-panel">
        <div className="table-toolbar">
          <b>Donation history ({filteredDonations.length})</b>
          <div className="toolbar-filters">
            <select
              aria-label="Filter donations by category"
              value={categoryFilter}
              onChange={e =>
                setCategoryFilter(e.target.value as 'ALL' | SupplyCategory)
              }
            >
              <option value="ALL">All categories</option>
              {CATEGORIES.map(c => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              aria-label="Search donations"
              placeholder="Search donor or centre…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>

        {filteredDonations.length === 0 ? (
          <div className="data-notice">
            <b>No donations match your filter</b>
            <span>Record a new donation above or clear the search filter.</span>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date & time</th>
                  <th>Category</th>
                  <th>Quantity</th>
                  <th>Donor / source</th>
                  <th>Collection centre</th>
                </tr>
              </thead>
              <tbody>
                {filteredDonations.map(d => (
                  <tr key={d.id}>
                    <td>{formatTime(d.createdAt)}</td>
                    <td>
                      <span className="badge badge-info">{d.category}</span>
                    </td>
                    <td>
                      <strong>+{d.quantity}</strong>
                    </td>
                    <td>{d.donor}</td>
                    <td>{centreMap.get(d.collectionCentreId) ?? d.collectionCentreId}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </Shell>
  )
}
