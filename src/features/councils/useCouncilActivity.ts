import { useMemo } from 'react';
import { councilActivity, elsewhere, mailerResults, unlistedAddresses } from '../../lib/councilActivity';
import { nominationsFrom } from '../../lib/mailer';
import { useApplicants, useCouncilMail, useCouncilSchemes, useOfficers, useOfficerSends, useProperties } from '../../lib/hooks';

/** Every council with how things stand, and the emails behind it, worked out once for the page. */
export function useCouncilActivity() {
  const { mail, ready, loading } = useCouncilMail();
  const { officers, loading: officersLoading } = useOfficers();
  const sends = useOfficerSends();
  const { data: applicants } = useApplicants();
  const { data: properties } = useProperties();
  const { schemes } = useCouncilSchemes();
  const councils = useMemo(() => councilActivity({
    mail, officers, applicants: applicants ?? [], properties: properties ?? [], sends, schemes, nominatedFromClients: nominationsFrom(applicants ?? []),
  }), [mail, officers, applicants, properties, sends, schemes]);
  const unlisted = useMemo(() => unlistedAddresses(mail, officers), [mail, officers]);
  const results = useMemo(() => mailerResults(mail), [mail]);
  const others = useMemo(() => elsewhere(mail, officers), [mail, officers]);
  return { councils, unlisted, results, others, mail, ready, loading: loading || officersLoading || !applicants || !properties };
}
export type CouncilData = ReturnType<typeof useCouncilActivity>;
