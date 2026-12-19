import { useState } from 'react'
import { searchIndianCities, type City } from '../services/openMeteo'

export function CityLookup({query, select}: {query:string; select:(city:City)=>void}) {
  const [pending,setPending] = useState(false)
  const [results,setResults] = useState<City[]>([])
  const [message,setMessage] = useState('')
  async function lookup() {
    if (pending) return
    setPending(true)
    setResults([])
    setMessage('')
    try {
      const cities = await searchIndianCities(query)
      setResults(cities)
      if (!cities.length) setMessage('No matches in India. Try another spelling or enter the details manually.')
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'City lookup unavailable. Enter details manually.')
    } finally { setPending(false) }
  }
  return (
    <div style={{ marginTop: 8 }}>
      <button className="btn btn-sm btn-outline" type="button" onClick={() => void lookup()}
        disabled={pending || query.trim().length < 2}>
        {pending ? 'Searching…' : 'Find city'}
      </button>
      <div aria-live="polite">
        {message && <div className="wpi-explanation">{message}</div>}
        {results.length > 0 && <>
          <div className="wpi-explanation">Choose a city to fill the state. Confirm the exact shelter coordinates separately.</div>
          <div className="list-stack">
            {results.map((c,i) => <button
              type="button" className="btn btn-sm btn-outline" key={i}
              onClick={() => { setResults([]); select(c) }}>
              {c.name}, {c.state} · {c.lat.toFixed(2)}, {c.lng.toFixed(2)}
            </button>)}
          </div>
          <small>City centres from <a className="underline" href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a>
            {' via '}<a className="underline" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>
            {' · '}<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>
          </small>
        </>}
      </div>
    </div>
  )
}
