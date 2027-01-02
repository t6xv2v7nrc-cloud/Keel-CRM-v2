import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { mayAskAgain } from './lib/loadProblem';
import { supabase } from './lib/supabase';
import { AuthGate, Opening } from './features/auth/AuthGate';
import { useAccess } from './features/auth/session';
import { ToastProvider } from './components/ui/Toast';

// The sign-in page stays light: everything behind it is fetched once somebody is signed in
const loadShell = () => import('./Shell');
const Shell = lazy(loadShell);
const HomesOnly = lazy(() => import('./features/auth/HomesOnly'));
void supabase.auth.getSession().then(({ data }) => { if (data.session) void loadShell().catch(() => { /* asked for again below */ }); });

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1, retryOnMount: (q) => mayAskAgain(q.state.errorUpdatedAt) } },
});
// Whoever signs in on this device next must not be shown as the last person, or see what they had open
supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_IN') void queryClient.invalidateQueries({ queryKey: ['session-user'] });
  if (event === 'SIGNED_OUT') queryClient.clear();
});

/** Someone new gets the homes and nothing else (0050); everyone the owner has trusted with clients gets Keel. */
const Inside = () => (useAccess().homesOnly ? <HomesOnly /> : <Shell />);

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route
              path="*"
              element={
                <AuthGate>
                  <Suspense fallback={<Opening />}>
                    <Inside />
                  </Suspense>
                </AuthGate>
              }
            />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
}
