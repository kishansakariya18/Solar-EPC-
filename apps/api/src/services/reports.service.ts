import { D } from '@solar-epc/core';
import { prisma } from '../db';
import { notFound, type Ctx } from '../lib/http';

export async function ledger(ctx: Ctx, customerId?: string) {
  const invoices = await prisma.invoice.findMany({
    where: { companyId: ctx.companyId, customerId, type: 'TAX_INVOICE', status: { not: 'DRAFT' } },
    include: { customer: { select: { name: true } }, payments: true, creditNotes: true },
  });
  const entries = invoices
    .flatMap((i) => {
      const base = { invoiceId: i.id, customerId: i.customerId, customer: i.customer.name, invoice: i.number };
      return [
        {
          ...base,
          kind: 'Invoice',
          date: i.issueDate ?? i.createdAt,
          amount: i.total.toString(),
          reference: i.number,
          receipt: null,
        },
        ...i.payments.map((p) => ({
          ...base,
          kind: 'Payment',
          date: p.receivedOn,
          amount: D(p.amount).negated().toString(),
          reference: p.reference || p.mode,
          receipt: p.id,
        })),
        ...i.creditNotes.map((c) => ({
          ...base,
          kind: 'Credit note',
          date: c.issueDate,
          amount: D(c.total).negated().toString(),
          reference: c.number,
          receipt: null,
        })),
      ];
    })
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  let balance = D(0);
  return entries.map((e) => ({ ...e, balance: (balance = balance.plus(e.amount)).toFixed(2) }));
}

export async function report(ctx: Ctx, summary = false) {
  const companyId = ctx.companyId;
  const today = new Date(new Date(Date.now() + 19800000).toISOString().slice(0, 10));
  const [entries, leads, projects, quotes] = await Promise.all([
    summary || ctx.role === 'SALES' ? [] : ledger(ctx),
    ctx.role === 'ACCOUNTS'
      ? []
      : prisma.lead.findMany({
          where: { companyId, stage: { notIn: ['WON', 'LOST'] }, followUp: { lte: today } },
          orderBy: { followUp: 'asc' },
        }),
    prisma.project.findMany({
      where: { companyId, status: { not: 'CLOSED' } },
      orderBy: { targetDate: 'asc' },
      include: { customer: { select: { name: true } } },
    }),
    prisma.quotation.findMany({
      where: { companyId },
      include: { versions: { take: 1, orderBy: { version: 'desc' }, include: { estimate: ctx.role !== 'SALES' } } },
    }),
  ]);
  const won = quotes.filter((q) => ['ACCEPTED', 'CONVERTED'].includes(q.status));
  let margin = D(0),
    count = 0;
  for (const q of won) {
    const v = q.versions[0];
    if (v?.estimate?.missing === 0) {
      margin = margin.plus(v.contractValue).minus(v.estimate.amount);
      count++;
    }
  }
  return {
    entries,
    leads,
    projects,
    won: won.length,
    quotes: quotes.length,
    profit: ctx.role === 'SALES' ? null : { amount: margin.toFixed(2), count },
  };
}

export async function receipt(ctx: Ctx, id: string) {
  const p = await prisma.payment.findFirst({
    where: { id, invoice: { companyId: ctx.companyId } },
    include: { invoice: true },
  });
  if (!p) throw notFound('Payment');
  return p;
}
