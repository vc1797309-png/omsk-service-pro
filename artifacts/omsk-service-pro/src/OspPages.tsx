import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Link, useLocation, useParams } from 'wouter';
import { useForm } from 'react-hook-form';
import { useQueryClient } from '@tanstack/react-query';
import {
  Activity, ArrowDownLeft, ArrowRight, ArrowUpRight, BadgeCheck, Banknote,
  BarChart3, Bell, Box, CalendarDays, Check, ChevronDown, ChevronRight,
  CircleAlert, ClipboardList, Droplets, ExternalLink, FileDown,
  Filter, HardHat, Home, ImagePlus, LogOut, MapPin, Menu, Package,
  Phone, Plus, Search, ShieldCheck, Sparkles, Truck, Users,
  Wallet, Wrench, X,
} from 'lucide-react';
import { MapContainer, Marker, Polyline, Popup, TileLayer } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import {
  getGetOspActivitiesQueryKey, getGetOspAnalyticsQueryKey, getGetOspCustomersQueryKey,
  getGetOspDashboardQueryKey, getGetOspFileQueryKey, getGetOspInventoryQueryKey,
  getGetOspOrderQueryKey, getGetOspOrdersQueryKey, getGetOspPublicOrderQueryKey,
  getGetOspOrderChecklistQueryKey, getGetOspProfilesQueryKey, getGetOspPublicProfilesQueryKey, getGetOspRetentionQueryKey, getGetOspRouteSheetQueryKey,
  getGetOspSessionQueryKey, getGetOspTeamQueryKey, getGetOspTodayRouteQueryKey, getGetOspDailyRoutePdfQueryKey,
  getGetOspWarrantyPdfQueryKey, getGetOspWaybillPdfQueryKey, getGetOspWorkActQueryKey, useCalculateOspPublicEstimate,
  useCreateOspCustomer, useCreateOspInventoryMovement, useCreateOspOrder,
  useCreateOspPublicBooking, useCreateOspTrackingLink, useGetOspActivities,
  useGetOspAnalytics, useGetOspCustomers, useGetOspDashboard, useGetOspDemoInfo,
  useGetOspFile, useGetOspInventory, useGetOspOrder, useGetOspOrders,
  useGetOspOrderChecklist, useGetOspProfiles, useGetOspPublicOrder, useGetOspPublicProfiles,
  useGetOspDailyRoutePdf, useGetOspRetention, useGetOspRouteSheet, useGetOspSession, useGetOspTeam,
  useGetOspTodayRoute, useGetOspWarrantyPdf, useGetOspWaybillPdf, useGetOspWorkAct, useLoginOsp, useLogoutOsp,
  useLoginOspDemo,
  useMarkOspOrderPayment, useUpdateOspOrder, useUpdateOspTeamMember,
  useUpdateOspOrderChecklist, useUpdateOspService, useUploadOspOrderPhoto,
} from '@workspace/api-client-react';
import type { OspCalculationParameters, OspIndustry, OspOrder, OspOrderStatus, OspPublicProfile, OspService } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';

const BASE = import.meta.env.BASE_URL;
const industryNames: Record<OspIndustry, string> = {
  cleaning: 'Клининг', water: 'Вода 19 л', windows: 'Окна и климат', cargo: 'Груз и материалы',
};
const industryGlyph: Record<OspIndustry, typeof Sparkles> = {
  cleaning: Sparkles, water: Droplets, windows: Wrench, cargo: Truck,
};
const navItems = [
  { href: '/dashboard', label: 'Обзор', icon: Home },
  { href: '/board', label: 'Диспетчерская', icon: ClipboardList },
  { href: '/orders', label: 'Заказы', icon: Box },
  { href: '/map', label: 'Маршрут', icon: MapPin },
  { href: '/customers', label: 'Клиенты', icon: Users },
  { href: '/team', label: 'Команда', icon: HardHat },
  { href: '/services', label: 'Услуги и цены', icon: BadgeCheck },
  { href: '/inventory', label: 'Склад', icon: Package },
  { href: '/retention', label: 'Повторные', icon: Bell },
  { href: '/analytics', label: 'Аналитика', icon: BarChart3 },
];
const statuses: OspOrderStatus[] = ['new', 'confirmed', 'assigned', 'on_way', 'in_progress', 'completed', 'cancelled'];
const statusTitle: Record<OspOrderStatus, string> = {
  new: 'Новый', confirmed: 'Подтверждён', assigned: 'Назначен', on_way: 'В пути',
  in_progress: 'В работе', completed: 'Завершён', cancelled: 'Отменён',
};
const rub = (value?: number) => `${Math.round(value || 0).toLocaleString('ru-RU')} ₽`;
const dateLabel = (value?: string | null) => value ? new Date(value).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Время не назначено';
const imageUrl = (path?: string) => {
  if (!path) return `${BASE}images/hero-cleaning.webp`;
  if (path.startsWith('http')) return path;
  const clean = path.replace(/^\/+/, '');
  return `${BASE}${clean.startsWith('images/') ? clean : clean.startsWith('hero-') ? `images/${clean}` : clean}`;
};
const asHsl = (hex: string, fallback: string) => {
  const normalized = /^#([0-9a-f]{6})$/i.exec(hex)?.[1];
  if (!normalized) return fallback;
  const r = parseInt(normalized.slice(0, 2), 16) / 255;
  const g = parseInt(normalized.slice(2, 4), 16) / 255;
  const b = parseInt(normalized.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b); const min = Math.min(r, g, b); const delta = max - min;
  let h = 0; let s = 0; const l = (max + min) / 2;
  if (delta) {
    s = delta / (1 - Math.abs(2 * l - 1));
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return `${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
};
const industryColors: Record<OspIndustry, [string, string]> = {
  cleaning: ['#26685c', '#e4b94f'], water: ['#196a89', '#8ecde0'],
  windows: ['#5d668e', '#d9a878'], cargo: ['#a15436', '#e4b854'],
};
const omskDistricts = ['Центральный округ', 'Кировский округ', 'Советский округ', 'Октябрьский округ', 'Ленинский округ'];
const storefrontShowcases: Record<string, {
  beforeImage: string;
  afterImage: string;
  beforeAlt: string;
  afterAlt: string;
  beforeLabel: string;
  afterLabel: string;
}> = {
  cleaning: {
    beforeImage: 'images/cleaning-sofa-before.webp',
    afterImage: 'images/cleaning-sofa-after.webp',
    beforeAlt: 'Светлый диван до химчистки',
    afterAlt: 'Светлый диван после химчистки',
    beforeLabel: 'До химчистки',
    afterLabel: 'После химчистки',
  },
  water: {
    beforeImage: 'images/water-cooler-office.webp',
    afterImage: 'images/water-delivery-door.webp',
    beforeAlt: 'Кулер с прозрачной бутылированной водой 19 литров',
    afterAlt: 'Доставка бутыли воды к двери квартиры',
    beforeLabel: 'Вода 19 л',
    afterLabel: 'Доставка к двери',
  },
  windows: {
    beforeImage: 'images/windows-adjustment.webp',
    afterImage: 'images/windows-ac-service.webp',
    beforeAlt: 'Мастер регулирует фурнитуру пластикового окна',
    afterAlt: 'Мастер обслуживает настенный кондиционер',
    beforeLabel: 'Ремонт окна',
    afterLabel: 'Уход за климатом',
  },
  cargo: {
    beforeImage: 'images/cargo-unloading.webp',
    afterImage: 'images/cargo-carrying.webp',
    beforeAlt: 'Разгрузка строительных материалов из фургона',
    afterAlt: 'Подъём коробок и строительных материалов в квартиру',
    beforeLabel: 'Разгрузка',
    afterLabel: 'Подъём в квартиру',
  },
};

export function AppFrame({ children, profileSlug, onProfile }: { children: ReactNode; profileSlug: string; onProfile: (slug: string) => void }) {
  const [location] = useLocation();
  const { data: profiles } = useGetOspProfiles();
  const session = useGetOspSession();
  const role = session.data?.user?.role;
  const visibleNavItems = navItems.filter((item) => {
    if (role === 'worker') return ['/orders', '/map'].includes(item.href);
    if (item.href === '/services' || item.href === '/team') return role === 'admin';
    return true;
  });
  const active = profiles?.find((p) => p.slug === profileSlug) || profiles?.[0];
  const [menuOpen, setMenuOpen] = useState(false);
  const colors = active ? industryColors[active.industry] : industryColors.cleaning;
  return <div className="min-h-[100dvh] bg-background md:flex grain" style={{ '--primary': asHsl(active?.color || colors[0], '22 57% 38%'), '--ring': asHsl(active?.color || colors[0], '22 57% 38%'), '--accent': asHsl(active?.accentColor || colors[1], '36 85% 58%') } as CSSProperties}>
    <aside className="hidden md:flex md:w-[250px] shrink-0 flex-col bg-sidebar text-sidebar-foreground">
      <Link href="/dashboard" className="flex items-center gap-3 px-6 py-6 border-b border-sidebar-border">
        <div className="grid size-10 place-items-center rounded-xl bg-accent text-accent-foreground"><Activity size={21}/></div>
        <div><div className="font-display text-[16px] font-extrabold tracking-tight">ОмскСервис</div><div className="text-[10px] uppercase tracking-[.19em] text-sidebar-foreground/55">операционный центр</div></div>
      </Link>
      <div className="px-4 py-4">
        <label className="mb-2 block text-[10px] font-bold uppercase tracking-[.18em] text-sidebar-foreground/45">Рабочий профиль</label>
        <div className="relative">
          <select aria-label="Рабочий профиль" data-testid="select-profile" value={active?.slug || profileSlug} onChange={(e) => onProfile(e.target.value)} className="w-full appearance-none rounded-xl border border-sidebar-border bg-sidebar-accent px-3 py-3 pr-9 text-sm font-semibold text-sidebar-foreground outline-none focus:ring-2 focus:ring-sidebar-ring">
            {(profiles || []).map((p) => <option value={p.slug} key={p.slug}>{p.name}</option>)}
          </select><ChevronDown size={15} className="pointer-events-none absolute right-3 top-3.5 opacity-50"/>
        </div>
        {active && <div className="mt-3 flex items-center gap-2 text-xs text-sidebar-foreground/65"><span className="size-2 rounded-full" style={{ background: active.color }}/>{industryNames[active.industry]} · {active.city}</div>}
      </div>
      <nav className="flex-1 px-3 py-2">
        <div className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[.18em] text-sidebar-foreground/40">Рабочее место</div>
        {visibleNavItems.map(({ href, label, icon: Icon }) => <Link data-testid={`link-nav-${href.slice(1)}`} key={href} href={href} className={`mb-1 flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-semibold transition-colors ${location === href ? 'bg-sidebar-accent text-white' : 'text-sidebar-foreground/65 hover:bg-sidebar-accent/70 hover:text-white'}`}><Icon size={17}/>{label}{location === href && <span className="ml-auto size-1.5 rounded-full bg-sidebar-primary"/>}</Link>)}
      </nav>
      <div className="mx-4 mb-4 rounded-xl border border-sidebar-border bg-sidebar-accent/60 p-3">
        <div className="flex items-center gap-2 text-xs font-semibold"><span className="size-2 rounded-full bg-emerald-400"/>{session.data?.user?.name || 'Смена открыта'}</div>
        <div className="mt-1 pl-4 text-[11px] text-sidebar-foreground/50">{session.data?.user?.teamName || session.data?.user?.role || 'Доступ сотрудников'}</div>
        {session.data?.authenticated && <LogoutButton/>}
      </div>
    </aside>
    <div className="min-w-0 flex-1">
      <header className="sticky top-0 z-30 flex h-[62px] items-center justify-between border-b border-border/80 bg-background/95 px-4 backdrop-blur md:px-8">
        <div className="flex items-center gap-3 md:hidden">
          <button data-testid="button-mobile-menu" onClick={() => setMenuOpen(!menuOpen)} className="grid size-9 place-items-center rounded-lg border border-border"><Menu size={18}/></button>
          <span className="font-display text-sm font-extrabold">ОмскСервис Про</span>
        </div>
        <div className="hidden text-xs text-muted-foreground md:block"><span className="font-mono-data">ОМСК</span><span className="mx-2">/</span>{active?.name || 'Рабочее место'}</div>
        <div className="flex items-center gap-3">
          <select aria-label="Рабочий профиль" data-testid="select-profile-mobile" value={active?.slug || profileSlug} onChange={(e) => onProfile(e.target.value)} className="max-w-[112px] rounded-lg border border-border bg-card px-2 py-2 text-[10px] font-bold md:hidden">
            {(profiles || []).map((p) => <option key={p.slug} value={p.slug}>{industryNames[p.industry]}</option>)}
          </select>
          <span className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex"><span className="size-2 rounded-full bg-emerald-500"/>Сервис доступен</span>
          <Link href="/" data-testid="link-public-storefront" className="rounded-full border border-border px-3 py-2 text-xs font-bold hover:bg-muted">Открыть витрину <ArrowRight className="ml-1 inline" size={13}/></Link>
        </div>
      </header>
      {menuOpen && <div className="fixed inset-0 z-40 bg-sidebar p-5 text-sidebar-foreground md:hidden">
        <div className="mb-6 flex items-center justify-between"><b className="font-display text-lg">Разделы</b><button data-testid="button-close-menu" onClick={() => setMenuOpen(false)}><X/></button></div>
        <nav className="grid gap-2">{visibleNavItems.map(({ href, label, icon: Icon }) => <Link data-testid={`link-mobile-nav-${href.slice(1)}`} onClick={() => setMenuOpen(false)} key={href} href={href} className="flex items-center gap-3 rounded-xl bg-sidebar-accent px-4 py-3"><Icon size={18}/>{label}</Link>)}</nav>
        {session.data?.authenticated && <LogoutButton/>}
      </div>}
      <main className="mx-auto w-full max-w-[1440px] px-4 py-5 pb-24 md:px-8 md:py-8 md:pb-10">{children}</main>
      <nav className={`fixed inset-x-0 bottom-0 z-30 grid ${role === 'worker' ? 'grid-cols-2' : 'grid-cols-5'} border-t border-border bg-card/95 px-1 pb-[max(env(safe-area-inset-bottom),.25rem)] pt-2 backdrop-blur md:hidden`}>
        {visibleNavItems.slice(0, 5).map(({ href, label, icon: Icon }) => <Link data-testid={`link-bottom-nav-${href.slice(1)}`} key={href} href={href} className={`flex flex-col items-center gap-1 py-1 text-[9px] font-bold ${location === href ? 'text-primary' : 'text-muted-foreground'}`}><Icon size={18}/>{label}</Link>)}
      </nav>
    </div>
  </div>;
}

function LogoutButton() {
  const logout = useLogoutOsp();
  const qc = useQueryClient();
  return <button data-testid="button-logout" onClick={() => logout.mutate(undefined, { onSuccess: () => qc.invalidateQueries({ queryKey: getGetOspSessionQueryKey() }) })} className="mt-3 flex items-center gap-2 pl-4 text-[11px] text-sidebar-foreground/60 hover:text-white"><LogOut size={13}/>Выйти</button>;
}

function PageHeading({ eyebrow, title, description, action }: { eyebrow: string; title: string; description?: string; action?: ReactNode }) {
  return <div className="mb-7 flex flex-wrap items-end justify-between gap-4 page-enter"><div><div className="mb-2 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.2em] text-primary"><span className="size-1.5 rounded-full bg-accent"/>{eyebrow}</div><h1 className="font-display text-[26px] font-extrabold tracking-[-.04em] sm:text-[34px]">{title}</h1>{description && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>}</div>{action}</div>;
}
function Skeleton({ rows = 3 }: { rows?: number }) { return <div className="space-y-3" aria-label="Загрузка">{Array.from({ length: rows }, (_, i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-muted"/>)}</div>; }
function QueryState({ loading, error, onRetry, empty, children }: { loading: boolean; error: boolean; onRetry?: () => void; empty?: boolean; children: ReactNode }) {
  if (loading) return <Skeleton/>;
  if (error) return <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-center"><CircleAlert className="mx-auto mb-2 text-destructive"/><p className="font-semibold">Не удалось загрузить данные</p><button data-testid="button-retry" onClick={onRetry} className="mt-3 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground">Повторить</button></div>;
  if (empty) return <div className="rounded-2xl border border-dashed border-border bg-card px-5 py-12 text-center"><div className="mx-auto mb-3 grid size-11 place-items-center rounded-full bg-secondary text-secondary-foreground"><ClipboardList size={20}/></div><b className="block">Пока нет записей</b><span className="mt-1 block text-sm text-muted-foreground">Новые данные появятся здесь автоматически.</span></div>;
  return <>{children}</>;
}
function DocumentAction({ testId, label, busy, error, onClick }: { testId: string; label: string; busy: boolean; error: boolean; onClick: () => void }) {
  return <div>
    <button data-testid={testId} type="button" disabled={busy} onClick={onClick} className="flex w-full items-center gap-2 rounded-lg border border-border px-3 py-2.5 text-left text-xs font-semibold transition-colors hover:bg-muted disabled:opacity-60">
      <FileDown size={15}/>{label}<span className="ml-auto text-[10px] text-muted-foreground">{busy ? 'Готовим…' : 'PDF'}</span>
    </button>
    {error && <p role="status" data-testid={`${testId}-error`} className="mt-1.5 px-1 text-[10px] text-destructive">Не удалось скачать документ. Попробуйте ещё раз.</p>}
    {busy && <p role="status" data-testid={`${testId}-loading`} className="sr-only">Формируем документ</p>}
  </div>;
}
function Metric({ label, value, delta, icon: Icon, note }: { label: string; value: ReactNode; delta?: number; icon: typeof Activity; note?: string }) {
  return <div className="rounded-2xl border border-border bg-card p-4 sm:p-5"><div className="flex items-start justify-between"><span className="text-xs font-semibold text-muted-foreground">{label}</span><span className="grid size-8 place-items-center rounded-lg bg-secondary text-secondary-foreground"><Icon size={16}/></span></div><div className="mt-4 font-display text-[25px] font-extrabold tracking-tight">{value}</div><div className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">{delta !== undefined && <span className={delta >= 0 ? 'text-emerald-700' : 'text-destructive'}>{delta >= 0 ? <ArrowUpRight className="inline" size={12}/> : <ArrowDownLeft className="inline" size={12}/>} {Math.abs(delta)}%</span>}{note}</div></div>;
}
function OrderStatus({ order }: { order: OspOrder }) {
  const color = order.status === 'completed' ? 'bg-emerald-100 text-emerald-800' : order.status === 'cancelled' ? 'bg-red-100 text-red-800' : order.status === 'on_way' || order.status === 'in_progress' ? 'bg-amber-100 text-amber-900' : 'bg-blue-100 text-blue-800';
  return <span data-testid={`status-order-${order.id}`} className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-bold ${color}`}>{order.statusLabel || statusTitle[order.status]}</span>;
}
function SelectProfileButtons({ profiles, activeSlug, onSelect }: { profiles?: OspPublicProfile[]; activeSlug: string; onSelect: (slug: string) => void }) {
  return <div className="flex max-w-full gap-2 overflow-x-auto pb-1">{profiles?.map((p) => {
    const Icon = industryGlyph[p.industry]; const active = p.slug === activeSlug;
    return <button data-testid={`button-profile-${p.slug}`} key={p.slug} onClick={() => onSelect(p.slug)} className={`flex shrink-0 items-center gap-2 rounded-full border px-3 py-2 text-xs font-bold transition-colors ${active ? 'border-transparent text-white' : 'border-border bg-card text-muted-foreground hover:bg-muted'}`} style={active ? { backgroundColor: p.color } : undefined}><Icon size={14}/>{industryNames[p.industry]}</button>;
  })}</div>;
}

export function Storefront() {
  const { data: profiles, isLoading, isError, refetch } = useGetOspPublicProfiles({ query: { queryKey: getGetOspPublicProfilesQueryKey() } });
  const [slug, setSlug] = useState('');
  const profile = profiles?.find((p) => p.slug === slug) || profiles?.[0];
  useEffect(() => { if (!slug && profiles?.[0]) setSlug(profiles[0].slug); }, [profiles, slug]);
  const [serviceId, setServiceId] = useState<number>();
  const service = profile?.services.find((s) => s.id === serviceId) || profile?.services[0];
  const [params, setParams] = useState<OspCalculationParameters>({});
  const estimate = useCalculateOspPublicEstimate();
  const booking = useCreateOspPublicBooking();
  const qc = useQueryClient();
  const bookingForm = useForm({ defaultValues: { customerName: '', customerPhone: '', district: '', address: '', preferredAt: '', comment: '' } });
  const serviceFields = service?.calculatorFields || [];
  const chooseService = (s?: OspService) => { setServiceId(s?.id); setParams(Object.fromEntries((s?.calculatorFields || []).map((f) => [f.key, f.defaultValue])) as OspCalculationParameters); };
  useEffect(() => {
    if (service && profile) {
      const init = Object.fromEntries(service.calculatorFields.map((f) => [f.key, params[f.key as keyof OspCalculationParameters] ?? f.defaultValue])) as OspCalculationParameters;
      setParams(init);
      estimate.mutate({ data: { profileSlug: profile.slug, serviceId: service.id, parameters: init } });
    }
  // estimates update on service/profile change; field changes have their own handler
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service?.id, profile?.slug]);
  const updateParam = (key: string, value: number) => {
    const next = { ...params, [key]: value } as OspCalculationParameters; setParams(next);
    if (profile && service) estimate.mutate({ data: { profileSlug: profile.slug, serviceId: service.id, parameters: next } });
  };
  const submitBooking = bookingForm.handleSubmit((values) => {
    if (!profile || !service) return;
    booking.mutate({ data: { profileSlug: profile.slug, serviceId: service.id, parameters: params, customerName: values.customerName, customerPhone: values.customerPhone, district: values.district, address: values.address, preferredAt: values.preferredAt || null, comment: values.comment } }, { onSuccess: () => { qc.invalidateQueries({ queryKey: getGetOspOrdersQueryKey() }); qc.invalidateQueries({ queryKey: getGetOspDashboardQueryKey() }); } });
  });
  if (isLoading) return <div className="min-h-[100dvh] bg-background p-5"><div className="mx-auto max-w-6xl"><Skeleton rows={6}/></div></div>;
  if (isError || !profile) return <main className="grid min-h-[100dvh] place-items-center bg-background"><div className="text-center"><CircleAlert className="mx-auto mb-3 text-destructive"/><p>Витрина временно недоступна</p><Button data-testid="button-retry-profiles" onClick={() => refetch()} className="mt-4">Повторить загрузку</Button></div></main>;
  const [primary, accent] = industryColors[profile.industry];
  const showcase = storefrontShowcases[profile.slug] || storefrontShowcases[profile.industry] || storefrontShowcases.cleaning;
  const hasConfiguredPhone = Boolean(profile.phone && !profile.phone.includes("(000)"));
  return <div className="brand-skin min-h-[100dvh] bg-background" style={{ '--profile-color': profile.color || primary, '--profile-accent': profile.accentColor || accent } as CSSProperties}>
    <header className="relative z-10 mx-auto flex max-w-[1320px] items-center justify-between px-5 py-4 sm:px-8">
      <Link href="/" className="flex items-center gap-3"><div className="grid size-10 place-items-center rounded-xl text-white" style={{ background: profile.color || primary }}><Activity size={20}/></div><div><div className="font-display text-sm font-extrabold">{profile.name}</div><div className="text-[10px] uppercase tracking-[.16em] text-muted-foreground">городской сервис · Омск</div></div></Link>
      <div className="hidden items-center gap-7 md:flex"><a href="#services" className="text-sm font-semibold text-muted-foreground hover:text-foreground">Услуги</a><a href="#estimate" className="text-sm font-semibold text-muted-foreground hover:text-foreground">Расчёт стоимости</a><a href="#about" className="text-sm font-semibold text-muted-foreground hover:text-foreground">О сервисе</a></div>
      <a data-testid="link-call-business" href={hasConfiguredPhone ? `tel:${profile.phone}` : '#estimate'} className="flex items-center gap-2 rounded-full bg-foreground px-4 py-2.5 text-xs font-bold text-background">{hasConfiguredPhone ? <Phone size={14}/> : <ArrowRight size={14}/>}<span className="hidden sm:inline">{hasConfiguredPhone ? profile.phone : 'Оставить заявку'}</span><span className="sm:hidden">{hasConfiguredPhone ? 'Позвонить' : 'Заявка'}</span></a>
    </header>
    <section className="mx-auto grid max-w-[1320px] gap-5 px-4 pb-12 sm:px-8 lg:grid-cols-[.88fr_1.12fr] lg:items-center lg:gap-10 lg:pb-20">
      <div className="order-2 py-4 lg:order-1 lg:py-12">
        <div className="mb-6 flex flex-wrap items-center gap-2"><span className="rounded-full bg-secondary px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.13em] text-secondary-foreground">Омск · городской сервис</span><span className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground"><span className="size-1.5 rounded-full bg-emerald-500"/>Запись по договорённости</span></div>
        <h1 className="max-w-full font-display text-[38px] font-extrabold leading-[.99] tracking-[-.065em] sm:max-w-[720px] sm:text-[58px] lg:text-[66px]">{profile.subtitle || 'Сервис рядом. Дело сделано.'}</h1>
        <p className="mt-5 max-w-lg text-[15px] leading-7 text-muted-foreground">Надёжная помощь по Омску — понятная цена до выезда, аккуратная работа и связь с мастером на каждом этапе.</p>
        <div className="mt-7"><div className="mb-2 text-[10px] font-bold uppercase tracking-[.18em] text-muted-foreground">Выберите направление</div><SelectProfileButtons profiles={profiles} activeSlug={profile.slug} onSelect={(v) => { const next = profiles?.find((candidate) => candidate.slug === v); setSlug(v); setServiceId(undefined); setParams(Object.fromEntries((next?.services[0]?.calculatorFields || []).map((f) => [f.key, f.defaultValue])) as OspCalculationParameters); }}/></div>
        <div className="mt-8 flex flex-wrap items-center gap-3"><a href="#estimate" data-testid="link-hero-estimate" className="rounded-xl px-5 py-3 text-sm font-bold text-white shadow-sm" style={{ background: profile.color || primary }}>Рассчитать услугу <ArrowRight size={15} className="ml-2 inline"/></a><div className="flex items-center gap-2 text-xs text-muted-foreground"><ShieldCheck size={16} style={{ color: profile.color || primary }}/>Оплата после работы</div></div>
        <div className="mt-10 grid max-w-lg grid-cols-3 border-t border-border pt-5"><div><b className="font-display text-xl">4</b><div className="mt-1 text-[10px] text-muted-foreground">направления услуг</div></div><div><b className="font-display text-xl">Омск</b><div className="mt-1 text-[10px] text-muted-foreground">и область</div></div><div><b className="font-display text-xl">Смета</b><div className="mt-1 text-[10px] text-muted-foreground">до начала работ</div></div></div>
      </div>
      <div className="relative order-1 min-h-[300px] overflow-hidden rounded-[28px] bg-muted sm:min-h-[440px] lg:order-2 lg:min-h-[570px]">
        <img key={profile.slug} data-testid="img-storefront-hero" src={imageUrl(profile.heroImage || `images/hero-${profile.industry}.webp`)} alt={profile.name} className="absolute inset-0 size-full object-cover" fetchPriority="high" decoding="async" width={1400} height={1050}/>
        <div className="absolute inset-0 bg-gradient-to-t from-[#17231ed1] via-transparent to-black/10"/>
        <div className="absolute left-5 top-5 flex items-center gap-2 rounded-full bg-card/90 px-3 py-2 text-[11px] font-bold backdrop-blur"><span className="size-2 rounded-full" style={{ background: profile.color || primary }}/>{industryNames[profile.industry]}</div>
        <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between text-white sm:bottom-8 sm:left-8 sm:right-8"><div><div className="text-[10px] uppercase tracking-[.2em] text-white/70">Надёжная команда</div><div className="mt-1 font-display text-2xl font-extrabold sm:text-3xl">Сделаем как для себя.</div></div><div className="hidden rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold backdrop-blur sm:block">Омск и область</div></div>
      </div>
    </section>
    <section id="services" className="border-y border-border bg-card/50 py-12 sm:py-16"><div className="mx-auto max-w-[1320px] px-4 sm:px-8"><div className="mb-7 flex flex-wrap items-end justify-between gap-3"><div><div className="text-[10px] font-bold uppercase tracking-[.2em] text-primary">Каталог</div><h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight">Что нужно сделать?</h2></div><span className="text-xs text-muted-foreground">{profile.services.length} услуг · выезд по Омску</span></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{profile.services.map((s, i) => <button data-testid={`button-service-${s.id}`} key={s.id} onClick={() => { chooseService(s); document.getElementById('estimate')?.scrollIntoView({ behavior: 'smooth' }); }} className="group flex min-h-[166px] flex-col justify-between rounded-2xl border border-border bg-card p-5 text-left transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"><div className="flex items-start justify-between"><span className="grid size-9 place-items-center rounded-xl" style={{ color: profile.color || primary, backgroundColor: `${profile.color || primary}15` }}>{i === 0 ? <Sparkles size={18}/> : i === 1 ? <Wrench size={18}/> : <ArrowRight size={18}/>}</span><span className="text-xs font-bold text-muted-foreground">от {rub(s.basePrice)}</span></div><div><div className="font-display text-lg font-bold">{s.name}</div><p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">{s.description}</p></div></button>)}</div>
    </div></section>
    <section id="estimate" className="mx-auto grid max-w-[1320px] gap-5 px-4 py-12 sm:px-8 sm:py-16 lg:grid-cols-[.82fr_1.18fr]">
      <div className="pt-2"><div className="text-[10px] font-bold uppercase tracking-[.2em] text-primary">Без сюрпризов</div><h2 className="mt-2 font-display text-3xl font-extrabold leading-tight tracking-[-.04em] sm:text-4xl">Сначала цифры.<br/>Потом работа.</h2><p className="mt-4 max-w-md text-sm leading-6 text-muted-foreground">Выберите услугу и параметры — стоимость обновится сразу. Окончательно подтвердим смету перед началом.</p><div className="mt-8 space-y-4">{[['01','Честная оценка','Стоимость известна до приезда'],['02','Время под вас','Уточним удобное окно'],['03','Фото результата','Покажем работу до и после']].map(([n,t,d])=><div key={n} className="flex items-start gap-3"><span className="font-mono-data pt-1 text-xs font-semibold text-primary">{n}</span><div><b className="text-sm">{t}</b><p className="mt-1 text-xs text-muted-foreground">{d}</p></div></div>)}</div></div>
      <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
        <div className="flex items-center justify-between border-b border-border px-5 py-4 sm:px-7"><div><div className="text-[10px] font-bold uppercase tracking-[.16em] text-muted-foreground">Расчёт заказа</div><div className="mt-1 font-display text-lg font-bold">{service?.name || 'Выберите услугу'}</div></div><div className="rounded-lg bg-secondary px-2.5 py-1 text-[10px] font-bold text-secondary-foreground">Живой расчёт</div></div>
        <div className="grid gap-6 p-5 sm:p-7 md:grid-cols-[.85fr_1.15fr]">
          <div className="space-y-4">{profile.services.map((s) => <button key={s.id} data-testid={`button-estimate-service-${s.id}`} onClick={() => chooseService(s)} className={`flex w-full items-center justify-between rounded-xl border px-3 py-3 text-left text-sm ${service?.id === s.id ? 'border-primary/50 bg-primary/5 font-bold' : 'border-border hover:bg-muted'}`}><span>{s.name}</span>{service?.id === s.id && <Check size={15} className="text-primary"/>}</button>)}
            {serviceFields.map((field) => { const current = params[field.key as keyof OspCalculationParameters] ?? field.defaultValue; return <label key={field.key} className="block"><span className="mb-1.5 block text-xs font-semibold">{field.label} <span className="text-muted-foreground">({field.unit})</span></span><div className="flex items-center gap-3"><input data-testid={`input-estimate-${field.key}`} type="range" min={field.min} max={field.max} step={field.step} value={current} onChange={(e) => updateParam(field.key, Number(e.target.value))} className="w-full accent-[var(--brand)]"/><span className="w-10 text-right font-mono-data text-xs">{field.key === 'urgent' ? current ? 'Да' : 'Нет' : current}</span></div></label>;})}
          </div>
          <div className="flex flex-col rounded-2xl p-5 text-white" style={{ background: `linear-gradient(145deg, ${profile.color || primary}, ${profile.color || primary}dd)` }}>
            <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.17em] text-white/65"><Sparkles size={14}/>Предварительная смета</div>
            <div className="mt-5 font-display text-4xl font-extrabold tracking-tight" data-testid="text-estimate-total">{estimate.data ? rub(estimate.data.total) : rub(service?.basePrice)}</div>
            <div className="mt-2 text-xs text-white/65">{estimate.isPending ? 'Считаем стоимость…' : 'Итоговая стоимость подтверждается перед началом'}</div>
            <div className="my-5 h-px bg-white/20"/>
            <div className="space-y-3">{(estimate.data?.lines || []).map((line, i) => <div key={i} className="flex justify-between gap-2 text-xs"><span className="text-white/70">{line.title}</span><span className="font-semibold">{rub(line.total)}</span></div>)}</div>
            {estimate.data?.notes?.map((note) => <p key={note} className="mt-3 text-[11px] text-white/75">{note}</p>)}
            <div className="mt-auto pt-6 text-[11px] text-white/70">Минимальная стоимость выезда зависит от выбранного направления.</div>
          </div>
        </div>
        <div className="border-t border-border p-5 sm:px-7 sm:py-6">
          {booking.data ? <div className="rounded-xl bg-secondary p-4" data-testid="status-booking-success"><div className="flex items-center gap-2 font-bold text-secondary-foreground"><BadgeCheck size={19}/>Заявка принята · {booking.data.orderNumber}</div><p className="mt-1 text-sm text-secondary-foreground/80">Мы свяжемся с вами, чтобы подтвердить время.</p><Link href={`/order/${booking.data.trackerToken}`} data-testid="link-booking-tracker" className="mt-3 inline-flex items-center gap-2 text-sm font-bold text-primary">Следить за заказом <ArrowRight size={14}/></Link></div> :
          <Form {...bookingForm}><form onSubmit={submitBooking} className="grid gap-3 sm:grid-cols-2">
            <FormField control={bookingForm.control} name="customerName" rules={{ required: 'Укажите имя' }} render={({ field }) => <FormItem><FormLabel>Ваше имя</FormLabel><FormControl><Input data-testid="input-booking-name" placeholder="Имя" {...field}/></FormControl><FormMessage/></FormItem>}/>
            <FormField control={bookingForm.control} name="customerPhone" rules={{ required: 'Укажите телефон' }} render={({ field }) => <FormItem><FormLabel>Телефон</FormLabel><FormControl><Input data-testid="input-booking-phone" type="tel" placeholder="+7 900 000-00-00" {...field}/></FormControl><FormMessage/></FormItem>}/>
            <FormField control={bookingForm.control} name="district" rules={{ required: 'Укажите район' }} render={({ field }) => <FormItem><FormLabel>Район</FormLabel><FormControl><Input data-testid="input-booking-district" list="oms-public-districts" placeholder="Центральный округ" {...field}/></FormControl><FormMessage/></FormItem>}/>
            <datalist id="oms-public-districts">{omskDistricts.map((district) => <option key={district} value={district}/>)}</datalist>
            <FormField control={bookingForm.control} name="address" rules={{ required: 'Укажите адрес' }} render={({ field }) => <FormItem><FormLabel>Адрес</FormLabel><FormControl><Input data-testid="input-booking-address" placeholder="Улица, дом, квартира" {...field}/></FormControl><FormMessage/></FormItem>}/>
            <FormField control={bookingForm.control} name="preferredAt" render={({ field }) => <FormItem><FormLabel>Когда удобно</FormLabel><FormControl><Input data-testid="input-booking-time" type="datetime-local" {...field}/></FormControl></FormItem>}/>
            <FormField control={bookingForm.control} name="comment" render={({ field }) => <FormItem><FormLabel>Комментарий</FormLabel><FormControl><Input data-testid="input-booking-comment" placeholder="Детали заказа" {...field}/></FormControl></FormItem>}/>
            {booking.isError && <p className="text-sm text-destructive sm:col-span-2">Не удалось отправить заявку. Проверьте данные и попробуйте ещё раз.</p>}
            <Button data-testid="button-submit-booking" disabled={booking.isPending || !service} className="h-12 w-full sm:col-span-2">{booking.isPending ? 'Отправляем…' : 'Оставить заявку'} <ArrowRight size={15}/></Button>
            <p className="text-center text-[10px] text-muted-foreground sm:col-span-2">Нажимая кнопку, вы соглашаетесь на обработку контактных данных для связи по заявке.</p>
          </form></Form>}
        </div>
      </div>
    </section>
    <section key={profile.slug} className="mx-auto grid max-w-[1320px] gap-6 px-4 pb-12 sm:px-8 sm:pb-16 lg:grid-cols-[.7fr_1.3fr] lg:items-center">
      <div><div className="text-[10px] font-bold uppercase tracking-[.2em] text-primary">Примеры по направлению</div><h2 className="mt-2 font-display text-3xl font-extrabold tracking-[-.04em]">Работа по выбранному профилю.</h2><p className="mt-3 max-w-sm text-sm leading-6 text-muted-foreground">Фотографии показывают услуги направления «{profile.name}». Переключите профиль выше — примеры работ обновятся вместе с витриной.</p><a href="#estimate" className="mt-5 inline-flex items-center gap-2 text-xs font-bold text-primary">Записаться на услугу <ArrowRight size={14}/></a></div>
      <div className="grid grid-cols-2 gap-3">
        <figure className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-muted"><img key={`${profile.slug}-before`} data-testid="img-report-before" src={imageUrl(showcase.beforeImage)} alt={showcase.beforeAlt} loading="lazy" decoding="async" width={960} height={720} className="size-full object-cover"/><figcaption className="absolute bottom-3 left-3 rounded-full bg-card/90 px-3 py-1.5 text-[10px] font-bold">{showcase.beforeLabel}</figcaption></figure>
        <figure className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-muted"><img key={`${profile.slug}-after`} data-testid="img-report-after" src={imageUrl(showcase.afterImage)} alt={showcase.afterAlt} loading="lazy" decoding="async" width={960} height={720} className="size-full object-cover"/><figcaption className="absolute bottom-3 left-3 rounded-full bg-card/90 px-3 py-1.5 text-[10px] font-bold">{showcase.afterLabel}</figcaption></figure>
      </div>
    </section>
    <section id="about" className="bg-[#1e3433] py-12 text-[#f3f0e6] sm:py-16"><div className="mx-auto grid max-w-[1320px] gap-7 px-5 sm:px-8 md:grid-cols-[1fr_auto] md:items-end"><div><div className="text-[10px] font-bold uppercase tracking-[.2em] text-[#edbb5c]">Сервис, который держит слово</div><h2 className="mt-3 max-w-2xl font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Знаем город. Бережём ваше время.</h2><p className="mt-3 max-w-xl text-sm leading-6 text-white/65">Своя команда, понятный график и оператор, который остаётся на связи. Работаем в центре, спальных районах и пригороде.</p></div><div className="flex flex-wrap gap-2">{['Понятная смета','Работа по записи','Фотоотчёт','Гарантия на работу'].map((x) => <span key={x} className="rounded-full border border-white/20 px-3 py-2 text-[11px]">{x}</span>)}</div></div></section>
    <footer className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-4 px-5 py-7 text-xs text-muted-foreground sm:px-8"><span>© {new Date().getFullYear()} {profile.name} · Омск</span><span>{profile.address}</span>{hasConfiguredPhone ? <a data-testid="link-storefront-phone" href={`tel:${profile.phone}`} className="font-bold text-foreground">{profile.phone}</a> : <a data-testid="link-storefront-phone" href="#estimate" className="font-bold text-foreground">Оставить заявку</a>}</footer>
  </div>;
}

export function LoginPage() {
  const { data: demo, isLoading: demoLoading, isError: demoError } = useGetOspDemoInfo();
  const login = useLoginOsp();
  const instantLogin = useLoginOspDemo();
  const qc = useQueryClient();
  const [, go] = useLocation();
  const [role, setRole] = useState<'admin' | 'dispatcher' | 'worker'>('dispatcher');
  const form = useForm({ defaultValues: { password: '' } });
  const finishLogin = (selectedRole: 'admin' | 'dispatcher' | 'worker') => {
    void qc.invalidateQueries({ queryKey: getGetOspSessionQueryKey() });
    go(selectedRole === 'worker' ? '/map' : '/dashboard');
  };
  const loginWithRole = (selectedRole: 'admin' | 'dispatcher' | 'worker', password: string) => login.mutate(
    { data: { role: selectedRole, password } },
    { onSuccess: () => finishLogin(selectedRole) },
  );
  const loginWithDemoRole = (selectedRole: 'admin' | 'dispatcher' | 'worker') => instantLogin.mutate(
    { data: { role: selectedRole } },
    { onSuccess: () => finishLogin(selectedRole) },
  );
  const submit = form.handleSubmit(({ password }) => loginWithRole(role, password));
  const demoRoles = demo?.roles || [
    { role: 'admin' as const, title: 'Администратор', name: 'Демо', email: 'demo-admin@omskservice.pro' },
    { role: 'dispatcher' as const, title: 'Диспетчер', name: 'Демо', email: 'demo-dispatch@omskservice.pro' },
    { role: 'worker' as const, title: 'Мастер', name: 'Демо', email: 'demo-worker@omskservice.pro' },
  ];
  const quickLoginEnabled = demo?.enabled === true;
  const loginPending = login.isPending || instantLogin.isPending;
  const loginError = login.isError || instantLogin.isError;
  return <div className="grid min-h-[100dvh] bg-background lg:grid-cols-[1.05fr_.95fr]">
    <div className="relative hidden overflow-hidden bg-[#1e3433] p-12 text-[#f3f0e6] lg:flex lg:flex-col lg:justify-between"><div className="absolute -right-20 -top-20 size-[460px] rounded-full border border-white/10"/><div className="absolute -right-8 -top-8 size-[310px] rounded-full border border-white/10"/><Link href="/" className="relative flex items-center gap-3"><div className="grid size-10 place-items-center rounded-xl bg-[#edbb5c] text-[#1e3433]"><Activity/></div><b className="font-display text-lg">ОмскСервис Про</b></Link><div className="relative max-w-xl"><div className="mb-4 text-[10px] uppercase tracking-[.2em] text-[#edbb5c]">Диспетчерская на связи</div><h1 className="font-display text-5xl font-extrabold leading-[1.05] tracking-[-.05em]">Каждая заявка<br/>на своём месте.</h1><p className="mt-5 max-w-md text-sm leading-6 text-white/65">Один рабочий экран для четырёх направлений сервиса. Заказ, команда и маршрут — без лишних переключений.</p><div className="mt-8 flex gap-2">{Object.entries(industryNames).map(([k,v]) => <span key={k} className="rounded-full border border-white/20 px-3 py-2 text-[10px]">{v}</span>)}</div></div><div className="relative text-xs text-white/45">Омск · операционная система локальных услуг</div></div>
    <div className="flex items-center justify-center px-5 py-10"><div className="w-full max-w-[420px]"><Link href="/" className="mb-10 inline-flex items-center gap-2 text-xs font-bold text-muted-foreground lg:hidden"><Activity size={17}/>ОмскСервис Про</Link><div className="mb-8"><div className="text-[10px] font-bold uppercase tracking-[.2em] text-primary">Вход сотрудников</div><h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight">Добрый день.</h2><p className="mt-2 text-sm text-muted-foreground">Войдите под своей рабочей ролью.</p></div>
      <div className="mb-3 flex items-center justify-between"><span className="text-[10px] font-bold uppercase tracking-[.16em] text-muted-foreground">Быстрый вход по роли</span>{demoLoading&&<span className="text-[10px] text-muted-foreground">Загружаем роли…</span>}</div>
      <div className="mb-5 grid gap-2">{demoRoles.map((r) => <button aria-label={`${quickLoginEnabled ? 'Войти как' : 'Выбрать роль'}: ${r.title}, ${r.email}`} data-testid={`button-demo-role-${r.role}`} key={r.role} disabled={loginPending} onClick={() => { setRole(r.role); if (quickLoginEnabled) loginWithDemoRole(r.role); }} className={`flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left transition-colors disabled:opacity-60 ${role === r.role ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted'}`}><span className={`grid size-8 shrink-0 place-items-center rounded-lg text-xs font-extrabold ${role === r.role ? 'bg-primary text-primary-foreground' : 'bg-secondary text-secondary-foreground'}`}>{r.name.slice(0,1)}</span><span className="min-w-0 flex-1"><b className={`block text-xs ${role === r.role ? 'text-primary' : ''}`}>{r.title}</b><span className="mt-0.5 block truncate text-[10px] text-muted-foreground">{r.email}</span></span><span className="text-[10px] font-bold text-primary">{quickLoginEnabled ? (loginPending && role === r.role ? 'Входим…' : 'Войти') : role === r.role ? 'Выбрана' : 'Выбрать'}</span></button>)}</div>
      {quickLoginEnabled && <p className="mb-3 text-xs text-muted-foreground">Нажмите нужную роль для мгновенного демо-входа.</p>}
      {demoError && <p role="status" className="mb-3 text-xs text-muted-foreground">Не удалось получить настройки демо-входа. Ниже доступен вход по паролю.</p>}
      {loginError && <p role="alert" className="mb-3 text-sm text-destructive">Не удалось войти. Повторите попытку или проверьте пароль.</p>}
      {!quickLoginEnabled && !demoLoading && <Form {...form}><form onSubmit={submit} className="space-y-4"><FormField control={form.control} name="password" rules={{ required: 'Введите пароль' }} render={({ field }) => <FormItem><FormLabel>Пароль для демо-доступа</FormLabel><FormControl><Input data-testid="input-login-password" autoComplete="current-password" type="password" placeholder={demo?.passwordHint || 'Пароль'} {...field}/></FormControl><FormMessage/></FormItem>}/><Button data-testid="button-login-submit" disabled={loginPending} className="h-12 w-full">{loginPending ? 'Входим…' : 'Войти в систему'} <ArrowRight size={15}/></Button></form></Form>}
      <p className="mt-6 text-center text-xs text-muted-foreground">Доступ предоставляется сотрудникам сервисных команд.</p><Link href="/" className="mt-8 block text-center text-xs font-bold text-primary">← На главную</Link>
    </div></div>
  </div>;
}

export function Dashboard({ profileSlug, onProfile }: { profileSlug: string; onProfile: (slug: string) => void }) {
  const params = { profileSlug, period: 'week' as const };
  const q = useGetOspDashboard(params, { query: { queryKey: getGetOspDashboardQueryKey(params) } });
  const activitiesParams = { profileSlug };
  const act = useGetOspActivities(activitiesParams, { query: { queryKey: getGetOspActivitiesQueryKey(activitiesParams) } });
  const ordersParams = { profileSlug };
  const orders = useGetOspOrders(ordersParams, { query: { queryKey: getGetOspOrdersQueryKey(ordersParams) } });
  const { data: profiles } = useGetOspProfiles();
  const profile = profiles?.find((p) => p.slug === profileSlug);
  const d = q.data;
  return <><PageHeading eyebrow={profile ? industryNames[profile.industry] : 'Операционный обзор'} title="Доброе утро. Смена началась." description={`${profile?.name || 'Ваш профиль'} · сводка за последние 7 дней.`} action={<Link href="/board" data-testid="link-open-dispatch" className="rounded-xl bg-primary px-4 py-3 text-xs font-bold text-primary-foreground">Открыть диспетчерскую <ArrowRight size={14} className="ml-2 inline"/></Link>}/>
    {profile && <div className="mb-6"><SelectProfileButtons profiles={profiles} activeSlug={profileSlug} onSelect={onProfile}/></div>}
    <QueryState loading={q.isLoading} error={q.isError} onRetry={() => q.refetch()}>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[
        { label:'Выручка',value:rub(d?.totalRevenue),delta:d?.revenueChangePercent,icon:Wallet,note:'за неделю' },
        { label:'Новые заказы',value:d?.orderCount ?? '—',delta:d?.orderChangePercent,icon:ClipboardList,note:'всего получено' },
        { label:'В работе',value:d?.activeOrders ?? '—',icon:Activity,note:`${d?.completedToday || 0} завершено сегодня` },
        { label:'Средний чек',value:rub(d?.averageCheck),icon:Banknote,note:`${d?.conversionPercent || 0}% конверсия` },
      ].map((m) => <Metric key={m.label} {...m}/>)}</div>
      <div className="mt-5 grid gap-5 xl:grid-cols-[1.4fr_.8fr]">
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6"><div className="flex items-center justify-between"><div><div className="text-[10px] font-bold uppercase tracking-[.17em] text-muted-foreground">Динамика</div><h2 className="mt-1 font-display text-lg font-bold">Выручка по дням</h2></div><div className="rounded-lg bg-muted px-3 py-2 text-[10px] font-bold">7 дней</div></div>
          {d?.chart?.length ? <div className="mt-7 flex h-[195px] items-end gap-2 sm:gap-4">{d.chart.map((pt) => { const max = Math.max(...d.chart.map((p) => p.revenue), 1); return <div key={pt.label} className="flex flex-1 flex-col items-center gap-2"><div className="group relative w-full rounded-t-lg bg-secondary hover:bg-primary/70" style={{ height: `${Math.max(8, pt.revenue / max * 150)}px` }} title={`${pt.label}: ${rub(pt.revenue)}`}><div className="absolute inset-x-0 bottom-0 rounded-t-lg bg-primary/75" style={{ height: '65%' }}/></div><span className="text-[9px] text-muted-foreground">{pt.label}</span></div>; })}</div> : <div className="mt-8 rounded-xl bg-muted p-10 text-center text-sm text-muted-foreground">Динамика появится после первых заказов</div>}
        </section>
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6"><div className="flex items-center justify-between"><div><div className="text-[10px] font-bold uppercase tracking-[.17em] text-muted-foreground">Быстрый доступ</div><h2 className="mt-1 font-display text-lg font-bold">На сегодня</h2></div><CalendarDays size={18} className="text-primary"/></div>
          <div className="mt-5 space-y-3">{[{to:'/board',icon:ClipboardList,title:'Разобрать новые заявки',desc:`${orders.data?.filter((o) => o.status === 'new').length || 0} ждут подтверждения`},{to:'/map',icon:MapPin,title:'Посмотреть маршрут',desc:'План выездов на сегодня'},{to:'/retention',icon:Bell,title:'Вернуть клиентов',desc:`${d?.followUpCount || 0} контакта к повтору`},{to:'/inventory',icon:Package,title:'Проверить остатки',desc:`${d?.lowStockCount || 0} позиции требуют внимания`}].map(({to,icon:Icon,title,desc})=><Link data-testid={`link-quick-${to.slice(1)}`} key={to} href={to} className="flex items-center gap-3 rounded-xl border border-border px-3 py-3 hover:bg-muted"><span className="grid size-9 place-items-center rounded-lg bg-secondary text-secondary-foreground"><Icon size={16}/></span><span className="min-w-0 flex-1"><b className="block text-xs">{title}</b><span className="text-[10px] text-muted-foreground">{desc}</span></span><ChevronRight size={15} className="text-muted-foreground"/></Link>)}</div>
        </section>
      </div>
      <div className="mt-5 grid gap-5 xl:grid-cols-[1.25fr_.75fr]">
        <section className="overflow-hidden rounded-2xl border border-border bg-card"><div className="flex items-center justify-between border-b border-border px-5 py-4"><div><div className="text-[10px] font-bold uppercase tracking-[.17em] text-muted-foreground">Последние заявки</div><h2 className="mt-1 font-display text-lg font-bold">Заказы в работе</h2></div><Link href="/orders" className="text-xs font-bold text-primary">Все заказы <ArrowRight size={13} className="ml-1 inline"/></Link></div>
          <div className="divide-y divide-border">{orders.data?.slice(0,5).map((o) => <Link key={o.id} href={`/orders/${o.id}`} data-testid={`row-dashboard-order-${o.id}`} className="grid grid-cols-[1fr_auto] items-center gap-3 px-5 py-3.5 hover:bg-muted/50 sm:grid-cols-[1fr_1fr_auto_auto]"><div><div className="font-mono-data text-[11px] font-bold">{o.orderNumber}</div><div className="mt-1 text-xs font-semibold">{o.customerName}</div></div><div className="hidden text-xs text-muted-foreground sm:block">{o.serviceName} · {o.district}</div><OrderStatus order={o}/><b className="hidden text-xs sm:block">{rub(o.total)}</b></Link>)}</div>
          {orders.isLoading && <div className="p-5"><Skeleton rows={2}/></div>}{orders.isError && <div className="p-5 text-sm text-destructive">Не удалось загрузить последние заказы.</div>}{!orders.isLoading && !orders.isError && !orders.data?.length && <div className="p-6 text-center text-sm text-muted-foreground">Пока нет активных заявок</div>}
        </section>
        <section className="rounded-2xl border border-border bg-card p-5"><div className="flex items-center justify-between"><div><div className="text-[10px] font-bold uppercase tracking-[.17em] text-muted-foreground">Журнал смены</div><h2 className="mt-1 font-display text-lg font-bold">Последние события</h2></div><Activity size={17} className="text-primary"/></div><QueryState loading={act.isLoading} error={act.isError} onRetry={() => act.refetch()} empty={!act.data?.length}><div className="mt-4 space-y-4">{act.data?.slice(0,6).map((a) => <div data-testid={`activity-${a.id}`} key={a.id} className="flex gap-3"><span className="mt-1.5 size-2 shrink-0 rounded-full bg-accent"/><div><p className="text-xs leading-5"><b>{a.actor}</b> {a.details}</p><span className="text-[10px] text-muted-foreground">{dateLabel(a.createdAt)}</span></div></div>)}</div></QueryState></section>
      </div>
    </QueryState>
  </>;
}

function OrderRow({ order }: { order: OspOrder }) {
  return <Link href={`/orders/${order.id}`} data-testid={`row-order-${order.id}`} className="grid grid-cols-[1fr_auto] items-center gap-3 border-b border-border px-4 py-4 hover:bg-muted/50 sm:grid-cols-[1.1fr_1.2fr_1fr_1fr_auto_auto]"><div><b className="font-mono-data text-[11px]">{order.orderNumber}</b><div className="mt-1 text-[11px] text-muted-foreground">{dateLabel(order.scheduledAt)}</div></div><div><b className="text-xs">{order.customerName}</b><div className="mt-1 text-[11px] text-muted-foreground">{order.customerPhone}</div></div><div className="hidden text-xs sm:block">{order.serviceName}</div><div className="hidden text-xs text-muted-foreground sm:block">{order.district}</div><OrderStatus order={order}/><b className="text-xs">{rub(order.total)}</b></Link>;
}
export function OrdersPage({ profileSlug, board = false }: { profileSlug: string; board?: boolean }) {
  const [query, setQuery] = useState(''); const [status, setStatus] = useState(''); const qc = useQueryClient();
  const session = useGetOspSession();
  const canCreateOrders = session.data?.user?.role !== 'worker';
  const params = { profileSlug, ...(query ? { query } : {}), ...(status ? { status: status as OspOrderStatus } : {}) };
  const q = useGetOspOrders(params, { query: { queryKey: getGetOspOrdersQueryKey(params) } });
  const update = useUpdateOspOrder();
  const teamParams = { profileSlug }; const team = useGetOspTeam(teamParams, { query: { queryKey: getGetOspTeamQueryKey(teamParams) } });
  const create = useCreateOspOrder(); const { data: profiles } = useGetOspProfiles();
  const profile = profiles?.find((p) => p.slug === profileSlug);
  const [showNew, setShowNew] = useState(false);
  const form = useForm({ defaultValues: { customerName:'',customerPhone:'',district:'',address:'',serviceId:'',scheduledAt:'',comment:'' } });
  const createOrder = form.handleSubmit((v) => create.mutate({ data: { profileSlug, customerName:v.customerName,customerPhone:v.customerPhone,district:v.district,address:v.address,serviceId:Number(v.serviceId),parameters:{ quantity:1 },scheduledAt:v.scheduledAt || null,comment:v.comment } }, { onSuccess: () => { qc.invalidateQueries({ queryKey: getGetOspOrdersQueryKey() }); setShowNew(false); form.reset(); } }));
  const statusUpdate = (id: number, next: OspOrderStatus, teamId?: number | null) => update.mutate({ orderId:id,data:{status:next,...(teamId !== undefined ? {teamId} : {})} }, { onSuccess: () => { qc.invalidateQueries({ queryKey: getGetOspOrdersQueryKey() }); qc.invalidateQueries({ queryKey: getGetOspDashboardQueryKey() }); } });
  if (board) return <><PageHeading eyebrow="Планирование смены" title="Диспетчерская" description="Перемещайте заявку по этапам и назначайте бригаду." action={canCreateOrders && <Button data-testid="button-new-order" onClick={() => setShowNew(!showNew)}><Plus size={16}/>Новый заказ</Button>}/>
    {showNew && <Form {...form}><form onSubmit={createOrder} className="mb-5 grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-3"><h3 className="font-display font-bold sm:col-span-2 lg:col-span-3">Новая заявка</h3><FormField control={form.control} name="customerName" rules={{required:'Введите имя'}} render={({field})=><FormItem><FormLabel>Клиент</FormLabel><FormControl><Input data-testid="input-new-order-name" placeholder="Имя клиента" {...field}/></FormControl><FormMessage/></FormItem>}/><FormField control={form.control} name="customerPhone" rules={{required:'Введите телефон'}} render={({field})=><FormItem><FormLabel>Телефон</FormLabel><FormControl><Input data-testid="input-new-order-phone" placeholder="+7..." {...field}/></FormControl><FormMessage/></FormItem>}/><FormField control={form.control} name="district" rules={{required:'Введите район'}} render={({field})=><FormItem><FormLabel>Район</FormLabel><FormControl><Input data-testid="input-new-order-district" list="oms-dispatch-districts" placeholder="Например, Центральный" {...field}/></FormControl><FormMessage/></FormItem>}/><datalist id="oms-dispatch-districts">{omskDistricts.map((district) => <option key={district} value={district}/>)}</datalist><FormField control={form.control} name="address" rules={{required:'Введите адрес'}} render={({field})=><FormItem><FormLabel>Адрес</FormLabel><FormControl><Input data-testid="input-new-order-address" placeholder="Улица, дом" {...field}/></FormControl><FormMessage/></FormItem>}/><FormField control={form.control} name="serviceId" rules={{required:'Выберите услугу'}} render={({field})=><FormItem><FormLabel>Услуга</FormLabel><FormControl><select data-testid="select-new-order-service" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" {...field}><option value="">Выберите</option>{profile?.services.map((s)=><option key={s.id} value={s.id}>{s.name}</option>)}</select></FormControl><FormMessage/></FormItem>}/><FormField control={form.control} name="scheduledAt" render={({field})=><FormItem><FormLabel>Время</FormLabel><FormControl><Input data-testid="input-new-order-time" type="datetime-local" {...field}/></FormControl></FormItem>}/><FormField control={form.control} name="comment" render={({field})=><FormItem><FormLabel>Комментарий</FormLabel><FormControl><Input data-testid="input-new-order-comment" {...field}/></FormControl></FormItem>}/><div className="flex items-end gap-2"><Button data-testid="button-create-order" disabled={create.isPending}>{create.isPending?'Сохраняем…':'Создать заказ'}</Button><Button type="button" variant="outline" onClick={()=>setShowNew(false)}>Отмена</Button></div>{create.isError&&<p className="text-sm text-destructive">Создать заявку не удалось.</p>}</form></Form>}
    <QueryState loading={q.isLoading} error={q.isError} onRetry={() => q.refetch()} empty={!q.data?.length}><div className="grid gap-4 xl:grid-cols-4">{statuses.slice(0,4).map((s) => { const items = q.data?.filter((o)=>o.status===s)||[]; return <section key={s} className="rounded-2xl border border-border bg-muted/50 p-3"><div className="mb-3 flex items-center justify-between px-1"><div className="flex items-center gap-2"><span className="size-2 rounded-full" style={{background:s==='new'?'#d99b30':s==='confirmed'?'#6689aa':s==='assigned'?'#8472aa':'#429481'}}/><h2 className="text-xs font-extrabold">{statusTitle[s]}</h2></div><span className="rounded-full bg-card px-2 py-1 font-mono-data text-[10px]">{items.length}</span></div><div className="space-y-2">{items.map((o)=><article key={o.id} data-testid={`card-board-order-${o.id}`} className="rounded-xl border border-border bg-card p-3"><div className="flex items-start justify-between"><b className="font-mono-data text-[10px]">{o.orderNumber}</b><span className="text-[10px] text-muted-foreground">{dateLabel(o.scheduledAt)}</span></div><div className="mt-2 text-xs font-bold">{o.customerName}</div><div className="mt-1 text-[10px] text-muted-foreground">{o.serviceName} · {o.district}</div><div className="mt-3 flex items-center justify-between"><b className="text-xs">{rub(o.total)}</b><select aria-label="Изменить этап заказа" data-testid={`select-status-${o.id}`} value={o.status} onChange={(e)=>statusUpdate(o.id,e.target.value as OspOrderStatus)} className="max-w-[130px] rounded-lg border border-border bg-background px-2 py-1.5 text-[10px]"><option value={o.status}>Этап: {statusTitle[o.status]}</option>{statuses.filter((x)=>x!==o.status).map((x)=><option key={x} value={x}>{statusTitle[x]}</option>)}</select></div><div className="mt-2"><select aria-label="Назначить бригаду" data-testid={`select-team-${o.id}`} value={o.teamId || ''} onChange={(e)=>statusUpdate(o.id,o.status,e.target.value?Number(e.target.value):null)} className="w-full rounded-lg border border-border bg-background px-2 py-1.5 text-[10px]"><option value="">Не назначена бригада</option>{team.data?.map((t)=><option key={t.id} value={t.id}>{t.teamName} · {t.name}</option>)}</select></div><Link href={`/orders/${o.id}`} className="mt-3 block border-t border-border pt-2 text-[10px] font-bold text-primary">Открыть заказ <ArrowRight size={12} className="ml-1 inline"/></Link></article>)}</div></section>;})}<section className="rounded-2xl border border-border bg-muted/50 p-3"><div className="mb-3 px-1 text-xs font-extrabold">Прочие этапы</div>{q.data?.filter((o)=>['on_way','in_progress','completed','cancelled'].includes(o.status)).map((o)=><div key={o.id} className="mb-2 rounded-xl border border-border bg-card p-3"><div className="flex justify-between"><b className="font-mono-data text-[10px]">{o.orderNumber}</b><OrderStatus order={o}/></div><div className="mt-2 text-xs font-bold">{o.customerName}</div><select aria-label="Изменить этап" data-testid={`select-status-${o.id}`} value={o.status} onChange={(e)=>statusUpdate(o.id,e.target.value as OspOrderStatus)} className="mt-2 w-full rounded-lg border border-border bg-background px-2 py-1.5 text-[10px]">{statuses.map((x)=><option key={x} value={x}>{statusTitle[x]}</option>)}</select></div>)}</section></div></QueryState>
  </>;
  return <><PageHeading eyebrow="Рабочий реестр" title="Заказы" description={canCreateOrders ? 'Поиск, этапы и контакты по заявкам выбранного профиля.' : 'Здесь собраны заявки, назначенные на вашу бригаду.'} action={canCreateOrders && <Button data-testid="button-orders-create" onClick={()=>setShowNew(!showNew)}><Plus size={16}/>Новый заказ</Button>}/>
    <div className="mb-4 flex flex-col gap-3 sm:flex-row"><div className="relative flex-1"><Search className="absolute left-3 top-3 text-muted-foreground" size={16}/><Input data-testid="input-orders-search" value={query} onChange={(e)=>setQuery(e.target.value)} placeholder="Номер, имя, телефон или адрес" className="pl-9"/></div><div className="relative"><Filter className="absolute left-3 top-3 text-muted-foreground" size={15}/><select data-testid="select-orders-status" value={status} onChange={(e)=>setStatus(e.target.value)} className="h-10 w-full rounded-md border border-input bg-card pl-9 pr-8 text-sm sm:w-52"><option value="">Все этапы</option>{statuses.map((s)=><option key={s} value={s}>{statusTitle[s]}</option>)}</select></div></div>
    {showNew && <div className="mb-5 text-xs text-muted-foreground">Создание заказа доступно в диспетчерской.<Link href="/board" className="ml-1 font-bold text-primary">Открыть форму <ArrowRight size={12} className="inline"/></Link></div>}
    <div className="overflow-hidden rounded-2xl border border-border bg-card"><div className="hidden grid-cols-[1.1fr_1.2fr_1fr_1fr_auto_auto] gap-3 border-b border-border bg-muted/60 px-4 py-3 text-[9px] font-bold uppercase tracking-[.14em] text-muted-foreground sm:grid"><span>Номер и время</span><span>Клиент</span><span>Услуга</span><span>Район</span><span>Этап</span><span>Сумма</span></div><QueryState loading={q.isLoading} error={q.isError} onRetry={()=>q.refetch()} empty={!q.data?.length}><div>{q.data?.map((o)=><OrderRow key={o.id} order={o}/>)}</div></QueryState></div>
  </>;
}

export function OrderDetailPage() {
  const { id: idString } = useParams<{id:string}>(); const id = Number(idString); const qc = useQueryClient();
  const [photoCategory, setPhotoCategory] = useState<'before'|'process'|'after'>('after');
  const detail = useGetOspOrder(id, { query: { enabled: Number.isFinite(id), queryKey: getGetOspOrderQueryKey(id) } });
  const checklist = useGetOspOrderChecklist(id, { query: { queryKey: getGetOspOrderChecklistQueryKey(id), enabled: Number.isFinite(id) } });
  const checklistUpdate = useUpdateOspOrderChecklist();
  const { data: allProfiles } = useGetOspProfiles();
  const session = useGetOspSession();
  const isWorker = session.data?.user?.role === 'worker';
  const update = useUpdateOspOrder(); const payment = useMarkOspOrderPayment(); const upload = useUploadOspOrderPhoto(); const tracker = useCreateOspTrackingLink();
  const routeSheet = useGetOspRouteSheet(id, { query:{ enabled:false,queryKey:getGetOspRouteSheetQueryKey(id) } });
  const workAct = useGetOspWorkAct(id, { query:{ enabled:false,queryKey:getGetOspWorkActQueryKey(id) } });
  const warrantyPdf = useGetOspWarrantyPdf(id, { query:{ enabled:false,queryKey:getGetOspWarrantyPdfQueryKey(id) } });
  const waybillPdf = useGetOspWaybillPdf(id, { query:{ enabled:false,queryKey:getGetOspWaybillPdfQueryKey(id) } });
  const firstPhotoId = detail.data?.photos?.[0]?.id || 0;
  const firstPhotoUrl = detail.data?.photos?.[0]?.url || '';
  const fileToken = firstPhotoUrl.match(/\/files\/\d+\/([^/?]+)/)?.[1] || '';
  const file = useGetOspFile(firstPhotoId, fileToken, { query:{ enabled:firstPhotoId > 0 && !!fileToken,queryKey:getGetOspFileQueryKey(firstPhotoId,fileToken) } });
  const teamParams = { profileSlug: detail.data?.order.profileSlug }; const team = useGetOspTeam(teamParams, { query:{enabled:!!teamParams.profileSlug,queryKey:getGetOspTeamQueryKey(teamParams)} });
  const order = detail.data?.order;
  const orderProfile = allProfiles?.find((profile) => profile.slug === order?.profileSlug);
  const checklistHeading = orderProfile?.industry === 'cleaning' ? 'Чек-лист уборки'
    : orderProfile?.industry === 'water' ? 'Чек-лист доставки воды'
    : orderProfile?.industry === 'windows' ? 'Чек-лист окон и климата'
    : orderProfile?.industry === 'cargo' ? 'Чек-лист доставки груза'
    : 'Чек-лист выезда';
  const saveChecklistItem = (key: string, completed: boolean) => {
    const items = (checklist.data || []).map((item) => ({ key: item.key, completed: item.key === key ? completed : item.completed }));
    checklistUpdate.mutate({ orderId: id, data: { items } }, {
      onSuccess: (updated) => {
        const queryKey = getGetOspOrderChecklistQueryKey(id);
        qc.setQueryData(queryKey, updated);
        qc.invalidateQueries({ queryKey });
      },
    });
  };
  const invalidate = () => { qc.invalidateQueries({queryKey:getGetOspOrderQueryKey(id)}); qc.invalidateQueries({queryKey:getGetOspOrdersQueryKey()}); };
  const download = (blob: Blob | undefined, filename: string) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = filename; anchor.click();
    URL.revokeObjectURL(url);
  };
  if (!idString || !Number.isFinite(id)) return <PageHeading eyebrow="Заказы" title="Некорректный номер заказа"/>;
  return <><PageHeading eyebrow="Заказ · карточка работы" title={order ? order.orderNumber : 'Загрузка заказа'} description={order ? `${order.customerName} · ${order.serviceName}` : undefined} action={<Link href="/orders" data-testid="link-back-orders" className="rounded-xl border border-border bg-card px-4 py-2.5 text-xs font-bold">← Все заказы</Link>}/>
    <QueryState loading={detail.isLoading} error={detail.isError} onRetry={()=>detail.refetch()}>
    {order && <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
      <div className="space-y-5">
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6"><div className="flex flex-wrap items-start justify-between gap-4"><div><div className="flex items-center gap-2"><OrderStatus order={order}/><span className="text-[11px] text-muted-foreground">создан {dateLabel(order.createdAt)}</span></div><h2 className="mt-4 font-display text-2xl font-extrabold">{order.customerName}</h2><div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground"><a href={`tel:${order.customerPhone}`} data-testid="link-order-phone" className="flex items-center gap-1.5 font-semibold text-primary"><Phone size={13}/>{order.customerPhone}</a><span className="flex items-center gap-1.5"><MapPin size={13}/>{order.address}, {order.district}</span></div></div><div className="rounded-xl bg-secondary px-4 py-3 text-right"><div className="text-[10px] font-bold uppercase tracking-[.13em] text-secondary-foreground/70">К оплате</div><div className="mt-1 font-mono-data text-xl font-bold text-secondary-foreground">{rub(order.total)}</div></div></div>
           <div className="mt-6 grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold">Этап работы<select data-testid="select-detail-status" value={order.status} onChange={(e)=>update.mutate({orderId:id,data:{status:e.target.value as OspOrderStatus}},{onSuccess:invalidate})} className="mt-2 h-10 w-full rounded-lg border border-input bg-background px-3"><option value={order.status}>{statusTitle[order.status]}</option>{(isWorker ? (['on_way', 'in_progress', 'completed'] as OspOrderStatus[]) : statuses).filter((s)=>s!==order.status).map((s)=><option key={s} value={s}>{statusTitle[s]}</option>)}</select></label>{!isWorker && <label className="text-xs font-semibold">Назначить бригаду<select data-testid="select-detail-team" value={order.teamId||''} onChange={(e)=>update.mutate({orderId:id,data:{teamId:e.target.value?Number(e.target.value):null}},{onSuccess:invalidate})} className="mt-2 h-10 w-full rounded-lg border border-input bg-background px-3"><option value="">Не назначена</option>{team.data?.map((t)=><option key={t.id} value={t.id}>{t.teamName} · {t.name}</option>)}</select></label>}<label className="text-xs font-semibold sm:col-span-2">Комментарий к работе<textarea data-testid="input-order-comment" defaultValue={order.comment||''} onBlur={(e)=>{if(e.target.value!==order.comment) update.mutate({orderId:id,data:{comment:e.target.value}},{onSuccess:invalidate});}} className="mt-2 min-h-[72px] w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"/></label></div>
          <div className="mt-4 border-t border-border pt-4"><div className="mb-3 text-xs font-bold">Состав заказа</div>{detail.data?.lineItems?.map((line,i)=><div key={i} data-testid={`line-item-${i}`} className="flex justify-between border-b border-border py-2 text-xs last:border-0"><span>{line.title} <span className="text-muted-foreground">{line.quantity} {line.unit} × {rub(line.unitPrice)}</span></span><b>{rub(line.total)}</b></div>)}</div>
        </section>
        <section data-testid="card-order-checklist" className="rounded-2xl border border-border bg-card p-5">
          <div className="flex items-center justify-between gap-3"><div><h2 className="font-display text-lg font-bold">{checklistHeading}</h2><p className="mt-1 text-xs text-muted-foreground">Отметки сохраняются в карточке заказа.</p></div><div className="flex items-center gap-2">{checklistUpdate.isPending && <span data-testid="status-checklist-saving" role="status" className="text-[10px] font-semibold text-muted-foreground">Сохраняем…</span>}{checklist.data?.length ? <span className="rounded-full bg-secondary px-2.5 py-1 text-[10px] font-bold text-secondary-foreground">{checklist.data.filter((item) => item.completed).length}/{checklist.data.length}</span> : null}</div></div>
          {checklist.isLoading ? <div data-testid="status-checklist-loading" className="mt-4 space-y-2"><div className="h-10 animate-pulse rounded-lg bg-muted"/><div className="h-10 animate-pulse rounded-lg bg-muted"/><div className="h-10 animate-pulse rounded-lg bg-muted"/></div>
            : checklist.isError ? <div role="alert" data-testid="status-checklist-error" className="mt-4 rounded-xl bg-destructive/5 p-4 text-xs text-destructive">Не удалось загрузить чек-лист. <button type="button" data-testid="button-retry-checklist" onClick={() => checklist.refetch()} className="ml-1 font-bold underline">Повторить</button></div>
            : checklist.data?.length ? <div className="mt-4 divide-y divide-border">{checklist.data.map((item) => <label key={item.key} data-testid={`checklist-item-${item.key}`} className="flex cursor-pointer items-start gap-3 py-3 first:pt-0 last:pb-0"><input aria-label={`Отметить: ${item.title}`} type="checkbox" data-testid={`checkbox-checklist-${item.key}`} checked={item.completed} disabled={checklistUpdate.isPending} onChange={(e) => saveChecklistItem(item.key, e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[var(--brand)]"/><span className="min-w-0 flex-1"><span className={`block text-xs font-semibold ${item.completed ? 'text-muted-foreground line-through' : ''}`}>{item.title}</span>{item.completedBy && item.completed && <span className="mt-1 block text-[10px] text-muted-foreground">Отметил: {item.completedBy}</span>}</span></label>)}</div>
            : <div className="mt-4 rounded-xl border border-dashed border-border p-5 text-center text-xs text-muted-foreground">Для этого заказа пока нет пунктов чек-листа.</div>}
          {checklistUpdate.isError && <p role="alert" data-testid="status-checklist-save-error" className="mt-3 text-xs text-destructive">Не удалось сохранить отметку. Обновите чек-лист и попробуйте снова.</p>}
        </section>
        <section className="rounded-2xl border border-border bg-card p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-display text-lg font-bold">Фотоотчёт</h2><p className="mt-1 text-xs text-muted-foreground">До, процесс и результат — прямо из поля.</p></div><div className="flex items-center gap-2"><select data-testid="select-photo-category" aria-label="Этап фото" value={photoCategory} onChange={(e)=>setPhotoCategory(e.target.value as 'before'|'process'|'after')} className="h-9 rounded-lg border border-border bg-background px-2 text-[10px] font-bold"><option value="before">До работы</option><option value="process">Процесс</option><option value="after">После</option></select><label className="flex cursor-pointer items-center gap-2 rounded-lg bg-primary px-3 py-2.5 text-xs font-bold text-primary-foreground"><ImagePlus size={15}/>{upload.isPending?'Загружаем':'Добавить фото'}<input data-testid="input-order-photo" className="hidden" type="file" accept="image/*" onChange={(e)=>{const f=e.target.files?.[0];if(f) upload.mutate({orderId:id,data:{file:f,category:photoCategory}},{onSuccess:invalidate});}}/></label></div></div>
          {upload.isError&&<p className="mt-3 text-xs text-destructive">Фото не загрузилось. Попробуйте ещё раз.</p>}
          {detail.data?.photos?.length ? <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">{detail.data.photos.map((p)=><a href={p.url} target="_blank" rel="noreferrer" data-testid={`img-order-photo-${p.id}`} key={p.id} className="group relative aspect-[4/3] overflow-hidden rounded-xl bg-muted"><img src={p.url} alt={`Фото ${p.category}`} loading="lazy" decoding="async" width={960} height={720} className="size-full object-cover transition-transform group-hover:scale-[1.03]"/><span className="absolute bottom-2 left-2 rounded-full bg-card/90 px-2 py-1 text-[9px] font-bold">{p.category==='before'?'До':p.category==='after'?'После':'Процесс'}</span></a>)}</div> : <div className="mt-4 rounded-xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">Пока нет фото. Добавьте снимок результата.</div>}
          {file.isLoading && <p className="mt-2 text-[10px] text-muted-foreground">Подгружаем первый файл фотоотчёта…</p>}
        </section>
      </div>
      <aside className="space-y-4">
        <section className="rounded-2xl border border-border bg-card p-5"><h2 className="font-display text-lg font-bold">Оплата</h2><div className="mt-4 flex items-center justify-between"><span className="text-xs text-muted-foreground">Статус</span><span data-testid="status-payment" className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${order.paymentStatus==='unpaid'?'bg-amber-100 text-amber-900':'bg-emerald-100 text-emerald-800'}`}>{order.paymentStatus==='unpaid'?'Не оплачено':'Оплачено'}</span></div>{order.paymentStatus==='unpaid' ? <div className="mt-4 grid grid-cols-2 gap-2">{(['cash','sbp'] as const).map((method)=><button data-testid={`button-payment-${method}`} key={method} onClick={()=>payment.mutate({orderId:id,data:{method}},{onSuccess:invalidate})} className="rounded-xl border border-border px-3 py-3 text-xs font-bold hover:bg-secondary">{method==='cash'?'Наличные':'СБП'}</button>)}</div> : <div className="mt-3 text-xs text-muted-foreground">{order.paymentMethod==='cash'?'Наличные':'СБП'}</div>}</section>
        {!isWorker && <section className="rounded-2xl border border-border bg-card p-5"><h2 className="font-display text-lg font-bold">Клиенту</h2><p className="mt-1 text-xs text-muted-foreground">Безопасная ссылка со статусом и фотографиями.</p>{order.trackerUrl && <a data-testid="link-customer-tracker" href={order.trackerUrl} target="_blank" rel="noreferrer" className="mt-3 block break-all rounded-lg bg-muted p-3 text-xs font-semibold text-primary">{order.trackerUrl}</a>}<button data-testid="button-create-tracker" onClick={()=>tracker.mutate({orderId:id},{onSuccess:()=>invalidate()})} disabled={tracker.isPending} className="mt-3 w-full rounded-xl bg-foreground px-3 py-3 text-xs font-bold text-background">{tracker.isPending?'Создаём…':order.trackerUrl?'Обновить ссылку':'Создать ссылку'}</button>{tracker.data?.url&&<a href={tracker.data.url} className="mt-2 block text-center text-xs font-bold text-primary">Открыть трекер</a>}</section>}
        {!isWorker && <section className="rounded-2xl border border-border bg-card p-5"><h2 className="font-display text-lg font-bold">Документы</h2><div className="mt-3 space-y-2">
          <DocumentAction testId="button-route-sheet" label="Маршрутный лист" busy={routeSheet.isFetching} error={routeSheet.isError} onClick={()=>routeSheet.refetch().then((result)=>download(result.data,`${order.orderNumber}-route.pdf`))}/>
          <DocumentAction testId="button-work-act" label="Акт выполненных работ" busy={workAct.isFetching} error={workAct.isError} onClick={()=>workAct.refetch().then((result)=>download(result.data,`${order.orderNumber}-act.pdf`))}/>
          <DocumentAction testId="button-warranty-pdf" label="Гарантийный талон" busy={warrantyPdf.isFetching} error={warrantyPdf.isError} onClick={()=>warrantyPdf.refetch().then((result)=>download(result.data,`${order.orderNumber}-warranty.pdf`))}/>
          <DocumentAction testId="button-waybill-pdf" label="Транспортная накладная" busy={waybillPdf.isFetching} error={waybillPdf.isError} onClick={()=>waybillPdf.refetch().then((result)=>download(result.data,`${order.orderNumber}-waybill.pdf`))}/>
        </div></section>}
      </aside>
    </div>}
    </QueryState>
  </>;
}

export function MapPage({ profileSlug }: { profileSlug: string }) {
  const params = { profileSlug };
  const q = useGetOspTodayRoute(params, { query:{queryKey:getGetOspTodayRouteQueryKey(params)} });
  const stops = q.data || [];
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const selectedTeamMemberId = selectedMemberId ? Number(selectedMemberId) : undefined;
  const dailyRouteParams = useMemo(() => ({ profileSlug, ...(selectedTeamMemberId ? { teamMemberId: selectedTeamMemberId } : {}) }), [profileSlug, selectedTeamMemberId]);
  const dailyRoutePdf = useGetOspDailyRoutePdf(dailyRouteParams, { query: { enabled: false, queryKey: getGetOspDailyRoutePdfQueryKey(dailyRouteParams) } });
  const crewOptions = useMemo(() => {
    const members = new Map<number, string>();
    stops.forEach((stop) => { if (stop.teamMemberId !== null && stop.teamMemberId !== undefined) members.set(stop.teamMemberId, stop.teamMemberName); });
    return Array.from(members, ([id, name]) => ({ id, name }));
  }, [stops]);
  const downloadDailyRoute = () => dailyRoutePdf.refetch().then((result) => {
    if (!result.data) return;
    const url = URL.createObjectURL(result.data);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `marshrut-na-den-${profileSlug}${selectedTeamMemberId ? `-${selectedTeamMemberId}` : ''}.pdf`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const center: [number,number] = stops.length ? [stops[0].latitude,stops[0].longitude] : [54.9885,73.3242];
  const points = stops.map((s)=>[s.latitude,s.longitude] as [number,number]);
  const pin = useMemo(() => L.divIcon({ className:'route-pin', html:'<div style="width:30px;height:30px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#24665c;border:3px solid #fff;box-shadow:0 3px 10px #17251f44;display:grid;place-items:center"><i style="transform:rotate(45deg);font:700 11px DM Sans;color:#fff"></i></div>', iconSize:[30,30], iconAnchor:[15,30] }), []);
  return <><PageHeading eyebrow="Выезды на сегодня" title="Маршрут команды" description="Все запланированные точки на карте Омска." action={<div className="flex flex-wrap items-center gap-2">
      <span className="rounded-full bg-secondary px-3 py-2 text-xs font-bold text-secondary-foreground">{stops.length} остановок</span>
      <label className="sr-only" htmlFor="daily-route-crew">Бригада для маршрутного листа</label>
      <select id="daily-route-crew" aria-label="Бригада для маршрутного листа" data-testid="select-daily-route-team" value={selectedMemberId} onChange={(e)=>setSelectedMemberId(e.target.value)} className="h-10 max-w-[180px] rounded-xl border border-border bg-card px-3 text-xs font-bold"><option value="">Все бригады</option>{crewOptions.map((member)=><option key={member.id} value={member.id}>{member.name}</option>)}</select>
      <button data-testid="button-download-daily-route" type="button" disabled={dailyRoutePdf.isFetching} onClick={downloadDailyRoute} className="flex h-10 items-center gap-2 rounded-xl bg-primary px-3 text-xs font-bold text-primary-foreground disabled:opacity-60"><FileDown size={14}/>{dailyRoutePdf.isFetching?'Готовим PDF':'Маршрутный лист'}</button>
    </div>}/>
    {dailyRoutePdf.isError && <p role="alert" data-testid="status-daily-route-error" className="mb-4 text-xs text-destructive">Не удалось скачать маршрутный лист. Попробуйте ещё раз.</p>}
    <QueryState loading={q.isLoading} error={q.isError} onRetry={()=>q.refetch()} empty={!stops.length}><div className="grid gap-4 lg:grid-cols-[1.35fr_.65fr]"><div className="h-[420px] overflow-hidden rounded-2xl border border-border bg-muted md:h-[620px]"><MapContainer center={center} zoom={12} scrollWheelZoom className="h-full w-full"><TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>{points.length>1&&<Polyline positions={points} pathOptions={{color:'#286b60',weight:4,opacity:.75,dashArray:'8 8'}}/>}{stops.map((s,i)=><Marker key={s.orderId} position={[s.latitude,s.longitude]} icon={pin}><Popup><b>{i+1}. {s.customerName}</b><br/>{s.serviceName}<br/>{s.address}</Popup></Marker>)}</MapContainer></div>
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-5"><div className="flex items-center justify-between"><div><h2 className="font-display text-lg font-bold">План по точкам</h2><p className="mt-1 text-xs text-muted-foreground">Отсортировано по времени визита</p></div><MapPin size={18} className="text-primary"/></div><div className="mt-4 max-h-[540px] space-y-2 overflow-auto">{stops.map((s,i)=><Link data-testid={`route-stop-${s.orderId}`} key={s.orderId} href={`/orders/${s.orderId}`} className="flex gap-3 rounded-xl border border-border p-3 hover:bg-muted"><div className="flex flex-col items-center"><span className="grid size-7 place-items-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">{s.stopNumber || i+1}</span>{i<stops.length-1&&<span className="mt-1 h-full w-px bg-border"/>}</div><div className="min-w-0 flex-1"><div className="flex justify-between gap-2"><b className="truncate text-xs">{s.customerName}</b><span className="shrink-0 font-mono-data text-[10px]">{s.scheduledAt?new Date(s.scheduledAt).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}):'—'}</span></div><p className="mt-1 truncate text-[10px] text-muted-foreground">{s.address} · {s.district}</p><div className="mt-2 flex items-center justify-between"><span className="text-[10px] font-semibold text-primary">{s.serviceName}</span><span className="text-[10px]">{rub(s.total)}</span></div></div></Link>)}</div></section></div></QueryState>
  </>;
}

export function CustomersPage({ profileSlug }: { profileSlug: string }) {
  const [search, setSearch] = useState(''); const qc=useQueryClient(); const [formOpen,setFormOpen]=useState(false);
  const { data: profiles } = useGetOspProfiles();
  const isWaterProfile = profiles?.find((profile) => profile.slug === profileSlug)?.industry === 'water';
  const params={profileSlug,...(search?{query:search}:{})};
  const q=useGetOspCustomers(params,{query:{queryKey:getGetOspCustomersQueryKey(params)}});
  const create=useCreateOspCustomer();
  const form=useForm({defaultValues:{name:'',phone:'',email:'',district:'',address:'',comment:''}});
  const submit=form.handleSubmit((v)=>create.mutate({data:{profileSlug,name:v.name,phone:v.phone,email:v.email||null,district:v.district,address:v.address,comment:v.comment}},{onSuccess:()=>{qc.invalidateQueries({queryKey:getGetOspCustomersQueryKey()});setFormOpen(false);form.reset();}}));
  return <><PageHeading eyebrow="Клиентская база" title="Клиенты" description="История заказов, частота визитов и контактные данные." action={<Button data-testid="button-add-customer" onClick={()=>setFormOpen(!formOpen)}><Plus size={16}/>Добавить клиента</Button>}/>
    <div className="mb-4 relative"><Search className="absolute left-3 top-3 text-muted-foreground" size={16}/><Input data-testid="input-customer-search" value={search} onChange={(e)=>setSearch(e.target.value)} placeholder="Имя, телефон или район" className="pl-9"/></div>
    {formOpen&&<Form {...form}><form onSubmit={submit} className="mb-5 grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-3"><h2 className="font-display font-bold sm:col-span-2 lg:col-span-3">Новый клиент</h2>{(['name','phone','email','district','address','comment'] as const).map((name)=><FormField key={name} control={form.control} name={name} rules={name==='name'||name==='phone'||name==='district'||name==='address'?{required:'Заполните поле'}:undefined} render={({field})=><FormItem><FormLabel>{{name:'Имя',phone:'Телефон',email:'Электронная почта',district:'Район',address:'Адрес',comment:'Заметка'}[name]}</FormLabel><FormControl><Input data-testid={`input-customer-${name}`} type={name==='email'?'email':'text'} {...field}/></FormControl><FormMessage/></FormItem>}/>) }<div className="flex items-end gap-2"><Button data-testid="button-save-customer" disabled={create.isPending}>{create.isPending?'Сохраняем…':'Сохранить клиента'}</Button><Button type="button" variant="outline" onClick={()=>setFormOpen(false)}>Отмена</Button></div>{create.isError&&<p className="text-sm text-destructive">Не удалось сохранить клиента.</p>}</form></Form>}
    <div className="overflow-hidden rounded-2xl border border-border bg-card"><div className="hidden grid-cols-[1.2fr_1fr_1fr_auto_auto] gap-4 border-b border-border bg-muted/60 px-4 py-3 text-[9px] font-bold uppercase tracking-[.15em] text-muted-foreground sm:grid"><span>Клиент</span><span>Район</span><span>Последний заказ</span><span>Заказов</span><span>Всего потрачено</span></div><QueryState loading={q.isLoading} error={q.isError} onRetry={()=>q.refetch()} empty={!q.data?.length}><div className="divide-y divide-border">{q.data?.map((c)=><div data-testid={`row-customer-${c.id}`} key={c.id} className="grid gap-2 px-4 py-4 sm:grid-cols-[1.2fr_1fr_1fr_auto_auto] sm:items-center sm:gap-4"><div><b className="text-sm">{c.name}</b><div className="mt-1 flex gap-3 text-[10px] text-muted-foreground"><a className="font-semibold text-primary" href={`tel:${c.phone}`}>{c.phone}</a>{c.email&&<span>{c.email}</span>}</div>{isWaterProfile && <div data-testid={`text-bottle-balance-${c.id}`} className={`mt-2 inline-flex rounded-full px-2 py-1 text-[10px] font-bold ${c.outstandingBottles > 0 ? 'bg-amber-100 text-amber-900' : 'bg-secondary text-secondary-foreground'}`}>Баланс бутылей: {c.outstandingBottles}</div>}</div><div className="text-xs text-muted-foreground">{c.district}</div><div className="text-[11px] text-muted-foreground">{c.lastOrderAt?dateLabel(c.lastOrderAt):'Новых заказов нет'}</div><div className="text-xs font-semibold">{c.ordersCount} <span className="text-muted-foreground">заказов</span></div><b className="font-mono-data text-xs">{rub(c.totalSpent)}</b></div>)}</div></QueryState></div>
  </>;
}

export function TeamPage({ profileSlug }: { profileSlug: string }) {
  const params={profileSlug}; const q=useGetOspTeam(params,{query:{queryKey:getGetOspTeamQueryKey(params)}}); const upd=useUpdateOspTeamMember(); const qc=useQueryClient();
  return <><PageHeading eyebrow="Люди и выезды" title="Команда" description="Текущая загрузка, транспорт и расчёт выплат."/>
    <QueryState loading={q.isLoading} error={q.isError} onRetry={()=>q.refetch()} empty={!q.data?.length}><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{q.data?.map((m)=><article data-testid={`card-team-member-${m.id}`} key={m.id} className="rounded-2xl border border-border bg-card p-5"><div className="flex items-start justify-between"><div className="flex size-11 items-center justify-center rounded-2xl bg-secondary font-display font-extrabold text-secondary-foreground">{m.name.split(' ').map((x)=>x[0]).slice(0,2).join('')}</div><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${m.active?'bg-emerald-100 text-emerald-800':'bg-muted text-muted-foreground'}`}>{m.active?'На смене':'Неактивен'}</span></div><h2 className="mt-4 font-display text-lg font-bold">{m.name}</h2><p className="text-xs text-muted-foreground">{m.role==='dispatcher'?'Диспетчер':m.role==='worker'?'Полевой специалист':'Администратор'} · {m.teamName}</p><div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-muted/70 p-3"><div><div className="text-[9px] uppercase tracking-[.12em] text-muted-foreground">Загрузка</div><b className="mt-1 block font-mono-data text-lg">{m.workload}%</b></div><div><div className="text-[9px] uppercase tracking-[.12em] text-muted-foreground">Выполнено</div><b className="mt-1 block font-mono-data text-lg">{m.completedThisMonth}</b></div></div><div className="mt-4 flex items-center justify-between"><a href={`tel:${m.phone}`} className="flex items-center gap-2 text-xs font-bold text-primary"><Phone size={13}/>{m.phone}</a><label className="text-[10px] font-semibold text-muted-foreground">Доля оплаты <select data-testid={`select-payroll-${m.id}`} value={m.payrollPercent} onChange={(e)=>upd.mutate({teamMemberId:m.id,data:{payrollPercent:Number(e.target.value)}},{onSuccess:()=>qc.invalidateQueries({queryKey:getGetOspTeamQueryKey(params)})})} className="ml-1 rounded-lg border border-border bg-background px-2 py-1 text-xs font-bold text-foreground"><option value={20}>20%</option><option value={25}>25%</option><option value={30}>30%</option><option value={35}>35%</option><option value={40}>40%</option><option value={50}>50%</option></select></label></div>{m.vehicle&&<div className="mt-3 text-[11px] text-muted-foreground"><Truck size={13} className="mr-1 inline"/> {m.vehicle}</div>}<button data-testid={`button-toggle-member-${m.id}`} onClick={()=>upd.mutate({teamMemberId:m.id,data:{active:!m.active}},{onSuccess:()=>qc.invalidateQueries({queryKey:getGetOspTeamQueryKey(params)})})} className="mt-4 w-full rounded-lg border border-border py-2 text-xs font-bold hover:bg-muted">{m.active?'Снять со смены':'Вернуть на смену'}</button></article>)}</div></QueryState>
  </>;
}

function ServicePriceRow({ service }: { service: OspService }) {
  const serviceData = service as OspService & { active?: boolean };
  const [price, setPrice] = useState(String(service.basePrice));
  const [active, setActive] = useState(serviceData.active ?? true);
  const [saved, setSaved] = useState(false);
  const mutation = useUpdateOspService();
  const qc = useQueryClient();
  useEffect(() => {
    setPrice(String(service.basePrice));
    if (typeof serviceData.active === 'boolean') setActive(serviceData.active);
  }, [service.basePrice, serviceData.active]);
  const save = () => {
    const basePrice = Number(price);
    if (!Number.isFinite(basePrice) || basePrice < 0) return;
    setSaved(false);
    mutation.mutate({ serviceId: service.id, data: { basePrice, active } }, {
      onSuccess: (updated) => {
        const updatedActive = (updated as typeof updated & { active?: boolean }).active;
        if (typeof updatedActive === 'boolean') setActive(updatedActive);
        setPrice(String(updated.basePrice));
        setSaved(true);
        qc.invalidateQueries({ queryKey: getGetOspProfilesQueryKey() });
        qc.invalidateQueries({ queryKey: getGetOspPublicProfilesQueryKey() });
      },
    });
  };
  return <article data-testid={`card-service-${service.id}`} className="grid gap-4 border-b border-border p-4 last:border-0 sm:grid-cols-[minmax(0,1.4fr)_minmax(150px,.65fr)_minmax(130px,.6fr)_auto] sm:items-center sm:px-5">
    <div className="min-w-0"><div className="flex items-center gap-2"><h3 className="truncate text-sm font-bold">{service.name}</h3><span className="rounded-full bg-muted px-2 py-0.5 text-[9px] font-semibold text-muted-foreground">{service.category}</span></div><p className="mt-1 line-clamp-2 text-[11px] leading-5 text-muted-foreground">{service.description}</p><span className="mt-1 block text-[10px] text-muted-foreground">Расчёт: {service.unit} · {service.pricingModel.replaceAll('_', ' ')}</span></div>
    <label className="text-xs font-semibold">Цена за единицу<div className="mt-1 flex items-center gap-2"><Input aria-label={`Цена услуги ${service.name}`} data-testid={`input-service-price-${service.id}`} type="number" min="0" step="1" value={price} onChange={(e) => { setPrice(e.target.value); setSaved(false); }} className="font-mono-data"/><span className="text-xs text-muted-foreground">₽</span></div></label>
    <label className="flex items-center justify-between gap-3 text-xs font-semibold sm:justify-start"><span>Доступна в каталоге</span><input aria-label={`${active ? 'Отключить' : 'Включить'} услугу ${service.name}`} data-testid={`toggle-service-active-${service.id}`} type="checkbox" checked={active} onChange={(e) => { setActive(e.target.checked); setSaved(false); }} className="size-4 accent-[var(--brand)]"/></label>
    <div className="flex items-center gap-3"><Button data-testid={`button-save-service-${service.id}`} disabled={mutation.isPending || !price || !Number.isFinite(Number(price)) || Number(price) < 0} onClick={save}>{mutation.isPending ? 'Сохраняем…' : 'Сохранить'}</Button>{saved && <span role="status" data-testid={`status-service-saved-${service.id}`} className="text-[10px] font-bold text-emerald-700">Сохранено</span>}{mutation.isError && <span role="alert" data-testid={`status-service-error-${service.id}`} className="text-[10px] text-destructive">Ошибка</span>}</div>
  </article>;
}

export function ServicesPage({ profileSlug }: { profileSlug: string }) {
  const session = useGetOspSession();
  const profiles = useGetOspProfiles();
  const profile = profiles.data?.find((item) => item.slug === profileSlug);
  if (session.isLoading) return <><PageHeading eyebrow="Каталог и тарифы" title="Услуги и цены"/><Skeleton rows={4}/></>;
  if (session.isError) return <><PageHeading eyebrow="Каталог и тарифы" title="Услуги и цены"/><QueryState loading={false} error onRetry={() => session.refetch()}>{null}</QueryState></>;
  if (session.data?.user?.role !== 'admin') return <div className="rounded-2xl border border-border bg-card p-8 text-center"><ShieldCheck className="mx-auto mb-3 text-primary"/><h1 className="font-display text-xl font-extrabold">Раздел только для администратора</h1><p className="mt-2 text-sm text-muted-foreground">Управление каталогом доступно только владельцу профиля.</p><Link href="/dashboard" className="mt-4 inline-block text-xs font-bold text-primary">Вернуться в обзор</Link></div>;
  return <><PageHeading eyebrow="Каталог и тарифы" title="Услуги и цены" description="Изменяйте тарифы и доступность услуг в текущем профиле. Изменения сразу попадут в публичную витрину."/>
    <QueryState loading={profiles.isLoading} error={profiles.isError} onRetry={() => profiles.refetch()}>
      {profile ? <div className="overflow-hidden rounded-2xl border border-border bg-card"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/50 px-4 py-4 sm:px-5"><div><div className="text-[10px] font-bold uppercase tracking-[.16em] text-muted-foreground">Активный профиль</div><div className="mt-1 font-display font-bold">{profile.name}</div></div><span className="rounded-full bg-secondary px-3 py-1.5 text-[10px] font-bold text-secondary-foreground">{profile.services.length} услуг</span></div><div className="divide-y divide-border">{profile.services.map((service) => <ServicePriceRow key={service.id} service={service}/>)}</div></div> : <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Профиль или каталог услуг не найден.</div>}
    </QueryState>
  </>;
}

export function InventoryPage({ profileSlug }: { profileSlug: string }) {
  const params={profileSlug}; const q=useGetOspInventory(params,{query:{queryKey:getGetOspInventoryQueryKey(params)}}); const movement=useCreateOspInventoryMovement(); const qc=useQueryClient(); const [selected,setSelected]=useState<number>(); const [qty,setQty]=useState(''); const [reason,setReason]=useState('');
  const submit=(itemId:number)=>{movement.mutate({itemId,data:{quantity:Number(qty),reason}},{onSuccess:()=>{qc.invalidateQueries({queryKey:getGetOspInventoryQueryKey(params)});setSelected(undefined);setQty('');setReason('');}});};
  return <><PageHeading eyebrow="Остатки и расход" title="Склад" description="Контроль материалов и расходников по выбранному профилю."/>
    <QueryState loading={q.isLoading} error={q.isError} onRetry={()=>q.refetch()} empty={!q.data?.length}><div className="overflow-hidden rounded-2xl border border-border bg-card"><div className="hidden grid-cols-[1.3fr_1fr_1fr_1fr_auto] gap-3 border-b border-border bg-muted/60 px-4 py-3 text-[9px] font-bold uppercase tracking-[.15em] text-muted-foreground sm:grid"><span>Позиция</span><span>Категория</span><span>На складе</span><span>Резерв</span><span>Локация</span></div><div className="divide-y divide-border">{q.data?.map((i)=><div data-testid={`row-inventory-${i.id}`} key={i.id} className="grid gap-2 px-4 py-4 sm:grid-cols-[1.3fr_1fr_1fr_1fr_auto] sm:items-center sm:gap-3"><div><b className="text-sm">{i.name}</b><div className="mt-1 text-[10px] text-muted-foreground">Минимум {i.minimum} {i.unit}</div></div><div className="text-xs text-muted-foreground">{i.category}</div><div><b className={`font-mono-data text-sm ${i.quantity<=i.minimum?'text-destructive':''}`}>{i.quantity}</b> <span className="text-[10px] text-muted-foreground">{i.unit}</span>{i.quantity<=i.minimum&&<div className="text-[9px] font-bold text-destructive">Ниже минимума</div>}</div><div className="text-xs">{i.reserved} <span className="text-muted-foreground">{i.unit}</span></div><div className="text-xs text-muted-foreground">{i.location}</div><div className="sm:col-span-5"><button data-testid={`button-movement-${i.id}`} onClick={()=>setSelected(selected===i.id?undefined:i.id)} className="rounded-lg border border-border px-3 py-2 text-[10px] font-bold hover:bg-muted"><Plus size={13} className="mr-1 inline"/>Записать движение</button>{selected===i.id&&<div className="mt-3 grid gap-2 rounded-xl bg-muted/70 p-3 sm:grid-cols-[130px_1fr_auto]"><label className="text-[10px] font-bold">Количество (+приход / −расход)<Input data-testid={`input-stock-quantity-${i.id}`} type="number" value={qty} onChange={(e)=>setQty(e.target.value)} className="mt-1" placeholder="Например, -2"/></label><label className="text-[10px] font-bold">Основание<Input data-testid={`input-stock-reason-${i.id}`} value={reason} onChange={(e)=>setReason(e.target.value)} className="mt-1" placeholder="Расход на заказ №..."/></label><Button data-testid={`button-save-movement-${i.id}`} disabled={!qty||reason.length<2||movement.isPending} onClick={()=>submit(i.id)} className="self-end">{movement.isPending?'Сохраняем':'Сохранить'}</Button></div>}</div></div>)}</div></div></QueryState>
    {movement.isError&&<p className="mt-3 text-sm text-destructive">Не удалось сохранить движение склада.</p>}</>;
}

export function RetentionPage({ profileSlug }: { profileSlug: string }) {
  const params={profileSlug}; const q=useGetOspRetention(params,{query:{queryKey:getGetOspRetentionQueryKey(params)}});
  return <><PageHeading eyebrow="Вернуть вовремя" title="Повторные обращения" description="Клиенты, которым уже пора напомнить о себе."/>
    <QueryState loading={q.isLoading} error={q.isError} onRetry={()=>q.refetch()} empty={!q.data?.length}><div className="grid gap-3 xl:grid-cols-2">{q.data?.map((r)=><article data-testid={`card-retention-${r.id}`} key={r.id} className="rounded-2xl border border-border bg-card p-5"><div className="flex items-start justify-between gap-3"><div><span className="rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-bold text-amber-900">{r.daysSinceOrder} дней без заказа</span><h2 className="mt-3 font-display text-lg font-bold">{r.customerName}</h2><p className="mt-1 text-xs text-muted-foreground">{r.serviceName} · последний визит {dateLabel(r.lastOrderAt)}</p></div><div className="grid size-10 place-items-center rounded-xl bg-secondary text-secondary-foreground"><Bell size={17}/></div></div><div className="mt-4 rounded-xl bg-muted/70 p-3"><div className="mb-1 text-[9px] font-bold uppercase tracking-[.15em] text-muted-foreground">{r.reason}</div><p className="text-xs leading-5">{r.message}</p></div><div className="mt-4 flex flex-wrap items-center justify-between gap-3"><a href={`tel:${r.phone}`} className="text-xs font-bold text-primary"><Phone size={13} className="mr-1 inline"/>{r.phone}</a><div className="flex flex-wrap gap-2"><a aria-label={`Открыть напоминание WhatsApp для ${r.customerName}`} data-testid={`link-retention-contact-${r.id}`} href={r.channelUrl} target="_blank" rel="noreferrer" className="rounded-lg bg-primary px-3 py-2 text-xs font-bold text-primary-foreground">WhatsApp <ExternalLink size={13} className="ml-1 inline"/></a><a aria-label={`Поделиться напоминанием в Telegram для ${r.customerName}`} data-testid={`link-retention-telegram-${r.id}`} href={`https://t.me/share/url?url=${encodeURIComponent(`tel:${r.phone}`)}&text=${encodeURIComponent(r.message)}`} target="_blank" rel="noreferrer" className="rounded-lg border border-border px-3 py-2 text-xs font-bold hover:bg-muted">Telegram <ExternalLink size={13} className="ml-1 inline"/></a></div></div></article>)}</div></QueryState>
  </>;
}

export function AnalyticsPage({ profileSlug }: { profileSlug: string }) {
  const session = useGetOspSession();
  const { data: profiles } = useGetOspProfiles();
  const isAdmin = session.data?.user?.role === 'admin';
  const [selectedSlug, setSelectedSlug] = useState(profileSlug);
  useEffect(() => { setSelectedSlug(profileSlug); }, [profileSlug]);
  const reportSlug = isAdmin ? selectedSlug : profileSlug;
  const params = useMemo(() => ({ profileSlug: reportSlug, period: 'month' as const }), [reportSlug]);
  const q=useGetOspAnalytics(params,{query:{queryKey:getGetOspAnalyticsQueryKey(params)}});
  const a=q.data;
  const exportCsv = () => {
    if (!a) return;
    const cells = (values: unknown[]) => values.map((value) => {
      const text = String(value ?? '');
      return /[;,"\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
    }).join(';');
    const rows: unknown[][] = [
      ['Раздел', 'Показатель', 'Значение', 'Количество', 'Сумма', 'Команда', 'Доля выплаты', 'Выплата'],
      ['Сводка', 'Профиль', reportSlug === 'all' ? 'Все направления' : profiles?.find((item) => item.slug === reportSlug)?.name || reportSlug],
      ['Сводка', 'Период', a.period],
      ['Сводка', 'Выручка', a.revenue],
      ['Сводка', 'Заказы', a.orderCount],
      ['Сводка', 'Средний чек', a.averageCheck],
      ['Сводка', 'Входящие заявки', a.leads],
      ['Сводка', 'Конверсия, %', a.conversionPercent],
      ['Сводка', 'Фонд выплат', a.payrollTotal],
      [],
      ...a.profileBreakdown.map((item) => ['Направление', item.profileName, industryNames[item.industry], item.orders, item.revenue]),
      ...a.districts.map((item) => ['Район', item.district, '', item.orders, item.revenue]),
      ...a.serviceBreakdown.map((item) => ['Услуга', item.label, '', item.orders, item.revenue]),
      ...a.payroll.map((item) => ['Выплата', item.employeeName, '', item.completedOrders, item.revenue, item.teamName, item.payrollPercent, item.payout]),
    ];
    const blob = new Blob([`\uFEFF${rows.map(cells).join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = `omsk-service-analytics-${reportSlug}.csv`; anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <><PageHeading eyebrow="Показатели бизнеса" title="Аналитика" description="Выручка, конверсия, география спроса и выплаты." action={<div className="flex flex-wrap items-center gap-2">
      {isAdmin && <label className="sr-only" htmlFor="analytics-profile">Направление аналитики</label>}
      {isAdmin && <select id="analytics-profile" aria-label="Направление аналитики" data-testid="select-analytics-profile" value={selectedSlug} onChange={(e)=>setSelectedSlug(e.target.value)} className="h-10 rounded-xl border border-border bg-card px-3 text-xs font-bold"><option value="all">Все направления</option>{profiles?.map((profile)=><option key={profile.slug} value={profile.slug}>{profile.name}</option>)}</select>}
      <Button data-testid="button-export-analytics-csv" variant="outline" disabled={!a} onClick={exportCsv}><FileDown size={15}/>Экспорт CSV</Button>
    </div>}/>
    {isAdmin && <div className="mb-4 rounded-xl border border-border bg-card px-4 py-3 text-xs text-muted-foreground">Сводный режим показывает агрегаты по четырём направлениям. Выберите профиль, чтобы посмотреть отдельную команду.</div>}
    <QueryState loading={q.isLoading} error={q.isError} onRetry={()=>q.refetch()}>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"><Metric label="Выручка" value={rub(a?.revenue)} icon={Wallet} note="за месяц"/><Metric label="Заказы" value={a?.orderCount??'—'} icon={ClipboardList} note="принято в периоде"/><Metric label="Средний чек" value={rub(a?.averageCheck)} icon={Banknote} note="на один заказ"/><Metric label="Конверсия" value={`${a?.conversionPercent??0}%`} icon={ArrowRight} note={`${a?.leads??0} входящих заявок`}/><Metric label="Фонд выплат" value={rub(a?.payrollTotal)} icon={Banknote} note="команде за период"/></div>
      {a?.profileBreakdown?.length ? <section className="mt-5 rounded-2xl border border-border bg-card p-5"><div className="flex items-center justify-between gap-3"><div><div className="text-[10px] font-bold uppercase tracking-[.17em] text-muted-foreground">Профильная сводка</div><h2 className="mt-1 font-display text-lg font-bold">Вклад направлений</h2></div><span className="text-[10px] text-muted-foreground">За выбранный период</span></div><div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{a.profileBreakdown.map((item) => <article data-testid={`analytics-profile-${item.profileSlug}`} key={item.profileSlug} className="rounded-xl border border-border bg-muted/40 p-4"><div className="flex items-center justify-between gap-2"><b className="truncate text-xs">{item.profileName}</b><span className="rounded-full bg-card px-2 py-1 text-[9px] font-bold text-muted-foreground">{industryNames[item.industry]}</span></div><div className="mt-4 font-mono-data text-lg font-bold">{rub(item.revenue)}</div><div className="mt-1 text-[10px] text-muted-foreground">{item.orders} заказов</div></article>)}</div></section> : null}
      <div className="mt-5 grid gap-5 xl:grid-cols-[1.15fr_.85fr]"><section className="rounded-2xl border border-border bg-card p-5"><div className="text-[10px] font-bold uppercase tracking-[.17em] text-muted-foreground">Услуги и выручка</div><h2 className="mt-1 font-display text-lg font-bold">Что приносит оборот</h2><div className="mt-5 space-y-4">{a?.serviceBreakdown?.map((s,i)=>{const top=Math.max(...(a.serviceBreakdown||[]).map((x)=>x.revenue),1);return <div data-testid={`analytics-service-${i}`} key={s.label}><div className="mb-1.5 flex justify-between text-xs"><span className="font-semibold">{s.label}</span><span className="font-mono-data">{rub(s.revenue)} <span className="text-muted-foreground">· {s.orders} заказов</span></span></div><div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{width:`${s.revenue/top*100}%`}}/></div></div>;})}</div></section>
        <section className="rounded-2xl border border-border bg-card p-5"><div className="text-[10px] font-bold uppercase tracking-[.17em] text-muted-foreground">По районам</div><h2 className="mt-1 font-display text-lg font-bold">Где работаем чаще</h2><div className="mt-4 space-y-2">{a?.districts?.map((d,i)=><div data-testid={`analytics-district-${i}`} key={d.district} className="flex items-center gap-3 rounded-xl bg-muted/60 p-3"><span className="grid size-7 place-items-center rounded-lg bg-card font-mono-data text-[10px]">{String(i+1).padStart(2,'0')}</span><div className="min-w-0 flex-1"><b className="text-xs">{d.district}</b><div className="text-[10px] text-muted-foreground">{d.orders} заказов</div></div><b className="font-mono-data text-xs">{rub(d.revenue)}</b></div>)}</div></section></div>
      <section className="mt-5 overflow-hidden rounded-2xl border border-border bg-card"><div className="border-b border-border p-5"><div className="text-[10px] font-bold uppercase tracking-[.17em] text-muted-foreground">Начисления команде</div><h2 className="mt-1 font-display text-lg font-bold">Расчёт выплат</h2></div><div className="divide-y divide-border">{a?.payroll?.map((p,i)=><div data-testid={`row-payroll-${i}`} key={`${p.employeeName}-${i}`} className="grid grid-cols-[1fr_auto] gap-2 px-5 py-4 sm:grid-cols-[1.2fr_1fr_1fr_auto] sm:items-center"><div><b className="text-xs">{p.employeeName}</b><div className="text-[10px] text-muted-foreground">{p.teamName}</div></div><span className="text-xs text-muted-foreground">{p.completedOrders} выполнено</span><span className="text-xs">{rub(p.revenue)} · {p.payrollPercent}%</span><b className="font-mono-data text-xs">{rub(p.payout)}</b></div>)}</div></section>
    </QueryState>
  </>;
}

export function PublicOrderPage() {
  const { token }=useParams<{token:string}>(); const q=useGetOspPublicOrder(token||'',{query:{enabled:!!token,queryKey:getGetOspPublicOrderQueryKey(token||'')}});
  const stages: OspOrderStatus[]=['new','confirmed','assigned','on_way','in_progress','completed']; const idx=q.data?stages.indexOf(q.data.status):-1;
  return <div className="min-h-[100dvh] bg-background"><header className="border-b border-border bg-card"><div className="mx-auto flex max-w-3xl items-center gap-3 px-5 py-4"><div className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground"><Activity size={18}/></div><div><b className="font-display text-sm">ОмскСервис Про</b><div className="text-[10px] text-muted-foreground">статус вашего заказа</div></div><Link href="/" className="ml-auto text-xs font-bold text-primary">На витрину</Link></div></header>
    <main className="mx-auto max-w-3xl px-4 py-7 sm:px-6 sm:py-12"><QueryState loading={q.isLoading} error={q.isError} onRetry={()=>q.refetch()}>{q.data&&<div className="page-enter"><div className="rounded-3xl bg-[#1e3433] p-6 text-[#f3f0e6] sm:p-9"><div className="text-[10px] font-bold uppercase tracking-[.2em] text-[#edbb5c]">Заказ {q.data.orderNumber}</div><h1 className="mt-2 font-display text-3xl font-extrabold">{q.data.statusLabel}</h1><p className="mt-2 text-sm text-white/65">{q.data.serviceName} · {q.data.customerName}</p><div className="mt-8 flex items-center">{stages.map((s,i)=><div key={s} className="flex flex-1 items-center last:flex-none"><span className={`grid size-8 shrink-0 place-items-center rounded-full border text-[10px] font-bold ${i<=idx?'border-[#edbb5c] bg-[#edbb5c] text-[#1e3433]':'border-white/20 text-white/45'}`}>{i<idx?<Check size={14}/>:i+1}</span>{i<stages.length-1&&<span className={`h-[2px] flex-1 ${i<idx?'bg-[#edbb5c]':'bg-white/15'}`}/>}</div>)}</div><div className="mt-3 flex justify-between text-[9px] text-white/55"><span>Заявка</span><span>В пути</span><span>Завершён</span></div><div className="mt-7 flex items-center justify-between border-t border-white/15 pt-5"><span className="text-xs text-white/65">Стоимость заказа</span><b className="font-mono-data text-xl">{rub(q.data.total)}</b></div></div>
      <div className="mt-5 rounded-2xl border border-border bg-card p-5"><div className="flex items-center justify-between"><h2 className="font-display text-lg font-bold">Фото хода работ</h2><span className="text-[10px] text-muted-foreground">Обновлено {dateLabel(q.data.updatedAt)}</span></div>{q.data.photos.length?<div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">{q.data.photos.map((p)=><a href={p.url} target="_blank" rel="noreferrer" key={p.id} className="aspect-[4/3] overflow-hidden rounded-xl bg-muted"><img data-testid={`img-tracker-photo-${p.id}`} src={p.url} alt={`Фото этапа ${p.category}`} loading="lazy" decoding="async" width={960} height={720} className="size-full object-cover"/></a>)}</div>:<div className="mt-4 rounded-xl bg-muted p-6 text-center text-xs text-muted-foreground">Фото появятся здесь по мере выполнения заказа.</div>}</div>
      <div className="mt-4 flex items-start gap-3 rounded-2xl border border-border bg-card p-4"><ShieldCheck className="mt-0.5 text-primary" size={18}/><p className="text-xs leading-5 text-muted-foreground">Эта ссылка показывает только безопасную информацию о ходе заказа. По вопросам позвоните диспетчеру: <a href="tel:+73812990000" className="font-bold text-primary">+7 (3812) 99-00-00</a></p></div></div>}</QueryState></main>
  </div>;
}
