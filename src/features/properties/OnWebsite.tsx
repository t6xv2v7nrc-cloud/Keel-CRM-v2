import { useMemo, useState } from 'react';
import { Button, Card, CardHeader, Icon } from '../../components/ui';
import { useWebsiteCount } from '../../lib/hooks';
import { websiteHomes } from '../../lib/counts';
import type { Property } from '../../lib/types';

const homes = (n: number) => `${n} ${n === 1 ? 'home' : 'homes'}`;

/** On Properties: how many available homes keellettings.com is showing, and why the others are not. The figure is the
 *  website's own list (website_homes in the database); the reasons are that list's own rules. */
export function OnWebsiteCard({ properties, onShow }: { properties: Property[]; onShow: (reason: string, homes: Property[]) => void }) {
  const { on, off } = useMemo(() => websiteHomes(properties), [properties]);
  const feed = useWebsiteCount();
  const [open, setOpen] = useState<string | null>(null);
  const available = on.length + off.reduce((s, g) => s + g.homes.length, 0);
  if (!available) return null;
  const count = feed ?? on.length;
  return (
    <Card fold="properties.website" startsFolded>
      <CardHeader icon="globe" title={`On the website: ${count}`} help="website"
        sub={off.length ? `${homes(available - count)} available but not shown there` : 'Every available home is shown there'} />
      {off.length > 0 && (
        <ul className="m-0 flex list-none flex-col divide-y divide-[var(--line)] p-0">
          {off.map((g) => (
            <li key={g.reason} className="flex flex-col gap-2 px-4 py-3 sm:px-5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="min-w-0 flex-1 basis-[180px] text-[14px] text-[var(--ink)]"><strong>{g.homes.length}</strong> {g.reason.charAt(0).toLowerCase() + g.reason.slice(1)}</span>
                <Button className="min-h-0 px-3 py-1.5 text-[13px]" aria-expanded={open === g.reason} onClick={() => setOpen(open === g.reason ? null : g.reason)}>{open === g.reason ? 'Hide' : 'Which'}</Button>
                <Button className="min-h-0 px-3 py-1.5 text-[13px]" onClick={() => onShow(g.reason, g.homes)}><Icon name="list" size={14} />Show in the list</Button>
              </div>
              {open === g.reason && (
                <ul className="keel-rise m-0 flex list-none flex-col gap-1 rounded-lg bg-[var(--surface-2)] p-3 text-[13px] text-[var(--ink)]">
                  {g.homes.map((p) => <li key={p.id} className="[overflow-wrap:anywhere]">{p.address_line}</li>)}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
