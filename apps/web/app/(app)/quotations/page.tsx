'use client';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Badge, Button, Card, ErrorText, Input, PageHeader, Select, Table } from '@/components/ui';
import { useCan } from '@/lib/auth';
import { fmtDate, inr, label } from '@/lib/format';
import { usePagedList } from '@/components/Pager';

const STATUSES = ['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'CONVERTED'];

export default function QuotationsPage() {
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [status, setStatus] = useState('');
  const path = usePathname();
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get('status') || '';
    setStatus(STATUSES.includes(value) ? value : '');
  }, [path]);
  useEffect(() => {
    const t = setTimeout(() => setTerm(q), 250);
    return () => clearTimeout(t);
  }, [q]);
  const { data, error, pager } = usePagedList(`/quotations?q=${encodeURIComponent(term)}&status=${status}`);
  const can = useCan();
  return (
    <>
      <PageHeader title="Quotations">
        {can.sales && (
          <Link href="/quotations/new">
            <Button>New quotation</Button>
          </Link>
        )}
      </PageHeader>
      <Card>
        <div
          className="mb-4 flex gap-1 overflow-x-auto border-b border-line pb-2"
          role="group"
          aria-label="Filter by status"
        >
          {['', ...STATUSES].map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={status === v}
              onClick={() => setStatus(v)}
              className="shrink-0 rounded-lg px-3 py-2 text-sm font-medium text-muted hover:bg-tint aria-pressed:bg-blue-50 aria-pressed:text-blue-800"
            >
              {v ? label(v) : 'All'}
            </button>
          ))}
        </div>
        <div className="mb-3 flex flex-wrap gap-2">
          <Input
            className="max-w-xs"
            placeholder="Search number, customer or mobile"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search quotations"
          />
        </div>
        <ErrorText>{error}</ErrorText>
        <Table
          head={[
            'Number',
            'Customer',
            'System',
            { label: 'Total incl. GST', num: true },
            'Valid until',
            'Status',
          ]}
          empty={data?.length === 0}
        >
          {data?.map((r) => (
            <tr key={r.id}>
              <td>
                <Link className="font-medium text-navy underline" href={`/quotations/${r.id}`}>
                  {r.number}
                </Link>{' '}
                <span className="text-muted">v{r.versions[0]?.version}</span>
              </td>
              <td>
                {r.customer.name}
                <div className="text-xs text-muted">{r.customer.phone}</div>
              </td>
              <td>{Number(r.versions[0]?.systemSizeKw)} kW</td>
              <td className="num">{inr(r.versions[0]?.total, 0)}</td>
              <td>{fmtDate(r.validUntil)}</td>
              <td>
                <Badge status={r.status} />
              </td>
            </tr>
          ))}
        </Table>
        {pager}
      </Card>
    </>
  );
}
