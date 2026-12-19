import type { Shelter, WeatherData } from '../types'
import { getShelterForecasts, type ForecastPoint } from './openMeteo.ts'

export function forecastPoints(shelters: Shelter[]): ForecastPoint[] {
  return shelters.map(({id, latitude, longitude}) => ({id, lat: latitude, lng: longitude}))
}

export type WeatherReport = {readings: WeatherData[]; issues: Record<string,string>}

export async function loadShelterWeather(points: ForecastPoint[]): Promise<WeatherReport> {
  const readings: WeatherData[] = []
  const issues: Record<string,string> = {}
  for (const result of await getShelterForecasts(points)) {
    if (result.status === 'unavailable') {
      issues[result.id] = result.reason
      continue
    }
    const w = result.weather
    if (w.overnightFeelsLikeC === null) {
      issues[result.id] = 'Incomplete overnight forecast.'
      continue
    }
    readings.push({
      shelterId: result.id, source:'open-meteo',
      temperatureCelsius: w.temperature, feelsLikeCelsius: w.feelsLike,
      overnightFeelsLikeCelsius: w.overnightFeelsLikeC,
      overnightWindow: w.start.slice(11) + '–' + w.end.slice(11) + ' IST',
      condition: w.conditions || 'Conditions unavailable', windKph: w.windKph,
      updatedAt: new Date(w.time + ':00+05:30').toISOString(),
    })
  }
  return { readings, issues }
}

// Only changes that affect priority or the shelter location invalidate a proposal.
export function weatherSnapshot(shelters: Shelter[], readings: WeatherData[]): string {
  const byShelter = new Map(readings.map(w => [w.shelterId, w]))
  return JSON.stringify(shelters.map(s => {
    const w = byShelter.get(s.id)
    return [s.id, s.latitude, s.longitude, s.vulnerableOccupants, s.totalOccupants,
      w?.source ?? null, w?.overnightFeelsLikeCelsius ?? null]
  }))
}

export function weatherTime(iso: string) {
  const date = new Date(iso)
  if (!Number.isFinite(date.getTime())) return 'Time unavailable'
  return date.toLocaleString('en-IN', {
    timeZone:'Asia/Kolkata', day:'numeric', month:'short',
    hour:'2-digit', minute:'2-digit', hourCycle:'h23',
  }) + ' IST'
}
