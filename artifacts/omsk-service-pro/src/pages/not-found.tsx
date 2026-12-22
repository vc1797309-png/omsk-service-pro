import { Link } from 'wouter';
import { ArrowLeft, MapPin } from 'lucide-react';

export default function NotFound() {
  return <main className="grid min-h-[100dvh] place-items-center bg-background px-5">
    <div className="w-full max-w-lg rounded-[28px] border border-border bg-card p-8 sm:p-10">
      <div className="mb-7 grid size-12 place-items-center rounded-2xl bg-secondary text-secondary-foreground"><MapPin size={22}/></div>
      <div className="font-mono-data text-xs font-semibold uppercase tracking-[.2em] text-primary">Ошибка маршрута · 404</div>
      <h1 className="mt-3 font-display text-4xl font-extrabold tracking-[-.05em]">Такой страницы<br/>здесь нет.</h1>
      <p className="mt-3 max-w-sm text-sm leading-6 text-muted-foreground">Похоже, адрес изменился или ссылка устарела. Вернитесь в рабочий центр или на витрину.</p>
      <div className="mt-7 flex flex-wrap gap-2">
        <Link href="/" data-testid="link-notfound-home" className="rounded-xl bg-primary px-4 py-3 text-xs font-bold text-primary-foreground">На витрину</Link>
        <Link href="/dashboard" data-testid="link-notfound-dashboard" className="rounded-xl border border-border px-4 py-3 text-xs font-bold"><ArrowLeft size={14} className="mr-2 inline"/>В рабочий центр</Link>
      </div>
    </div>
  </main>;
}
