// Explicit network smoke test. Keep it separate from deterministic npm test.
import assert from 'node:assert/strict'
import { createInitialMockState } from '../src/data/mockData.ts'
import { searchIndianCities } from '../src/services/openMeteo.ts'
import { forecastPoints, loadShelterWeather, weatherTime } from '../src/services/shelterWeather.ts'
const {shelters} = createInitialMockState()
const [cities, unknown, report] = await Promise.all([
  searchIndianCities('Pune'), searchIndianCities('Zzxqvvbadcity'),
  loadShelterWeather(forecastPoints(shelters))
])
assert.ok(cities.some(c => c.name === 'Pune' && c.state === 'Maharashtra'))
assert.equal(unknown.length,0)
console.log('PASS Indian city search and no-match response')
for (const s of shelters) {
  const w = report.readings.find(r => r.shelterId === s.id)
  assert.ok(w, s.city + ' — ' + report.issues[s.id])
  assert.ok(Number.isFinite(w.overnightFeelsLikeCelsius) && Number.isFinite(w.windKph))
  console.log('PASS',s.city,weatherTime(w.updatedAt),w.temperatureCelsius,'°C / overnight feels-like low',w.overnightFeelsLikeCelsius,'°C')
}
