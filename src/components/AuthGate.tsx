import React, { useMemo, useState } from 'react';
import {
  auth,
  createUserWithEmailAndPassword,
  googleProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from '../firebase';
import { User } from 'firebase/auth';
import { Compass, Lock, Mail, Moon, Search, ShieldCheck, Sun, Target } from 'lucide-react';
import { HABIT_CATEGORIES, HABIT_TEMPLATES } from '../data/habitTemplates';
import { GOAL_CATEGORIES, GOAL_TEMPLATES } from '../data/goalTemplates';
import { ALL_MODULES } from '../services/lifeosService';
import { filterGoalTemplates, filterHabitTemplates } from '../utils/lifeosLogic';
import { MAX_JEWEL_WASHES } from '../utils/themeStyles';

interface AuthGateProps {
  user: User | null;
}

const KPI_TILES = [
  {
    value: `${HABIT_TEMPLATES.length}`,
    label: 'Prepopulated habit templates across 27 categories',
    wash: MAX_JEWEL_WASHES[0],
    accent: 'text-[#2446F5] dark:text-[#8FA8FF]',
  },
  {
    value: `${GOAL_TEMPLATES.length}`,
    label: 'Structured goal blueprints across 14 domains',
    wash: MAX_JEWEL_WASHES[1],
    accent: 'text-[#B45309] dark:text-[#FBBF24]',
  },
  {
    value: `${ALL_MODULES.length}`,
    label: 'Integrated workspace, database, knowledge, AI & finance modules',
    wash: MAX_JEWEL_WASHES[2],
    accent: 'text-[#0E8A5E] dark:text-[#34D399]',
  },
  {
    value: 'INR ₹',
    label: 'Private budget alerts & monthly expense analytics',
    wash: MAX_JEWEL_WASHES[3],
    accent: 'text-[#E04628] dark:text-[#FB7185]',
  },
];

function NeumorphicMark({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <span
      className={`${className} rounded-xl max-btn bg-[#ECF0F7] dark:bg-[#232832] inline-flex items-center justify-center shrink-0`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" fill="none" className="w-4 h-4">
        <rect x="2" y="2" width="9" height="9" rx="2.5" fill="#2446F5" />
        <circle cx="17.5" cy="6.5" r="4" fill="#E04628" />
        <rect x="2" y="13" width="9" height="9" rx="2.5" fill="#0E8A5E" />
        <rect x="13" y="13" width="9" height="9" rx="4.5" fill="#D99300" />
      </svg>
    </span>
  );
}

function SoftGeometricShowcase() {
  return (
    <div
      className="w-full overflow-hidden rounded-2xl max-card p-3"
      aria-hidden="true"
    >
      <div className="grid grid-cols-4 gap-3">
        <div className="h-14 rounded-xl neu-inset flex items-center justify-center">
          <div className="w-7 h-7 rounded-full bg-[#2446F5]/90 shadow-md" />
        </div>
        <div className="h-14 rounded-xl neu-inset flex items-center justify-center">
          <div className="w-7 h-7 rounded-lg bg-[#E04628]/90 shadow-md" />
        </div>
        <div className="h-14 rounded-xl neu-inset flex items-center justify-center">
          <div className="w-7 h-7 rounded-full bg-[#0E8A5E]/90 shadow-md" />
        </div>
        <div className="h-14 rounded-xl neu-inset flex items-center justify-center">
          <div className="w-7 h-7 rounded-lg bg-[#7C2AE8]/90 shadow-md rotate-45 scale-75" />
        </div>
      </div>
    </div>
  );
}

export function AuthGate({ user }: AuthGateProps) {
  const [authTab, setAuthTab] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [surfaceTab, setSurfaceTab] = useState<'account' | 'habits' | 'goals'>('account');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return (
        localStorage.getItem('lifeos_gate_theme') === 'dark' ||
        document.documentElement.classList.contains('dark')
      );
    } catch {
      return document.documentElement.classList.contains('dark');
    }
  });

  function toggleGateTheme() {
    const nextDark = !isDark;
    setIsDark(nextDark);
    try {
      localStorage.setItem('lifeos_gate_theme', nextDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
    document.documentElement.classList.toggle('dark', nextDark);
  }

  const [habitSearch, setHabitSearch] = useState('');
  const [habitCategory, setHabitCategory] = useState('All');
  const [goalSearch, setGoalSearch] = useState('');
  const [goalCategory, setGoalCategory] = useState('All');

  const previewHabits = useMemo(
    () => filterHabitTemplates(HABIT_TEMPLATES, { search: habitSearch, category: habitCategory }).slice(0, 24),
    [habitSearch, habitCategory]
  );
  const previewGoals = useMemo(
    () => filterGoalTemplates(GOAL_TEMPLATES, { search: goalSearch, category: goalCategory }).slice(0, 24),
    [goalSearch, goalCategory]
  );

  async function handleGoogleSignIn() {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      if (authTab === 'signin') {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else if (authTab === 'signup') {
        if (!displayName.trim()) {
          throw new Error('Please enter your full name.');
        }
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(cred.user, { displayName: displayName.trim() });
        await sendEmailVerification(cred.user);
        setInfo('Account created. Check your inbox for the verification link before signing in.');
      } else {
        await sendPasswordResetEmail(auth, email.trim());
        setInfo('Password reset email sent. Check your inbox.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      if (msg.includes('operation-not-allowed')) {
        setError(
          'Email/Password sign-in is not yet enabled in Firebase Console (Authentication > Sign-in method). Use Google Sign-In or enable Email/Password in Firebase.'
        );
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  }

  if (user && !user.emailVerified) {
    return (
      <div className="min-h-screen max-canvas flex items-center justify-center p-6">
        <div className="max-w-md w-full max-card rounded-3xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#CBD5E1]/40 dark:border-white/10 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <NeumorphicMark className="w-7 h-7" />
              <span className="font-display font-extrabold text-lg text-[#1A2130] dark:text-white">LifeOS</span>
            </div>
            <button
              type="button"
              onClick={toggleGateTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="min-h-[36px] min-w-[36px] rounded-xl max-btn bg-[#ECF0F7] dark:bg-[#232832] text-[#475569] dark:text-[#CBD5E1] hover:text-[#1A2130] dark:hover:text-white flex items-center justify-center shrink-0"
            >
              {isDark ? <Sun className="w-4 h-4 text-[#FBBF24]" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
          <div className="p-6 sm:p-8">
            <h1 className="font-display text-2xl font-bold text-[#1A2130] dark:text-[#EEF2F7]">
              Verify your email address
            </h1>
            <p className="mt-2 text-sm text-[#475569] dark:text-[#CBD5E1]">
              Security rules require verified ownership before syncing personal data for{' '}
              <span className="font-semibold text-[#1A2130] dark:text-white">{user.email}</span>.
            </p>
            {info && (
              <p className="mt-3 text-sm text-[#0E8A5E] bg-[#E0F0EC] dark:bg-[#1E2E2B] p-3 rounded-xl">
                {info}
              </p>
            )}
            {error && (
              <p className="mt-3 text-sm text-[#E04628] bg-[#F4E6E6] dark:bg-[#312326] p-3 rounded-xl">
                {error}
              </p>
            )}
            <div className="mt-6 flex flex-col gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await user.reload();
                    window.location.reload();
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Unable to refresh verification status.');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#2446F5] rounded-2xl max-btn"
              >
                I Have Verified My Email
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await sendEmailVerification(user);
                    setInfo('Verification email resent.');
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Could not resend email.');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="w-full py-2.5 px-4 text-sm font-semibold text-[#1A2130] dark:text-[#EEF2F7] bg-[#ECF0F7] dark:bg-[#232832] rounded-2xl max-btn"
              >
                Resend Verification Email
              </button>
              <button
                type="button"
                onClick={() => signOut(auth)}
                className="w-full py-2 px-4 text-xs font-semibold text-[#475569] dark:text-[#CBD5E1] hover:underline"
              >
                Sign out
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen max-canvas text-[#1A2130] dark:text-[#EEF2F7] flex flex-col">
      <header className="bg-[#ECF0F7]/90 dark:bg-[#232832]/90 backdrop-blur-md border-b border-[#CBD5E1]/40 dark:border-white/10 px-4 py-3 sm:px-8 sm:py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 shrink-0">
          <NeumorphicMark className="w-8 h-8" />
          <span className="font-display text-xl font-extrabold tracking-tight text-[#1A2130] dark:text-white whitespace-nowrap">
            LifeOS
          </span>
        </div>

        <nav className="order-3 sm:order-2 w-full sm:w-auto overflow-x-auto flex items-center gap-1.5 neu-inset p-1.5 rounded-2xl">
          <button
            type="button"
            onClick={() => setSurfaceTab('account')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-all whitespace-nowrap shrink-0 ${
              surfaceTab === 'account'
                ? 'max-btn bg-[#ECF0F7] dark:bg-[#2A303C] text-[#2446F5] dark:text-[#8FA8FF]'
                : 'text-[#475569] dark:text-[#CBD5E1] hover:text-[#1A2130] dark:hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => setSurfaceTab('habits')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-all whitespace-nowrap shrink-0 ${
              surfaceTab === 'habits'
                ? 'max-btn bg-[#0E8A5E] text-white'
                : 'text-[#475569] dark:text-[#CBD5E1] hover:text-[#1A2130] dark:hover:text-white'
            }`}
          >
            Habit Library ({HABIT_TEMPLATES.length})
          </button>
          <button
            type="button"
            onClick={() => setSurfaceTab('goals')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-all whitespace-nowrap shrink-0 ${
              surfaceTab === 'goals'
                ? 'max-btn bg-[#7C2AE8] text-white'
                : 'text-[#475569] dark:text-[#CBD5E1] hover:text-[#1A2130] dark:hover:text-white'
            }`}
          >
            Goal Library ({GOAL_TEMPLATES.length})
          </button>
        </nav>

        <div className="order-2 sm:order-3 flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={toggleGateTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="min-h-[36px] min-w-[36px] rounded-2xl max-btn bg-[#ECF0F7] dark:bg-[#232832] text-[#475569] dark:text-[#CBD5E1] hover:text-[#1A2130] dark:hover:text-white flex items-center justify-center shrink-0"
          >
            {isDark ? <Sun className="w-4 h-4 text-[#FBBF24]" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={busy}
            className="px-4 py-2 text-xs font-bold text-white bg-[#2446F5] hover:bg-[#1B36C7] rounded-2xl max-btn whitespace-nowrap shrink-0"
          >
            Continue with Google
          </button>
        </div>
      </header>

      {surfaceTab === 'account' && (
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-6">
            <SoftGeometricShowcase />

            <div className="space-y-3">
              <p className="text-xs font-bold text-[#2446F5] dark:text-[#8FA8FF]">
                Single-Owner Personal Operating System
              </p>
              <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-[#1A2130] dark:text-[#EEF2F7] text-balance leading-[1.08]">
                One tactile workspace for habits, goals, tasks, focus, writing, and finances.
              </h1>
              <p className="text-base text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
                Every personal record is synced across devices in Cloud Firestore and strictly scoped to your verified owner account.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              {KPI_TILES.map((tile) => (
                <div key={tile.value} className={`${tile.wash} max-card rounded-2xl p-4`}>
                  <p className={`text-2xl font-display font-extrabold tabular-nums ${tile.accent}`}>
                    {tile.value}
                  </p>
                  <p className="text-xs font-medium text-[#334155] dark:text-[#CBD5E1] mt-1 leading-snug">
                    {tile.label}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="max-w-md mx-auto max-card rounded-3xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#CBD5E1]/40 dark:border-white/10 flex items-center justify-between">
                <span className="font-display font-bold text-sm text-[#1A2130] dark:text-white">Owner Access Portal</span>
                <span className="text-xs font-mono font-semibold text-[#2446F5] dark:text-[#8FA8FF]">Firestore Sync</span>
              </div>

              <div className="p-6 sm:p-8">
                <div className="flex items-center gap-1 neu-inset p-1.5 rounded-2xl mb-6">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('signin');
                      setError(null);
                      setInfo(null);
                    }}
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-xl transition-all ${
                      authTab === 'signin'
                        ? 'max-btn bg-[#2446F5] text-white'
                        : 'text-[#475569] dark:text-[#CBD5E1]'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('signup');
                      setError(null);
                      setInfo(null);
                    }}
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-xl transition-all ${
                      authTab === 'signup'
                        ? 'max-btn bg-[#2446F5] text-white'
                        : 'text-[#475569] dark:text-[#CBD5E1]'
                    }`}
                  >
                    Create Account
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('reset');
                      setError(null);
                      setInfo(null);
                    }}
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-xl transition-all ${
                      authTab === 'reset'
                        ? 'max-btn bg-[#2446F5] text-white'
                        : 'text-[#475569] dark:text-[#CBD5E1]'
                    }`}
                  >
                    Reset
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={busy}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-[#1A2130] dark:text-white bg-[#ECF0F7] dark:bg-[#282E3A] rounded-2xl max-btn flex items-center justify-center gap-2"
                >
                  <ShieldCheck className="w-4 h-4 text-[#2446F5] dark:text-[#8FA8FF]" />
                  Sign in with Google
                </button>

                <div className="my-5 flex items-center gap-3">
                  <div className="h-[1px] flex-1 bg-[#CBD5E1]/60 dark:bg-white/10" />
                  <span className="text-xs font-semibold text-[#64748B] dark:text-[#94A3B8]">or with email</span>
                  <div className="h-[1px] flex-1 bg-[#CBD5E1]/60 dark:bg-white/10" />
                </div>

                <form onSubmit={handleEmailSubmit} className="space-y-4">
                  {authTab === 'signup' && (
                    <div>
                      <label htmlFor="auth-name" className="block text-xs font-semibold text-[#1A2130] dark:text-[#EEF2F7] mb-1">
                        Full Name
                      </label>
                      <input
                        id="auth-name"
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Your name"
                        required
                        className="w-full px-3.5 py-2.5 text-sm neu-inset rounded-2xl text-[#1A2130] dark:text-[#EEF2F7] focus:outline-none"
                      />
                    </div>
                  )}

                  <div>
                    <label htmlFor="auth-email" className="block text-xs font-semibold text-[#1A2130] dark:text-[#EEF2F7] mb-1">
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#64748B] absolute left-3.5 top-3" />
                      <input
                        id="auth-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="owner@example.com"
                        required
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm neu-inset rounded-2xl text-[#1A2130] dark:text-[#EEF2F7] focus:outline-none"
                      />
                    </div>
                  </div>

                  {authTab !== 'reset' && (
                    <div>
                      <label htmlFor="auth-password" className="block text-xs font-semibold text-[#1A2130] dark:text-[#EEF2F7] mb-1">
                        Password
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-[#64748B] absolute left-3.5 top-3" />
                        <input
                          id="auth-password"
                          type="password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Minimum 6 characters"
                          required
                          minLength={6}
                          className="w-full pl-10 pr-3.5 py-2.5 text-sm neu-inset rounded-2xl text-[#1A2130] dark:text-[#EEF2F7] focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  {error && (
                    <div role="alert" className="text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5] bg-[#F4E6E6] dark:bg-[#312326] rounded-2xl p-3">
                      {error}
                    </div>
                  )}
                  {info && (
                    <div className="text-xs font-medium text-[#0E8A5E] dark:text-[#6EE7B7] bg-[#E0F0EC] dark:bg-[#1E2E2B] rounded-2xl p-3">
                      {info}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#2446F5] hover:bg-[#1B36C7] disabled:opacity-60 rounded-2xl max-btn"
                  >
                    {busy
                      ? 'Please wait...'
                      : authTab === 'signin'
                      ? 'Sign In to LifeOS'
                      : authTab === 'signup'
                      ? 'Create Owner Account'
                      : 'Send Password Reset Link'}
                  </button>
                </form>
              </div>
            </div>
          </div>
        </main>
      )}

      {surfaceTab === 'habits' && (
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
          <div className={`${MAX_JEWEL_WASHES[2]} max-card rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#1A2130] dark:text-white flex items-center gap-2">
                <Compass className="w-6 h-6 text-[#0E8A5E] dark:text-[#34D399]" />
                Habit Discovery Library
              </h1>
              <p className="text-sm text-[#475569] dark:text-[#CBD5E1] mt-1">
                {HABIT_TEMPLATES.length} curated habit templates across {HABIT_CATEGORIES.length} categories. Sign in to customize and add to your LifeOS tracker.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row sm:flex-nowrap items-stretch sm:items-center gap-2 sm:shrink-0">
              <div className="relative">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-2.5" />
                <input
                  type="search"
                  value={habitSearch}
                  onChange={(e) => setHabitSearch(e.target.value)}
                  placeholder="Search habits..."
                  aria-label="Search habit templates"
                  className="w-full sm:w-48 pl-9 pr-3 py-2 text-sm neu-inset rounded-2xl"
                />
              </div>
              <select
                value={habitCategory}
                onChange={(e) => setHabitCategory(e.target.value)}
                aria-label="Filter habit templates by category"
                className="w-full sm:w-52 px-3 py-2 text-sm font-medium neu-inset rounded-2xl"
              >
                <option value="All">All 27 Categories</option>
                {HABIT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {previewHabits.map((h, idx) => (
              <div
                key={h.id}
                className={`${MAX_JEWEL_WASHES[idx % MAX_JEWEL_WASHES.length]} max-card max-card-interactive rounded-2xl p-5 flex flex-col justify-between gap-3`}
              >
                <div>
                  <div className="flex items-center gap-2 text-xs font-medium text-[#475569] dark:text-[#CBD5E1]">
                    <span>{h.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{h.difficulty}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{h.suggestedDuration} min</span>
                  </div>
                  <h2 className="font-display font-bold text-base text-[#1A2130] dark:text-white mt-1.5">
                    {h.name}
                  </h2>
                  <p className="text-xs text-[#475569] dark:text-[#CBD5E1] mt-1 line-clamp-2">{h.description}</p>
                </div>
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  className="w-full py-2 text-xs font-semibold text-[#1A2130] dark:text-white bg-[#ECF0F7] dark:bg-[#232832] rounded-2xl max-btn"
                >
                  Sign In to Add Habit
                </button>
              </div>
            ))}
          </div>
        </main>
      )}

      {surfaceTab === 'goals' && (
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
          <div className={`${MAX_JEWEL_WASHES[4]} max-card rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#1A2130] dark:text-white flex items-center gap-2">
                <Target className="w-6 h-6 text-[#7C2AE8] dark:text-[#C084FC]" />
                Goal Discovery Library
              </h1>
              <p className="text-sm text-[#475569] dark:text-[#CBD5E1] mt-1">
                {GOAL_TEMPLATES.length} structured goal templates across {GOAL_CATEGORIES.length} life areas. Sign in to activate with milestones and habits.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row sm:flex-nowrap items-stretch sm:items-center gap-2 sm:shrink-0">
              <div className="relative">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-2.5" />
                <input
                  type="search"
                  value={goalSearch}
                  onChange={(e) => setGoalSearch(e.target.value)}
                  placeholder="Search goals..."
                  aria-label="Search goal templates"
                  className="w-full sm:w-48 pl-9 pr-3 py-2 text-sm neu-inset rounded-2xl"
                />
              </div>
              <select
                value={goalCategory}
                onChange={(e) => setGoalCategory(e.target.value)}
                aria-label="Filter goal templates by category"
                className="w-full sm:w-52 px-3 py-2 text-sm font-medium neu-inset rounded-2xl"
              >
                <option value="All">All 14 Categories</option>
                {GOAL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {previewGoals.map((g, idx) => (
              <div
                key={g.id}
                className={`${MAX_JEWEL_WASHES[idx % MAX_JEWEL_WASHES.length]} max-card max-card-interactive rounded-2xl p-5 flex flex-col justify-between gap-3`}
              >
                <div>
                  <div className="flex items-center gap-2 text-xs font-medium text-[#475569] dark:text-[#CBD5E1]">
                    <span>{g.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{g.duration}</span>
                    <span aria-hidden="true">·</span>
                    <span>{g.difficulty}</span>
                  </div>
                  <h2 className="font-display font-bold text-base text-[#1A2130] dark:text-white mt-1.5">
                    {g.title}
                  </h2>
                  <p className="text-xs text-[#475569] dark:text-[#CBD5E1] mt-1 line-clamp-2">{g.description}</p>
                </div>
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  className="w-full py-2 text-xs font-semibold text-[#1A2130] dark:text-white bg-[#ECF0F7] dark:bg-[#232832] rounded-2xl max-btn"
                >
                  Sign In to Activate Goal
                </button>
              </div>
            ))}
          </div>
        </main>
      )}
    </div>
  );
}
