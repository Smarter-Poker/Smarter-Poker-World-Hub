import Link from 'next/link';

export function BridgeHeader({ home = false }) {
  return (
    <header className="bridge-header">
      <div className="bridge-header-inner">
        <Link href="/" aria-label="Smarter.Poker Home" className="bridge-brand">
          <img src="/images/bridge/smarter-poker-wordmark.webp" width={660} height={94} alt="Smarter.Poker" />
        </Link>
        {home
          ? <Link href="/auth/login" rel="nofollow" className="bridge-header-action">Sign In</Link>
          : <Link href="/" className="bridge-header-action"><span aria-hidden="true">‹</span> Home</Link>}
      </div>
    </header>
  );
}

export default function BridgeAuthShell({ title, step, children }) {
  const view = step === 1 ? 'account' : step === 2 ? 'profile' : 'login';
  return (
    <div className={`bridge-site bridge-auth bridge-auth--${view}`}>
      <BridgeHeader />
      <main className="bridge-auth-stage">
        <div className="bridge-masthead" aria-hidden="true" />
        <section className="bridge-panel" aria-labelledby="bridge-form-title">
          <h1 id="bridge-form-title" className="bridge-metal">{title}</h1>
          {step && (
            <div className="bridge-progress" role="progressbar" aria-label="Account Setup"
              aria-valuemin={1} aria-valuemax={2} aria-valuenow={step} aria-valuetext={`Step ${step} Of 2`}>
              <p aria-live="polite">Step {step} Of 2</p>
              <div aria-hidden="true"><i /><i className={step === 2 ? 'is-current' : undefined} /></div>
            </div>
          )}
          {children}
        </section>
      </main>
    </div>
  );
}

export function BridgeInviteHandoff({ title, signupHref, label = 'Continue To Sign Up' }) {
  return (
    <BridgeAuthShell title={title}>
      <p className="bridge-feedback" role="status">Opening Your Invitation…</p>
      <a className="bridge-primary" href={signupHref}>{label}</a>
    </BridgeAuthShell>
  );
}
