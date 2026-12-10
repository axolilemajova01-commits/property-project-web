export function BrandMark() {
  return <img className="brand-mark" src="/ntlo-mark.svg" alt="" />
}

export function Splash({ onContinue }: { onContinue: () => void }) {
  return (
    <main className="splash" aria-label="Welcome to Ntlo">
      <div className="splash-lockup">
        <BrandMark />
        <h1 className="brand-wordmark">NTLO</h1>
        <p>A better way to find your stay.</p>
      </div>
      <button className="plain splash-skip" onClick={onContinue}>
        Continue to Ntlo <span aria-hidden="true">→</span>
      </button>
    </main>
  )
}
