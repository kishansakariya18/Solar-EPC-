'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Input, Badge, Card, ErrorText, PageHeader, Select, Table } from '@/components/ui';
import { fmtDate, inr, label } from '@/lib/format';
import { usePagedList } from '@/components/Pager';

const STATUSES = ['DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'CANCELLED'];

export default function InvoicesPage() {
  const [q, search] = useState('');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const { data, error, pager } = usePagedList(
    `/invoices?q=${encodeURIComponent(q)}&status=${status}&type=${type}`,
  );
  return (
    <>
      <PageHeader title="Invoices" sub="Create an invoice from an accepted quotation" />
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
            placeholder="Search invoice or customer"
            className="max-w-xs"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          <Select className="w-44" value={type} onChange={(e) => setType(e.target.value)} aria-label="Type">
            <option value="">All types</option>
            <option value="TAX_INVOICE">Tax invoices</option>
            <option value="PROFORMA">Proforma invoices</option>
          </Select>
        </div>
        <ErrorText>{error}</ErrorText>
        <Table
          head={[
            'Number',
            'Type',
            'Customer',
            'Date',
            { label: 'Total', num: true },
            { label: 'Balance due', num: true },
            'Status',
          ]}
          empty={data?.length === 0}
        >
          {data?.map((i) => {
            const credited = i.creditNotes.reduce((a: number, c: any) => a + Number(c.total), 0);
            const balance = i.status === 'DRAFT' ? null : Number(i.total) - Number(i.amountPaid) - credited;
            return (
              <tr key={i.id}>
                <td>
                  <Link className="font-medium text-navy underline" href={`/invoices/${i.id}`}>
                    {i.number ?? 'Draft'}
                  </Link>
                </td>
                <td>{i.type === 'PROFORMA' ? 'Proforma' : 'Tax invoice'}</td>
                <td>{i.customer.name}</td>
                <td>{fmtDate(i.issueDate)}</td>
                <td className="num">{inr(i.total)}</td>
                <td className="num">{balance == null ? '—' : inr(balance)}</td>
                <td>
                  <Badge status={i.status} />
                </td>
              </tr>
            );
          })}
        </Table>
        {pager}
      </Card>
    </>
  );
}
