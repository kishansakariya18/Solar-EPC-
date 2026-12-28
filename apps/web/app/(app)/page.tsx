'use client';
import Link from 'next/link';
import { Badge, Button, Card, ErrorText, Loading, PageHeader, Table } from '@/components/ui';
import { useCan } from '@/lib/auth';
import { inr, fmtDate, label } from '@/lib/format';
import { useApi } from '@/lib/useApi';

export default function Dashboard() {
  const { data, error, loading } = useApi('/dashboard');
  const can = useCan();
  const {data:report,error:reportError}=useApi('/reports?summary=1');
  if (loading) return <Loading />;
  if (!data) return <ErrorText>{error}</ErrorText>;
  const q = data.quotationsByStatus as Record<string, number>;
  const open = (q.DRAFT ?? 0) + (q.SENT ?? 0);
  const stats = [
    { label: 'Open quotations', value: String(open) },
    { label: 'Accepted, to invoice', value: String(q.ACCEPTED ?? 0) },
    { label: 'Billed (tax invoices)', value: inr(data.billed, 0) },
    { label: 'Outstanding', value: inr(data.outstanding, 0) },
  ];
  return (
    <>
      <PageHeader title="Dashboard" sub={`${data.customers} ${data.customers === 1 ? 'customer' : 'customers'}`}>
        <Link href="/reports" className="rounded-md border border-line bg-white px-4 py-2 text-sm">View reports</Link>
        {can.sales && <Link href="/quotations/new"><Button>New quotation</Button></Link>}
      </PageHeader>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg border border-line bg-white p-4">
            <div className="text-xs text-muted">{s.label}</div>
            <div className="mt-1 font-display text-xl font-bold text-navy sm:text-2xl">{s.value}</div>
          </div>
        ))}
      </div>
      <ErrorText>{reportError}</ErrorText>
      {report && <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg bg-navy p-5 text-white">
          <div className="flex justify-between text-sm"><span>Quotation pipeline</span><span className="text-amber">{report.won} won / {report.quotes} total</span></div>
          <div className="my-4 flex h-3 overflow-hidden rounded-full bg-white/10">
            {Object.entries(q).map(([s,n])=><span key={s} title={label(s)+' · '+n} style={{width:(100*n/report.quotes)+'%'}} className={({DRAFT:'bg-slate-400',SENT:'bg-sky-400',ACCEPTED:'bg-amber',CONVERTED:'bg-emerald-400'} as Record<string,string>)[s]||'bg-rose-400'}/>)}
          </div>
          <div className="flex flex-wrap gap-3 text-xs">{Object.entries(q).map(([s,n])=><span key={s}>{label(s)} · {n}</span>)}</div>
          {can.accounts && <div className="mt-5 grid grid-cols-2 gap-3 border-t border-white/20 pt-4">
            <div><p className="text-xs text-white/70">Received</p><strong>{inr(data.received)}</strong></div>
            <div><p className="text-xs text-white/70">Customer credits due</p><strong>{inr(data.creditsDue)}</strong></div>
          </div>}
        </section>
        <Card title="Work queue">
          {can.sales && <Link href="/leads" className="flex justify-between text-sm font-semibold">Follow-ups due <span>{report.leads.length}</span></Link>}
          {report.leads.slice(0,3).map((l:any)=><p key={l.id} className="mt-1 text-xs text-muted">{l.name} · {fmtDate(l.followUp)} · {l.owner}</p>)}
          <Link href="/projects" className="mt-3 flex justify-between text-sm font-semibold">Active projects <span>{report.projects.length}</span></Link>
          {report.projects.slice(0,3).map((p:any)=><Link key={p.id} href={'/projects#'+p.id} className="mt-1 block text-xs text-muted">{p.customer.name} · {label(p.status)} · {fmtDate(p.targetDate)}</Link>)}
        </Card>
      </div>}
      <Card title="Recent quotations"  action={<Link href="/quotations" className="text-sm font-medium text-navy underline">View all</Link>}>
        <Table head={['Number', 'Customer', 'System', { label: 'Total', num: true }, 'Status']} empty={data.recentQuotations.length === 0}>
          {data.recentQuotations.map((r: any) => (
            <tr key={r.id}>
              <td><Link className="font-medium text-navy underline" href={`/quotations/${r.id}`}>{r.number}</Link> <span className="text-muted">v{r.versions[0]?.version}</span></td>
              <td>{r.customer.name}</td>
              <td>{Number(r.versions[0]?.systemSizeKw)} kW</td>
              <td className="num">{inr(r.versions[0]?.total, 0)}</td>
              <td><Badge status={r.status} /></td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
