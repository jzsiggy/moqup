export default function LandingPage() {
  return (
    <div className="landing">
      <div className="landing-bg-glow" />
      <div className="landing-bg-grid" />

      <header className="landing-content">
        <div className="landing-device-icon" aria-hidden="true">
          <div className="landing-device-screen" />
        </div>

        <h1 className="landing-title">Mockup Studio</h1>
        <p className="landing-tagline">
          Create stunning 3D device mockups in seconds.
        </p>

        <a href="#/studio" className="landing-cta">
          Open Studio <span aria-hidden="true">&rarr;</span>
        </a>
      </header>

      <footer className="landing-footer">
        <p>Free. No sign-up. Works in your browser.</p>
      </footer>
    </div>
  );
}
