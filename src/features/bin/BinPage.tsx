import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button, Card, Empty, Field, Icon, PageHeader, Spinner, useToast } from '../../components/ui';
import { extractFromText } from '../../lib/extract';
import { readWithClaude } from '../../lib/claudeRead';
import { runMatching } from '../../lib/matching';
import { BIN_STEPS, docTypeWords, readPastedText, stepsDone } from '../../lib/binWords';
import { binTwins, clientMatches, holdBack } from '../../lib/binDuplicates';
import { useApplicants, useNewClientRule } from '../../lib/hooks';
import { compressImage, uploadToBin } from './capture';
import { useInbox, useCreateInboxItem, useUpdateInboxItem } from './useInbox';
import { BinFiled } from './BinNotes';
import type { InboxItem } from './useInbox';
import { ReviewCard } from './ReviewCard';
import { BinRow } from './BinRow';
import { AfterSave, useTopOf } from './BinSteps';
import { readOpen } from '../../lib/binProcess';
import type { OpenInBin } from '../../lib/binProcess';
import { confirmInboxItem } from './confirm';
import { ageUnanswered, defaultChoice, prepared } from './defaults';
import type { CardState } from './defaults';
import { supabase } from '../../lib/supabase';
import { OutlookInbox } from '../outlook/Outlook';
import { Tip } from '../guide/Guide';
import { useNavigate } from 'react-router-dom';
import { looksLikeOfficers, PASTE_HANDOFF } from '../../lib/officerPaste';

type Stage = 'idle' | 'staging' | 'processing';
/** which one is open and how far through; gone at sign out like everything else that starts with keel */
const OPEN_KEY = 'keel-bin-open';

export function BinPage() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data: inbox = [] } = useInbox();
  const createItem = useCreateInboxItem();
  const updateItem = useUpdateInboxItem();

  // After a confirm (which writes directly to Supabase), refresh everything it touched.
  const refreshAfterConfirm = () => {
    qc.invalidateQueries({ queryKey: ['inbox'] });
    qc.invalidateQueries({ queryKey: ['applicants'] });
    qc.invalidateQueries({ queryKey: ['activities'] });
  };

  // ── Confirm all ──
  // Each card reports its current draft + choice; untouched items use the same
  // default a card starts with. So "Confirm all" saves exactly what the cards show.
  const cardStates = useRef(new Map<string, CardState>());
  const onCardState = useCallback((id: string, state: CardState | null) => {
    if (state) cardStates.current.set(id, state); else cardStates.current.delete(id);
  }, []);

  // ── One client at a time: Start, their details, their homes (or why not), the message ──
  const [open, setOpen] = useState<OpenInBin | null>(() => {
    // /bin?item=... opens that one at its first step (Data health)
    const item = new URLSearchParams(window.location.search).get('item');
    if (item) return { item, client: null, step: 'details', homes: [], reject: null, at: Date.now() };
    try { return readOpen(localStorage.getItem(OPEN_KEY)); } catch { return null; }
  });
  useEffect(() => { try { if (open) localStorage.setItem(OPEN_KEY, JSON.stringify(open)); else localStorage.removeItem(OPEN_KEY); } catch { /* private window: it only means starting again */ } }, [open]);
  const move = useCallback((patch: Partial<OpenInBin>) => setOpen((o) => (o ? { ...o, ...patch, at: Date.now() } : o)), []);
  const start = (item: string) => setOpen({ item, client: null, step: 'details', homes: [], reject: null, at: Date.now() });
  const openRef = useRef<HTMLDivElement>(null);
  // the last one discarded, to put back: the button sits next to Start
  const [thrown, setThrown] = useState<{ id: string; name: string } | null>(null);
  const discard = (item: InboxItem) => {
    if (open?.item === item.id) setOpen(null);
    updateItem.mutate({ id: item.id, status: 'discarded' }, { onSuccess: () => setThrown({ id: item.id, name: item.extraction?.applicant?.full_name?.trim() || 'It' }) });
  };
  // on a phone the words box waits behind a button while there are people to see to
  const [wordsOpen, setWordsOpen] = useState(false);
  const [bulk, setBulk] = useState<{ done: number; total: number } | null>(null);
  const [asking, setAsking] = useState<Plan | null>(null);

  // who each one is, against the clients as they are now, and anyone here twice
  const { data: applicants = [], isSuccess: clientsLoaded, isFetching: clientsFetching } = useApplicants();
  const assignee = useNewClientRule();
  const reviewItems = useMemo(() => inbox.filter((i) => i.status === 'review' && i.extraction), [inbox]);
  const twins = useMemo(() => binTwins(reviewItems), [reviewItems]);
  const matchesOf = useMemo(() => new Map(reviewItems.map((i) => [i.id, clientMatches(i.extraction, applicants, i.matches)])), [reviewItems, applicants]);

  const openItem = open && !open.client ? reviewItems.find((i) => i.id === open.item) ?? null : null;
  const openClient = open?.client ? applicants.find((a) => a.id === open.client) ?? null : null;
  const nameOf = (i: InboxItem) => i.extraction?.applicant?.full_name?.trim().split(/\s+/)[0] || 'the next one';
  const waiting = reviewItems.filter((i) => i.id !== open?.item);
  const onward = waiting.find((i) => defaultChoice(prepared(i.extraction!), matchesOf.get(i.id) ?? null).applicantTarget !== 'note_only') ?? null;
  // each step starts at its top; nothing jumps when the page opens on one left part way
  const [seen] = useState(open ? `${open.item}${open.step}` : '');
  const at = open && (openItem || openClient) ? `${open.item}${open.step}` : '';
  useTopOf(openRef, at === seen ? '' : at);

  /** What Confirm all would do: what goes, and what stays for someone to look at, with why. */
  const planOf = (): Plan => {
    const go: PlanLine[] = [], stay: PlanLine[] = [];
    for (const item of reviewItems) {
      const matches = matchesOf.get(item.id) ?? null;
      const state = cardStates.current.get(item.id) ?? { extraction: prepared(item.extraction!), choice: defaultChoice(prepared(item.extraction!), matches) };
      const target = state.choice.applicantTarget;
      const name = state.extraction.applicant?.full_name?.trim() || null;
      const why = holdBack({ twin: twins.get(item.id), matches, target, chosen: !!state.chosen, needsAge: ageUnanswered(state.extraction, state.choice), needsName: target === 'create' && !name });
      const known = target !== 'create' && target !== 'note_only' ? applicants.find((c) => c.id === target)?.full_name ?? matches?.applicant.find((m) => m.id === target)?.label ?? 'a client' : null;
      const line: PlanLine = { item, state, name: name ?? docTypeWords(state.extraction.doc_type).label, what: why ?? (target === 'create' ? 'new client' : known ? `added to ${known}` : 'kept as a note') };
      (why ? stay : go).push(line);
    }
    return { go, stay };
  };

  const confirmAll = async (plan: PlanLine[]) => {
    setAsking(null);
    let ok = 0;
    const failed: string[] = [];
    setBulk({ done: 0, total: plan.length });
    for (const { item, state, name } of plan) {
      try {
        await confirmInboxItem({ inboxItemId: item.id, extraction: state.extraction, choice: state.choice, assign: assignee() });
        ok += 1;
      } catch (e) {
        failed.push(`${name}: ${(e as Error).message}`);
      }
      setBulk({ done: ok + failed.length, total: plan.length });
    }
    setBulk(null);
    refreshAfterConfirm();
    if (failed.length) toast(`Saved ${ok}. ${failed.length} could not be saved and are still in the Bin: ${failed[0]}`, 'danger');
    else toast(`Saved ${ok} ${ok === 1 ? 'item' : 'items'}`, 'success');
  };

  // ── A screenshot: staged, then read step by step ──
  const [stage, setStage] = useState<Stage>('idle');
  const [staged, setStaged] = useState<{ file: Blob; preview: string } | null>(null);
  const [hint, setHint] = useState('');
  const [step, setStep] = useState(0);
  const [within, setWithin] = useState(0);
  const [readBy, setReadBy] = useState<'claude' | 'device'>('claude');
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const stageImage = useCallback((file: Blob) => {
    setStaged({ file, preview: URL.createObjectURL(file) });
    setStage('staging');
  }, []);

  // On a phone there is no Ctrl+V: read a copied screenshot from the clipboard on a tap
  const canReadClipboard = typeof navigator !== 'undefined' && typeof navigator.clipboard?.read === 'function';
  const pasteFromClipboard = async () => {
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith('image/'));
        if (type) { stageImage(await item.getType(type)); return; }
      }
      toast('There is no picture on the clipboard. Copy a screenshot first, then tap Paste screenshot.', 'danger');
    } catch {
      toast('Keel could not read the clipboard. Tap Paste when your phone asks, or use Choose image.', 'danger');
    }
  };

  // Paste-anywhere (§5.1)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith('image/'));
      if (item) {
        const file = item.getAsFile();
        if (file) stageImage(file);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [stageImage]);

  const process = async () => {
    if (!staged) return;
    setStage('processing');
    setStep(0); setWithin(0); setReadBy('claude');
    try {
      // 1. Make it smaller
      const blob = await compressImage(staged.file);

      // 2. Claude reads it when it is set up; otherwise (or if it does not answer) it is read on the device.
      //    Tesseract is lazy-loaded so it is not in the main bundle; its first run downloads language data.
      setStep(1);
      let extraction = await readWithClaude(blob, hint || undefined);
      const byClaude = extraction !== null;
      if (!extraction) {
        setReadBy('device');
        const { ocrImage } = await import('../../lib/ocr');
        const ocr = await ocrImage(blob, (f) => setWithin(f));
        extraction = extractFromText(ocr, hint || undefined);
      }
      const text = extraction.transcription;

      // 3. Match
      setStep(2); setWithin(0);
      const matches = await runMatching(extraction);

      // 4. Upload + persist
      setStep(3);
      const path = await uploadToBin(blob);
      await createItem.mutateAsync({
        image_path: path,
        source_hint: hint || undefined,
        status: 'review',
        detected_type: extraction.doc_type,
        raw_text: text,
        extraction,
        matches,
      });

      toast(byClaude ? 'Screenshot read by Claude. Check it below' : 'Screenshot read. Check it below', 'success');
      reset();
    } catch (e) {
      toast(`Keel could not read it: ${(e as Error).message}`, 'danger');
      setStage('staging');
    }
  };

  const reset = () => {
    if (staged) URL.revokeObjectURL(staged.preview);
    setStaged(null);
    setHint('');
    setStep(0);
    setWithin(0);
    setStage('idle');
  };

  // ── Words: a website enquiry, a referral email or a chat copied as text ──
  const [text, setText] = useState('');
  const [readingText, setReadingText] = useState(false);
  const navigate = useNavigate();
  const officerList = looksLikeOfficers(text);
  const toCouncils = () => {
    try { sessionStorage.setItem(PASTE_HANDOFF, text); } catch { /* fine */ }
    setText('');
    navigate('/councils?tab=officers');
  };
  const readText = async () => {
    const read = readPastedText(text);
    if (!read) return;
    setReadingText(true);
    try {
      const matches = await runMatching(read.extraction);
      await createItem.mutateAsync({
        image_path: '',
        source_hint: read.source,
        status: 'review',
        detected_type: read.extraction.doc_type,
        raw_text: read.extraction.transcription,
        extraction: read.extraction,
        matches,
      });
      setText('');
      toast(read.source === 'Website enquiry' ? 'Enquiry read. Check it below' : 'Read. Check it below', 'success');
    } catch (e) {
      toast(`Keel could not read it: ${(e as Error).message}`, 'danger');
    } finally {
      setReadingText(false);
    }
  };

  const n = reviewItems.length;
  const busyBin = n > 0 || !!openClient;

  return (
    <div className="mx-auto flex max-w-[1000px] flex-col gap-6 p-4 pb-24 sm:p-6 sm:pb-24">
      <PageHeader icon="inbox" title="The Bin" help="bin" sub="Everyone new lands here. Start one, check their details, then send their homes or say why not.">
        {n > 0 && (
          <a href="#bin-review" className="inline-flex min-h-[36px] items-center gap-1.5 rounded px-3 text-[14px] font-semibold no-underline"
            style={{ background: 'var(--accent-soft)', color: 'var(--accent-ink)' }}>
            <span className="keel-ping relative h-2 w-2 rounded-full bg-[var(--accent)]" aria-hidden />
            {n} to review
          </a>
        )}
      </PageHeader>
      <Tip id="bin" />
      <OutlookInbox />

      {/* Add something: a screenshot (paste anywhere, drop on the card, or pick one) or the words of a message */}
      <div
        onDragOver={(e) => { e.preventDefault(); if (stage === 'idle') setDragOver(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false); }}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const file = e.dataTransfer.files[0];
          if (stage === 'idle' && file?.type.startsWith('image/')) stageImage(file);
        }}
      >
        <Card className="keel-rise overflow-clip transition-shadow"
          style={dragOver ? { boxShadow: '0 0 0 2px var(--accent), var(--shadow-card)' } : undefined}>
          {stage === 'idle' && (
            <div className="grid md:grid-cols-2">
              <div className={`flex flex-col items-center justify-center gap-3 border-b border-[var(--line)] text-center transition-colors md:border-r md:border-b-0 md:p-6 ${busyBin ? 'p-3' : 'p-5'}`}
                style={{ background: dragOver ? 'var(--accent-soft)' : 'var(--surface-2)' }}>
                <span className={`relative h-12 w-12 place-items-center rounded bg-[var(--surface)] text-[var(--accent)] shadow-[var(--shadow-card)] ${busyBin ? 'hidden md:grid' : 'grid'}`}>
                  <Icon name={dragOver ? 'download' : 'inbox'} size={22} />
                </span>
                <div className={busyBin ? 'hidden md:block' : ''}>
                  <div className="text-[16px] font-semibold text-[var(--ink)]">{dragOver ? 'Drop it to read it' : 'A screenshot'}</div>
                  <p className="m-0 mt-1 text-[14px] text-[var(--ink-muted)]">
                    A WhatsApp chat, a referral form, an officer's email or a property.
                    <span className="pointer-coarse:hidden"> Paste it anywhere on this page, or drop it here.</span>
                  </p>
                </div>
                <input ref={fileRef} type="file" accept="image/*" className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) stageImage(f); e.target.value = ''; }} />
                <div className="flex flex-wrap justify-center gap-2">
                  {canReadClipboard && <Button variant="primary" onClick={pasteFromClipboard}><Icon name="inbox" size={16} />Paste screenshot</Button>}
                  <Button variant={canReadClipboard ? 'secondary' : 'primary'} onClick={() => fileRef.current?.click()}><Icon name="plus" size={16} />Choose image</Button>
                  {busyBin && !wordsOpen && <Button className="md:hidden" onClick={() => setWordsOpen(true)}><Icon name="file" size={16} />Paste words</Button>}
                </div>
              </div>

              <div className={`flex-col gap-3 p-5 sm:p-6 ${busyBin && !wordsOpen && !text ? 'hidden md:flex' : 'flex'}`}>
                <div>
                  <label htmlFor="bin-words" className="text-[16px] font-semibold text-[var(--ink)]">Or the words</label>
                  <p className="m-0 mt-1 text-[14px] text-[var(--ink-muted)]">A website enquiry, a referral email or a chat copied as text.</p>
                </div>
                <textarea id="bin-words" value={text} onChange={(e) => setText(e.target.value)} rows={4}
                  placeholder="Paste it here"
                  className="min-h-[112px] w-full flex-1 resize-y rounded-md border border-[var(--line-strong)] bg-[var(--surface)] p-3 text-[15px] text-[var(--ink)] outline-none transition-colors focus:border-[var(--accent)]" />
                {officerList && (
                  <div role="note" className="keel-rise flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md px-3 py-2 text-[14px]" style={{ background: 'var(--note-bg)', color: 'var(--note-fg)' }}>
                    <span className="min-w-0 flex-1 basis-[200px]">This looks like a list of housing officers, not a client.</span>
                    <Button className="min-h-0 px-3 py-1.5 text-[13px]" onClick={toCouncils}><Icon name="users" size={14} />Add them to the officer list</Button>
                  </div>
                )}
                <div className="flex justify-end">
                  <Button variant="primary" onClick={readText} disabled={!text.trim()} busy={readingText}>
                    {!readingText && <Icon name="sparkle" size={16} />}{readingText ? 'Reading…' : 'Read the words'}
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Staged: where it came from, then read it */}
          {stage === 'staging' && staged && (
            <div className="keel-rise grid gap-4 p-5 sm:grid-cols-[200px_minmax(0,1fr)] sm:p-6">
              <img src={staged.preview} alt="The screenshot to read" className="max-h-56 w-full rounded-md border border-[var(--line)] bg-[var(--surface-2)] object-contain" />
              <div className="flex min-w-0 flex-col gap-3">
                <div className="text-[16px] font-semibold text-[var(--ink)]">Ready to read</div>
                <Field label="Where it came from (optional)" placeholder="For example: an officer at Harrow"
                  value={hint} onChange={(e) => setHint(e.target.value)} />
                <p className="m-0 text-[14px] text-[var(--ink-muted)]">
                  Keel reads it, then waits here for you to check it. Nothing goes on a client until you confirm.
                </p>
                <div className="mt-auto flex flex-wrap justify-end gap-2">
                  <Button onClick={reset}>Cancel</Button>
                  <Button variant="primary" onClick={process}><Icon name="sparkle" size={16} />Read screenshot</Button>
                </div>
              </div>
            </div>
          )}

          {/* Reading: each step, one under another */}
          {stage === 'processing' && (
            <div className="grid gap-4 p-5 sm:grid-cols-[140px_minmax(0,1fr)] sm:p-6">
              {staged && <img src={staged.preview} alt="" className="hidden max-h-40 w-full rounded-md border border-[var(--line)] bg-[var(--surface-2)] object-contain opacity-80 sm:block" />}
              <div className="min-w-0">
                <div className="text-[16px] font-semibold text-[var(--ink)]" aria-live="polite">{BIN_STEPS[Math.min(step, BIN_STEPS.length - 1)]}…</div>
                <ol className="m-0 mt-3 flex list-none flex-col gap-2.5 p-0">
                  {BIN_STEPS.map((label, i) => {
                    const state = i < step ? 'done' : i === step ? 'now' : 'todo';
                    return (
                      <li key={label} className="flex items-center gap-2.5 text-[14px]"
                        style={{ color: state === 'todo' ? 'var(--ink-muted)' : 'var(--ink)', fontWeight: state === 'now' ? 600 : 400 }}>
                        <span className="grid h-6 w-6 shrink-0 place-items-center rounded"
                          style={state === 'done'
                            ? { background: 'var(--accent)', color: 'var(--on-accent)' }
                            : state === 'now'
                              ? { background: 'var(--accent-soft)', color: 'var(--accent-ink)' }
                              : { boxShadow: 'inset 0 0 0 1.5px var(--line-strong)' }}>
                          {state === 'done' ? <Icon name="check" size={14} strokeWidth={2.6} /> : state === 'now' ? <Spinner size={14} /> : null}
                        </span>
                        <span className="min-w-0">
                          {label}
                          {i === 1 && state !== 'todo' && (
                            <span className="font-normal text-[var(--ink-muted)]">
                              {readBy === 'claude' ? ' with Claude' : ' on this device (the first time takes a little longer)'}
                            </span>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ol>
                <div className="mt-4 h-1.5 w-full overflow-hidden rounded bg-[var(--surface-2)]" role="progressbar"
                  aria-label="Reading the screenshot" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(stepsDone(step, within) * 100)}>
                  <div className="h-full rounded bg-[var(--accent)] transition-[width] duration-300" style={{ width: `${Math.max(4, Math.round(stepsDone(step, within) * 100))}%` }} />
                </div>
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Review queue */}
      {(n > 0 || openClient) && (
        <section id="bin-review" className="flex scroll-mt-[var(--land)] flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <h2 className="m-0 flex items-center gap-2 text-[20px] font-semibold text-[var(--ink)]">
                To review
                <span className="rounded px-2 py-0.5 text-[13px] font-semibold" style={{ background: 'var(--accent-soft)', color: 'var(--accent-ink)' }}>{n}</span>
              </h2>
              <p className="m-0 mt-0.5 text-[14px] text-[var(--ink-muted)]">{n > 0 ? 'Start one: their details, the homes they qualify for or why not, then the message.' : 'That was the last one.'}</p>
            </div>
            {n > 1 && (
              <Button onClick={() => setAsking(planOf())} busy={bulk !== null} disabled={!clientsLoaded || asking !== null}>
                {bulk ? `Saving ${bulk.done} of ${bulk.total}…` : 'Save several at once'}
              </Button>
            )}
          </div>
          {bulk && (
            <div className="h-1.5 w-full overflow-hidden rounded bg-[var(--surface-2)]" aria-hidden>
              <div className="h-full rounded bg-[var(--accent)] transition-[width] duration-300" style={{ width: `${Math.round((bulk.done / Math.max(1, bulk.total)) * 100)}%` }} />
            </div>
          )}
          {asking && <ConfirmPlan plan={asking} onGo={() => void confirmAll(asking.go)} onCancel={() => setAsking(null)} />}
          {thrown && (
            <div role="status" className="keel-rise flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-[14px] text-[var(--ink-muted)]">
              <span className="min-w-0 flex-1 basis-[160px]">{thrown.name} was discarded.</span>
              <button type="button" className="min-h-[36px] font-medium text-[var(--link)] hover:underline" onClick={() => updateItem.mutate({ id: thrown.id, status: 'review' }, { onSuccess: () => setThrown(null) })}>Put it back</button>
              <button type="button" aria-label="Close" onClick={() => setThrown(null)} className="grid h-9 w-9 place-items-center rounded hover:bg-[var(--surface-2)]"><Icon name="x" size={15} /></button>
            </div>
          )}
          {/* the one open, first; the rest wait under it */}
          {open && (openItem || open.client) && (
            <div ref={openRef} className="scroll-mt-[var(--land)] empty:hidden">
              {openItem ? (
                <ReviewCard
                  key={openItem.id}
                  itemId={openItem.id}
                  receivedAt={openItem.created_at}
                  sourceHint={openItem.source_hint}
                  imagePath={openItem.image_path}
                  extraction={openItem.extraction!}
                  matches={matchesOf.get(openItem.id) ?? openItem.matches}
                  twin={twins.get(openItem.id)}
                  kept={cardStates.current.get(openItem.id)}
                  onDone={() => { setOpen(null); refreshAfterConfirm(); }}
                  onSaved={(client, next) => { move({ client, homes: [], ...next }); refreshAfterConfirm(); }}
                  onClose={() => setOpen(null)}
                  onDiscard={() => discard(openItem)}
                  onStateChange={onCardState}
                />
              ) : openClient ? (
                <AfterSave key={openClient.id} applicant={openClient} open={open} move={move} onClose={() => setOpen(null)}
                  next={onward ? { name: nameOf(onward), start: () => start(onward.id) } : null} />
              ) : clientsLoaded && !clientsFetching ? null : <Card><div className="flex items-center gap-2 p-5 text-[15px] text-[var(--ink-muted)]"><Spinner />Opening them…</div></Card>}
            </div>
          )}
          {waiting.map((item) => (
            <BinRow key={item.id} extraction={item.extraction!} matches={matchesOf.get(item.id) ?? item.matches} receivedAt={item.created_at} sourceHint={item.source_hint} twin={twins.get(item.id)}
              onStart={() => start(item.id)} onDiscard={() => discard(item)} />
          ))}
        </section>
      )}

      {/* Nothing waiting */}
      {n === 0 && !openClient && stage === 'idle' && (
        <Card>
          <Empty icon={inbox.length ? 'check' : 'inbox'} title={inbox.length ? 'All checked' : 'Nothing here yet'}>
            {inbox.length
              ? "Nothing is waiting for you. New screenshots, enquiries and officers' emails wait here until someone checks them."
              : 'Paste your first screenshot, or the words of an enquiry, above. Keel reads it and waits for you to check it.'}
          </Empty>
        </Card>
      )}

      {/* Filed: notes in full, and what went to clients */}
      <BinFiled inbox={inbox} />

      <DiscardCleanup inbox={inbox} />
    </div>
  );
}

interface PlanLine { item: InboxItem; state: CardState; name: string; what: string }
interface Plan { go: PlanLine[]; stay: PlanLine[] }

/** Before several are confirmed at once: every name and what happens to it, and the ones left for you with why. */
function ConfirmPlan({ plan, onGo, onCancel }: { plan: Plan; onGo: () => void; onCancel: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); box.current?.focus({ preventScroll: true }); }, []);
  const list = (lines: PlanLine[]) => (
    <ul className="m-0 flex list-none flex-col p-0">
      {lines.map((l) => (
        <li key={l.item.id} className="flex flex-wrap items-baseline gap-x-2 border-b border-[var(--line)] py-1.5 text-[15px] last:border-b-0">
          <strong className="font-semibold text-[var(--ink)]">{l.name}</strong><span className="text-[14px] text-[var(--ink-muted)]">{l.what}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <Card className="keel-rise overflow-clip">
      <div ref={box} tabIndex={-1} role="group" aria-label="Check before you confirm" className="scroll-mt-[var(--land)] outline-none">
        <div className="grid gap-x-8 gap-y-5 p-5 sm:grid-cols-2 sm:p-6">
          <section>
            <h3 className="m-0 mb-1 text-[17px] font-semibold text-[var(--ink)]">{plan.go.length ? `These ${plan.go.length === 1 ? 'one' : plan.go.length} will be saved` : 'Nothing is ready to save'}</h3>
            {plan.go.length ? list(plan.go) : <p className="m-0 text-[15px] text-[var(--ink-muted)]">Each one below needs a look first.</p>}
          </section>
          {plan.stay.length > 0 && (
            <section>
              <h3 className="m-0 mb-1 text-[17px] font-semibold text-[var(--ink)]">{plan.stay.length === 1 ? 'This one stays' : `These ${plan.stay.length} stay`} for you to check</h3>
              {list(plan.stay)}
            </section>
          )}
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--line)] bg-[var(--surface-2)] px-5 py-3">
          <Button onClick={onCancel}>{plan.go.length ? 'Not now' : 'Close'}</Button>
          {plan.go.length > 0 && <Button variant="primary" onClick={onGo}><Icon name="check" size={16} strokeWidth={2.4} />Save {plan.go.length === 1 ? 'it' : `these ${plan.go.length}`}</Button>}
        </div>
      </div>
    </Card>
  );
}

/** Frees storage when an item is discarded — deletes the screenshot blob. */
function DiscardCleanup({ inbox }: { inbox: InboxItem[] }) {
  useEffect(() => {
    const orphans = inbox.filter((i) => i.status === 'discarded' && i.image_path);
    if (orphans.length === 0) return;
    const paths = orphans.map((i) => i.image_path!).filter(Boolean);
    void (async () => {
      const { error } = await supabase.storage.from('bin').remove(paths);
      if (!error) await supabase.from('inbox_items').update({ image_path: null }).in('id', orphans.map((o) => o.id));
    })();
  }, [inbox]);
  return null;
}
