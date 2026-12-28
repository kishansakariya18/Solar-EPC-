'use client';
import Link from 'next/link';
import { Ledger } from '@/components/Ledger';
import { Card, ErrorText, Loading, PageHeader } from '@/components/ui';
import { useCan } from '@/lib/auth';
import { fmtDate, inr, label } from '@/lib/format';
import { useApi } from '@/lib/useApi';

export default function Reports() {
  const { data, error, loading } = useApi('/reports');
  const can = useCan();
  if (loading) return <Loading />;
  if (!data) return <ErrorText>{error}</ErrorText>;
  return (
    <>
      <PageHeader title="Business reports" sub="All-time sales and active installations" />
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Card title="Quotation conversion">
            <strong className="text-2xl">{data.quotes ? ((data.won * 100) / data.quotes).toFixed(1) + '%' : '—'}</strong>
            <p className="text-sm text-muted">
              {data.won} accepted or converted of {data.quotes} quotations
            </p>
          </Card>
          {data.profit && (
            <Card title="Estimated gross profit">
              <strong className="text-2xl">{inr(data.profit.amount)}</strong>
              <p className="text-sm text-muted">
                Before GST · {data.profit.count} of {data.won} won jobs have complete cost estimates
              </p>
            </Card>
          )}
        </div>
        <Card title="Open installations">
          {!data.projects.length && <p className="text-sm text-muted">No active projects</p>}
          {data.projects.map((p: any) => (
            <Link
              key={p.id}
              className="flex flex-wrap justify-between gap-2 border-b border-line py-2 text-sm"
              href={'/projects#' + p.id}
            >
              <b>
                {p.customer.name} · {p.systemSizeKw} kW
              </b>
              <span>
                {label(p.status)} · Target {fmtDate(p.targetDate)}
              </span>
            </Link>
          ))}
        </Card>
        {can.accounts && <Ledger rows={data.entries} />}
      </div>
    </>
  );
}
