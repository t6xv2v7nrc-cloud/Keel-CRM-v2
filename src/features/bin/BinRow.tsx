// One thing waiting in the Bin, before anyone starts it: who it is, Keel's first read, when it came, and Start. The first
// of them has the box and the page's one filled button (`FirstInBin`); the rest are lines under it (`BinRow`).

import { useMemo } from 'react';
import { DoFirst, Icon, MAIN_BUTTON, WORD_LINK } from '../../components/ui';
import { asClient } from '../../lib/binProcess';
import { confidenceWords, docTypeWords } from '../../lib/binWords';
import { isSureMatch } from '../../lib/binDuplicates';
import type { BinTwin } from '../../lib/binDuplicates';
import { receivedWords } from '../../lib/search';
import { triageOf } from '../../lib/triage';
import { binWait } from '../../lib/viewings';
import type { MatchResult } from '../../lib/matching';
import type { Extraction } from '../../types/extraction';
import { PriorityChip } from '../triage/Triage';
import { useTriageInputs } from '../triage/useTriage';
import { notAClient, prepared } from './defaults';

interface Waiting {
  extraction: Extraction; matches: MatchResult | null; receivedAt: string; sourceHint: string | null; twin?: BinTwin; onStart: () => void; onDiscard: () => void;
}

/** What to say about one of them, the same in the box and on a line. */
function useLine({ extraction, matches, receivedAt }: Pick<Waiting, 'extraction' | 'matches' | 'receivedAt'>) {
  const x = useTriageInputs();
  const ex = useMemo(() => prepared(extraction), [extraction]);
  const client = !notAClient(ex) && !!ex.applicant?.full_name?.trim();
  const a = useMemo(() => (client ? asClient(ex.applicant!, receivedAt) : null), [client, ex, receivedAt]);
  const t = useMemo(() => (a ? triageOf(a, { ...x, deals: [] }) : null), [a, x.properties, x.opts, x.ctx, x.myName]); // eslint-disable-line react-hooks/exhaustive-deps
  const kind = docTypeWords(ex.doc_type), sure = confidenceWords(ex.confidence), wait = binWait(receivedAt);
  return {
    client, t, wait, name: ex.applicant?.full_name?.trim() || kind.label,
    verdict: t ? t.verdict : ex.summary,
    received: receivedWords({ created_at: receivedAt, nominated_at: null }).replace(/ \(.*\)$/, ''),
    unsure: sure.tone === 'sure' ? null : sure.label,
    already: matches?.applicant.find(isSureMatch),
  };
}

/** The quieter words under what Keel read: how hot, when it came, where from, and whether they are here already. */
function Small({ line, sourceHint, twin, late }: { line: ReturnType<typeof useLine>; sourceHint: string | null; twin?: BinTwin; late: boolean }) {
  const { wait, received, unsure, already } = line;
  return (
    <span className="flex flex-col gap-0.5 text-[14px] leading-snug text-[var(--quiet)]">
      <span>{late && wait.late && <><span className="keel-late">{wait.words}, late</span>. </>}{received}{late && !wait.late ? `. ${wait.words}` : ''}{sourceHint ? `. ${sourceHint}` : ''}</span>
      {unsure && <span className="keel-due"><Icon name="alert" size={13} className="mr-1 inline-block align-[-2px]" />{unsure}</span>}
      {already && <span>{already.label} is already a client: this is added to them</span>}
      {twin && <span>{twin.same ? 'The same words are waiting here twice' : 'Another one from them is waiting here too'}</span>}
    </span>
  );
}

/** The one to start with, in the box. `late`: how many are waiting too long, when it is more than this one. */
export function FirstInBin({ late, ...w }: Waiting & { late: number }) {
  const line = useLine(w), { client, t, wait, name, verdict } = line;
  const first = client ? name.split(/\s+/)[0] : null;
  return (
    <DoFirst className="self-start" ring={late > 1 ? `${late} late` : undefined} title={first ? `Start with ${first}` : `Open this: ${name.charAt(0).toLowerCase()}${name.slice(1)}`}
      late={wait.late ? `${wait.words}, late` : undefined}
      actions={<>
        <button type="button" className={MAIN_BUTTON} onClick={w.onStart}>{first ? `Check ${first}'s details` : 'Open it'}</button>
        <Discard name={name} onDiscard={w.onDiscard} words />
      </>}>
      <p className="m-0">{first && first !== name ? <><strong className="font-semibold">{name}</strong>. </> : null}{verdict}{t && <span className="ml-2"><PriorityChip priority={t.priority} score={t.score} /></span>}</p>
      <div className="mt-1.5"><Small line={line} sourceHint={w.sourceHint} twin={w.twin} late={false} /></div>
    </DoFirst>
  );
}

export function BinRow(w: Waiting) {
  const line = useLine(w), { client, t, name, verdict } = line;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-b border-[var(--line)] py-3 sm:items-start">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
        <h3 className="m-0 text-[16px] font-semibold leading-snug text-[var(--text)] [overflow-wrap:anywhere]" style={{ fontFamily: 'var(--font-body)' }}>{name}</h3>
        {t && <PriorityChip priority={t.priority} score={t.score} />}
      </div>
      <div className="-my-2.5 flex items-center gap-1 sm:row-span-2 sm:my-0">
        <button type="button" onClick={w.onStart} aria-label={`${client ? 'Start' : 'Open'} ${name}`} className={`${WORD_LINK} px-1`}>{client ? 'Start' : 'Open'}<Icon name="chevronRight" size={18} /></button>
        <Discard name={name} onDiscard={w.onDiscard} />
      </div>
      <div className="col-span-2 min-w-0 sm:col-span-1">
        <p className="m-0 mb-0.5 mt-0.5 text-[15px] leading-snug text-[var(--text)]">{verdict}</p>
        <Small line={line} sourceHint={w.sourceHint} twin={w.twin} late />
      </div>
    </div>
  );
}

/** Put it out of the Bin. It can be put back straight after, so it is not red like Delete. */
function Discard({ name, onDiscard, words = false }: { name: string; onDiscard: () => void; words?: boolean }) {
  return (
    <button type="button" onClick={onDiscard} aria-label={`Discard ${name}`} title="Discard"
      className={`${words ? 'inline-flex min-h-[44px] items-center gap-1.5 text-[15px] font-medium' : 'grid h-11 w-11 shrink-0 place-items-center'} text-[var(--quiet)] hover:text-[var(--text)]`}>
      <Icon name="trash" size={17} />{words && 'Discard'}
    </button>
  );
}
