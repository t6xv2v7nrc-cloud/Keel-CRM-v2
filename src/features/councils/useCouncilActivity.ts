import { useEffect, useMemo, useState } from 'react';
import { councilActivity, councilsWaiting, elsewhere, mailerResults, RECENT_DAYS, unlistedAddresses } from '../../lib/councilActivity';
import { nominationsFrom } from '../../lib/mailer';
import { useApplicants, useCouncilMail, useCouncilSchemes, useOfficers, useOfficerSends, useOutlook, useOutlookState, useProperties, useRecentCouncilMail } from '../../lib/hooks';

/** Every council with how things stand, and the emails behind it, worked out once for the page. */
export function useCouncilActivity() {
  const { mail, loaded, loading } = useCouncilMail();
  const { officers, loading: officersLoading } = useOfficers();
  const sends = useOfficerSends();
  const { data: applicants, isLoading: clientsLoading } = useApplicants();
  const { data: properties, isLoading: homesLoading } = useProperties();
  const { schemes } = useCouncilSchemes();
  const councils = useMemo(() => councilActivity({
    mail, officers, applicants: applicants ?? [], properties: properties ?? [], sends, schemes, nominatedFromClients: nominationsFrom(applicants ?? []),
  }), [mail, officers, applicants, properties, sends, schemes]);
  const unlisted = useMemo(() => unlistedAddresses(mail, officers), [mail, officers]);
  const results = useMemo(() => mailerResults(mail), [mail]);
  const others = useMemo(() => elsewhere(mail, officers), [mail, officers]);
  return { councils, unlisted, results, others, mail, loaded, loading: loading || officersLoading || clientsLoading || homesLoading };
}
export type CouncilData = ReturnType<typeof useCouncilActivity>;

/** With Outlook not connected (or not readable), who wrote last is only as good as the newest email Keel has seen: the
 *  day that was ("never" with none), or null when it is up to date. */
export function useAsOf(data: CouncilData): string | null {
  const { account, checking } = useOutlook();
  const reading = useOutlookState();
  const newest = useMemo(() => data.mail.reduce((m, r) => (r.at > m ? r.at : m), ''), [data.mail]);
  const old = data.loaded && !checking && (!account || (!!reading && !reading.ok)) && Date.now() - Date.parse(newest || '2000-01-01') > 2 * 86_400_000;
  return old ? newest || 'never' : null;
}

/** How many councils wrote last and are waiting, for More on every page: read once the page itself is up. */
export function useCouncilsWaiting(): number {
  const [later, setLater] = useState(false);
  useEffect(() => { const t = window.setTimeout(() => setLater(true), 2000); return () => window.clearTimeout(t); }, []);
  const mail = useRecentCouncilMail(RECENT_DAYS, later);
  const { officers } = useOfficers();
  const sends = useOfficerSends();
  return useMemo(() => councilsWaiting(mail, officers, sends), [mail, officers, sends]);
}
