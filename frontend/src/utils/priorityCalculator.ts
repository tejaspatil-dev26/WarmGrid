import type {
  PriorityLevel,
  PriorityScore,
  Shelter,
  SupplyRequest,
  WeatherData,
} from '../types'

export interface WpiConfig {
  coldWeight: number
  shortageWeight: number
  vulnerabilityWeight: number
  waitingWeight: number
  coldBaselineCelsius: number
  waitingCapHours: number
  missingWeatherFallbackScore: number
}

export const DEFAULT_WPI_CONFIG: WpiConfig = {
  coldWeight: 0.4,
  shortageWeight: 0.3,
  vulnerabilityWeight: 0.2,
  waitingWeight: 0.1,
  coldBaselineCelsius: 20,
  waitingCapHours: 24,
  missingWeatherFallbackScore: 50,
}

export function clamp(value: number, min = 0, max = 100): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

/**
 * Total shortage not yet delivered to the shelter.
 * allocatedQuantity tracks currently reserved/in-flight stock; deliveredQuantity tracks completed deliveries.
 */
export function getRequestOutstandingShortage(request: SupplyRequest): number {
  return Math.max(0, request.initialShortage - request.deliveredQuantity)
}

/**
 * Remaining demand eligible for new allocation (excludes both in-flight allocations and completed deliveries).
 */
export function getRequestUnallocatedDemand(request: SupplyRequest): number {
  return Math.max(0, request.initialShortage - request.allocatedQuantity - request.deliveredQuantity)
}

export function getPriorityLevel(score: number): PriorityLevel {
  if (score >= 70) return 'High'
  if (score >= 40) return 'Moderate'
  return 'Low'
}

export function calculateShelterWpi(
  shelter: Shelter,
  requests: SupplyRequest[],
  weather: WeatherData | undefined,
  nowMs: number = Date.now(),
  config: WpiConfig = DEFAULT_WPI_CONFIG,
): PriorityScore {
  const shelterRequests = requests.filter(r => r.shelterId === shelter.id)
  const activeRequests = shelterRequests.filter(r => getRequestOutstandingShortage(r) > 0)

  const hasWeatherData =
    weather !== undefined &&
    Number.isFinite(weather.overnightFeelsLikeCelsius)

  const coldExposureScore = hasWeatherData
    ? clamp(((config.coldBaselineCelsius - weather.overnightFeelsLikeCelsius) / config.coldBaselineCelsius) * 100)
    : config.missingWeatherFallbackScore

  const totalRequired = shelterRequests.reduce((sum, r) => sum + Math.max(0, r.initialShortage), 0)
  const totalOutstanding = shelterRequests.reduce((sum, r) => sum + getRequestOutstandingShortage(r), 0)
  const supplyShortageScore =
    totalRequired > 0 ? clamp((totalOutstanding / totalRequired) * 100) : 0

  const vulnerabilityScore =
    shelter.totalOccupants > 0
      ? clamp((shelter.vulnerableOccupants / shelter.totalOccupants) * 100)
      : 0

  let waitingTimeScore = 0
  if (activeRequests.length > 0) {
    const oldestCreatedMs = activeRequests.reduce((oldest, req) => {
      const parsed = Date.parse(req.createdAt)
      return Number.isFinite(parsed) && parsed < oldest ? parsed : oldest
    }, nowMs)
    const hoursWaiting = Math.max(0, (nowMs - oldestCreatedMs) / (1000 * 60 * 60))
    waitingTimeScore = clamp((hoursWaiting / config.waitingCapHours) * 100)
  }

  const rawWpi =
    config.coldWeight * coldExposureScore +
    config.shortageWeight * supplyShortageScore +
    config.vulnerabilityWeight * vulnerabilityScore +
    config.waitingWeight * waitingTimeScore

  const wpiScore = Math.round(clamp(rawWpi) * 10) / 10
  const level = getPriorityLevel(wpiScore)

  const weatherNote = hasWeatherData
    ? `Cold ${Math.round(coldExposureScore)}/100 (${weather.overnightFeelsLikeCelsius}°C feels-like)`
    : `Cold ${Math.round(coldExposureScore)}/100 (weather unavailable; fallback applied)`

  const explanation = `${weatherNote} · Shortage ${Math.round(supplyShortageScore)}/100 · Vulnerability ${Math.round(vulnerabilityScore)}/100 · Waiting ${Math.round(waitingTimeScore)}/100`

  return {
    shelterId: shelter.id,
    shelterName: shelter.name,
    wpiScore,
    level,
    coldExposureScore: Math.round(coldExposureScore * 10) / 10,
    supplyShortageScore: Math.round(supplyShortageScore * 10) / 10,
    vulnerabilityScore: Math.round(vulnerabilityScore * 10) / 10,
    waitingTimeScore: Math.round(waitingTimeScore * 10) / 10,
    hasWeatherData,
    explanation,
    calculatedAt: new Date(nowMs).toISOString(),
  }
}

export function rankSheltersByPriority(
  shelters: Shelter[],
  requests: SupplyRequest[],
  weatherList: WeatherData[],
  nowMs: number = Date.now(),
  config: WpiConfig = DEFAULT_WPI_CONFIG,
): PriorityScore[] {
  const weatherByShelter = new Map(weatherList.map(w => [w.shelterId, w]))
  return shelters
    .map(shelter =>
      calculateShelterWpi(shelter, requests, weatherByShelter.get(shelter.id), nowMs, config),
    )
    .sort((a, b) => b.wpiScore - a.wpiScore || a.shelterName.localeCompare(b.shelterName))
}

