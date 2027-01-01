import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardHeader, Icon, PageHeader, Ruled, WORD_LINK } from '../../components/ui';
import { useOfficers, useOutlook, usePeople, useProperties, useSettings } from '../../lib/hooks';
import { openCard } from '../../lib/collapse';
import { lhaVerified } from '../../lib/lha';
import { missingBusiness } from '../../lib/business';
import { pushState } from '../../lib/push';
import { gettingStarted, WHATS_NEW } from '../../lib/guide';
import { useAccess } from '../auth/session';
import { fullDate } from '../../lib/format';
import { sawNews, seenNews } from './news';

// put away on this device
const GUIDE_KEY = 'keel.guide.hidden';

/** Show the Getting started list again (from the account menu), opened. */
export function showGettingStarted() { try { localStorage.removeItem(GUIDE_KEY); } catch { /* fine */ } openCard('home.v2.gettingstarted'); }


// ── Getting started (Home) ─────────────────────────────────────────

/** The setting-up steps, ticking themselves off from what Keel holds. Goes once all are done, or when put away. */
export function GettingStarted() {
  const people = usePeople();
  const { door } = useAccess();
  const { settings } = useSettings();
  const { data: properties = [], isLoading } = useProperties();
  const { officers } = useOfficers();
  const { configured, account } = useOutlook();
  const [pushOn, setPushOn] = useState(false);
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(GUIDE_KEY) === '1'; } catch { return false; } });
  useEffect(() => { pushState().then((s) => setPushOn(s.kind === 'on'), () => {}); }, []);
  if (hidden || isLoading) return null;
  const steps = gettingStarted({
    myName: people.myName, lhaFromGovUk: lhaVerified(), businessMissing: missingBusiness(settings.business).length, properties: properties.length,
    officers: officers.length, outlookSetUp: configured, outlookConnected: !!account, pushOn, people: people.members.length,
    signInCode: door ? door.has_code : null,
  });
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  const next = steps.find((s) => !s.done);
  return (
    <Card fold="home.v2.gettingstarted" startsFolded>
      <CardHeader title="Getting started" sub={`${done} of ${steps.length} done`} badge={{ count: steps.length - done, what: 'steps to do' }}>
        <button type="button" onClick={() => { try { localStorage.setItem(GUIDE_KEY, '1'); } catch { /* fine */ } setHidden(true); }}
          className={WORD_LINK}>Put this away</button>
      </CardHeader>
      <div className="flex flex-col gap-3 pb-5">
        <div className="h-2 overflow-hidden rounded bg-[var(--track)]" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done} aria-label="Steps done">
          <div className="h-full rounded bg-[var(--chart)] transition-[width] duration-700 ease-[var(--ease-out)]" style={{ width: `${(done / steps.length) * 100}%` }} />
        </div>
        <ul className="m-0 grid list-none gap-1 p-0 sm:grid-cols-2">
          {steps.map((s) => {
            const isNext = s === next;
            const notMine = s.owner && !people.canEditTeam && !s.done;
            return (
              <li key={s.id}>
                <Link to={s.href} className={`flex items-start gap-3 py-2.5 hover:bg-[var(--soft)]`}>
                  <span className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded border-2 ${s.done ? 'border-[var(--good)] bg-[var(--good)] text-[var(--page)]' : isNext ? 'border-[var(--action)] text-transparent' : 'border-[var(--edge)] text-transparent'}`}>
                    <Icon name="check" size={13} strokeWidth={3} />
                  </span>
                  <span className="min-w-0">
                    <span className={`block text-[15px] font-semibold ${s.done ? 'text-[var(--quiet)] line-through decoration-[var(--edge)]' : 'text-[var(--text)]'}`}>{s.title}</span>
                    {!s.done && <span className="block text-[14px] leading-snug text-[var(--quiet)]">{notMine ? `${people.ownerName ?? 'The owner'} does this, in Team settings. ` : ''}{s.why}</span>}
                  </span>
                  {isNext && <Icon name="arrowRight" size={15} className="ml-auto mt-1 text-[var(--action)]" />}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </Card>
  );
}

// ── What's new ─────────────────────────────────────────────────────

/** On Home while there is something new this person has not seen: the newest few, and Got it. */
export function WhatsNewCard() {
  const [seen, setSeen] = useState(seenNews);
  const unseen = WHATS_NEW.filter((n) => !seen.has(n.id));
  if (!unseen.length) return null;
  const gotIt = () => setSeen(sawNews());
  return (
    <Card fold="home.v2.whatsnew" startsFolded>
      <CardHeader title="What's new in Keel"
        badge={{ count: unseen.length, what: unseen.length === 1 ? 'new change' : 'new changes' }}>
        <Link to="/whats-new" className={WORD_LINK}>See them all</Link>
        <button type="button" onClick={gotIt} className={WORD_LINK}>Got it</button>
      </CardHeader>
      <ul className="keel-stagger m-0 grid list-none gap-6 pb-5 pl-0 sm:grid-cols-3">
        {unseen.slice(0, 3).map((n) => (
          <li key={n.id} className="flex flex-col gap-1">
            <span className="text-[15px] font-semibold text-[var(--text)]">{n.title}</span>
            <span className="text-[14px] leading-snug text-[var(--quiet)]">{n.body}</span>
            {n.href && <Link to={n.href} className={`mt-auto ${WORD_LINK}`}>Show me<Icon name="arrowRight" size={16} /></Link>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Everything new, newest first (under More). Opening it counts as seen. */
export function WhatsNewPage() {
  useEffect(() => { sawNews(); }, []);
  const days = [...new Set(WHATS_NEW.map((n) => n.date))];
  return (
    <div className="keel-wide keel-narrow flex flex-col gap-8">
      <PageHeader title="What's new" sub="Changes to Keel, newest first" />
      {days.map((d) => (
        <Ruled key={d} title={fullDate(d)} list={false}>
          <ul className="m-0 flex list-none flex-col p-0">
            {WHATS_NEW.filter((n) => n.date === d).map((n) => (
              <li key={n.id} className="flex max-w-[72ch] flex-col gap-1 border-b border-[var(--line)] py-4 last:border-b-0">
                <span className="text-[17px] font-semibold text-[var(--text)]">{n.title}</span>
                <span className="text-[15px] text-[var(--text)]">{n.body}</span>
                {(n.where || n.href) && (
                  <span className="flex flex-wrap items-center gap-x-4 text-[14px]">
                    {n.where && <span className="text-[var(--quiet)]">Where: {n.where}</span>}
                    {n.href && <Link to={n.href} className={WORD_LINK}>Show me<Icon name="arrowRight" size={16} /></Link>}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Ruled>
      ))}
    </div>
  );
}
