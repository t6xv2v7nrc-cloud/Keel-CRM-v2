import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Avatar, Help, Icon, useToast } from '../../components/ui';
import { usePatchMySettings, useSettings } from '../../lib/hooks';
import { CLIENT_COLOURS, colourHex, colourKey, colourName, SHADING_WORDS, shadingOf } from '../../lib/clientColours';
import type { ColourInUse, Shading } from '../../lib/clientColours';
import type { Applicant } from '../../lib/types';

const WIDTH = 248;

/** The colours, in a small panel under whatever opened it: the owner's own way of picking clients out on the Pipeline. Each
 *  person keeps their own (personal setting `clientColours`). */
function ColourPanel({ applicant, button, onClose }: { applicant: Pick<Applicant, 'id' | 'full_name'>; button: RefObject<HTMLButtonElement>; onClose: () => void }) {
  const { settings } = useSettings();
  const patch = usePatchMySettings();
  const { toast } = useToast();
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const own = useRef<HTMLInputElement>(null);
  const key = colourKey(settings.clientColours[applicant.id]);
  const first = applicant.full_name.trim().split(/\s+/)[0] || 'this client';
  const [nameDraft, setNameDraft] = useState('');

  const failed = (e: unknown) => toast(`Could not save the colour: ${(e as Error).message}`, 'danger');
  const pick = (k: string | null) => {
    patch.mutate((s) => {
      const next = { ...s.clientColours };
      if (k) next[applicant.id] = k; else delete next[applicant.id];
      return { clientColours: next };
    }, { onError: failed });
  };
  const saveName = (k: string, words: string) => {
    const clean = words.trim().slice(0, 40);
    if ((settings.colourNames[k] ?? '') === clean) return;
    patch.mutate((s) => {
      const next = { ...s.colourNames };
      if (clean) next[k] = clean; else delete next[k];
      return { colourNames: next };
    }, { onError: failed });
  };

  useEffect(() => { setNameDraft(key ? settings.colourNames[key] ?? '' : ''); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // the panel sits under the initials (above them near the bottom of the screen) and follows them as the page scrolls,
  // so an iPhone's keyboard opening for the colour's name never shuts it
  const place = () => {
    if (!button.current) return;
    const r = button.current.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) { onClose(); return; }
    const left = Math.min(Math.max(8, r.left - 6), window.innerWidth - WIDTH - 8);
    const height = panel.current?.offsetHeight ?? 240;
    const below = r.bottom + 8;
    setPos({ left, top: below + height > window.innerHeight - 8 ? Math.max(8, r.top - height - 8) : below });
  };
  useLayoutEffect(place, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const close = onClose;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !button.current?.contains(t)) close();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { close(); button.current?.focus(); } };
    let frame = 0;
    const follow = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(place); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', follow);
    window.addEventListener('scroll', follow, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', follow);
      window.removeEventListener('scroll', follow, true);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // a colour of their own is saved once it is chosen, not on every step of dragging through the picker
  useEffect(() => {
    const el = own.current;
    if (!el) return;
    const chosen = () => pick(colourKey(el.value));
    el.addEventListener('change', chosen);
    return () => el.removeEventListener('change', chosen);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const custom = key && !CLIENT_COLOURS.some((c) => c.key === key) ? key : null;

  return createPortal(
    <div ref={panel} role="dialog" aria-label={`Colour for ${first}`}
      style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, width: WIDTH }}
      className="keel-rise fixed z-[60] max-w-[calc(100vw-16px)] keel-float rounded-xl p-3.5 text-left">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[14px] font-semibold text-[var(--text)]">Colour for {first}</span>
        <button type="button" onClick={() => onClose()} aria-label="Close colours"
          className="-mr-1 grid h-8 w-8 place-items-center rounded-md text-[var(--quiet)] hover:bg-[var(--soft)] hover:text-[var(--text)]"><Icon name="x" size={15} /></button>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2.5">
        {CLIENT_COLOURS.map((c) => {
          const on = key === c.key;
          const label = colourName(c.key, settings.colourNames);
          return (
            <button key={c.key} type="button" onClick={() => pick(on ? null : c.key)} aria-pressed={on} aria-label={label} title={label}
              className="grid h-11 w-11 place-items-center justify-self-center rounded transition-transform hover:scale-105"
              style={{ background: c.hex, boxShadow: on ? `0 0 0 2px var(--card), 0 0 0 4px ${c.hex}` : 'inset 0 0 0 1px rgba(0,0,0,0.08)' }}>
              {on && <Icon name="check" size={18} strokeWidth={2.6} className="text-white" />}
            </button>
          );
        })}
      </div>
      <label className="mt-3 flex min-h-[40px] cursor-pointer items-center justify-between gap-2 rounded-md border border-[var(--line)] px-2.5 text-[13px] text-[var(--text)] hover:bg-[var(--soft)]">
        <span className="inline-flex items-center gap-2">
          <Icon name="palette" size={15} className="text-[var(--quiet)]" />
          {custom ? 'Your own colour' : 'Pick your own colour'}
        </span>
        <input ref={own} type="color" defaultValue={custom ?? '#1d60d9'} aria-label="Pick your own colour"
          className="h-7 w-9 cursor-pointer rounded border-0 bg-transparent p-0" />
      </label>
      {key && (
        <>
          <label className="mt-3 flex flex-col gap-1 text-[12px] font-medium text-[var(--quiet)]">
            What this colour means to you
            <input value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} maxLength={40}
              onBlur={() => saveName(key, nameDraft)} onKeyDown={(e) => { if (e.key === 'Enter') { saveName(key, nameDraft); (e.target as HTMLInputElement).blur(); } }}
              placeholder={`e.g. Ready to sign (now "${colourName(key)}")`}
              className="min-h-[38px] rounded-md border border-[var(--edge)] bg-[var(--card)] px-2.5 text-[14px] font-normal text-[var(--text)] outline-none focus:border-[var(--action)]" />
          </label>
          <button type="button" onClick={() => { pick(null); onClose(); }}
            className="mt-2 text-[13px] font-medium text-[var(--action)] hover:underline">Remove {first}'s colour</button>
        </>
      )}
      <p className="m-0 mt-2.5 text-[12px] leading-snug text-[var(--quiet)]">Only you see your colours.</p>
    </div>,
    document.body,
  );
}

/** A client's initials, tinted in the colour this person gave them. Tapping them opens the colours. */
export function ColourAvatar({ applicant, size = 34, accent = false }: {
  applicant: Pick<Applicant, 'id' | 'full_name'>; size?: number; accent?: boolean;
}) {
  const { settings } = useSettings();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const key = colourKey(settings.clientColours[applicant.id]);
  const hex = colourHex(key);
  const first = applicant.full_name.trim().split(/\s+/)[0] || 'this client';
  return (
    <>
      <button ref={button} type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog"
        aria-label={hex ? `${first}'s colour: ${colourName(key!, settings.colourNames)}. Change it` : `Give ${first} a colour`}
        title={hex ? `${colourName(key!, settings.colourNames)}: tap to change` : 'Tap to give them a colour'}
        className="group relative shrink-0 rounded-full outline-offset-2">
        <Avatar name={applicant.full_name} size={size} accent={accent} colour={hex} />
        <span aria-hidden className={`absolute -bottom-0.5 -right-0.5 grid place-items-center rounded border border-[var(--edge)] bg-[var(--card)] text-[var(--quiet)] transition-opacity ${
          open ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'}`}
          style={{ width: Math.max(16, Math.round(size * 0.42)), height: Math.max(16, Math.round(size * 0.42)) }}>
          <Icon name="palette" size={Math.max(10, Math.round(size * 0.28))} />
        </span>
      </button>
      {open && <ColourPanel applicant={applicant} button={button} onClose={() => setOpen(false)} />}
    </>
  );
}

/** On a client's own page: a square of their colour by the name, when they have one. "Give them a colour", under More,
 *  opens the same colours ("keel:colour"). */
export function ColourMark({ applicant }: { applicant: Pick<Applicant, 'id' | 'full_name'> }) {
  const { settings } = useSettings();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const key = colourKey(settings.clientColours[applicant.id]);
  const hex = colourHex(key);
  useEffect(() => {
    const on = (e: Event) => { if ((e as CustomEvent<string>).detail === applicant.id) setOpen(true); };
    window.addEventListener('keel:colour', on);
    return () => window.removeEventListener('keel:colour', on);
  }, [applicant.id]);
  if (!hex && !open) return null;
  const name = hex ? colourName(key!, settings.colourNames) : null;
  return (
    <>
      <button ref={button} type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog"
        aria-label={name ? `Their colour: ${name}. Change it` : 'Pick a colour'} title={name ? `${name}: tap to change` : undefined} className="grid h-8 w-8 place-items-center rounded-md hover:bg-[var(--soft)]">
        <span aria-hidden className={`h-4 w-4 ${hex ? '' : 'border border-dashed border-[var(--edge)]'}`} style={hex ? { background: hex } : undefined} />
      </button>
      {open && <ColourPanel applicant={applicant} button={button} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The colours in use above the Pipeline's list, with how many have each. Tapping one shows only those clients. */
export function ColourLegend({ colours, active, onPick }: { colours: ColourInUse[]; active: string; onPick: (key: string) => void }) {
  if (colours.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
      <span className="inline-flex items-center gap-1 text-[var(--quiet)]"><Icon name="palette" size={14} />Your colours</span>
      {colours.map((c) => {
        const on = active === c.key;
        return (
          <button key={c.key} type="button" onClick={() => onPick(on ? 'any' : c.key)} aria-pressed={on}
            title={on ? 'Show everyone again' : `Show only ${c.name}`}
            className="inline-flex min-h-[32px] items-center gap-1.5 rounded border px-2.5 py-0.5 transition-colors"
            style={{
              borderColor: on ? c.hex : 'var(--edge)',
              background: on ? `color-mix(in srgb, ${c.hex} 16%, var(--card))` : 'var(--card)',
              color: 'var(--text)',
            }}>
            <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: c.hex }} />
            {c.name}
            <span className="tabular-nums text-[var(--quiet)]">{c.count}</span>
          </button>
        );
      })}
      <Help topic="pipelineColours" />
    </div>
  );
}

/** How the Pipeline's rows are shaded, for this person: how hot, how new, or not at all. */
export function ShadeSelect() {
  const { settings } = useSettings();
  const patch = usePatchMySettings();
  const mode = shadingOf(settings.pipelineShading);
  return (
    <label className="inline-flex items-center gap-1.5 text-[var(--quiet)]">
      Shade
      <select value={mode} onChange={(e) => { const v = shadingOf(e.target.value); patch.mutate(() => ({ pipelineShading: v })); }}
        aria-label="Shade the rows by" className="h-8 rounded-md border border-[var(--edge)] bg-[var(--card)] px-1.5 text-[13px] text-[var(--text)]">
        {(Object.keys(SHADING_WORDS) as Shading[]).map((k) => <option key={k} value={k}>{SHADING_WORDS[k]}</option>)}
      </select>
    </label>
  );
}
