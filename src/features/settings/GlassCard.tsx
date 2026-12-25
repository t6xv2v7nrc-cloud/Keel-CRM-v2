import { useState } from 'react';
import { Button, Card, CardHeader, Icon } from '../../components/ui';
import { deviceWantsSolid, GLASS_STANDARD, glassWords, readGlass, setGlass } from '../../lib/glass';

/** How see-through the glass is, on this device: it changes as you drag, with a busy page behind a small panel to judge it by. */
export function GlassCard() {
  const [n, setN] = useState(readGlass);
  const solid = deviceWantsSolid();
  const change = (v: number) => { setN(v); setGlass(v); };
  return (
    <Card id="look" fold="settings.look" startsFolded className="scroll-mt-[var(--land)]">
      <CardHeader icon="palette" title="Look" help="glass" sub={solid ? 'Solid, as your device asks' : `Glass: ${glassWords(n).toLowerCase()}`} />
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        <div aria-hidden className="relative isolate overflow-hidden rounded-lg border border-[var(--line)] p-4 sm:p-5" style={{ background: 'linear-gradient(120deg, #0A2342 0%, #1D60D9 46%, #8EBEF4 72%, #E3B23C 100%)' }}>
          <div className="absolute inset-0 -z-10 flex flex-col justify-between p-3 text-[13px] font-semibold leading-tight text-white">
            {['Flat 1, Sample Road · £1,200 pcm · Studio', '3 clients fit · Ready to send · Harrow', 'Viewing Tuesday at 2 · Reply owed today', 'Flat 2, Sample Road · £1,350 pcm · 1 bed'].map((l) => <span key={l} className="truncate">{l}</span>)}
          </div>
          <div className="keel-glass mx-auto flex max-w-[320px] items-center gap-3 rounded-xl p-3.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--note-bg)] text-[var(--note-fg)]"><Icon name="bell" size={16} /></span>
            <span className="min-w-0"><span className="block text-[15px] font-semibold text-[var(--ink)]">Glass looks like this</span><span className="block text-[13px] text-[var(--ink-muted)]">Pop-ups, sheets, cards and the bar</span></span>
          </div>
        </div>
        <label className="flex flex-col gap-2">
          <span className="flex items-center justify-between gap-3 text-[15px] font-medium text-[var(--ink)]">How see-through <span className="text-[13px] font-normal text-[var(--ink-muted)]">{solid ? 'Solid' : glassWords(n)}</span></span>
          <input type="range" min={0} max={100} step={5} value={n} disabled={solid} onChange={(e) => change(Number(e.target.value))} aria-valuetext={glassWords(n)}
            className="keel-range h-10 w-full cursor-pointer disabled:cursor-not-allowed disabled:opacity-50" />
          <span className="flex justify-between text-[13px] text-[var(--ink-muted)]"><span>More tinted</span><span>Clearer</span></span>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <p className="m-0 min-w-0 flex-1 basis-[240px] text-[13px] text-[var(--ink-muted)]">
            {solid ? 'Your device is set to less transparency or more contrast, so Keel keeps every panel solid.' : 'Only on this device, straight away. The long lists stay solid, so they are easy to read.'}
          </p>
          {!solid && n !== GLASS_STANDARD && <Button className="min-h-0 px-3 py-1.5 text-[13px]" onClick={() => change(GLASS_STANDARD)}>Back to standard</Button>}
        </div>
      </div>
    </Card>
  );
}
