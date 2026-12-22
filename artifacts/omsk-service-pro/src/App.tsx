import { useEffect, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import {
  Route, Switch, useLocation, Router as WouterRouter,
} from 'wouter';
import {
  AnalyticsPage, AppFrame, CustomersPage, Dashboard, InventoryPage, LoginPage,
  MapPage, OrderDetailPage, OrdersPage, PublicOrderPage, RetentionPage, ServicesPage, Storefront, TeamPage,
} from './OspPages';
import { useGetOspPublicProfiles, useGetOspSession } from '@workspace/api-client-react';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 20_000 } },
});

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function StaffPage({ profileSlug, onProfile, children }: { profileSlug: string; onProfile: (slug: string) => void; children: ReactNode }) {
  const [location, setLocation] = useLocation();
  const session = useGetOspSession();
  const role = session.data?.user?.role;
  const workerRoute = location === '/map' || location === '/orders' || /^\/orders\/\d+$/.test(location);
  const forbiddenRoute = (role === 'worker' && !workerRoute)
    || (role === 'dispatcher' && ['/services', '/team'].includes(location));

  useEffect(() => {
    if (session.data && !session.data.authenticated) setLocation('/login');
    else if (role === 'worker' && forbiddenRoute) setLocation('/map');
    else if (role === 'dispatcher' && forbiddenRoute) setLocation('/dashboard');
  }, [forbiddenRoute, role, session.data, setLocation]);

  if (session.isLoading) return <main className="grid min-h-[60vh] place-items-center text-sm text-muted-foreground">Проверяем доступ…</main>;
  if (session.isError) return <main role="alert" className="grid min-h-[60vh] place-items-center text-sm text-destructive">Не удалось проверить доступ. Обновите страницу и попробуйте снова.</main>;
  if (!session.data?.authenticated || forbiddenRoute) return <main className="grid min-h-[60vh] place-items-center text-sm text-muted-foreground">Перенаправляем…</main>;
  return <AppFrame profileSlug={profileSlug} onProfile={onProfile}>{children}</AppFrame>;
}

function Router() {
  const { data: profiles } = useGetOspPublicProfiles();
  const [profileSlug, setProfileSlug] = useState(() => {
    try { return localStorage.getItem('osp-profile') || 'cleaning'; } catch { return 'cleaning'; }
  });
  useEffect(() => {
    if (profiles?.length && !profiles.some((profile) => profile.slug === profileSlug)) {
      setProfileSlug(profiles[0].slug);
      try { localStorage.setItem('osp-profile', profiles[0].slug); } catch { /* browser storage is optional */ }
    }
  }, [profiles, profileSlug]);
  const changeProfile = (slug: string) => {
    setProfileSlug(slug);
    try { localStorage.setItem('osp-profile', slug); } catch { /* browser storage is optional */ }
  };
  return <RoutedErrorBoundary>
    <Switch>
      <Route path="/" component={Storefront}/>
      <Route path="/login" component={LoginPage}/>
      <Route path="/dashboard"><StaffPage profileSlug={profileSlug} onProfile={changeProfile}><Dashboard profileSlug={profileSlug} onProfile={changeProfile}/></StaffPage></Route>
      <Route path="/board"><StaffPage profileSlug={profileSlug} onProfile={changeProfile}><OrdersPage profileSlug={profileSlug} board/></StaffPage></Route>
      <Route path="/orders"><StaffPage profileSlug={profileSlug} onProfile={changeProfile}><OrdersPage profileSlug={profileSlug}/></StaffPage></Route>
      <Route path="/orders/:id"><StaffPage profileSlug={profileSlug} onProfile={changeProfile}><OrderDetailPage/></StaffPage></Route>
      <Route path="/map"><StaffPage profileSlug={profileSlug} onProfile={changeProfile}><MapPage profileSlug={profileSlug}/></StaffPage></Route>
      <Route path="/customers"><StaffPage profileSlug={profileSlug} onProfile={changeProfile}><CustomersPage profileSlug={profileSlug}/></StaffPage></Route>
      <Route path="/team"><StaffPage profileSlug={profileSlug} onProfile={changeProfile}><TeamPage profileSlug={profileSlug}/></StaffPage></Route>
      <Route path="/services"><StaffPage profileSlug={profileSlug} onProfile={changeProfile}><ServicesPage profileSlug={profileSlug}/></StaffPage></Route>
      <Route path="/inventory"><StaffPage profileSlug={profileSlug} onProfile={changeProfile}><InventoryPage profileSlug={profileSlug}/></StaffPage></Route>
      <Route path="/retention"><StaffPage profileSlug={profileSlug} onProfile={changeProfile}><RetentionPage profileSlug={profileSlug}/></StaffPage></Route>
      <Route path="/analytics"><StaffPage profileSlug={profileSlug} onProfile={changeProfile}><AnalyticsPage profileSlug={profileSlug}/></StaffPage></Route>
      <Route path="/order/:token" component={PublicOrderPage}/>
      <Route component={NotFound}/>
    </Switch>
  </RoutedErrorBoundary>;
}

function App() {
  return <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
        <Router/>
      </WouterRouter>
      <Toaster/>
    </TooltipProvider>
  </QueryClientProvider>;
}

export default App;
