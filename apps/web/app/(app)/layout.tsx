'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Loading } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';

const groups = [
  ['Workspace', 'Dashboard', 'Reports'],
  ['Sales', 'Leads', 'Customers', 'Quotations'],
  ['Operations', 'Projects', 'Inventory', 'Products', 'Kits'],
  ['Finance', 'Invoices'],
  ['Administration', 'Settings'],
];
const paths: Record<string, string> = {
  Dashboard: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  Reports: 'M4 4v16h17M9 15v-4m5 4V5m5 10V8',
  Leads: 'M3 4h18l-7 9v6l-4 2v-8z',
  Customers: 'M15 21v-2a6 5 0 0 0-12 0v2M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M17 4q6 3 0 6m0 4q5 1 4 7',
  Quotations: 'M5 3h10l4 4v14H5z M14 3v6h5M9 13h6m-6 4h4',
  Projects: 'M2 6h8l2 2h10v12H2z M3 11h18',
  Inventory: 'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5M12 12v10M8 5l9 5',
  Products: 'M5 4h14l3 13H2z M12 4v13M4 10h16M12 17v4m-5 0h10',
  Kits: 'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5M2 17l10 5 10-5',
  Invoices: 'M5 3h14v18l-4-2-3 2-3-2-4 2z M9 7h6m-6 3h6m-6-3c6 0 6 6 0 6l4 3',
  Settings: 'M3 7h5m4 0h9M3 17h10m4 0h4M8 5h4v4H8zM13 15h4v4h-4z',
  Search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  Menu: 'M3 6h18M3 12h18M3 18h18',
};
function Icon({ name }: { name: string }) {
  return (
    <svg
      aria-hidden
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
const href = (name: string) => (name === 'Dashboard' ? '/' : '/' + name.toLowerCase());
function Finder({ pages, close }: { pages: string[]; close: () => void }) {
  const [q, set] = useState('');
  const [rows, update] = useState<{ url: string; text: string }[]>([]);
  const [message, status] = useState('');
  useEffect(() => {
    let active = true;
    update([]);
    status('');
    if (q.trim().length < 2) return;
    status('Searching…');
    const timer = setTimeout(async () => {
      try {
        const lists = await Promise.all(
          ['customers', 'quotations', 'invoices'].map(async (type) => {
            const data = await api.get<any[]>('/' + type + '?page=1&q=' + encodeURIComponent(q.trim()));
            return data
              .slice(0, 4)
              .map((r) => ({
                url: '/' + type + '/' + r.id,
                text:
                  type === 'customers'
                    ? r.name + ' · ' + (r.phone || 'Customer')
                    : (r.number || 'Draft') + ' · ' + r.customer.name,
              }));
          }),
        );
        if (active) {
          update(lists.flat());
          status(lists.flat().length ? '' : 'No matching records');
        }
      } catch {
        if (active) status('Could not search records. Try again.');
      }
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [q]);
  return (
    <>
      <input
        autoFocus
        aria-label="Search workspace"
        placeholder="Pages, customers, quotations or invoices"
        className="w-full border-b border-line p-4"
        value={q}
        onChange={(e) => set(e.target.value)}
      />
      <div className="grid gap-1 p-3 text-sm">
        {pages
          .filter((n) => n.toLowerCase().includes(q.toLowerCase()))
          .map((n) => (
            <Link className="flex gap-3 rounded-lg p-3 hover:bg-tint" key={n} href={href(n)} onClick={close}>
              <Icon name={n} />
              {n}
            </Link>
          ))}
        {rows.map((r) => (
          <Link className="rounded-lg p-3 hover:bg-tint" key={r.url} href={r.url} onClick={close}>
            {r.text}
          </Link>
        ))}
        {message && (
          <p role="status" className="p-3 text-muted">
            {message}
          </p>
        )}
      </div>
    </>
  );
}
export default function Layout({ children }: { children: React.ReactNode }) {
  const { me, loading, logout } = useAuth(),
    router = useRouter(),
    path = usePathname();
  const [compact, toggle] = useState(false),
    [search, mode] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const open = (find: boolean) => {
    mode(find);
    dialog.current?.showModal();
  };
  const close = () => dialog.current?.close();
  useEffect(() => {
    if (!loading && !me) router.replace('/login');
  }, [loading, me, router]);
  useEffect(() => {
    toggle(localStorage.getItem('compactNav') === '1');
    function key(e: KeyboardEvent) {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'k' &&
        !document.querySelector('[aria-modal=true]')
      ) {
        e.preventDefault();
        open(true);
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  if (loading || !me) return <Loading />;
  const pages = groups
    .flatMap((g) => g.slice(1))
    .filter((n) => (n === 'Settings' ? me.role === 'ADMIN' : n !== 'Leads' || me.role !== 'ACCOUNTS'));
  const active = pages.find((n) => href(n) === '/' + path.split('/')[1]);
  const link = (n: string, mini = false) => (
    <Link
      key={n}
      href={href(n)}
      onClick={close}
      title={n}
      aria-label={n}
      aria-current={active === n ? 'page' : undefined}
      className={'navitem ' + (mini ? 'justify-center' : '')}
    >
      <Icon name={n} />
      {!mini && n}
    </Link>
  );
  const panel = (mini: boolean) => (
    <>
      <div className="flex items-center gap-3 p-4 font-semibold leading-tight">
        <span className="sun">☀</span>
        {!mini && me.companyName}
      </div>
      <nav className="flex-1 overflow-y-auto px-3">
        {groups.map(([group, ...items]) => {
          const visible = items.filter((n) => pages.includes(n));
          return visible.length ? (
            <div className="mb-4" key={group}>
              {!mini && (
                <p className="px-3 py-2 text-[10px] font-semibold uppercase tracking-[.15em] text-slate-400">
                  {group}
                </p>
              )}
              {visible.map((n) => link(n, mini))}
            </div>
          ) : null;
        })}
      </nav>
      <button
        className="border-t border-white/15 p-4 text-sm"
        aria-label="Sign out"
        title="Sign out"
        onClick={logout}
      >
        {mini ? '↪' : 'Sign out'}
      </button>
    </>
  );
  return (
    <div className="flex min-h-screen">
      <aside
        className={
          'sticky top-0 hidden h-dvh shrink-0 flex-col bg-navy text-white md:flex ' +
          (compact ? 'w-18' : 'w-59')
        }
      >
        {panel(compact)}
      </aside>
      <div className="min-w-0 flex-1">
        <header className="flex items-center gap-4 border-b border-line bg-white px-4 py-3 lg:px-8">
          <button
            aria-label="Toggle sidebar"
            aria-expanded={!compact}
            className="hidden p-2 md:block"
            onClick={() => {
              toggle(!compact);
              localStorage.setItem('compactNav', compact ? '0' : '1');
            }}
          >
            <Icon name="Menu" />
          </button>
          <button
            onClick={() => open(true)}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-xl bg-tint px-3 py-2.5 text-sm text-muted sm:max-w-md"
          >
            <Icon name="Search" />
            Search<span className="hidden sm:inline">workspace</span>
            <kbd className="ml-auto hidden rounded border border-line bg-white px-2 text-xs sm:block">
              ⌘ / Ctrl K
            </kbd>
          </button>
          <div className="ml-auto hidden text-right text-sm font-semibold sm:block">
            {me.name}
            <div className="text-xs font-normal capitalize text-muted">{me.role.toLowerCase()}</div>
          </div>
          <span
            title={me.name}
            className="grid size-10 place-items-center rounded-full bg-blue-100 text-sm font-bold text-blue-800"
          >
            {me.name
              .split(' ')
              .map((s) => s[0])
              .join('')
              .slice(0, 2)}
          </span>
        </header>
        <main className="mx-auto max-w-[1440px] p-4 pb-28 md:p-6 lg:p-8">{children}</main>
      </div>
      <nav className="dock md:hidden">
        {['Dashboard', pages.includes('Leads') ? 'Leads' : 'Customers', 'Quotations', 'Invoices'].map((n) =>
          link(n),
        )}
        <button className="navitem" onClick={() => open(false)}>
          <Icon name="Menu" />
          More
        </button>
      </nav>
      <dialog
        onClose={() => mode(false)}
        aria-label={search ? 'Workspace search' : 'Navigation'}
        ref={dialog}
        onClick={(e) => {
          if (e.target === dialog.current) close();
        }}
        className="m-auto max-h-[85dvh] w-[92vw] max-w-lg rounded-2xl backdrop:bg-slate-950/50"
      >
        <div className={search ? '' : 'bg-navy text-white'}>
          <button onClick={close} className="float-right p-4 text-sm">
            Close
          </button>
          {search ? <Finder pages={pages} close={close} /> : panel(false)}
        </div>
      </dialog>
    </div>
  );
}
