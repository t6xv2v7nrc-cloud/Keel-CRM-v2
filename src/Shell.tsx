import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { ComponentType } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { supabase } from './lib/supabase';
import { useAuth } from './features/auth/useAuth';
import { keepSignOutHours, useAccess } from './features/auth/session';
import { LOOK_ONLY, passwordProblem } from './lib/security';
import { CountBadge, Icon, MenuButton, NewBadge, PageSkeleton } from './components/ui';
import type { IconName, MenuItem } from './components/ui';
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
import { NoticesProvider } from './features/notifications/NoticesProvider';
import { useNotices } from './features/notifications/useNotices';
import { isBadgeTab } from './lib/newBadges';
import { showGettingStarted, WhatsNewPage } from './features/guide/Guide';
import { useMoreItems } from './features/more/useMoreItems';
import { MAIN, menuFresh, menuTotal, placeAt } from './lib/places';
import { Logo } from './components/Logo';
import { MoneyInScreen } from './features/flow/MoneyInScreen';
import { Pages } from './features/flow/Pages';
import { flowFrom } from './features/flow/flowPlay';
import { setMovement } from './lib/momentNow';
import { PenRule, PenUnderline } from './components/ui/Pen';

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
const DataHealthPage = page(() => import('./features/health/DataHealthPage'), 'DataHealthPage');
const NumbersPage = page(() => import('./features/dashboard/NumbersPage'), 'NumbersPage');
const InvoicePage = page(() => import('./features/money/InvoicePage'), 'InvoicePage');
const CallsPage = page(() => import('./features/calls/CallsPage'), 'CallsPage');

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
  setMovement(settingsLoading ? null : settings.movement);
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
    if (location.pathname === '/' && !location.search && settings.startPage !== '/') navigate(settings.startPage, { replace: true });
  }, [settingsLoading, settings.startPage, location.pathname, location.search, navigate]);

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

  // drawn afresh whenever the settings or rates above are, as pages read them while they draw
  const screens = (at: ReturnType<typeof useLocation>) => (
    // a page that goes wrong says so here, and the top bar still works
    <PageError resetKey={at.pathname}>
      <Suspense fallback={<PageSkeleton />}>
        <Routes location={at}>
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
  );

  return (
    <NoticesProvider>
    <div className="keel-frame flex min-h-screen flex-col">
      {/* Below lg the pages are in the dock at the foot of the screen (Dock). The strip under an
          iPhone's clock is in index.css. */}
      <header className="keel-bar sticky top-0 z-30 print:hidden">
        <div className="bg-[var(--page)]">
        <div className="keel-bar-row flex items-center gap-x-1">
        <Link to="/" aria-label="Keel Lettings: Home" title="Home" className="flex shrink-0 items-center lg:mr-6">
          <Logo height={42} />
        </Link>
        <nav aria-label="Pages" className="hidden items-center gap-6 lg:flex xl:gap-8">
          {MAIN.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to === '/'} title={item.label} onClick={(e) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey) flowFrom(e.currentTarget, item.to); }} className={({ isActive }) => inBar(isActive)}>
              <Icon name={item.icon as IconName} size={18} />
              <span>{item.label}</span>
              <TabBadge to={item.to} label={item.label} className="keel-new-bar" />
              <BarLine />
            </NavLink>
          ))}
          <MoreInBar />
        </nav>
        <div className="-mr-1 ml-auto flex items-center">
          <button onClick={openSearch} title="Search (Ctrl K)" aria-label="Search"
            className="grid h-11 w-11 place-items-center text-[var(--text)] hover:text-[var(--action)] lg:mr-1.5 lg:flex lg:h-[38px] lg:w-auto lg:items-center lg:gap-2 lg:rounded-md lg:border lg:border-[var(--edge)] lg:px-3 lg:text-[14px]">
            <Icon name="search" size={19} />
            <span className="hidden lg:inline">Search</span>
            <span className="hidden text-[12.5px] text-[var(--quiet)] lg:inline">Ctrl K</span>
          </button>
          <Notifications />
          <ThemeToggle />
          <UserMenu email={email} name={myName} onSignOut={signOut} />
        </div>
        </div>
        <PenRule width={1.6} />
        </div>
      </header>

      {lookOnly && (
        <div role="note" className="keel-note flex items-center justify-center gap-2 border-b border-[var(--line)] px-4 py-2 text-center text-[14px] print:hidden">
          <Icon name="key" size={15} className="shrink-0" />{LOOK_ONLY}
        </div>
      )}
      {/* officers' emails come in from a connected Outlook while Keel is open */}
      <OutlookAutoSync />
      <main className="flex-1" key={ratesKey}>
        {/* each page eases in as you arrive on it, or spreads out from its tab with the flow lines */}
        <Pages screens={screens} />
      </main>

      <Dock />
      <CommandSearch />
      <RequestSheetHost />
      <ViewingChangeHost />
      <StageAskHost />
      <AskInfoHost />
      <MoneyInScreen />
    </div>
    </NoticesProvider>
  );
}

const inBar = (on: boolean) => `group relative flex h-16 items-center gap-2 text-[15px] transition-colors ${on
  ? 'is-here font-semibold text-[var(--text)]'
  : 'font-medium text-[var(--quiet)] hover:text-[var(--action)]'}`;
/** the pen line under the page you are on */
const BarLine = () => <span aria-hidden className="absolute inset-x-0 bottom-[9px] hidden group-[.is-here]:block"><PenUnderline width={2} /></span>;

/** What is new under a tab, in a red circle on it: gone once the tab is opened. */
function TabBadge({ to, label, className }: { to: string; label: string; className: string }) {
  const { fresh, pops } = useNotices();
  return isBadgeTab(to) ? <NewBadge n={fresh[to]} where={label} pop={pops[to]} className={className} /> : null;
}
/** More's one number: what is new inside while anything is, else how much is to do there (its rows say both in turn). */
function MoreBadge({ items, fresh, count = '' }: { items: MenuItem[]; fresh: string; count?: string }) {
  const { pops } = useNotices();
  const n = menuFresh(items);
  return n ? <NewBadge n={n} where="More" pop={pops['/finances']} className={fresh} /> : <CountBadge badge={menuTotal(items)} className={count} />;
}

/** More on a computer: everything that is not one of the four pages, with the total of what is waiting inside. */
function MoreInBar() {
  const items = useMoreItems();
  return (
    <MenuButton items={items} onGo={flowFrom} render={({ ref, open, toggle }) => (
      <button ref={ref} type="button" aria-haspopup="menu" aria-expanded={open} onClick={toggle} className={inBar(open || items.some((i) => i.on))}>
        <Icon name="grid" size={18} />More
        <MoreBadge items={items} fresh="keel-new-inline" />
        <Icon name="chevronDown" size={14} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
        <BarLine />
      </button>
    )} />
  );
}

const inDock = (on: boolean) => `relative flex min-h-[60px] w-full flex-col items-center justify-center gap-1.5 text-[11px] leading-none min-[360px]:text-[12px] ${on ? 'font-semibold text-[var(--text)]' : 'font-medium text-[var(--quiet)]'}`;

/** The pages on a phone: a dock by your thumb, with a pen line that glides to the page you are on. The same four
 *  pages and More as on a computer (lib/places.ts). */
function Dock() {
  const { pathname } = useLocation();
  const here = placeAt(pathname);
  const main = MAIN.findIndex((p) => p.to === here?.to);
  const at = main >= 0 ? main : here ? MAIN.length : -1;
  const across = MAIN.length + 1;
  const items = useMoreItems();
  return (
    <nav aria-label="Pages" className="keel-dock print:hidden lg:hidden">
      <div className="relative grid" style={{ gridTemplateColumns: `repeat(${across}, minmax(0, 1fr))` }}>
        <span aria-hidden className="keel-lens absolute inset-y-0 left-0" style={{ width: `${100 / across}%`, transform: `translateX(${Math.max(0, at) * 100}%)`, opacity: at < 0 ? 0 : 1 }}>
          <span className="absolute inset-x-[18%] bottom-[2px]"><PenUnderline width={2} /></span>
        </span>
        {MAIN.map((item, i) => (
          <NavLink key={item.to} to={item.to} end={item.to === '/'} onClick={(e) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey) flowFrom(e.currentTarget, item.to); }} className={inDock(i === at)}>
            <Icon name={item.icon as IconName} size={21} />
            <span>{item.label}</span>
            <TabBadge to={item.to} label={item.label} className="keel-new-dock" />
          </NavLink>
        ))}
        <MenuButton items={items} onGo={flowFrom} render={({ ref, open, toggle }) => (
          <button ref={ref} type="button" aria-haspopup="menu" aria-expanded={open} onClick={toggle} className={inDock(open || at === MAIN.length)}>
            <Icon name="grid" size={21} />
            <span>More</span>
            <MoreBadge items={items} fresh="keel-new-dock" count="absolute left-[calc(50%+14px)] top-[9px]" />
          </button>
        )} />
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
        className="group grid h-11 w-11 place-items-center"
        aria-label="Account menu"
        title={email ?? 'Account'}
      >
        <span className="grid h-[34px] w-[34px] place-items-center rounded-full border border-[var(--edge)] text-[12.5px] font-semibold leading-none text-[var(--text)] group-hover:border-[var(--action)]">{initials}</span>
      </button>
      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute right-0 top-11 z-50 w-64 overflow-hidden keel-float rounded-lg"
        >
          <div className="border-b border-[var(--line)] px-4 py-3">
            <div className="text-[13px] text-[var(--quiet)]">Signed in as</div>
            <div className="truncate text-[15px] font-medium text-[var(--text)]">{name ?? email ?? 'Unknown'}</div>
            {name && email && <div className="truncate text-[13px] text-[var(--quiet)]">{email}</div>}
          </div>

          {setting ? (
            <div className="border-b border-[var(--line)] p-3">
              <input
                type="password"
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                placeholder="New password"
                autoComplete="new-password"
                className="w-full rounded-md border border-[var(--edge)] bg-[var(--card)] px-3 py-2 text-[15px] text-[var(--text)] outline-none focus:border-[var(--action)]"
              />
              <div className="mt-2 flex justify-end gap-2">
                <button onClick={() => { setSetting(false); setMsg(''); }} className="text-[13px] text-[var(--quiet)] hover:text-[var(--text)]">Cancel</button>
                <button onClick={savePassword} className="rounded-md bg-[var(--action)] px-3 py-1 text-[13px] text-[var(--on-action)]">Save password</button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => { setSetting(true); setMsg(''); }}
              className="block w-full border-b border-[var(--line)] px-4 py-3 text-left text-[15px] text-[var(--text)] transition-colors hover:bg-[var(--soft)]"
            >
              Set / change password
            </button>
          )}

          {msg && <div className="px-4 py-2 text-[13px] text-[var(--quiet)]">{msg}</div>}

          <Link to="/settings?tab=security" onClick={() => setOpen(false)}
            className="flex w-full items-center gap-2 border-b border-[var(--line)] px-4 py-3 text-left text-[15px] text-[var(--text)] transition-colors hover:bg-[var(--soft)]">
            <Icon name="key" size={16} className="text-[var(--quiet)]" />Security and sign-in code
          </Link>
          <Link to="/settings" onClick={() => setOpen(false)}
            className="block w-full border-b border-[var(--line)] px-4 py-3 text-left text-[15px] text-[var(--text)] transition-colors hover:bg-[var(--soft)]">
            My settings
          </Link>
          <Link to="/?more=1" onClick={() => { showGettingStarted(); setOpen(false); }}
            className="flex w-full items-center gap-2 border-b border-[var(--line)] px-4 py-3 text-left text-[15px] text-[var(--text)] transition-colors hover:bg-[var(--soft)]">
            <Icon name="flag" size={16} className="text-[var(--quiet)]" />Getting started list
          </Link>

          <button
            onClick={onSignOut}
            className="block w-full px-4 py-3 text-left text-[15px] text-[var(--danger)] transition-colors hover:bg-[var(--soft)]"
          >
            Log out
          </button>
        </div>
      )}
    </div>
  );
}
