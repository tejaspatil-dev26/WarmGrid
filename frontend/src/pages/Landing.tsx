import { Link } from 'react-router-dom'
import { Logo } from '../components/Logo'

function PublicNav() {
  return (
    <header className="public-nav">
      <Logo />
      <nav>
        <a href="#how">How it works</a>
        <a href="#features">Features</a>
        <Link className="btn btn-ghost" to="/login">
          Login
        </Link>
        <Link className="btn btn-primary" to="/register">
          Get started
        </Link>
      </nav>
    </header>
  )
}

export function Landing() {
  return (
    <div className="public-page">
      <PublicNav />
      <main>
        <section className="hero">
          <div>
            <span className="eyebrow">Weather-aware winter relief</span>
            <h1>
              Smarter Winter Relief. <em>Faster Support.</em>
            </h1>
            <p>
              Connect NGOs, shelters, and volunteers to coordinate winter essentials with
              urgency, weather, and available stock in view.
            </p>
            <div className="hero-actions">
              <Link className="btn btn-primary btn-large" to="/register">
                Get started
              </Link>
              <Link className="btn btn-outline btn-large" to="/dashboard">
                View platform
              </Link>
            </div>
          </div>
          <div className="hero-visual" aria-hidden="true">
            <div className="weather-panel">
              <span>Winter operations</span>
              <strong>Connect • Prioritize • Deliver</strong>
              <div className="visual-grid">
                <i />
                <i />
                <i />
                <i />
              </div>
            </div>
          </div>
        </section>

        <section className="how" id="how">
          <span className="section-kicker">One coordinated workflow</span>
          <h2>How WarmGrid works</h2>
          <div className="step-grid">
            {[
              ['01', 'Shelters request', 'Report occupants, shortages, and urgent needs.'],
              [
                '02',
                'WarmGrid prioritizes',
                'Weather, vulnerability, shortages, and waiting inform prioritization.',
              ],
              ['03', 'NGOs allocate', 'Teams coordinate stock and delivery capacity.'],
              [
                '04',
                'Volunteers deliver',
                'Tasks are claimed and delivery status is confirmed.',
              ],
            ].map(([n, t, d]) => (
              <article key={n}>
                <b>{n}</b>
                <h3>{t}</h3>
                <p>{d}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="features" id="features">
          <div>
            <span className="section-kicker">Built for coordinated response</span>
            <h2>Operational clarity in severe weather</h2>
          </div>
          <div className="feature-grid">
            <article>
              <b>Weather aware</b>
              <p>Bring current conditions into shelter prioritization.</p>
            </article>
            <article>
              <b>Inventory control</b>
              <p>Keep stock, allocations, and requests traceable.</p>
            </article>
            <article>
              <b>Volunteer workflow</b>
              <p>Coordinate task acceptance and confirmed deliveries.</p>
            </article>
          </div>
        </section>
      </main>
      <footer>
        <Logo light />
        <p>Winter relief coordination platform</p>
      </footer>
    </div>
  )
}

