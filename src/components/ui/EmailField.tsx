import { useState } from 'react';
import type { InputHTMLAttributes } from 'react';
import { Field } from './Field';
import { emailProblem, isEmail, meantEmail } from '../../lib/email';

/** An email box that says when the address cannot be right, and puts it right in one tap when it can tell what was
 *  meant. Quiet while someone is still typing it. */
export function EmailField({ value, onChange, label = 'Email', hint, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string; onChange: (v: string) => void; label?: string; hint?: string;
}) {
  const [typing, setTyping] = useState(false);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Field {...rest} label={label} type="email" inputMode="email" autoCapitalize="none" spellCheck={false} value={value} hint={hint}
        onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} onChange={(e) => onChange(e.target.value)} />
      {!typing && <EmailProblem value={value} onFix={onChange} />}
    </div>
  );
}

/** What is wrong with an address, with the likely right one a tap away. Nothing when it is fine or blank. */
export function EmailProblem({ value, onFix, onKeep }: { value: string | null | undefined; onFix?: (v: string) => void; /** saves it as it is, on purpose */ onKeep?: () => void }) {
  const wrong = emailProblem(value);
  if (!wrong) return null;
  const meant = meantEmail(value);
  return (
    <span className="flex flex-wrap items-center gap-x-2 text-[13px]" style={{ color: 'var(--note-fg)' }} role="note">
      <span className="min-w-0 [overflow-wrap:anywhere]">{isEmail(value) || !meant ? wrong : `This is not an email address. ${wrong}`}</span>
      {meant && onFix && (
        <button type="button" onClick={() => onFix(meant)} className="min-h-[32px] rounded font-semibold text-[var(--link)] underline underline-offset-4">Use it</button>
      )}
      {onKeep && <button type="button" onClick={onKeep} className="min-h-[32px] rounded font-semibold text-[var(--link)] underline underline-offset-4">Keep as typed</button>}
    </span>
  );
}
