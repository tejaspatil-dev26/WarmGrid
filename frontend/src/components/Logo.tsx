export function Logo({ light = false }: { light?: boolean }) {
  return (
    <div className={`logo ${light ? 'logo-light' : ''}`}>
      <span className="logo-mark">W</span>
      <span>WarmGrid</span>
    </div>
  )
}

