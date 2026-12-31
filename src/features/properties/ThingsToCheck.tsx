import { useMemo, useState } from 'react';
import { Card, CardHeader } from '../../components/ui';
import { useWebsiteCount } from '../../lib/hooks';
import { websiteHomes } from '../../lib/counts';
import { recheckGroups } from '../../lib/recheck';
import { activeSettings } from '../../lib/settings';
import type { Property, Provider } from '../../lib/types';
import { OnWebsiteCard } from './OnWebsite';
import { RecheckCard } from './Recheck';

const homes = (n: number) => `${n} ${n === 1 ? 'home' : 'homes'}`;

/** On Properties: what the homes themselves need, on one line that opens. Said with its numbers while put away, in gold
 *  when a supplier has not confirmed a home for too long. */
export function ThingsToCheck({ properties, providers, onShow }: { properties: Property[]; providers: Provider[]; onShow: (reason: string, homes: Property[]) => void }) {
  const [open, setOpen] = useState(false);
  const feed = useWebsiteCount();
  const stale = useMemo(() => recheckGroups(properties, providers), [properties, providers]);
  const site = useMemo(() => websiteHomes(properties), [properties]);
  const available = site.on.length + site.off.reduce((s, g) => s + g.homes.length, 0);
  if (!available) return null;
  const toAsk = stale.reduce((s, g) => s + g.homes.length, 0);
  const longDays = activeSettings().availability.longDays;
  const late = longDays > 0 && stale.some((g) => g.oldestDays > longDays);
  const notShown = site.off.length ? available - (feed ?? site.on.length) : 0;
  const n = Number(toAsk > 0) + Number(notShown > 0);
  return (
    <div className="flex flex-col gap-3">
      <Card>
        <CardHeader icon={n ? 'clock' : 'check'} title={n === 0 ? 'Nothing to check' : `${n} ${n === 1 ? 'thing' : 'things'} to check`} open={open} onToggle={() => setOpen((v) => !v)}
          sub={n === 0 ? `Every available home is confirmed and on the website`
            : <>{toAsk > 0 && <span className={late ? 'font-medium text-[var(--gold-ink)]' : ''}>{homes(toAsk)} not confirmed for over a week</span>}{toAsk > 0 && notShown > 0 && ' · '}{notShown > 0 && `${homes(notShown)} not on the website`}</>} />
      </Card>
      {open && (<>
        <RecheckCard properties={properties} providers={providers} />
        <OnWebsiteCard properties={properties} onShow={onShow} />
      </>)}
    </div>
  );
}
