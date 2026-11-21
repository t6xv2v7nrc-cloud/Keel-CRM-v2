// Placeholders in the team's message wordings. Client messages were written {first name} and provider and invoice
// messages {client_first_name}; either spelling now works everywhere (a space or an underscore, any case, spaces
// inside the braces allowed), so a wording copied from one box to another still fills in.

/** The pattern for one placeholder, whichever way it is written: placeholder('first name') finds {first name},
 *  {First_Name} and { first name }. */
export function placeholder(name: string): RegExp {
  const words = name.trim().split(/[\s_]+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`\\{\\s*${words.join('[\\s_]+')}\\s*\\}`, 'gi');
}

/** The key a placeholder is looked up by: "First name" and "first_name" are both "first_name". */
export const placeholderKey = (k: string) => k.trim().toLowerCase().replace(/[\s_]+/g, '_');

/** Fills every {placeholder} from vars (keys written with underscores). One with no value is left as it was, so a
 *  mistyped one shows in the message instead of vanishing. */
export function fillTemplate(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\s*([a-z][a-z_ ]*?)\s*\}/gi, (m, k: string) => vars[placeholderKey(k)] ?? m);
}
