import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, CardHeader, Empty, Icon, useToast } from '../../components/ui';
import { useKeepEmail, useSaveOfficer, useUpdateTriage } from '../../lib/hooks';
import { isEmail } from '../../lib/email';
import type { BadEmail } from '../../lib/emailsToFix';

const small = 'min-h-0 px-3 py-1.5 text-[13px]';

/** Addresses saved on clients and officers that cannot be right, each with the likely right one to accept or change. */
export function EmailsToFixBox({ list, onClose }: { list: BadEmail[]; onClose: () => void }) {
  return (
    <Card fold="pipeline.emails">
      <CardHeader icon="mail" title="Emails to fix" sub={list.length ? `${list.length} that would not arrive` : undefined} help="emailsToFix">
        <button type="button" onClick={onClose} aria-label="Close emails to fix" title="Close"
          className="grid h-8 w-8 place-items-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"><Icon name="x" size={16} /></button>
      </CardHeader>
      {list.length === 0 ? <Empty icon="check" title="Every email looks right">Nothing to fix.</Empty> : (
        <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">{list.map((b) => <Row key={b.key} b={b} />)}</ul>
      )}
    </Card>
  );
}

function Row({ b }: { b: BadEmail }) {
  return (
    <li className="flex flex-col gap-2 px-5 py-3.5">
      <div className="flex flex-wrap items-baseline gap-x-2 text-[15px] text-[var(--ink)]">
        {b.applicant ? <Link to={`/applicants/${b.applicant.id}`} className="font-medium text-[var(--ink)] hover:underline">{b.who}</Link> : <span className="font-medium">{b.who}</span>}
        <span className="text-[13px] text-[var(--ink-muted)]">{b.what}, saved as <span className="[overflow-wrap:anywhere]">{b.value}</span></span>
      </div>
      <FixEmail b={b} />
    </li>
  );
}

/** One address put right: the likely right one to accept, change, or keep as typed. Also on Data health. */
export function FixEmail({ b }: { b: BadEmail }) {
  const triage = useUpdateTriage();
  const officer = useSaveOfficer();
  const keep = useKeepEmail();
  const { toast } = useToast();
  const [v, setV] = useState(b.meant ?? b.value);
  const busy = triage.isPending || officer.isPending;
  const done = { onSuccess: () => toast(`${b.who}: email fixed`, 'success'), onError: (e: Error) => toast(e.message, 'danger') };
  const save = () => {
    const email = v.trim().toLowerCase();
    if (b.applicant) triage.mutate({ applicant: b.applicant, patch: { [b.field]: email }, note: `${b.field === 'officer_email' ? 'Officer email' : 'Email'} corrected from ${b.value} to ${email}` }, done);
    else if (b.officer) officer.mutate({ before: b.officer, patch: { [b.field]: email } }, done);
  };
  return (
      <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <input value={v} onChange={(e) => setV(e.target.value)} type="text" inputMode="email" autoCapitalize="none" spellCheck={false} aria-label={`Right email for ${b.who}`}
          className="h-10 min-w-0 flex-1 basis-[220px] rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-3 text-[15px] text-[var(--ink)] outline-none focus:border-[var(--accent)]" />
        <Button type="submit" variant="primary" className={small} busy={busy} disabled={busy || !isEmail(v)}>{b.meant && v === b.meant ? 'Use this' : 'Save'}</Button>
        <Button className={small} busy={keep.isPending} disabled={busy || keep.isPending} title="You have checked it and it is right as it is" onClick={() => keep.mutate({ applicantId: b.applicant?.id, officer: b.officer, email: b.value }, { onSuccess: () => toast(`${b.who}: kept as typed`, 'success'), onError: (e) => toast((e as Error).message, 'danger') })}>Keep as typed</Button>
        <span className="text-[13px] text-[var(--ink-muted)]">{b.meant ? 'What they probably meant. Change it if not.' : b.wrong}</span>
      </form>
  );
}
