'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useAction, useApi } from '@/lib/useApi';
import { dateInput, fmtDate, label, today, UNIT_LABEL } from '@/lib/format';
import { Button, Card, Field, Input, Modal, PageHeader, Select, Textarea, ErrorText, Loading } from '@/components/ui';

const stages = [
  'CONFIRMED',
  'DISCOM_APPLIED',
  'MATERIAL_DELIVERED',
  'INSTALLED',
  'NET_METER_INSTALLED',
  'COMMISSIONED',
  'SUBSIDY_CLAIMED',
  'CLOSED',
];
const dates = {
  targetDate: 'Target completion',
  installedOn: 'Installed',
  commissionedOn: 'Commissioned',
  netMeterApprovedOn: 'Meter approved',
  subsidyClaimedOn: 'Subsidy claimed',
};
export default function Projects() {
  const { data, error, loading, reload } = useApi<any[]>('/projects');
  const [edit, set] = useState<any>();
  const [status, filter] = useState('');
  const can = useCan();
  const act = useAction();
  useEffect(() => {
    if (data) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [data]);
  if (loading) return <Loading />;
  const rows = data?.filter((p) => !status || p.status === status);
  return (
    <>
      <PageHeader title="Installation projects" sub="Start a project from an accepted quotation.">
        <Select aria-label="Filter stage" value={status} onChange={(e) => filter(e.target.value)}>
          <option value="">All stages</option>
          {stages.map((s) => (
            <option key={s} value={s}>
              {label(s)}
            </option>
          ))}
        </Select>
      </PageHeader>
      <ErrorText>{error}</ErrorText>
      {!rows?.length && (
        <Card>
          No projects here yet.{' '}
          <Link href="/quotations" className="underline">
            View quotations
          </Link>
        </Card>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        {rows?.map((p) => (
          <div key={p.id} id={p.id} className="scroll-mt-6 rounded-lg target:ring-2 target:ring-amber">
            <Card
              title={p.customer.name + ' · ' + p.systemSizeKw + ' kW'}
              action={
                can.sales && (
                  <Button size="sm" variant="outline" onClick={() => set(p)}>
                    Update
                  </Button>
                )
              }
            >
              <div className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <strong>{label(p.status)}</strong>
                  <Link className="text-navy underline" href={'/quotations/' + p.quotationId}>
                    {p.quotation?.number}
                  </Link>
                </div>
                <div className="flex gap-1">
                  {stages.map((s, i) => (
                    <span
                      key={s}
                      title={label(s)}
                      className={'h-1.5 flex-1 rounded ' + (i <= stages.indexOf(p.status) ? 'bg-navy' : 'bg-tint')}
                    />
                  ))}
                </div>
                <div>
                  {p.site && (
                    <p>
                      {p.site.addressLine1}, {p.site.city}
                    </p>
                  )}
                  <p className="text-muted">
                    {p.engineer || 'Unassigned'} · {p.customer.phone}
                  </p>
                </div>
                {Object.entries(dates).map(
                  ([k, t]) =>
                    p[k] && (
                      <div key={k} className="flex justify-between">
                        <span>{t}</span>
                        <span
                          className={
                            k === 'targetDate' && dateInput(p[k]) < today() && p.status !== 'CLOSED' ? 'text-red-700' : ''
                          }
                        >
                          {fmtDate(p[k])}
                        </span>
                      </div>
                    ),
                )}
                {p.discomApplicationNo && <p>DISCOM · {p.discomApplicationNo}</p>}
                {p.portalApplicationNo && <p>Portal · {p.portalApplicationNo}</p>}
                <p className="whitespace-pre-wrap break-words">{p.notes}</p>
                {!!p.movements.length && (
                  <details>
                    <summary>Material history ({p.movements.length})</summary>
                    {p.movements.map((m: any) => (
                      <p className="mt-2" key={m.id}>
                        {fmtDate(m.createdAt)} · {Number(m.quantity) < 0 ? 'Dispatched' : 'Returned'}{' '}
                        {Math.abs(Number(m.quantity))} {UNIT_LABEL[m.product.unit]} · {m.product.name} {m.serial}
                      </p>
                    ))}
                  </details>
                )}
              </div>
            </Card>
          </div>
        ))}
      </div>
      {edit && (
        <Modal title={'Update · ' + edit.customer.name} onClose={() => set(null)}>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              act.run(async () => {
                const body = { ...edit };
                for (const k of Object.keys(dates)) body[k] = dateInput(edit[k]) || null;
                await api.put('/projects/' + edit.id, body);
                set(null);
                await reload();
              });
            }}
          >
            <Field label="Stage">
              <Select value={edit.status} onChange={(e) => set({ ...edit, status: e.target.value })}>
                {stages.map((s) => (
                  <option key={s} value={s}>
                    {label(s)}
                  </option>
                ))}
              </Select>
            </Field>
            {Object.entries({
              engineer: 'Engineer / team',
              discomApplicationNo: 'DISCOM application',
              portalApplicationNo: 'Portal reference',
              ...dates,
            }).map(([k, t]) => (
              <Field key={k} label={t}>
                <Input
                  type={k in dates ? 'date' : 'text'}
                  value={k in dates ? dateInput(edit[k]) : (edit[k] ?? '')}
                  onChange={(e) => set({ ...edit, [k]: e.target.value })}
                />
              </Field>
            ))}
            <Field className="sm:col-span-2" label="Site notes / next action">
              <Textarea value={edit.notes ?? ''} onChange={(e) => set({ ...edit, notes: e.target.value })} />
            </Field>
            <ErrorText>{act.error}</ErrorText>
            <Button disabled={act.busy}>Save project</Button>
          </form>
        </Modal>
      )}
    </>
  );
}
