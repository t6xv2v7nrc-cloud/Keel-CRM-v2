// Asking a provider for homes somewhere Keel is short, from the map on Properties: pick who, and it opens in WhatsApp for you to
// send. Nothing is sent by itself, and nothing about a client is in it. The wording is in Team settings, Requests to providers.

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon, MAIN_BUTTON, useToast } from '../../components/ui';
import { useLogAsked, usePeople, useProviders } from '../../lib/hooks';
import { askForHomes, HOMES_WANTED } from '../../lib/requests';
import { waLink } from '../../lib/whatsapp';

export function AskForHomes({ where, size, onClose }: { where: string; size: keyof typeof HOMES_WANTED; onClose: () => void }) {
  const { providers } = useProviders();
  const { myName } = usePeople();
  const log = useLogAsked();
  const { toast } = useToast();
  const able = providers.filter((p) => p.active && p.whatsapp);
  const mute = providers.filter((p) => p.active && !p.whatsapp).length;
  const [who, setWho] = useState<string | null>(null);
  const [asked, setAsked] = useState<ReadonlySet<string>>(new Set());
  const provider = able.find((p) => p.id === who) ?? able[0];
  const what = `${HOMES_WANTED[size]} in ${where}`;
  const message = provider ? askForHomes({ provider, size, where, myName }) : '';
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); from?.focus?.(); };
  }, [onClose]);

  // opened in WhatsApp for a person to send. Who is picked stays as it is: the link is followed after this runs
  const open = () => {
    if (!provider) return;
    log.mutate({ provider, what }, { onError: (e) => toast(`Not kept on their timeline: ${(e as Error).message}`, 'danger') });
    setAsked((s) => new Set(s).add(provider.id));
    setWho(provider.id);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--scrim)] sm:items-center sm:p-4" onClick={onClose}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Ask providers for ${what}`} onClick={(e) => e.stopPropagation()}
        className="keel-float flex max-h-[92vh] w-full flex-col overflow-hidden rounded-lg outline-none sm:max-w-[520px]">
        <div className="flex items-start gap-3 border-b border-[var(--line)] px-5 py-4">
          <div className="min-w-0 flex-1">
            <h2 className="m-0 text-[18px] font-semibold text-[var(--text)]">Ask providers for homes</h2>
            <p className="m-0 text-[14px] text-[var(--quiet)]">{what.charAt(0).toUpperCase() + what.slice(1)}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 grid h-11 w-11 shrink-0 place-items-center rounded-md text-[var(--quiet)] hover:bg-[var(--soft)]"><Icon name="x" size={18} /></button>
        </div>
        <div className="flex flex-col gap-5 overflow-y-auto px-5 py-4">
          {able.length === 0 ? (
            <p className="m-0 text-[15px] text-[var(--text)]">No provider has a WhatsApp number yet. <Link to="/settings?tab=providers" onClick={onClose} className="text-[var(--action)] underline">Add one in Settings, Providers</Link>.</p>
          ) : (<>
            <div role="radiogroup" aria-label="Who to ask" className="flex flex-wrap gap-2">
              {able.map((p) => {
                const on = p.id === provider?.id;
                return (
                  <button key={p.id} type="button" role="radio" aria-checked={on} onClick={() => setWho(p.id)} title={p.name}
                    className={`inline-flex min-h-[44px] items-center gap-1.5 rounded border px-3 text-[15px] font-medium text-[var(--text)] ${on ? 'border-[var(--text)] bg-[var(--picked)]' : 'border-[var(--edge)] bg-[var(--card)]'}`}>
                    {p.tag}{asked.has(p.id) && <span className="text-[13px] font-normal text-[var(--quiet)]">opened</span>}
                  </button>
                );
              })}
            </div>
            {mute > 0 && <p className="m-0 -mt-3 text-[13px] text-[var(--quiet)]">{mute} more {mute === 1 ? 'has' : 'have'} no WhatsApp number in Settings.</p>}
            <div className="whitespace-pre-wrap border-l-2 border-[var(--edge)] pl-4 text-[15px] leading-relaxed text-[var(--text)]">{message}</div>
          </>)}
        </div>
        {provider?.whatsapp && (
          <div className="flex flex-col gap-2 border-t border-[var(--line)] px-5 py-3">
            <a href={waLink(provider.whatsapp, message)} target="_blank" rel="noreferrer" onClick={open} className={MAIN_BUTTON}><Icon name="chat" size={17} />Open WhatsApp to {provider.tag}</a>
            <p className="m-0 text-center text-[13px] text-[var(--quiet)]">You press send. The wording is in Team settings.</p>
          </div>
        )}
      </div>
    </div>
  );
}
