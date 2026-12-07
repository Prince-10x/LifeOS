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
import { Compass, Lock, Mail, Search, ShieldCheck, Target } from 'lucide-react';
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
    wash: 'bg-[#EEF2FF] dark:bg-[#1A2038]',
    accent: 'text-[#2446F5] dark:text-[#7A96FF]',
  },
  {
    value: `${GOAL_TEMPLATES.length}`,
    label: 'Structured goal blueprints across 14 domains',
    wash: 'bg-[#FFF4D6] dark:bg-[#272011]',
    accent: 'text-[#B45309] dark:text-[#FBBF24]',
  },
  {
    value: `${ALL_MODULES.length}`,
    label: 'Integrated workspace, database, knowledge, AI & finance modules',
    wash: 'bg-[#E7F8F0] dark:bg-[#12261D]',
    accent: 'text-[#0E8A5E] dark:text-[#34D399]',
  },
  {
    value: 'INR ₹',
    label: 'Private budget alerts & monthly expense analytics',
    wash: 'bg-[#FFEBE5] dark:bg-[#2B1713]',
    accent: 'text-[#D93818] dark:text-[#FB7185]',
  },
];

function BauhausMark({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <rect x="2" y="2" width="32" height="32" rx="6" fill="#F4A900" stroke="#181615" strokeWidth="2.5" />
      <circle cx="14" cy="14" r="6" fill="#EA4C2B" stroke="#181615" strokeWidth="2" />
      <path d="M18 32V18H32" fill="#2446F5" stroke="#181615" strokeWidth="2" />
      <rect x="21" y="7" width="7" height="7" fill="#0E8A5E" stroke="#181615" strokeWidth="2" />
    </svg>
  );
}

function MaximalistGeometricFrieze() {
  return (
    <div
      className="w-full overflow-hidden rounded-xl max-card bg-[#FFFDF8] dark:bg-[#1C1917] p-2"
      aria-hidden="true"
    >
      <svg viewBox="0 0 560 92" className="w-full h-16 sm:h-20 block" fill="none">
        {/* Panel 1: Cobalt Arch */}
        <rect x="2" y="2" width="132" height="88" rx="8" fill="#EEF2FF" stroke="#181615" strokeWidth="2.5" />
        <path d="M22 90C22 50 114 50 114 90" fill="#2446F5" stroke="#181615" strokeWidth="2.5" />
        <circle cx="68" cy="30" r="14" fill="#F4A900" stroke="#181615" strokeWidth="2.5" />

        {/* Panel 2: Coral Sunburst */}
        <rect x="143" y="2" width="132" height="88" rx="8" fill="#FFEBE5" stroke="#181615" strokeWidth="2.5" />
        <circle cx="209" cy="46" r="28" fill="#EA4C2B" stroke="#181615" strokeWidth="2.5" />
        <circle cx="209" cy="46" r="11" fill="#FFFDF8" stroke="#181615" strokeWidth="2.5" />

        {/* Panel 3: Emerald Steps */}
        <rect x="284" y="2" width="132" height="88" rx="8" fill="#E7F8F0" stroke="#181615" strokeWidth="2.5" />
        <rect x="304" y="58" width="28" height="32" fill="#0E8A5E" stroke="#181615" strokeWidth="2.5" />
        <rect x="332" y="38" width="28" height="52" fill="#2446F5" stroke="#181615" strokeWidth="2.5" />
        <rect x="360" y="18" width="28" height="72" fill="#F4A900" stroke="#181615" strokeWidth="2.5" />

        {/* Panel 4: Plum Diamond */}
        <rect x="425" y="2" width="133" height="88" rx="8" fill="#F3EBFF" stroke="#181615" strokeWidth="2.5" />
        <polygon points="491,14 525,46 491,78 457,46" fill="#7C2AE8" stroke="#181615" strokeWidth="2.5" />
        <circle cx="491" cy="46" r="9" fill="#FFF4D6" stroke="#181615" strokeWidth="2.5" />
      </svg>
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
        <div className="max-w-md w-full bg-[#FFFDF8] dark:bg-[#1C1917] max-card rounded-2xl overflow-hidden">
          <div className="bg-[#F4A900] text-[#181615] px-6 py-4 border-b-2 border-[#181615] flex items-center gap-2.5">
            <BauhausMark className="w-6 h-6" />
            <span className="font-display font-extrabold text-lg">LifeOS</span>
          </div>
          <div className="p-6 sm:p-8">
            <h1 className="font-display text-2xl font-bold text-[#181615] dark:text-[#F7F2E8]">
              Verify your email address
            </h1>
            <p className="mt-2 text-sm text-[#4B4640] dark:text-[#C8C0B4]">
              Security rules require verified ownership before syncing personal data for{' '}
              <span className="font-semibold text-[#181615] dark:text-white">{user.email}</span>.
            </p>
            {info && (
              <p className="mt-3 text-sm text-[#0E8A5E] bg-[#E7F8F0] p-3 rounded-lg border-2 border-[#181615]">
                {info}
              </p>
            )}
            {error && (
              <p className="mt-3 text-sm text-[#D93818] bg-[#FFEBE5] p-3 rounded-lg border-2 border-[#181615]">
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
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#2446F5] rounded-xl max-btn"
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
                className="w-full py-2.5 px-4 text-sm font-semibold text-[#181615] dark:text-[#F7F2E8] bg-[#FFF4D6] dark:bg-[#272011] rounded-xl max-btn"
              >
                Resend Verification Email
              </button>
              <button
                type="button"
                onClick={() => signOut(auth)}
                className="w-full py-2 px-4 text-xs font-semibold text-[#4B4640] dark:text-[#C8C0B4] hover:underline"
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
    <div className="min-h-screen max-canvas text-[#181615] dark:text-[#F7F2E8] flex flex-col">
      <header className="bg-[#FFFDF8] dark:bg-[#191614] border-b-2 border-[#181615] dark:border-[#49423A] px-4 py-3 sm:px-8 sm:py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 shrink-0">
          <BauhausMark className="w-7 h-7" />
          <span className="font-display text-xl font-extrabold tracking-tight text-[#181615] dark:text-white whitespace-nowrap">
            LifeOS
          </span>
        </div>

        <nav className="order-3 sm:order-2 w-full sm:w-auto overflow-x-auto flex items-center gap-1.5 bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setSurfaceTab('account')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              surfaceTab === 'account'
                ? 'bg-[#F4A900] text-[#181615] border-2 border-[#181615]'
                : 'text-[#4B4640] dark:text-[#C8C0B4] hover:text-[#181615] dark:hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => setSurfaceTab('habits')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              surfaceTab === 'habits'
                ? 'bg-[#0E8A5E] text-white border-2 border-[#181615]'
                : 'text-[#4B4640] dark:text-[#C8C0B4] hover:text-[#181615] dark:hover:text-white'
            }`}
          >
            Habit Library ({HABIT_TEMPLATES.length})
          </button>
          <button
            type="button"
            onClick={() => setSurfaceTab('goals')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              surfaceTab === 'goals'
                ? 'bg-[#7C2AE8] text-white border-2 border-[#181615]'
                : 'text-[#4B4640] dark:text-[#C8C0B4] hover:text-[#181615] dark:hover:text-white'
            }`}
          >
            Goal Library ({GOAL_TEMPLATES.length})
          </button>
        </nav>

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={busy}
          className="order-2 sm:order-3 px-4 py-2 text-xs font-semibold text-white bg-[#EA4C2B] hover:bg-[#D93E1E] rounded-xl max-btn whitespace-nowrap shrink-0"
        >
          Continue with Google
        </button>
      </header>

      {surfaceTab === 'account' && (
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-6">
            <MaximalistGeometricFrieze />

            <div className="space-y-3">
              <p className="text-xs font-semibold text-[#2446F5] dark:text-[#7A96FF]">
                Single-Owner Personal Operating System
              </p>
              <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-[#181615] dark:text-[#F7F2E8] text-balance leading-[1.08]">
                One vivid command center for habits, goals, tasks, focus, learning, and finances.
              </h1>
              <p className="text-base text-[#4B4640] dark:text-[#C8C0B4] leading-relaxed">
                Every personal record is synced across devices in Cloud Firestore and strictly scoped to your verified owner account.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              {KPI_TILES.map((tile) => (
                <div key={tile.value} className={`${tile.wash} max-card rounded-xl p-4`}>
                  <p className={`text-2xl font-display font-extrabold tabular-nums ${tile.accent}`}>
                    {tile.value}
                  </p>
                  <p className="text-xs font-medium text-[#3D3934] dark:text-[#D7CFC3] mt-1 leading-snug">
                    {tile.label}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="max-w-md mx-auto bg-[#FFFDF8] dark:bg-[#1C1917] max-card rounded-2xl overflow-hidden">
              <div className="bg-[#F4A900] text-[#181615] px-6 py-3.5 border-b-2 border-[#181615] flex items-center justify-between">
                <span className="font-display font-bold text-sm">Owner Access Portal</span>
                <span className="text-xs font-mono font-semibold">Firestore Sync</span>
              </div>

              <div className="p-6 sm:p-8">
                <div className="flex items-center gap-1 bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] p-1 rounded-xl mb-6">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('signin');
                      setError(null);
                      setInfo(null);
                    }}
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                      authTab === 'signin'
                        ? 'bg-[#2446F5] text-white border border-[#181615]'
                        : 'text-[#4B4640] dark:text-[#C8C0B4]'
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
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                      authTab === 'signup'
                        ? 'bg-[#2446F5] text-white border border-[#181615]'
                        : 'text-[#4B4640] dark:text-[#C8C0B4]'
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
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                      authTab === 'reset'
                        ? 'bg-[#2446F5] text-white border border-[#181615]'
                        : 'text-[#4B4640] dark:text-[#C8C0B4]'
                    }`}
                  >
                    Reset
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={busy}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-[#181615] dark:text-white bg-[#EEF2FF] dark:bg-[#1A2038] rounded-xl max-btn flex items-center justify-center gap-2"
                >
                  <ShieldCheck className="w-4 h-4 text-[#2446F5] dark:text-[#7A96FF]" />
                  Sign in with Google
                </button>

                <div className="my-5 flex items-center gap-3">
                  <div className="h-[2px] flex-1 bg-[#181615]/15 dark:bg-[#49423A]" />
                  <span className="text-xs font-semibold text-[#5E574E] dark:text-[#A9A094]">or with email</span>
                  <div className="h-[2px] flex-1 bg-[#181615]/15 dark:bg-[#49423A]" />
                </div>

                <form onSubmit={handleEmailSubmit} className="space-y-4">
                  {authTab === 'signup' && (
                    <div>
                      <label htmlFor="auth-name" className="block text-xs font-semibold text-[#181615] dark:text-[#F7F2E8] mb-1">
                        Full Name
                      </label>
                      <input
                        id="auth-name"
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Your name"
                        required
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2446F5]"
                      />
                    </div>
                  )}

                  <div>
                    <label htmlFor="auth-email" className="block text-xs font-semibold text-[#181615] dark:text-[#F7F2E8] mb-1">
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#5E574E] absolute left-3 top-2.5" />
                      <input
                        id="auth-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="owner@example.com"
                        required
                        className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2446F5]"
                      />
                    </div>
                  </div>

                  {authTab !== 'reset' && (
                    <div>
                      <label htmlFor="auth-password" className="block text-xs font-semibold text-[#181615] dark:text-[#F7F2E8] mb-1">
                        Password
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-[#5E574E] absolute left-3 top-2.5" />
                        <input
                          id="auth-password"
                          type="password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Minimum 6 characters"
                          required
                          minLength={6}
                          className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2446F5]"
                        />
                      </div>
                    </div>
                  )}

                  {error && (
                    <div role="alert" className="text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5] bg-[#FFEBE5] dark:bg-[#2B1713] border-2 border-[#181615] rounded-xl p-3">
                      {error}
                    </div>
                  )}
                  {info && (
                    <div className="text-xs font-medium text-[#0E8A5E] dark:text-[#6EE7B7] bg-[#E7F8F0] dark:bg-[#12261D] border-2 border-[#181615] rounded-xl p-3">
                      {info}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#2446F5] hover:bg-[#1B36C7] disabled:opacity-60 rounded-xl max-btn"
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
          <div className="bg-[#E7F8F0] dark:bg-[#12261D] max-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#181615] dark:text-white flex items-center gap-2">
                <Compass className="w-6 h-6 text-[#0E8A5E] dark:text-[#34D399]" />
                Habit Discovery Library
              </h1>
              <p className="text-sm text-[#3D3934] dark:text-[#C8C0B4] mt-1">
                {HABIT_TEMPLATES.length} curated habit templates across {HABIT_CATEGORIES.length} categories. Sign in to customize and add to your LifeOS tracker.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row sm:flex-nowrap items-stretch sm:items-center gap-2 sm:shrink-0">
              <div className="relative">
                <Search className="w-4 h-4 text-[#5E574E] absolute left-3 top-2.5" />
                <input
                  type="search"
                  value={habitSearch}
                  onChange={(e) => setHabitSearch(e.target.value)}
                  placeholder="Search habits..."
                  aria-label="Search habit templates"
                  className="w-full sm:w-48 pl-9 pr-3 py-2 text-sm bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                />
              </div>
              <select
                value={habitCategory}
                onChange={(e) => setHabitCategory(e.target.value)}
                aria-label="Filter habit templates by category"
                className="w-full sm:w-52 px-3 py-2 text-sm font-medium bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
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

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {previewHabits.map((h, idx) => (
              <div
                key={h.id}
                className={`${MAX_JEWEL_WASHES[idx % MAX_JEWEL_WASHES.length]} max-card max-card-interactive rounded-xl p-4 flex flex-col justify-between gap-3`}
              >
                <div>
                  <div className="flex items-center gap-2 text-xs font-medium text-[#4B4640] dark:text-[#C8C0B4]">
                    <span>{h.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{h.difficulty}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{h.suggestedDuration} min</span>
                  </div>
                  <h2 className="font-display font-bold text-base text-[#181615] dark:text-white mt-1.5">
                    {h.name}
                  </h2>
                  <p className="text-xs text-[#3D3934] dark:text-[#D7CFC3] mt-1 line-clamp-2">{h.description}</p>
                </div>
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  className="w-full py-2 text-xs font-semibold text-[#181615] dark:text-white bg-[#FFFDF8] dark:bg-[#141210] rounded-xl max-btn"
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
          <div className="bg-[#F3EBFF] dark:bg-[#211730] max-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#181615] dark:text-white flex items-center gap-2">
                <Target className="w-6 h-6 text-[#7C2AE8] dark:text-[#C084FC]" />
                Goal Discovery Library
              </h1>
              <p className="text-sm text-[#3D3934] dark:text-[#C8C0B4] mt-1">
                {GOAL_TEMPLATES.length} structured goal templates across {GOAL_CATEGORIES.length} life areas. Sign in to activate with milestones and habits.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row sm:flex-nowrap items-stretch sm:items-center gap-2 sm:shrink-0">
              <div className="relative">
                <Search className="w-4 h-4 text-[#5E574E] absolute left-3 top-2.5" />
                <input
                  type="search"
                  value={goalSearch}
                  onChange={(e) => setGoalSearch(e.target.value)}
                  placeholder="Search goals..."
                  aria-label="Search goal templates"
                  className="w-full sm:w-48 pl-9 pr-3 py-2 text-sm bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                />
              </div>
              <select
                value={goalCategory}
                onChange={(e) => setGoalCategory(e.target.value)}
                aria-label="Filter goal templates by category"
                className="w-full sm:w-52 px-3 py-2 text-sm font-medium bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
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

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {previewGoals.map((g, idx) => (
              <div
                key={g.id}
                className={`${MAX_JEWEL_WASHES[idx % MAX_JEWEL_WASHES.length]} max-card max-card-interactive rounded-xl p-4 flex flex-col justify-between gap-3`}
              >
                <div>
                  <div className="flex items-center gap-2 text-xs font-medium text-[#4B4640] dark:text-[#C8C0B4]">
                    <span>{g.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{g.duration}</span>
                    <span aria-hidden="true">·</span>
                    <span>{g.difficulty}</span>
                  </div>
                  <h2 className="font-display font-bold text-base text-[#181615] dark:text-white mt-1.5">
                    {g.title}
                  </h2>
                  <p className="text-xs text-[#3D3934] dark:text-[#D7CFC3] mt-1 line-clamp-2">{g.description}</p>
                </div>
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  className="w-full py-2 text-xs font-semibold text-[#181615] dark:text-white bg-[#FFFDF8] dark:bg-[#141210] rounded-xl max-btn"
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
