'use client';
import Link from 'next/link';
import { useState } from 'react';
import { D } from '@solar-epc/core';
import { fmtDate, dateInput, inr } from '@/lib/format';
import { download, openDocument } from '@/lib/api';
import { useAction, useApi } from '@/lib/useApi';
import { Button, Card, ErrorText, Field, Input, Table } from './ui';

type Entry = {
  customer: string;
  date: string;
  kind: string;
  invoiceId: string;
  invoice: string;
  reference: string;
  amount: string;
  balance: string;
  receipt: string | null;
};
export function CustomerLedger({ id }: { id: string }) {
  const { data, error } = useApi<Entry[]>('/customers/' + id + '/ledger');
  return (
    <div className="mt-4">
      <ErrorText>{error}</ErrorText>
      {data && <Ledger rows={data} customer />}
    </div>
  );
}

export function Ledger({ rows, customer = false }: { rows: Entry[]; customer?: boolean }) {
  const [from, start] = useState('');
  const [to, end] = useState('');
  const act = useAction();
  const entries = rows.filter((e) => (!from || dateInput(e.date) >= from) && (!to || dateInput(e.date) <= to));
  const opening = rows.filter((e) => dateInput(e.date) < from).at(-1)?.balance ?? '0';
  const closing = entries.at(-1)?.balance ?? opening;
  const total = (kind: string) =>
    entries
      .filter((e) => e.kind === kind)
      .reduce((a, e) => a.plus(e.amount), D(0))
      .abs()
      .toString();
  function exportCsv() {
    const csv = [
      ['Date', 'Customer', 'Invoice', 'Entry', 'Reference', 'Amount', 'Balance'],
      ...entries.map((e) => [dateInput(e.date), e.customer, e.invoice || '', e.kind, e.reference || '', e.amount, e.balance]),
    ]
      .map((row) =>
        row.map((v, i) => '"' + (i < 5 && /^\s*[=+@-]/.test(v) ? "'" : '') + v.replaceAll('"', '""') + '"').join(','),
      )
      .join('\r\n');
    download(new Blob(['\uFEFF' + csv], { type: 'text/csv' }), 'Tax-invoice-ledger.csv');
  }
  return (
    <Card
      title={customer ? 'Customer ledger · tax invoices' : 'Tax invoice ledger'}
      action={
        <Button variant="outline" size="sm" onClick={exportCsv}>
          Export CSV
        </Button>
      }
    >
      <div className="flex flex-wrap gap-3">
        <Field label="From">
          <Input type="date" max={to} value={from} onChange={(e) => start(e.target.value)} />
        </Field>
        <Field label="Through">
          <Input type="date" min={from} value={to} onChange={(e) => end(e.target.value)} />
        </Field>
      </div>
      <div className="my-4 grid grid-cols-2 gap-2 text-sm md:grid-cols-5">
        {Object.entries({
          Opening: opening,
          Invoiced: total('Invoice'),
          Payments: total('Payment'),
          Credits: total('Credit note'),
          Closing: closing,
        }).map(([k, v]) => (
          <div key={k} className="rounded bg-tint p-3">
            <p className="text-xs text-muted">{k}</p>
            <b>{inr(v)}</b>
          </div>
        ))}
      </div>
      <ErrorText>{act.error}</ErrorText>
      <Table head={['Date', 'Invoice', 'Type', 'Reference', 'Amount', 'Balance', '']} empty={!entries.length}>
        {entries.map((e, i) => (
          <tr key={i}>
            <td>{fmtDate(e.date)}</td>
            <td>
              <Link className="text-navy underline" href={'/invoices/' + e.invoiceId}>
                {e.invoice}
              </Link>
              {!customer && <p className="text-xs">{e.customer}</p>}
            </td>
            <td>{e.kind}</td>
            <td>{e.reference}</td>
            <td className="num">{inr(e.amount)}</td>
            <td className="num">{inr(e.balance)}</td>
            <td>
              {e.receipt && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => act.run(() => openDocument('/payments/' + e.receipt + '/receipt'))}
                >
                  Receipt
                </Button>
              )}
            </td>
          </tr>
        ))}
      </Table>
    </Card>
  );
}
