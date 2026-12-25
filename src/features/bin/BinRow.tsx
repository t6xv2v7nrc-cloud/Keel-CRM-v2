// One thing waiting in the Bin, before anyone starts it: who it is, Keel's first read, when it came, and Start.

import { useMemo } from 'react';
import { Button, Card, Icon } from '../../components/ui';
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

export function BinRow({ extraction, matches, receivedAt, sourceHint, twin, onStart, onDiscard }: {
  extraction: Extraction; matches: MatchResult | null; receivedAt: string; sourceHint: string | null; twin?: BinTwin; onStart: () => void; onDiscard: () => void;
}) {
  const x = useTriageInputs();
  const ex = useMemo(() => prepared(extraction), [extraction]);
  const client = !notAClient(ex) && !!ex.applicant?.full_name?.trim();
  const a = useMemo(() => (client ? asClient(ex.applicant!, receivedAt) : null), [client, ex, receivedAt]);
  const t = useMemo(() => (a ? triageOf(a, { ...x, deals: [] }) : null), [a, x.properties, x.opts, x.ctx, x.myName]); // eslint-disable-line react-hooks/exhaustive-deps
  const kind = docTypeWords(ex.doc_type);
  const sure = confidenceWords(ex.confidence);
  const wait = binWait(receivedAt);
  const already = matches?.applicant.find(isSureMatch);
  const name = ex.applicant?.full_name?.trim() || kind.label;
  return (
    <Card className="keel-rise">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-3 p-4 sm:flex-nowrap sm:px-5">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-ink)]"><Icon name={kind.icon} size={18} /></span>
        <div className="min-w-0 flex-1 basis-[200px]">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[16px] font-semibold text-[var(--ink)] [overflow-wrap:anywhere]">{name}</span>
            {t && <PriorityChip priority={t.priority} score={t.score} />}
            {sure.tone !== 'sure' && <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold" style={{ background: 'var(--note-bg)', color: 'var(--note-fg)' }}><Icon name="alert" size={12} />{sure.label}</span>}
          </div>
          <p className="m-0 mt-1 text-[14px] leading-snug text-[var(--ink)]">{t ? t.verdict : ex.summary}</p>
          <p className="m-0 mt-1 flex flex-wrap items-center gap-x-2 text-[13px] text-[var(--ink-muted)]">
            <span>{receivedWords({ created_at: receivedAt, nominated_at: null }).replace(/ \(.*\)$/, '')}</span>
            <span className={wait.late ? 'inline-flex items-center gap-1 font-semibold text-[var(--gold-ink)]' : ''}>{wait.late && <Icon name="clock" size={12} />}{wait.words}{wait.late ? ', late' : ''}</span>
            {sourceHint && <span className="max-w-[220px] truncate" title={sourceHint}>{sourceHint}</span>}
          </p>
          {already && <p className="m-0 mt-1 flex items-center gap-1.5 text-[13px] text-[var(--ink-muted)]"><Icon name="user" size={13} className="shrink-0" />{already.label} is already a client: this is added to them</p>}
          {twin && <p className="m-0 mt-1 flex items-center gap-1.5 text-[13px] text-[var(--ink-muted)]"><Icon name="layers" size={13} className="shrink-0" />{twin.same ? 'The same words are waiting here twice' : 'Another one from them is waiting here too'}</p>}
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto sm:self-center">
          <Button variant="primary" className="grow sm:grow-0" onClick={onStart} aria-label={`${client ? 'Start' : 'Open'} ${name}`}>{client ? 'Start' : 'Open'}<Icon name="arrowRight" size={16} /></Button>
          <button type="button" onClick={onDiscard} aria-label={`Discard ${name}`} title="Discard" className="grid h-11 w-11 shrink-0 place-items-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"><Icon name="trash" size={17} /></button>
        </div>
      </div>
    </Card>
  );
}
