import { useWarmGrid } from '../context/useWarmGrid'

export function ForecastNotice() {
  const { forecast } = useWarmGrid()
  const missing = Object.keys(forecast.issues).length
  if (forecast.source === 'backend') return <small>Backend weather</small>
  if (forecast.source === 'demo') return <small>Demo weather · Sample readings</small>
  return (
    <div className="wpi-explanation" role="status">
      <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="underline">Open-Meteo</a>
      {' · '}<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>
      {forecast.loading ? ' · Checking forecasts…' : missing > 0 ? (
        <div>
          {missing} {missing === 1 ? 'forecast' : 'forecasts'} unavailable. Review fallback scores.{' '}
          <button className="btn btn-sm btn-outline" type="button" onClick={forecast.retry}>
            Retry weather
          </button>
        </div>
      ) : ' · Overnight lows calculated in IST'}
    </div>
  )
}
