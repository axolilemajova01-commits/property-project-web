import { useId, useState, type FormEvent, type ReactNode } from 'react'
import {
  ArrowLeft,
  Building2,
  Check,
  Circle,
  Eye,
  EyeOff,
  Luggage,
  ShieldCheck,
  Timer,
  Wallet,
} from 'lucide-react'
import { checkPassword, type PasswordCheck } from '@ntlo/shared'
import type { Account, AuthError, SignUpInput } from './account'
import { BrandMark } from './Brand'

type Props = {
  mode: 'login' | 'signup'
  onLogIn: (email: string, password: string) => Promise<Account>
  onSignUp: (input: SignUpInput) => Promise<Account>
  onDone: (account: Account) => void
  onSwitch: (mode: 'login' | 'signup') => void
  onBack: () => void
}

type Values = { name: string; email: string; password: string; confirm: string }
const empty: Values = { name: '', email: '', password: '', confirm: '' }

export function AuthScreen({ mode, onLogIn, onSignUp, onDone, onSwitch, onBack }: Props) {
  const [role, setRole] = useState<'guest' | 'provider'>('guest')
  const [values, setValues] = useState<Values>(empty)
  const [showPassword, setShowPassword] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<AuthError>()
  const [submitted, setSubmitted] = useState(false)
  const strengthId = useId()
  const signup = mode === 'signup'

  const check = checkPassword(values.password, values)
  // Only complain about the confirmation once it is as long as the password, or after a submit attempt.
  const mismatch =
    values.confirm !== values.password &&
    (submitted || values.confirm.length >= values.password.length) &&
    values.confirm.length > 0
  const confirmError = mismatch
    ? 'Passwords don’t match.'
    : submitted && !values.confirm
      ? 'Enter your password again.'
      : undefined
  const passwordError =
    error?.fields.password ??
    (submitted && signup && !check.ok ? check.rules.find(rule => !rule.met)?.error : undefined)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitted(true)
    setError(undefined)
    if (signup && (!check.ok || values.confirm !== values.password)) {
      const target = !check.ok ? 'password' : 'confirm'
      event.currentTarget.querySelector<HTMLInputElement>(`input[name=${target}]`)?.focus()
      return
    }
    setPending(true)
    try {
      const account = signup
        ? await onSignUp({ name: values.name, email: values.email, password: values.password, role })
        : await onLogIn(values.email, values.password)
      onDone(account)
    } catch (caught) {
      setError(caught as AuthError)
      setPending(false)
    }
  }

  function switchMode(next: 'login' | 'signup') {
    setError(undefined)
    setSubmitted(false)
    setShowPassword(false)
    setValues(current => ({ ...empty, email: current.email }))
    onSwitch(next)
  }

  /** Tracks typed values so the strength check can react as the person types. */
  function track(event: FormEvent<HTMLFormElement>) {
    const input = event.target as HTMLInputElement
    if (input.name in empty) setValues(current => ({ ...current, [input.name]: input.value }))
  }

  return (
    <div className="auth">
      <aside className="auth-visual" aria-hidden="true">
        <div className="auth-visual-brand">
          <BrandMark />
          <span className="brand-wordmark">NTLO</span>
        </div>
        <div className="auth-visual-copy">
          <p className="eyebrow">
            <span />
            VERIFIED STAYS
          </p>
          <h2>{signup ? 'Your next stay starts with one request.' : 'Welcome back to Ntlo.'}</h2>
          <ul>
            <li>
              <ShieldCheck size={18} /> Every property is verified before it can accept guests
            </li>
            <li>
              <Timer size={18} /> Providers respond to requests within five minutes
            </li>
            <li>
              <Wallet size={18} /> Clear nightly rates in rand, with no surprises at checkout
            </li>
          </ul>
        </div>
      </aside>

      <main className="auth-main">
        <button className="plain auth-back" onClick={onBack}>
          <ArrowLeft size={16} /> Back to Ntlo
        </button>
        <div className="auth-card">
          <h1>{signup ? 'Create your account' : 'Log in'}</h1>
          <p>
            {signup
              ? 'Book verified stays or list your property.'
              : 'Use the email and password for your Ntlo account.'}
          </p>

          {error && (
            <div className="auth-alert" role="alert">
              {error.message}
            </div>
          )}

          <form className="form-stack" onSubmit={submit} onInput={track} noValidate={signup}>
            {signup && (
              <fieldset className="role-picker">
                <legend>I want to</legend>
                <RoleOption
                  value="guest"
                  current={role}
                  onSelect={setRole}
                  icon={<Luggage size={20} />}
                  title="Book a stay"
                  description="Find and request accommodation"
                />
                <RoleOption
                  value="provider"
                  current={role}
                  onSelect={setRole}
                  icon={<Building2 size={20} />}
                  title="List my property"
                  description="Receive and manage booking requests"
                />
              </fieldset>
            )}

            {signup && (
              <Field
                name="name"
                label="Full name"
                autoComplete="name"
                error={
                  error?.fields.name ??
                  (submitted && values.name.trim().length < 2 ? 'Enter your full name.' : undefined)
                }
                required
              />
            )}
            <Field
              name="email"
              label="Email"
              type="email"
              autoComplete={signup ? 'email' : 'username'}
              defaultValue={values.email}
              error={
                error?.fields.email ??
                (submitted && signup && !/^\S+@\S+\.\S+$/.test(values.email)
                  ? 'Enter a valid email address.'
                  : undefined)
              }
              required
            />
            <Field
              name="password"
              label="Password"
              type={showPassword ? 'text' : 'password'}
              autoComplete={signup ? 'new-password' : 'current-password'}
              error={passwordError}
              describedBy={signup ? strengthId : undefined}
              required
              trailing={
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword(value => !value)}
                  aria-label={showPassword ? 'Hide passwords' : 'Show passwords'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              }
            >
              {signup && <PasswordStrength id={strengthId} check={check} empty={!values.password} />}
            </Field>
            {signup && (
              <Field
                name="confirm"
                label="Confirm password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                error={confirmError}
                required
              >
                {!confirmError && values.confirm && values.confirm === values.password && (
                  <small className="password-match">
                    <Check size={14} /> Passwords match
                  </small>
                )}
              </Field>
            )}

            <button className="primary auth-submit" disabled={pending}>
              {pending
                ? signup
                  ? 'Creating account…'
                  : 'Logging in…'
                : signup
                  ? 'Create account'
                  : 'Log in'}
            </button>
          </form>

          <p className="auth-switch">
            {signup ? 'Already have an account? ' : 'New to Ntlo? '}
            <button className="plain" onClick={() => switchMode(signup ? 'login' : 'signup')}>
              {signup ? 'Log in' : 'Create an account'}
            </button>
          </p>
        </div>
      </main>
    </div>
  )
}

function PasswordStrength({ id, check, empty }: { id: string; check: PasswordCheck; empty: boolean }) {
  return (
    <div className="password-strength" id={id}>
      <div className="strength-head">
        <div className={'strength-meter score-' + check.score} aria-hidden="true">
          {[1, 2, 3, 4].map(step => (
            <span key={step} className={check.score >= step ? 'on' : ''} />
          ))}
        </div>
        {/* Announced politely so screen reader users hear the strength change as they type. */}
        <small aria-live="polite">{empty ? 'Choose a strong password' : 'Strength: ' + check.strength}</small>
      </div>
      <ul className="password-rules">
        {check.rules.map(rule => (
          <li key={rule.id} className={rule.met ? 'met' : ''}>
            {rule.met ? <Check size={14} aria-hidden="true" /> : <Circle size={14} aria-hidden="true" />}
            <span>
              {rule.label}
              <span className="visually-hidden">{rule.met ? ' (done)' : ' (not yet)'}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function RoleOption({
  value,
  current,
  onSelect,
  icon,
  title,
  description,
}: {
  value: 'guest' | 'provider'
  current: string
  onSelect: (value: 'guest' | 'provider') => void
  icon: ReactNode
  title: string
  description: string
}) {
  return (
    <label className={'role-option' + (current === value ? ' selected' : '')}>
      <input
        type="radio"
        name="role"
        value={value}
        checked={current === value}
        onChange={() => onSelect(value)}
      />
      <span className="role-icon">{icon}</span>
      <span>
        <b>{title}</b>
        <small>{description}</small>
      </span>
    </label>
  )
}

type FieldProps = {
  name: string
  label: string
  type?: string
  autoComplete?: string
  defaultValue?: string
  error?: string
  describedBy?: string
  required?: boolean
  trailing?: ReactNode
  children?: ReactNode
}

function Field({
  name,
  label,
  type = 'text',
  autoComplete,
  defaultValue,
  error,
  describedBy,
  required,
  trailing,
  children,
}: FieldProps) {
  const id = useId()
  const described = [error && id + '-error', describedBy].filter(Boolean).join(' ') || undefined
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className={'field-control' + (trailing ? ' has-trailing' : '')}>
        <input
          id={id}
          name={name}
          type={type}
          autoComplete={autoComplete}
          defaultValue={defaultValue}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={described}
        />
        {trailing}
      </div>
      {error && (
        <small id={id + '-error'} className="error">
          {error}
        </small>
      )}
      {children}
    </div>
  )
}
