import { useState, type FormEvent } from 'react';
import { Button, PasswordInput, TextInput } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { errorMessage } from '../lib/format';
import { supabase } from '../lib/supabase';
import SiteFooter from '../components/SiteFooter';

type Mode = 'signin' | 'signup' | 'forgot' | 'reset';

export default function AuthPage() {
  const { recovering, clearRecovery } = useAuth();
  const [mode, setMode] = useState<Mode>(recovering ? 'reset' : 'signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const effectiveMode = recovering ? 'reset' : mode;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (effectiveMode !== 'forgot' && password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setBusy(true);
    try {
      if (effectiveMode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else if (effectiveMode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email, password, options: { data: { full_name: name.trim() }, emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        if (!data.session) setInfo('Check your inbox to confirm your email, then sign in.');
      } else if (effectiveMode === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
        if (error) throw error;
        setInfo('If an account exists for this email, a reset link has been sent.');
      } else {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        clearRecovery();
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const titles: Record<Mode, string> = {
    signin: 'Welcome back', signup: 'Create your account', forgot: 'Reset your password', reset: 'Choose a new password',
  };

  return (
    <div className="flex min-h-screen flex-col bg-[radial-gradient(120%_60%_at_50%_0%,#1f3310_0%,#000_60%)] px-4 pt-safe">
      <div className="my-auto flex w-full justify-center py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-500 text-black shadow-[0_0_40px_rgba(146,232,42,0.35)]">
            <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden><path d="M9 17l4 4 10-10" stroke="currentColor" strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </div>
          <h1 className="text-3xl font-bold tracking-tight">MyFit Tracker </h1>
          <p className="mt-1 text-sm text-gray-500">Nutrition, workouts, steps & sleep – in one place.</p>
        </div>
        <form onSubmit={submit} className="card space-y-4 p-6" noValidate>
          <h2 className="text-lg font-semibold">{titles[effectiveMode]}</h2>
          {effectiveMode === 'signup' && (
            <TextInput label="Full name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
          )}
          {effectiveMode !== 'reset' && (
            <TextInput label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          )}
          {effectiveMode !== 'forgot' && (
            <PasswordInput label={effectiveMode === 'reset' ? 'New password' : 'Password'} required minLength={8}
              autoComplete={effectiveMode === 'signin' ? 'current-password' : 'new-password'}
              value={password} onChange={(e) => setPassword(e.target.value)} hint={effectiveMode !== 'signin' ? 'At least 8 characters' : undefined} />
          )}
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          {info && <p role="status" className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800">{info}</p>}
          <Button type="submit" className="w-full" loading={busy}>
            {{ signin: 'Sign in', signup: 'Create account', forgot: 'Send reset link', reset: 'Update password' }[effectiveMode]}
          </Button>
          {!recovering && (
            <div className="flex justify-between text-sm">
              {mode === 'signin' ? (
                <>
                  <button type="button" className="text-brand-700 hover:underline" onClick={() => setMode('signup')}>Create account</button>
                  <button type="button" className="text-gray-500 hover:underline" onClick={() => setMode('forgot')}>Forgot password?</button>
                </>
              ) : (
                <button type="button" className="text-brand-700 hover:underline" onClick={() => setMode('signin')}>Back to sign in</button>
              )}
            </div>
          )}
        </form>
      </div>
      </div>
      <SiteFooter />
    </div>
  );
}
