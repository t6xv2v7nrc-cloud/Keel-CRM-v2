// The questions that decide which homes someone gets, as taps: on a Bin card before they are saved, and beside their
// homes for whatever is still missing. Which ones apply, and which are answered, is src/lib/binProcess.ts.

import { useState } from 'react';
import type { ReactNode } from 'react';
import { Icon } from '../../components/ui';
import { questionsOf } from '../../lib/binProcess';
import type { QuestionKey } from '../../lib/binProcess';
import { rateOf } from '../../lib/clientProfile';
import { clientNeeds } from '../../lib/propertyMatch';
import { todayIso } from '../../lib/calls';
import type { Applicant } from '../../lib/types';

/** The answers these questions give: the same names on a Bin card and on a client. */
export type Answers = Partial<Pick<Applicant, 'postcode_area' | 'household_type' | 'adults' | 'children' | 'bedrooms_needed' | 'age_band' | 'date_of_birth'
  | 'on_uc' | 'pip' | 'lcwra' | 'work_status' | 'benefit_cap'>>;

const YES_NO: Array<[boolean, string]> = [[true, 'Yes'], [false, 'No']];
const HOUSEHOLDS: Array<[string, string]> = [['single', 'Single'], ['couple', 'Couple'], ['family', 'Family'], ['other', 'Other adults']];
const WORK: Array<[string, string]> = [['not_working', 'Not working'], ['part_time', 'Part time'], ['full_time', 'Full time']];
const BEDS: Array<[number, string]> = [[0, 'Studio'], [1, '1 bed'], [2, '2 bed'], [3, '3 bed'], [4, '4 bed']];
const CAP: Array<[NonNullable<Applicant['benefit_cap']>, string]> = [['capped', 'Capped'], ['not_capped', 'Not capped']];
const words = <T,>(list: Array<[T, string]>, v: T) => (list.find(([k]) => k === v)?.[1] ?? '').toLowerCase();

/** A row of taps: one picked, tap it again to clear it. `read` is what Keel read from their words, until someone picks. */
export function Taps<T extends string | number | boolean>({ label, options, value, read, onPick, busy }: {
  label: string; options: Array<[T, string]>; value: T | null | undefined; read?: T | null; onPick: (v: T | null) => void; busy?: boolean;
}) {
  return (
    <span role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      {options.map(([k, text]) => {
        const on = value === k, maybe = value == null && read === k;
        return (
          <button key={String(k)} type="button" aria-pressed={on || maybe} disabled={busy} onClick={() => onPick(on ? null : k)}
            className={`inline-flex min-h-[40px] items-center gap-1 rounded border px-3.5 text-[14px] font-medium disabled:opacity-60 ${on
              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]'
              : maybe ? 'border-dashed border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
              : 'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]'}`}>
            {text}
          </button>
        );
      })}
      {value == null && read != null && <span className="text-[12px] text-[var(--ink-muted)]">from their words</span>}
    </span>
  );
}

/** A small number: saved as it is typed on a Bin card, when you leave it on a client. */
function Count({ label, value, live, onSave }: { label: string; value: number | null | undefined; live: boolean; onSave: (n: number | null) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const save = (v: string) => onSave(v.trim() === '' ? null : Math.max(0, Math.min(12, Math.round(Number(v)) || 0)));
  return (
    <label className="inline-flex items-center gap-2 text-[14px] text-[var(--ink-muted)]">
      {label}
      <input inputMode="numeric" value={typed ?? (value != null ? String(value) : '')} maxLength={2} placeholder="0"
        onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); setTyped(v); if (live) save(v); }}
        onBlur={() => { if (!live && typed !== null && typed !== (value != null ? String(value) : '')) save(typed); setTyped(null); }}
        className="h-10 w-14 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-center text-[15px] text-[var(--ink)] outline-none focus:border-[var(--accent)]" />
    </label>
  );
}

/** `needed`: still to ask (a gold ring); answered: a tick; neither: nice to know. */
function Row({ ask, why, needed, answered = !needed, children }: { ask: string; why?: string; needed: boolean; answered?: boolean; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-t border-[var(--line)] py-3 first:border-t-0 sm:flex-row sm:items-start sm:gap-4">
      <div className="flex min-w-0 items-start gap-2 sm:w-[200px] sm:shrink-0 sm:pt-2">
        <span aria-hidden className="mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded"
          style={!answered ? { boxShadow: `inset 0 0 0 1.5px var(${needed ? '--gold' : '--line-strong'})` } : { background: 'var(--accent-soft)', color: 'var(--accent-ink)' }}>
          {answered && <Icon name="check" size={11} strokeWidth={3} />}
        </span>
        <span className="min-w-0 text-[14px] font-medium leading-snug text-[var(--ink)]">
          {ask}{needed && why && <span className="block text-[12px] font-normal text-[var(--ink-muted)]">{why}</span>}
        </span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 pl-[26px] sm:pl-0">{children}</div>
    </div>
  );
}

/** The questions, each with its taps. `only` leaves out the ones already answered (beside their homes). */
export function Questions({ client: a, onAnswer, ageNotGiven = false, onAgeNotGiven, live = false, only = false, just, busy }: {
  client: Applicant;
  /** what changed, and the line for their timeline */
  onAnswer: (patch: Answers, note: string) => void;
  /** "Not given yet": their age was asked for and is not known */
  ageNotGiven?: boolean; onAgeNotGiven?: (v: boolean) => void;
  /** a Bin card: nothing is saved until the card is */
  live?: boolean; only?: boolean;
  /** these questions and no others, answered or not (putting one right on Data health) */
  just?: QuestionKey[];
  busy?: boolean;
}) {
  const [area, setArea] = useState<string | null>(null);
  const qs = questionsOf(a);
  const facts = rateOf(a);
  const needs = clientNeeds(a);
  const household = facts.household.value;
  const show = (k: QuestionKey) => { const q = qs.find((x) => x.key === k); return q && (just ? just.includes(k) : !(only && q.answered)) ? q : null; };
  const areaWords = needs.askNames.length ? needs.askNames.slice(0, 4).join(', ') : needs.flexible ? 'anywhere' : null;
  const council = a.council || a.referring_borough;
  const saveArea = (v: string) => { const next = v.trim() ? v : null; if ((a.postcode_area ?? null) !== next) onAnswer({ postcode_area: next }, next ? `Postcode area set to ${next.trim().toUpperCase()}` : 'Postcode area cleared'); };

  const who = show('household'), where = show('area'), age = show('age'), uc = show('uc'), health = show('health'), cap = show('cap');
  return (
    <div className="flex flex-col">
      {who && (
        <Row ask={who.ask} why={who.why} needed={!who.answered}>
          <Taps label={who.ask} options={HOUSEHOLDS} value={a.household_type} read={household} busy={busy}
            onPick={(v) => onAnswer({ household_type: v, ...(v === 'single' ? { adults: 1, children: null } : v === 'couple' ? { adults: 2, children: null } : {}) }, `Household set to ${v ? words(HOUSEHOLDS, v) : 'not known'}`)} />
          {(household === 'family' || household === 'other') && (
            <span className="flex flex-wrap gap-x-4 gap-y-2">
              <Count label="Adults" value={a.adults} live={live} onSave={(n) => onAnswer({ adults: n }, n === null ? 'Adults cleared' : `Adults set to ${n}`)} />
              {household === 'family' && <Count label="Children" value={a.children} live={live} onSave={(n) => onAnswer({ children: n }, n === null ? 'Children cleared' : `Children set to ${n}`)} />}
            </span>
          )}
        </Row>
      )}
      {where && (
        <Row ask={where.ask} why={where.why} needed={!where.answered}>
          <input value={area ?? a.postcode_area ?? ''} placeholder="Postcode areas, such as HA1, UB" aria-label={where.ask} disabled={busy}
            onChange={(e) => { setArea(e.target.value); if (live) saveArea(e.target.value); }}
            onBlur={() => { if (!live && area !== null) saveArea(area); setArea(null); }}
            className="h-10 w-full max-w-[320px] rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-3 text-[15px] text-[var(--ink)] outline-none focus:border-[var(--accent)]" />
          {!a.postcode_area?.trim() && (areaWords || council) && (
            <span className="text-[12px] text-[var(--ink-muted)]">{areaWords ? `From their words: ${areaWords}` : `Left empty, Keel looks in and around ${council}`}</span>
          )}
        </Row>
      )}
      {age && (
        <Row ask={age.ask} why={age.why} needed={!age.answered && !ageNotGiven}>
          <Taps label={age.ask} busy={busy} read={!a.age_band && facts.ageBand.value ? facts.ageBand.value : null}
            options={[['under_35', 'Under 35'], ['35_plus', '35 or over']]} value={a.age_band}
            onPick={(v) => { onAgeNotGiven?.(false); onAnswer({ age_band: v }, `Age band set to ${v === 'under_35' ? 'under 35' : v ? '35 or over' : 'not known'}`); }} />
          <span className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-[var(--ink-muted)]">
            <label className="inline-flex max-w-full flex-wrap items-center gap-2">or date of birth
              <input type="date" value={a.date_of_birth ?? ''} max={todayIso()} disabled={busy}
                onChange={(e) => { onAgeNotGiven?.(false); onAnswer({ date_of_birth: e.target.value || null }, e.target.value ? 'Date of birth set' : 'Date of birth cleared'); }}
                className="h-10 max-w-full rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[15px] text-[var(--ink)]" />
            </label>
            {onAgeNotGiven && !age.answered && (
              <label className="inline-flex min-h-[40px] items-center gap-2">
                <input type="checkbox" checked={ageNotGiven} onChange={(e) => onAgeNotGiven(e.target.checked)} className="h-[18px] w-[18px] accent-[var(--accent)]" />Not given yet
              </label>
            )}
          </span>
        </Row>
      )}
      {uc && (
        <Row ask={uc.ask} why={uc.why} needed={!uc.answered}>
          <Taps label={uc.ask} options={YES_NO} value={a.on_uc} read={uc.answered && a.on_uc == null ? true : null} busy={busy}
            onPick={(v) => onAnswer({ on_uc: v }, `On UC set to ${v === null ? 'not known' : v ? 'yes' : 'no'}`)} />
        </Row>
      )}
      {health && (
        <Row ask={health.ask} why={health.why} needed={!health.answered}>
          {([['pip', 'PIP'], ['lcwra', 'LCWRA']] as const).map(([k, label]) => (
            <span key={k} className="flex flex-wrap items-center gap-2"><span className="w-[54px] text-[13px] text-[var(--ink-muted)]">{label}</span>
              <Taps label={label} options={YES_NO} value={a[k]} busy={busy} onPick={(v) => onAnswer({ [k]: v }, `${label} set to ${v === null ? 'not known' : v ? 'yes' : 'no'}`)} />
            </span>
          ))}
        </Row>
      )}
      {cap && (
        <Row ask={cap.ask} why={cap.why} needed={!cap.answered}>
          <Taps label={cap.ask} options={CAP} value={a.benefit_cap === 'exempt' ? 'not_capped' : a.benefit_cap} busy={busy}
            onPick={(v) => onAnswer({ benefit_cap: v }, `Benefit cap set to ${v ? words(CAP, v) : 'not known'}`)} />
        </Row>
      )}
      {!only && !just && (
        <>
          <Row ask="Are they working?" needed={false} answered={!!a.work_status}>
            <Taps label="Are they working?" options={WORK} value={a.work_status} busy={busy} onPick={(v) => onAnswer({ work_status: v }, `Work set to ${v ? words(WORK, v) : 'not known'}`)} />
          </Row>
          <Row ask="Size they asked for" needed={false} answered={a.bedrooms_needed != null || !!needs.beds?.asked}>
            <Taps label="Size they asked for" options={BEDS} value={a.bedrooms_needed} read={needs.beds?.asked ? Math.min(4, needs.beds.min) : null} busy={busy}
              onPick={(v) => onAnswer({ bedrooms_needed: v }, v === null ? 'Bedrooms needed cleared' : `Bedrooms needed set to ${words(BEDS, v)}`)} />
          </Row>
        </>
      )}
    </div>
  );
}
