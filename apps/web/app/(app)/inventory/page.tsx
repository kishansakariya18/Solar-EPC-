'use client';
import { D } from '@solar-epc/core';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useAction, useApi } from '@/lib/useApi';
import { fmtDate, label, UNIT_LABEL } from '@/lib/format';
import { Button, Card, Field, Input, Modal, PageHeader, Select, Table, ErrorText, Loading } from '@/components/ui';

export default function Inventory() {
  const { data, error, loading, reload } = useApi<any[]>('/inventory');
  const projects = useApi<any[]>('/projects');
  const [edit, set] = useState<any>();
  const [search, filter] = useState('');
  const can = useCan();
  const act = useAction();
  if (loading) return <Loading />;
  const rows = data?.filter((p) =>
    [p.name, p.sku, p.brand, ...p.movements.map((m: any) => m.serial)]
      .join(' ')
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  return (
    <>
      <PageHeader
        title="Inventory"
        sub="Track receipts, site dispatches and returns. Search a serial to find its project."
      />
      <ErrorText>{error || projects.error}</ErrorText>
      <Card>
        <Input
          className="mb-4 max-w-sm"
          placeholder="Product, SKU, brand or serial"
          value={search}
          onChange={(e) => filter(e.target.value)}
        />
        <Table head={['Product', 'In stock', 'History', '']} empty={!rows?.length}>
          {rows?.map((p) => (
            <tr key={p.id}>
              <td>
                <strong>{p.name}</strong>
                <p className="text-xs text-muted">{p.sku}</p>
              </td>
              <td className="whitespace-nowrap">
                {p.movements.reduce((a: ReturnType<typeof D>, m: any) => a.plus(m.quantity), D(0)).toString()}{' '}
                {UNIT_LABEL[p.unit]}
              </td>
              <td>
                {p.movements.length > 0 && (
                  <details>
                    <summary>{p.movements.length} movements</summary>
                    {p.movements.map((m: any) => (
                      <div key={m.id} className="my-2 min-w-56 border-t border-line pt-2 text-xs">
                        {fmtDate(m.createdAt)} · {m.project ? (Number(m.quantity) < 0 ? 'Dispatch' : 'Return') : 'Received'}{' '}
                        · {m.quantity} {UNIT_LABEL[p.unit]}
                        <br />
                        {[m.serial, m.project?.customer.name, m.reference].filter(Boolean).join(' · ')}
                      </div>
                    ))}
                  </details>
                )}
              </td>
              <td>
                {can.admin && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      act.setError(null);
                      set({ productId: p.id, kind: 'RECEIVE', quantity: '1', serial: '', reference: '', projectId: '' });
                    }}
                  >
                    Move stock
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </Table>
      </Card>
      {edit && (
        <Modal title={data?.find((p) => p.id === edit.productId)?.name} onClose={() => set(null)}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              act.run(async () => {
                await api.post('/inventory', { ...edit, projectId: edit.kind === 'RECEIVE' ? null : edit.projectId });
                set(null);
                await reload();
              });
            }}
          >
            <Field label="Movement">
              <Select value={edit.kind} onChange={(e) => set({ ...edit, kind: e.target.value })}>
                {['RECEIVE', 'DISPATCH', 'RETURN'].map((k) => (
                  <option key={k} value={k}>
                    {label(k)}
                  </option>
                ))}
              </Select>
            </Field>
            {edit.kind !== 'RECEIVE' && (
              <Field label="Project">
                <Select required value={edit.projectId} onChange={(e) => set({ ...edit, projectId: e.target.value })}>
                  <option value="">Choose project</option>
                  {projects.data?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.customer.name} · {p.quotation?.number}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <Field label="Quantity">
              <Input
                required
                inputMode="decimal"
                value={edit.quantity}
                onChange={(e) => set({ ...edit, quantity: e.target.value })}
              />
            </Field>
            <Field
              label="Serial number"
              hint="For tracked units, enter one per movement. Use the same serial on dispatch and return. Leave blank for bulk stock."
            >
              <Input value={edit.serial} onChange={(e) => set({ ...edit, serial: e.target.value })} />
            </Field>
            <Field label="Supplier / document reference">
              <Input value={edit.reference} onChange={(e) => set({ ...edit, reference: e.target.value })} />
            </Field>
            <ErrorText>{act.error}</ErrorText>
            <Button disabled={act.busy}>Record movement</Button>
          </form>
        </Modal>
      )}
    </>
  );
}
