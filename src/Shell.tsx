import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { ComponentType } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { supabase } from './lib/supabase';
import { useAuth } from './features/auth/useAuth';
import { keepSignOutHours, useAccess } from './features/auth/session';
import { LOOK_ONLY, passwordProblem } from './lib/security';
import { Icon, PageSkeleton } from './components/ui';
import type { IconName } from './components/ui';
import { CommandSearch, openSearch } from './features/search/CommandSearch';
import { RequestSheetHost } from './features/requests/RequestSheet';
import { AskInfoHost } from './features/applicants/AskInfo';
import { StageAskHost } from './features/applicants/StageAsk';
import { ViewingChangeHost } from './features/progress/ViewingChange';
import { useCouncilSchemes, useEnsureProfile, useLhaDatabase, usePeople, useSettings } from './lib/hooks';
import { setIncentiveCouncils } from './lib/tiering';
import { canonicalBorough } from './lib/london';
import { setActiveSettings } from './lib/settings';
import { setLhaFromDatabase, setPostcodeBrma } from './lib/lha';
import { ThemeToggle } from './components/ThemeToggle';
import { PageError } from './components/PageError';
import { OutlookAutoSync } from './features/outlook/Outlook';
import { Notifications } from './features/notifications/Notifications';
import { showGettingStarted, WhatsNewPage } from './features/guide/Guide';
import logoWhite from './assets/brand/keel-lettings-white.webp';

// Each page is its own piece of code: the one asked for comes first, the rest while nobody is waiting
const pages: Array<() => Promise<unknown>> = [];
function page<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  pages.push(load);
  return lazy(async () => ({ default: (await load())[name] }));
}
const DashboardPage = page(() => import('./features/dashboard/DashboardPage'), 'DashboardPage');
const PipelinePage = page(() => import('./features/pipeline/PipelinePage'), 'PipelinePage');
const ApplicantPage = page(() => import('./features/applicants/ApplicantPage'), 'ApplicantPage');
const PropertiesPage = page(() => import('./features/properties/PropertiesPage'), 'PropertiesPage');
const BinPage = page(() => import('./features/bin/BinPage'), 'BinPage');
const MoneyPage = page(() => import('./features/money/MoneyPage'), 'MoneyPage');
const CouncilsPage = page(() => import('./features/councils/CouncilsPage'), 'CouncilsPage');
const SettingsPage = page(() => import('./features/settings/SettingsPage'), 'SettingsPage');
const DataHealthPage = page(() => import('./features/dashboard/DataHealthPage'), 'DataHealthPage');
const NumbersPage = page(() => import('./features/dashboard/NumbersPage'), 'NumbersPage');
const InvoicePage = page(() => import('./features/money/InvoicePage'), 'InvoicePage');
const CallsPage = page(() => import('./features/calls/CallsPage'), 'CallsPage');

const NAV: Array<{ to: string; label: string; icon: IconName }> = [
  { to: '/', label: 'Home', icon: 'home' },
  { to: '/bin', label: 'Bin', icon: 'inbox' },
  { to: '/pipeline', label: 'Pipeline', icon: 'list' },
  { to: '/properties', label: 'Properties', icon: 'building' },
  { to: '/finances', label: 'Finances', icon: 'pound' },
  { to: '/councils', label: 'Councils', icon: 'users' },
];

/** The Mailer is part of Councils: old links and bookmarks land on the same tab there, else on the Mailer itself. */
function MailerLands() {
  const { search } = useLocation();
  return <Navigate to={`/councils${new URLSearchParams(search).get('tab') ? search : '?tab=mailer'}`} replace />;
}

export default function Shell() {
  const navigate = useNavigate();
  const { email, signOut } = useAuth();

  // Team rules plus this person's own settings, before any page works them out
  const { settings, isLoading: settingsLoading } = useSettings();
  setActiveSettings(settings);
  // LHA rates loaded from gov.uk (0018) and postcode corrections, in place of the built-in ones once read
  const lha = useLhaDatabase();
  setLhaFromDatabase(lha.table);
  setPostcodeBrma(lha.postcodes);
  // councils whose scheme pays an incentive, for the tier condition of that name (refinement item 4)
  const { schemes } = useCouncilSchemes();
  setIncentiveCouncils(schemes.filter((x) => (x.max_incentive ?? 0) > 0).map((x) => canonicalBorough(x.council)).filter((x): x is string => !!x));
  // pages work LHA out as they draw, so they start afresh when a different set of rates comes in
  const ratesKey = lha.table ? `${lha.table.source?.effectiveFrom}:${Object.keys(lha.table.rates).length}` : 'fallback';
  useEnsureProfile();
  useEffect(() => { if (!settingsLoading) keepSignOutHours(settings.security.signOutHours); }, [settingsLoading, settings.security.signOutHours]);
  // the other pages, one after another, once this one is up
  useEffect(() => {
    let stop = false;
    const t = setTimeout(async () => { for (const load of pages) { if (stop) return; await load().catch(() => { /* fetched when it is opened */ }); } }, 2500);
    return () => { stop = true; clearTimeout(t); };
  }, []);
  const { lookOnly } = useAccess();
  const { myName } = usePeople();

  // Open on the person's chosen start page, once, when they arrive at Home
  const location = useLocation();
  const started = useRef(false);
  useEffect(() => {
    if (started.current || settingsLoading) return;
    started.current = true;
    if (location.pathname === '/' && settings.startPage !== '/') navigate(settings.startPage, { replace: true });
  }, [settingsLoading, settings.startPage, location.pathname, navigate]);

  // Keyboard shortcut: V jumps to the Bin ready to paste (ignored while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable;
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === 'v') navigate('/bin');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);

  return (
    <div className="keel-frame flex min-h-screen flex-col">
      {/* Below lg the pages are in the dock at the foot of the screen (Dock). The bar's top padding (below the clock) and
          its glass on a computer are in index.css. */}
      <header className="keel-bar sticky top-0 z-30 flex flex-wrap print:hidden items-center gap-x-1 gap-y-1 px-4 pb-1.5 lg:pb-2">
        {/* Clickable home / brand: the Keel Lettings logo, in white for the navy bar */}
        <Link to="/" aria-label="Keel Lettings: Home" title="Home" className="flex shrink-0 items-center rounded-md p-1 transition-opacity hover:opacity-90 min-[360px]:mr-2">
          <img src={logoWhite} alt="Keel Lettings" width={64} height={36} className="block h-9 w-auto lg:h-10" />
        </Link>
        <nav aria-label="Pages" className="hidden items-center gap-0.5 lg:flex">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              title={item.label}
              className={({ isActive }) =>
                `flex items-center gap-2 rounded-md px-2.5 py-2 text-[15px] transition-colors ${
                  isActive
                    ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent-ink)] shadow-[inset_0_-2px_0_var(--gold)]'
                    : 'text-[var(--ink-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]'
                }`
              }
            >
              <Icon name={item.icon} size={18} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1 min-[360px]:gap-2">
          <button onClick={openSearch} title="Search (Ctrl K)"
            className="flex h-9 items-center gap-2 rounded-md border border-[var(--line)] bg-[var(--surface-2)] px-2.5 text-[13px] text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)]">
            <Icon name="search" size={16} />
            <span className="hidden lg:inline">Search</span>
            <kbd className="hidden rounded border border-[var(--line)] px-1 font-mono text-[11px] lg:inline">Ctrl K</kbd>
          </button>
          <Notifications />
          <NavLink to="/settings" title="Settings" aria-label="Settings"
            className={({ isActive }) => `grid h-9 w-9 place-items-center rounded-md border transition-colors ${
              isActive ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]' : 'border-[var(--line)] text-[var(--ink-muted)] hover:text-[var(--ink)]'}`}>
            <Icon name="sliders" size={17} />
          </NavLink>
          <ThemeToggle />
          <UserMenu email={email} name={myName} onSignOut={signOut} />
        </div>
      </header>

      {lookOnly && (
        <div role="note" className="flex items-center justify-center gap-2 px-4 py-2 text-center text-[14px] print:hidden" style={{ background: 'var(--note-bg)', color: 'var(--note-fg)' }}>
          <Icon name="key" size={15} className="shrink-0" />{LOOK_ONLY}
        </div>
      )}
      {/* officers' emails come in from a connected Outlook while Keel is open */}
      <OutlookAutoSync />
      <main className="flex-1" key={ratesKey}>
        {/* each page eases in as you arrive on it */}
        <div key={location.pathname} className="keel-page">
        {/* a page that goes wrong says so here, and the top bar still works */}
        <PageError resetKey={location.pathname}>
        <Suspense fallback={<PageSkeleton />}>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/bin" element={<BinPage />} />
          <Route path="/pipeline" element={<PipelinePage />} />
          <Route path="/applicants/:id" element={<ApplicantPage />} />
          <Route path="/properties" element={<PropertiesPage />} />
          {/* Out of the top bar on request; still reachable from a client's Next step card and bookmarks */}
          <Route path="/calls" element={<CallsPage />} />
          <Route path="/finances" element={<MoneyPage />} />
          <Route path="/councils" element={<CouncilsPage />} />
          <Route path="/mailer" element={<MailerLands />} />
          <Route path="/numbers" element={<NumbersPage />} />
          <Route path="/data-health" element={<DataHealthPage />} />
          <Route path="/whats-new" element={<WhatsNewPage />} />
          <Route path="/finances/invoice/:id" element={<InvoicePage />} />
          {/* The page's earlier addresses; old links and bookmarks still land */}
          <Route path="/receivables" element={<Navigate to="/finances" replace />} />
          <Route path="/money" element={<Navigate to="/finances" replace />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
        </Suspense>
        </PageError>
        </div>
      </main>

      <Dock />
      <CommandSearch />
      <RequestSheetHost />
      <ViewingChangeHost />
      <StageAskHost />
      <AskInfoHost />
    </div>
  );
}

/** The pages on a phone: a navy glass dock by your thumb, with a lens that glides to the page you are on. */
function Dock() {
  const { pathname } = useLocation();
  // a client's own page belongs to the Pipeline
  const at = NAV.findIndex((n) => (n.to === '/' ? pathname === '/' : pathname.startsWith(n.to) || (n.to === '/pipeline' && pathname.startsWith('/applicants'))));
  return (
    <nav aria-label="Pages" className="keel-dock print:hidden lg:hidden">
      <div className="relative grid" style={{ gridTemplateColumns: `repeat(${NAV.length}, minmax(0, 1fr))` }}>
        <span aria-hidden className="keel-lens absolute inset-y-0 left-0" style={{ width: `${100 / NAV.length}%`, transform: `translateX(${Math.max(0, at) * 100}%)`, opacity: at < 0 ? 0 : 1 }} />
        {NAV.map((item, i) => (
          <NavLink key={item.to} to={item.to} end={item.to === '/'}
            className={`relative flex min-h-[50px] flex-col items-center justify-center gap-1 rounded-[19px] text-[9px] leading-none min-[360px]:text-[10.5px] ${i === at ? 'font-semibold text-white' : 'font-medium text-[#DCE6F4]'}`}>
            <span className={i === at ? 'text-[var(--gold)]' : ''}><Icon name={item.icon} size={20} /></span>
            <span>{item.label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

function UserMenu({ email, name, onSignOut }: { email: string | null; name: string | null; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const [setting, setSetting] = useState(false);
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState('');
  const initials = name ? name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() : email ? email.slice(0, 2).toUpperCase() : '··';

  useEffect(() => {
    if (!open) return;
    const close = () => { setOpen(false); setSetting(false); setMsg(''); };
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [open]);

  const savePassword = async () => {
    const wrong = passwordProblem(pw);
    if (wrong) { setMsg(wrong); return; }
    const { error } = await supabase.auth.updateUser({ password: pw });
    setMsg(error ? error.message : 'Password set. You can use it to sign in.');
    if (!error) { setPw(''); setSetting(false); }
  };

  return (
    <div className="relative">
      <button
        onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}
        className="grid h-9 w-9 place-items-center rounded-full bg-[var(--accent)] text-[13px] font-semibold text-[var(--on-accent)]"
        aria-label="Account menu"
        title={email ?? 'Account'}
      >
        {initials}
      </button>
      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="keel-panel absolute right-0 top-11 z-50 w-64 overflow-hidden keel-glass rounded-lg"
        >
          <div className="border-b border-[var(--line)] px-4 py-3">
            <div className="text-[13px] text-[var(--ink-muted)]">Signed in as</div>
            <div className="truncate text-[15px] font-medium text-[var(--ink)]">{name ?? email ?? 'Unknown'}</div>
            {name && email && <div className="truncate text-[13px] text-[var(--ink-muted)]">{email}</div>}
          </div>

          {setting ? (
            <div className="border-b border-[var(--line)] p-3">
              <input
                type="password"
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                placeholder="New password"
                autoComplete="new-password"
                className="w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-3 py-2 text-[15px] text-[var(--ink)] outline-none focus:border-[var(--hull)]"
              />
              <div className="mt-2 flex justify-end gap-2">
                <button onClick={() => { setSetting(false); setMsg(''); }} className="text-[13px] text-[var(--ink-muted)] hover:text-[var(--ink)]">Cancel</button>
                <button onClick={savePassword} className="rounded-md bg-[var(--accent)] px-3 py-1 text-[13px] text-[var(--on-accent)]">Save password</button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => { setSetting(true); setMsg(''); }}
              className="block w-full border-b border-[var(--line)] px-4 py-3 text-left text-[15px] text-[var(--ink)] transition-colors hover:bg-[var(--paper)]"
            >
              Set / change password
            </button>
          )}

          {msg && <div className="px-4 py-2 text-[13px] text-[var(--ink-muted)]">{msg}</div>}

          <Link to="/settings?tab=security" onClick={() => setOpen(false)}
            className="flex w-full items-center gap-2 border-b border-[var(--line)] px-4 py-3 text-left text-[15px] text-[var(--ink)] transition-colors hover:bg-[var(--paper)]">
            <Icon name="key" size={16} className="text-[var(--accent)]" />Security and sign-in code
          </Link>
          <Link to="/settings" onClick={() => setOpen(false)}
            className="block w-full border-b border-[var(--line)] px-4 py-3 text-left text-[15px] text-[var(--ink)] transition-colors hover:bg-[var(--paper)]">
            My settings
          </Link>
          <Link to="/data-health" onClick={() => setOpen(false)}
            className="flex w-full items-center gap-2 border-b border-[var(--line)] px-4 py-3 text-left text-[15px] text-[var(--ink)] transition-colors hover:bg-[var(--paper)]">
            <Icon name="check" size={16} className="text-[var(--accent)]" />Data health
          </Link>
          <Link to="/whats-new" onClick={() => setOpen(false)}
            className="flex w-full items-center gap-2 border-b border-[var(--line)] px-4 py-3 text-left text-[15px] text-[var(--ink)] transition-colors hover:bg-[var(--paper)]">
            <Icon name="gift" size={16} className="text-[var(--accent)]" />What's new
          </Link>
          <Link to="/" onClick={() => { showGettingStarted(); setOpen(false); }}
            className="flex w-full items-center gap-2 border-b border-[var(--line)] px-4 py-3 text-left text-[15px] text-[var(--ink)] transition-colors hover:bg-[var(--paper)]">
            <Icon name="flag" size={16} className="text-[var(--accent)]" />Getting started list
          </Link>

          <button
            onClick={onSignOut}
            className="block w-full px-4 py-3 text-left text-[15px] text-[var(--danger)] transition-colors hover:bg-[var(--paper)]"
          >
            Log out
          </button>
        </div>
      )}
    </div>
  );
}
