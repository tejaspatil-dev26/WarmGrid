import { weatherTime } from '../services/shelterWeather'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { PageTitle } from '../components/PageTitle'
import { Shell } from '../components/Shell'
import { useWarmGrid } from '../context/useWarmGrid'
import type { PriorityLevel, Shelter } from '../types'

function isValidCoord(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    lat >= -90 &&
    lat <= 90 &&
    Number.isFinite(lng) &&
    lng >= -180 &&
    lng <= 180
  )
}

function createMarkerIcon(
  variantClass: string,
  label: string,
  highlighted: boolean,
) {
  return L.divIcon({
    className: `map-marker ${variantClass} ${highlighted ? 'map-marker-highlighted' : ''}`,
    html: `<span>${label}</span>`,
    iconSize: [32, 32],
    iconAnchor: [16, 32],
  })
}

function shelterVariant(
  level: PriorityLevel | undefined,
  hasActiveDelivery: boolean,
): string {
  if (hasActiveDelivery) return 'map-marker-delivery'
  if (level === 'High') return 'map-marker-high'
  if (level === 'Moderate') return 'map-marker-moderate'
  return 'map-marker-low'
}

function NearbyPins({point,points}: {point:[number,number]; points:[number,number][]}) {
  const map = useMap()
  const here = map.latLngToLayerPoint(point)
  const stacked = points.some(p =>
    (p[0] !== point[0] || p[1] !== point[1]) && here.distanceTo(map.latLngToLayerPoint(p)) < 32)
  if (!stacked || map.getZoom() >= map.getMaxZoom()) return null
  return <button type="button" className="btn btn-sm btn-outline" style={{marginTop:8}}
    onClick={() => {
      map.closePopup()
      map.setView(point, Math.min(map.getMaxZoom(), Math.max(11,map.getZoom()+2)), {animate:false})
    }}>Zoom to nearby pins</button>
}

function MapBoundsController({
  points,
  focusCoord,
}: {
  points: Array<[number, number]>
  focusCoord: [number, number] | null
}) {
  const map = useMap()

  useEffect(() => {
    if (focusCoord) {
      map.setView(focusCoord, 11, { animate: true })
      return
    }
    if (points.length === 1) {
      map.setView(points[0], 10)
    } else if (points.length > 1) {
      const bounds = L.latLngBounds(points)
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 11 })
    }
  }, [map, points, focusCoord])

  return null
}

export function MapPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const focusId = searchParams.get('focus')

  const { state, priorityScores, forecast } = useWarmGrid()
  const [selectedShelter, setSelectedShelter] = useState<Shelter | null>(null)

  const shelters = useMemo(
    () =>
      (state?.shelters ?? []).filter(s => isValidCoord(s.latitude, s.longitude)),
    [state?.shelters],
  )
  const centres = useMemo(
    () =>
      (state?.collectionCentres ?? []).filter(c =>
        isValidCoord(c.latitude, c.longitude),
      ),
    [state?.collectionCentres],
  )
  const requests = state?.requests ?? []
  const weatherList = state?.weather ?? []
  const deliveries = state?.deliveries ?? []

  const priorityMap = new Map(priorityScores.map(p => [p.shelterId, p]))
  const weatherMap = new Map(weatherList.map(w => [w.shelterId, w]))

  const allPoints = useMemo<Array<[number, number]>>(() => {
    return [
      ...shelters.map(s => [s.latitude, s.longitude] as [number, number]),
      ...centres.map(c => [c.latitude, c.longitude] as [number, number]),
    ]
  }, [shelters, centres])

  const focusCoord = useMemo<[number, number] | null>(() => {
    if (!focusId) return null
    const shelter = shelters.find(s => s.id === focusId)
    if (shelter) return [shelter.latitude, shelter.longitude]
    const centre = centres.find(c => c.id === focusId)
    if (centre) return [centre.latitude, centre.longitude]
    return null
  }, [focusId, shelters, centres])

  return (
    <Shell>
      <PageTitle
        title="Operations map"
        description="Live shelter priority, collection centres, and active delivery destinations"
      />

      <div className="map-legend" aria-label="Map marker legend">
        <span>
          <i className="legend-dot map-marker-high" /> High priority shelter
        </span>
        <span>
          <i className="legend-dot map-marker-moderate" /> Moderate priority shelter
        </span>
        <span>
          <i className="legend-dot map-marker-low" /> Low priority shelter
        </span>
        <span>
          <i className="legend-dot map-marker-centre" /> Collection centre
        </span>
        <span>
          <i className="legend-dot map-marker-delivery" /> Active delivery destination
        </span>
      </div>

      <section className="map-panel">
        <MapContainer center={[20.5937, 78.9629]} zoom={5} scrollWheelZoom>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapBoundsController points={allPoints} focusCoord={focusCoord} />

          {centres.map(centre => (
            <Marker
              key={centre.id}
              title={centre.name}
              position={[centre.latitude, centre.longitude]}
              icon={createMarkerIcon(
                'map-marker-centre',
                'C',
                focusId === centre.id,
              )}
            >
              <Popup>
                <div style={{ minWidth: 190 }}>
                  <strong>{centre.name}</strong>
                  <div style={{ fontSize: 12, color: '#526978', marginTop: 4 }}>
                    {centre.address}, {centre.city}, {centre.state}
                  </div>
                  <div style={{ fontSize: 12, marginTop: 6 }}>
                    <strong>Role:</strong> Collection centre
                  </div>
                  <div style={{ fontSize: 12 }}>
                    <strong>Contact:</strong> {centre.contactNumber}
                  </div>
                  <NearbyPins point={[centre.latitude, centre.longitude]} points={allPoints} />
                </div>
              </Popup>
            </Marker>
          ))}

          {shelters.map(shelter => {
            const score = priorityMap.get(shelter.id)
            const weather = weatherMap.get(shelter.id)
            const shelterReqs = requests.filter(r => r.shelterId === shelter.id)
            const requiredQty = shelterReqs.reduce(
              (sum, r) => sum + r.requiredQuantity,
              0,
            )
            const allocatedQty = shelterReqs.reduce(
              (sum, r) => sum + r.allocatedQuantity + r.deliveredQuantity,
              0,
            )
            const shelterDeliveries = deliveries.filter(
              d => d.shelterId === shelter.id,
            )
            const hasActiveDelivery = shelterDeliveries.some(
              d =>
                d.status === 'Claimed' ||
                d.status === 'Picked up' ||
                d.status === 'In transit',
            )
            const latestDelivery = shelterDeliveries[0]
            const deliveryStatus = latestDelivery
              ? latestDelivery.status
              : 'No active delivery'

            const variant = shelterVariant(score?.level, hasActiveDelivery)
            return (
              <Marker
                key={shelter.id}
                title={shelter.name}
                position={[shelter.latitude, shelter.longitude]}
                icon={createMarkerIcon(variant, 'S', focusId === shelter.id)}
              >
                <Popup>
                  <div style={{ minWidth: 210 }}>
                    <strong>{shelter.name}</strong>
                    <NearbyPins point={[shelter.latitude, shelter.longitude]} points={allPoints} />
                    <div style={{ fontSize: 12, color: '#526978', marginTop: 2 }}>
                      {shelter.city}, {shelter.state}
                    </div>
                    <div style={{ fontSize: 12, marginTop: 6 }}>
                      <strong>Temperature:</strong>{' '}
                      {weather
                        ? `${weather.temperatureCelsius}°C · Overnight feels-like low ${weather.overnightFeelsLikeCelsius}°C`
                        : forecast.loading ? 'Checking…' : 'Unavailable · WPI fallback'}
                      {weather && <div>
                        {forecast.source === 'open-meteo' ?
                          <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> :
                          forecast.source === 'demo' ? 'Demo weather' : 'Backend weather'}
                        {' · '}{weatherTime(weather.updatedAt)}
                      </div>}
                    </div>
                    <div style={{ fontSize: 12 }}>
                      <strong>Required:</strong> {requiredQty} units
                    </div>
                    <div style={{ fontSize: 12 }}>
                      <strong>Allocated / Delivered:</strong> {allocatedQty} units
                    </div>
                    <div style={{ fontSize: 12 }}>
                      <strong>WPI Score:</strong>{' '}
                      {score ? `${score.wpiScore} (${score.level})` : 'Unavailable'}
                    </div>
                    <div style={{ fontSize: 12 }}>
                      <strong>Delivery status:</strong> {deliveryStatus}
                    </div>
                    <div style={{ marginTop: 8 }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => setSelectedShelter(shelter)}
                      >
                        View details
                      </button>
                    </div>
                  </div>
                </Popup>
              </Marker>
            )
          })}
        </MapContainer>

        {allPoints.length === 0 && (
          <div className="map-empty">
            No valid shelter or collection centre coordinates are available yet.
          </div>
        )}
      </section>

      {selectedShelter && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="map-shelter-title"
        >
          <div className="modal-card">
            <div className="modal-header">
              <h3 id="map-shelter-title">{selectedShelter.name}</h3>
              <button
                type="button"
                className="modal-close"
                onClick={() => setSelectedShelter(null)}
              >
                ✕
              </button>
            </div>
            <div className="detail-grid">
              <div>
                <span>Manager</span>
                <strong>{selectedShelter.managerName}</strong>
              </div>
              <div>
                <span>Contact</span>
                <strong>{selectedShelter.contactNumber}</strong>
              </div>
              <div>
                <span>Location</span>
                <strong>
                  {selectedShelter.address}, {selectedShelter.city},{' '}
                  {selectedShelter.state}
                </strong>
              </div>
              <div>
                <span>Occupants</span>
                <strong>
                  {selectedShelter.totalOccupants} ({selectedShelter.vulnerableOccupants}{' '}
                  vulnerable)
                </strong>
              </div>
            </div>
            <div className="form-actions" style={{ marginTop: 18 }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => navigate('/shelters')}
              >
                Open Shelters page
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setSelectedShelter(null)}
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
