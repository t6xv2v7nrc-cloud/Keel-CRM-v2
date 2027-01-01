import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, CardHeader, Icon, useToast } from '../../components/ui';
import { timeAgo, shortDate } from '../../lib/format';
import { useFiledLinks, useUpdateInboxItem } from './useInbox';
import type { InboxItem } from './useInbox';
import { docTypeWords } from '../../lib/binWords';

/**
 * What happened to everything filed from the Bin. Notes ("Just log a note")
 * are kept here in full, searchable, and can go back to the review list to
 * become a client or be added to one. Items filed to a client link to them.
 */
export function BinFiled({ inbox }: { inbox: InboxItem[] }) {
  const { data: links, isSuccess, isFetching } = useFiledLinks();
  const update = useUpdateInboxItem();
  const { toast } = useToast();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const clientOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const l of links ?? []) if (l.entity_type === 'applicant' && !m.has(l.inbox_item_id)) m.set(l.inbox_item_id, l.entity_id);
    return m;
  }, [links]);
  const noted = useMemo(() => new Set((links ?? []).filter((l) => l.entity_type === 'inbox').map((l) => l.inbox_item_id)), [links]);
  if (!isSuccess) return null;

  const confirmed = inbox.filter((i) => i.status === 'confirmed');
  // one just saved is a note only once the trail has caught up: until then it may be a client
  const notes = confirmed.filter((i) => !clientOf.has(i.id) && (!isFetching || noted.has(i.id)));
  const toClients = confirmed.filter((i) => clientOf.has(i.id)).slice(0, 8);
  const needle = q.trim().toLowerCase();
  const found = needle ? notes.filter((i) => `${i.extraction?.summary ?? ''} ${i.raw_text ?? ''}`.toLowerCase().includes(needle)) : notes;
  const shown = showAll || needle ? found : found.slice(0, 5);

  const reopen = (item: InboxItem) => update.mutate({ id: item.id, status: 'review', confirmed_at: null }, {
    onSuccess: () => { toast('Back in the review list above: choose Create new client or Update', 'success'); window.scrollTo({ top: 0, behavior: 'smooth' }); },
    onError: (e) => toast((e as Error).message, 'danger'),
  });

  return (
    <>
      {notes.length > 0 && (
        <Card fold="bin.notes">
          <CardHeader title="Notes" sub={String(notes.length)} help="binNotes" />
          <div className="flex flex-col gap-3 pb-5">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes: a name, phone, area" aria-label="Search notes"
              className="h-10 rounded-md border border-[var(--edge)] bg-[var(--card)] px-3 text-[15px] text-[var(--text)] outline-none focus:border-[var(--action)]" />
            <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
              {shown.map((item) => {
                const a = item.extraction?.applicant;
                const isOpen = open === item.id;
                return (
                  <li key={item.id} className="flex flex-col gap-2 py-3">
                    <button type="button" onClick={() => setOpen(isOpen ? null : item.id)} aria-expanded={isOpen} className="flex items-start gap-3 text-left">
                      <Icon name="arrowRight" size={14} className={`mt-1 shrink-0 text-[var(--quiet)] transition-transform ${isOpen ? 'rotate-90' : ''}`} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] text-[var(--text)]">{item.extraction?.summary ?? 'Note'}</span>
                        <span className="block text-[12px] text-[var(--quiet)]">
                          Filed {shortDate(item.confirmed_at ?? item.created_at)} ({timeAgo(item.confirmed_at ?? item.created_at)})
                          {a?.full_name ? `, ${a.full_name}` : ''}{a?.phone ? `, ${a.phone}` : ''}
                        </span>
                      </span>
                    </button>
                    {isOpen && (
                      <div className="ml-[26px] flex flex-col gap-2">
                        <pre className="m-0 max-h-[320px] overflow-auto whitespace-pre-wrap rounded-md bg-[var(--soft)] p-3 text-[13px] text-[var(--text)]">
                          {item.raw_text || 'No text was kept for this item.'}
                        </pre>
                        <div className="flex flex-wrap gap-2">
                          <Button busy={update.isPending} className="min-h-0 px-3 py-1.5 text-[13px]" disabled={update.isPending} onClick={() => reopen(item)}>
                            <Icon name="plus" size={14} />Make a client from it, or add it to one
                          </Button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
              {found.length === 0 && <li className="py-3 text-[14px] text-[var(--quiet)]">No notes match "{q.trim()}".</li>}
            </ul>
            {!needle && found.length > 5 && (
              <button type="button" onClick={() => setShowAll((v) => !v)} className="self-start text-[13px] text-[var(--action)] hover:underline">
                {showAll ? 'Show fewer' : `Show all ${found.length} notes`}
              </button>
            )}
          </div>
        </Card>
      )}

      {toClients.length > 0 && (
        <Card fold="bin.filed">
          <CardHeader title="Recently filed to clients" sub={String(toClients.length)} />
          <ul className="m-0 list-none p-0">
            {toClients.map((item) => (
              <li key={item.id} className="border-b border-[var(--line)] last:border-b-0">
                <Link to={`/applicants/${clientOf.get(item.id)}`} className="flex items-center gap-3 py-3 hover:bg-[var(--soft)]">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] text-[var(--text)]">{item.extraction?.summary ?? 'Filed'}</span>
                    <span className="block text-[13px] text-[var(--quiet)]">{item.extraction ? docTypeWords(item.extraction.doc_type).label : 'Filed'}, {timeAgo(item.confirmed_at)}</span>
                  </span>
                  <Icon name="arrowRight" size={17} className="shrink-0 text-[var(--action)]" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
