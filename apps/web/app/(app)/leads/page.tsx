'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/useApi';
import { dateInput, fmtDate, label, today } from '@/lib/format';
import { Button, Card, Field, Input, Modal, PageHeader, Select, Table, Textarea, ErrorText, Loading } from '@/components/ui';
import { CustomerForm } from '@/components/CustomerForm';

const stages = ['NEW', 'CONTACTED', 'SURVEY', 'QUOTED', 'NEGOTIATION', 'WON', 'LOST'];
const due = (l: any) => l.followUp && dateInput(l.followUp) <= today() && !['WON', 'LOST'].includes(l.stage);
export default function Leads() {
  const { data, error, reload, loading } = useApi<any[]>('/leads');
  const [edit, set] = useState<any>(null);
  const [convert, select] = useState<any>();
  const [search, filter] = useState('');
  const [pending, toggle] = useState(false);
  const action = useAction();
  const [query, find] = useState('');
  const customers = useApi<any[]>(edit ? '/customers?q=' + encodeURIComponent(query) : null);
  if (loading) return <Loading />;
  const rows = (data ?? []).filter(
    (l) =>
      (!pending || due(l)) &&
      [l.name, l.phone, l.owner, l.source, l.stage].join(' ').toLowerCase().includes(search.toLowerCase()),
  );
  async function save(l: any) {
    const body = { ...l, followUp: l.followUp ? dateInput(l.followUp) : null, customerId: l.customerId || null };
    if (l.id) await api.put('/leads/' + l.id, body);
    else await api.post('/leads', body);
    set(null);
    select(null);
    await reload();
  }
  return (
    <>
      <PageHeader title="Leads" sub={(data?.filter(due).length ?? 0) + ' follow-ups due'}>
        <Button onClick={() => set({ stage: 'NEW' })}>New lead</Button>
      </PageHeader>
      <ErrorText>{error}</ErrorText>
      <Card>
        <div className="mb-4 flex flex-wrap gap-4 text-sm">
          <Input
            placeholder="Search name, mobile, source or stage"
            className="max-w-sm"
            value={search}
            onChange={(e) => filter(e.target.value)}
          />
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={pending} onChange={(e) => toggle(e.target.checked)} />
            Due today & overdue
          </label>
        </div>
        <Table head={['Lead', 'Stage', 'Owner', 'Follow-up', 'Next action']} empty={!rows.length}>
          {rows.map((l) => (
            <tr key={l.id}>
              <td>
                <button className="font-semibold text-navy underline" onClick={() => set(l)}>
                  {l.name}
                </button>
                <p className="text-xs text-muted">
                  {l.phone} · {l.source}
                </p>
              </td>
              <td>{label(l.stage)}</td>
              <td>{l.owner}</td>
              <td className={due(l) ? 'text-red-700' : ''}>{fmtDate(l.followUp)}</td>
              <td>
                {l.customerId ? (
                  <Link className="text-navy underline" href={'/quotations/new?customerId=' + l.customerId}>
                    New quotation
                  </Link>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => select(l)}>
                    Create customer
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </Table>
      </Card>
      {edit && (
        <Modal title={edit.id ? 'Update lead' : 'New lead'} onClose={() => set(null)}>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              action.run(() => save(edit));
            }}
          >
            {Object.entries({
              name: 'Name',
              phone: 'Mobile',
              owner: 'Assigned to',
              source: 'Lead source',
              followUp: 'Follow-up date',
            }).map(([k, title]) => (
              <Field key={k} label={title}>
                <Input
                  type={k === 'followUp' ? 'date' : 'text'}
                  required={['name', 'phone'].includes(k)}
                  value={k === 'followUp' ? dateInput(edit[k]) : (edit[k] ?? '')}
                  onChange={(e) => set({ ...edit, [k]: e.target.value })}
                />
              </Field>
            ))}
            <Field label="Stage">
              <Select value={edit.stage} onChange={(e) => set({ ...edit, stage: e.target.value })}>
                {stages.map((s) => (
                  <option key={s} value={s}>
                    {label(s)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Find existing customer">
              <Input value={query} onChange={(e) => find(e.target.value)} />
            </Field>
            <Field label="Link customer">
              <Select value={edit.customerId || ''} onChange={(e) => set({ ...edit, customerId: e.target.value })}>
                <option value="">Unlinked</option>
                {customers.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.phone}
                  </option>
                ))}
              </Select>
            </Field>
            <Field className="sm:col-span-2" label="Notes / next action">
              <Textarea rows={3} value={edit.notes ?? ''} onChange={(e) => set({ ...edit, notes: e.target.value })} />
            </Field>
            <ErrorText>{action.error}</ErrorText>
            <Button disabled={action.busy}>Save lead</Button>
          </form>
        </Modal>
      )}
      {convert && (
        <Modal title="Create and link customer" onClose={() => select(null)}>
          <ErrorText>{action.error}</ErrorText>
          <CustomerForm
            preset={{ name: convert.name, phone: convert.phone }}
            onSaved={(c) => {
              select(null);
              set({ ...convert, customerId: c.id });
              action.run(() => save({ ...convert, customerId: c.id }));
            }}
          />
        </Modal>
      )}
    </>
  );
}
