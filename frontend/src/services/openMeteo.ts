// Only public Indian place names and rounded forecast coordinates go to Open-Meteo.
// No calls to this provider use the application's authenticated Axios client.
export type City = { name: string; state: string; lat: number; lng: number }
type Json = Record<string, unknown>
const record = (x: unknown): x is Json => !!x && typeof x === 'object' && !Array.isArray(x)
const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const inside = (x: unknown, min: number, max: number) => finite(x) && x >= min && x <= max

export function isCity(c: unknown): c is City {
  return record(c) && typeof c.name === 'string' && c.name.trim().length > 0 &&
    typeof c.state === 'string' && inside(c.lat, -90, 90) && inside(c.lng, -180, 180)
}

async function getJson(url: string): Promise<Json> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  try {
    const response = await fetch(url, {
      credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal,
    })
    if (response.status === 429) throw new Error('Too many lookups. Please try again later.')
    if (!response.ok) throw new Error('Service unavailable. Try again shortly.')
    const body: unknown = await response.json()
    if (!record(body) || body.error) throw new Error('The provider returned invalid data.')
    return body
  } catch (error) {
    if (controller.signal.aborted) throw new Error('The request timed out. Please retry.')
    if (error instanceof TypeError) throw new Error('Connection failed. Check your network and retry.')
    throw error
  } finally {
    clearTimeout(timer)
  }
}

export async function searchIndianCities(input: string): Promise<City[]> {
  const term = input.trim().replace(/\s+/g, ' ')
  if (term.length < 2 || term.length > 65 || !/^[\p{L}\p{M} .'’()-]+$/u.test(term)) {
    throw new Error('Enter a city or town name only.')
  }
  const data = await getJson('https://geocoding-api.open-meteo.com/v1/search?name=' +
    encodeURIComponent(term) + '&count=5&countryCode=IN&format=json')
  if (data.results === undefined) return []
  if (!Array.isArray(data.results)) throw new Error('Unexpected location response.')
  const cities: City[] = []
  for (const r of data.results) {
    if (!record(r) || r.country_code !== 'IN') continue
    const c = {name:r.name, state:r.admin1 ?? '', lat:r.latitude, lng:r.longitude}
    if (isCity(c)) cities.push(c)
  }
  return cities
}

export function forecastUrl(location: Pick<City,'lat'|'lng'>): string {
  if (!inside(location.lat, -90, 90) || !inside(location.lng, -180, 180)) {
    throw new Error('Missing or invalid coordinates.')
  }
  return 'https://api.open-meteo.com/v1/forecast?latitude=' + location.lat.toFixed(2) +
    '&longitude=' + location.lng.toFixed(2) +
    '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&hourly=apparent_temperature' +
    '&timezone=Asia%2FKolkata&forecast_days=2'
}

export function describeSky(code: unknown): string {
  if (code === 0) return 'Clear'
  if (code === 1) return 'Mainly clear'
  if (code === 2) return 'Partly cloudy'
  if (code === 3) return 'Overcast'
  if (!finite(code)) return ''
  if ([45,48].includes(code)) return 'Fog'
  if ([51,53,55,56,57].includes(code)) return 'Drizzle'
  if ([61,63,65,66,67,80,81,82].includes(code)) return 'Rain'
  if ([71,73,75,77,85,86].includes(code)) return 'Snow'
  if ([95,96,99].includes(code)) return 'Thunderstorms'
  return ''
}

const hour = 3_600_000
const ist = 5.5 * hour
const istIso = (ms: number) => new Date(ms + ist).toISOString().slice(0,16)
export const freshFor = 15 * 60_000
export function parseForecast(data: unknown, now = Date.now()) {
  if (!record(data) || data.utc_offset_seconds !== 19800 || !record(data.current) ||
      !record(data.current_units) || data.current_units.temperature_2m !== '°C' ||
      data.current_units.apparent_temperature !== '°C') throw new Error('Unexpected weather format.')
  const current = data.current
  const time = current.time
  if (typeof time !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(time) ||
      !finite(current.temperature_2m) || !finite(current.apparent_temperature)) {
    throw new Error('Current conditions are incomplete.')
  }
  const asOf = Date.parse(time + ':00+05:30')
  if (!finite(asOf) || istIso(asOf) !== time || now - asOf > hour || asOf - now > 15 * 60_000) {
    throw new Error('No recent weather update. Retry later.')
  }

  // Use forecast hours still ahead between 18:00 and 06:00 in India.
  // From midnight to 05:59 keep the remainder of this night.
  const today = Date.parse(istIso(now).slice(0,10) + 'T00:00:00+05:30')
  const end = today + (now < today + 6 * hour ? 6 : 30) * hour
  const start = Math.max(end - 12 * hour, today + Math.ceil((now-today)/hour)*hour)
  const hourly = data.hourly
  const samples: number[] = []
  if (record(hourly) && record(data.hourly_units) && data.hourly_units.apparent_temperature === '°C' &&
      Array.isArray(hourly.time) && Array.isArray(hourly.apparent_temperature) &&
      hourly.time.length === hourly.apparent_temperature.length) {
    for (let t = start; t <= end; t += hour) {
      const index = hourly.time.indexOf(istIso(t))
      const v: unknown = hourly.apparent_temperature[index]
      if (index === -1 || !finite(v)) { samples.length = 0; break }
      samples.push(v)
    }
  }
  const minimum = samples.length ? Math.min(...samples) : null
  return {
    time, temperature: current.temperature_2m, feelsLike: current.apparent_temperature,
    windKph: data.current_units.wind_speed_10m === 'km/h' && finite(current.wind_speed_10m) ? current.wind_speed_10m : null,
    conditions: describeSky(current.weather_code), overnightFeelsLikeC: minimum,
    start: istIso(start), end: istIso(end),
  }
}
export type Weather = ReturnType<typeof parseForecast>
const cache = new Map<string, { at: number; data: unknown }>()
const inFlight = new Map<string, Promise<unknown>>()

export async function getWeather(city: Pick<City,'lat'|'lng'>, refresh = false): Promise<Weather> {
  const url = forecastUrl(city)
  const saved = cache.get(url)
  if (!refresh && saved && Date.now() - saved.at < freshFor) {
    try { return parseForecast(saved.data) } catch { cache.delete(url) }
  }
  let pending = inFlight.get(url)
  if (!pending) {
    pending = getJson(url).finally(() => inFlight.delete(url))
    inFlight.set(url, pending)
  }
  const data = await pending
  const result = parseForecast(data)
  if (result.overnightFeelsLikeC === null) {
    cache.delete(url)
    return result
  }
  if (cache.size >= 100) cache.clear()
  cache.set(url, {at:Date.now(), data})
  return result
}

// Pass public/approximate forecast points, never full shelter records.
// The ID stays in memory and is never part of the external request.
export type ForecastPoint = { id: string; lat: number; lng: number }
export type ShelterForecast =
  | {id: string; status:'ready' | 'incomplete'; weather: Weather}
  | {id: string; status:'unavailable'; weather: null; reason:string}

export async function getShelterForecasts(points: readonly ForecastPoint[]): Promise<ShelterForecast[]> {
  const ids = new Set(points.map(p => p.id))
  if (ids.size !== points.length || points.some(p => !p.id?.trim())) {
    throw new Error('Use a distinct, non-empty ID for each shelter.')
  }
  const results: ShelterForecast[] = []
  // Keep bursts small even when a large list is passed.
  for (let first=0; first<points.length; first+=3) {
    const batch = points.slice(first, first+3)
    results.push(...await Promise.all(batch.map(async (p):Promise<ShelterForecast> => {
      try {
        const weather = await getWeather(p)
        return {id:p.id, status:weather.overnightFeelsLikeC === null ? 'incomplete':'ready', weather}
      } catch (err) {
        return {id:p.id, status:'unavailable', weather:null,
          reason:err instanceof Error ? err.message : 'Weather unavailable'}
      }
    })))
  }
  return results
}
