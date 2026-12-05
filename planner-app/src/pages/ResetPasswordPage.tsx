import { type FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { Brand } from '../components/Brand';

export function ResetPasswordPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState<string>();
  const [invalidField, setInvalidField] = useState<'password' | 'confirmation'>();
  const [busy, setBusy] = useState(false);
  const [completed, setCompleted] = useState(false);

  if (completed) {
    return (
      <main className="centered-page">
        <Brand />
        <section className="standalone-card" aria-labelledby="reset-complete-title">
          <span className="eyebrow">Password updated</span>
          <h1 id="reset-complete-title">Your new password is ready.</h1>
          <p>The recovery link has been used and cannot change your password again.</p>
          <button className="button button-primary button-wide" type="button" onClick={() => navigate('/dashboard', { replace: true })}>
            Return to dashboard
          </button>
        </section>
      </main>
    );
  }

  if (!auth.recoveryMode || !auth.session) {
    return (
      <main className="centered-page">
        <Brand />
        <section className="standalone-card" aria-labelledby="reset-title">
          <span className="eyebrow">Account security</span>
          <h1 id="reset-title">Open your reset link first.</h1>
          <p>Open the current password-reset link from your email in this browser to choose a new password.</p>
          <Link className="text-button" to="/">Request a new reset email</Link>
        </section>
      </main>
    );
  }

  function clearValidation() {
    setMessage(undefined);
    setInvalidField(undefined);
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (password.length < 8) {
      setMessage('Use a password with at least 8 characters.');
      setInvalidField('password');
      event.currentTarget.querySelector<HTMLInputElement>('[name="password"]')?.focus();
      return;
    }
    if (password !== confirmation) {
      setMessage('The passwords do not match.');
      setInvalidField('confirmation');
      event.currentTarget.querySelector<HTMLInputElement>('[name="confirmation"]')?.focus();
      return;
    }
    clearValidation();
    setBusy(true);
    try {
      const result = await auth.updatePassword(password);
      if (result.error) {
        setMessage(result.error);
        return;
      }
      setCompleted(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="centered-page">
      <Brand />
      <section className="standalone-card" aria-labelledby="reset-title">
        <span className="eyebrow">Account security</span>
        <h1 id="reset-title">Choose a new password.</h1>
        <p>The reset link must be opened in this browser before the password can be changed.</p>
        <form onSubmit={submit} aria-busy={busy} noValidate>
          <label>
            <span id="reset-password-label">New password</span>
            <span className="password-input">
              <input
                name="password" aria-labelledby="reset-password-label" type={showPassword ? 'text' : 'password'}
                autoComplete="new-password" minLength={8} required value={password} disabled={busy}
                onChange={(event) => { setPassword(event.target.value); clearValidation(); }}
                aria-invalid={invalidField === 'password' || undefined}
                aria-describedby={invalidField === 'password' ? 'reset-form-message' : undefined}
              />
              <button className="password-toggle" type="button" aria-label="Show passwords" aria-pressed={showPassword} onClick={() => setShowPassword((visible) => !visible)} disabled={busy}>{showPassword ? 'Hide' : 'Show'}</button>
            </span>
          </label>
          <label>
            <span>Confirm new password</span>
            <input
              name="confirmation" type={showPassword ? 'text' : 'password'} autoComplete="new-password"
              minLength={8} required value={confirmation} disabled={busy}
              onChange={(event) => { setConfirmation(event.target.value); clearValidation(); }}
              aria-invalid={invalidField === 'confirmation' || undefined}
              aria-describedby={invalidField === 'confirmation' ? 'reset-form-message' : undefined}
            />
          </label>
          {message && <p id="reset-form-message" className="form-status error" role="alert">{message}</p>}
          <button className="button button-primary button-wide" type="submit" disabled={busy}>{busy ? 'Updating…' : 'Update password'}</button>
        </form>
        <Link className="text-button" to="/">Back to planner sign in</Link>
      </section>
    </main>
  );
}
