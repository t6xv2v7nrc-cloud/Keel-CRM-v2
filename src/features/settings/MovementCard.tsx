import { Button, Card, CardHeader, Tabs, useToast } from '../../components/ui';
import { isStill, moneyIn } from '../../lib/momentNow';
import { seesFinances } from '../../lib/moneyIn';
import { EVERY_MOMENT, MOMENTS, MOVEMENTS } from '../../lib/moments';
import type { Moment, Movement } from '../../lib/moments';
import { useAccess } from '../auth/session';
import { Row } from './pieces';

const MEANS: Record<Movement, string> = {
  full: 'Lines between tabs, and every drawing below.',
  small: 'Only the small things: the red numbers and the drawings on pop-ups.',
  off: 'No lines and no drawings. The red numbers stay, without moving.',
};
const SHOWN: Record<Exclude<Moment, 'paid'>, string> = {
  moved: 'A client has moved in', viewing: 'A viewing is booked', client: 'Someone new in the Bin', reply: 'An officer wrote back', done: 'All done today',
};

/** My settings: how much is drawn and moves for this person, with each drawing to look at. Showing one changes nothing. */
export function MovementCard({ movement, onPick }: { movement: Movement; onPick: (m: Movement) => void }) {
  const { toast } = useToast();
  const { door } = useAccess();
  const show = (m: Moment) => (m === 'paid' ? moneyIn(seesFinances(door?.access) ? 1400 : null, true)
    : toast(`${SHOWN[m]}. This is only to show you: nothing has changed.`, 'success', { draw: m, shown: true }));
  return (
    <Card id="movement" fold="settings.movement" startsFolded className="scroll-mt-[var(--land)]">
      <CardHeader title="Pen and movement" sub="Lines between tabs, and the drawings" help="movement" />
      <div className="flex flex-col gap-5 p-5">
        <Row title="Movement" text={MEANS[movement]}>
          <Tabs label="Movement" small value={movement} options={MOVEMENTS} onPick={onPick} />
        </Row>
        {isStill() && <p className="keel-note m-0 text-[14px]">Reduce Motion is on for this phone or computer, so nothing moves: each drawing is simply there, finished.</p>}
        <ul className="m-0 flex list-none flex-col p-0" aria-label="The drawings">
          {EVERY_MOMENT.map((m) => (
            <li key={m} className="flex items-center gap-4 border-t border-[var(--line)] py-3">
              <span className="min-w-0 flex-1">
                <span className="block text-[15.5px] font-semibold text-[var(--text)]">{MOMENTS[m].label}</span>
                <span className="block text-[14px] text-[var(--quiet)]">{MOMENTS[m].when}</span>
              </span>
              <Button className="min-h-0 shrink-0 px-3 py-1.5 text-[14px]" aria-label={`Show me ${MOMENTS[m].label}`} onClick={() => show(m)}>Show me</Button>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
