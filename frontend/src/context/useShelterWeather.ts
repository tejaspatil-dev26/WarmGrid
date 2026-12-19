import { useCallback, useEffect, useMemo, useState } from 'react'
import { freshFor, type ForecastPoint } from '../services/openMeteo'
import { forecastPoints, loadShelterWeather, type WeatherReport } from '../services/shelterWeather'
import type { WarmGridState } from '../types'

export interface ForecastStatus {
  source: 'open-meteo' | 'demo' | 'backend'
  loading: boolean
  issues: Record<string,string>
  retry: () => void
}

interface Batch extends WeatherReport { key:string; attempt:number }
const empty: WeatherReport = {readings:[],issues:{}}

// The local demo keeps its original seed data. Forecasts overlay it only in memory,
// so a donation, delivery or demo reset cannot restore old weather by accident.
export function useShelterWeather(base: WarmGridState | null, enabled: boolean, mock: boolean) {
  const source = !mock ? 'backend' : import.meta.env.VITE_WEATHER_SOURCE === 'demo' ? 'demo' : 'open-meteo'
  const key = enabled && source === 'open-meteo' && base?.shelters.length
    ? JSON.stringify(forecastPoints(base.shelters)) : ''
  const [batch,setBatch] = useState<Batch|null>(null)
  const [attempt,setAttempt] = useState(0)
  const retry = useCallback(() => setAttempt(n => n+1), [])

  useEffect(() => {
    if (!key) return
    const points: ForecastPoint[] = JSON.parse(key)
    let active = true
    let timer: number | undefined
    let checked = 0
    async function load() {
      const start = Date.now()
      let result: WeatherReport
      try {
        result = await loadShelterWeather(points)
      } catch {
        result = { readings:[], issues:Object.fromEntries(points.map(p => [p.id,'Forecast unavailable.'])) }
      }
      if (!active) return
      checked = start
      setBatch({...result,key,attempt})
      timer = window.setTimeout(check,freshFor + 1000)
    }
    function check() {
      if (!active || document.hidden || !checked || Date.now()-checked < freshFor) return
      checked=0
      window.clearTimeout(timer)
      retry()
    }
    void load()
    document.addEventListener('visibilitychange',check)
    return () => {
      active=false
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange',check)
    }
  },[key,attempt,retry])

  const current = batch && batch.key === key && key ? batch : null
  const loading = !!key && (!current || current.attempt !== attempt)
  const state = useMemo(() => base && source === 'open-meteo'
    ? {...base, weather:current?.readings ?? empty.readings}
    : base, [base,source,current])
  const forecast = useMemo<ForecastStatus>(() => ({
    source, loading, issues:current?.issues ?? empty.issues, retry,
  }), [source,loading,current,retry])
  return {state,forecast}
}
