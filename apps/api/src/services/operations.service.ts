import { LeadStage, ProjectStatus } from '@prisma/client';
import { D } from '@solar-epc/core';
import { z } from 'zod';
import { prisma } from '../db';
import { audit } from '../lib/audit';
import { badRequest, conflict, notFound, type Ctx } from '../lib/http';
import { lockQuotation } from './quotation.service';

const optional = z.string().trim().max(5000).nullish();
const day = z.iso
  .date()
  .transform((s) => new Date(s))
  .nullish();
const lead = z.object({
  name: z.string().trim().min(1),
  phone: z.string().trim().min(6),
  stage: z.nativeEnum(LeadStage),
  customerId: z.string().min(1).nullable(),
  owner: optional,
  source: optional,
  followUp: day,
  notes: optional,
});

export function leads(ctx: Ctx) {
  return prisma.lead.findMany({
    where: { companyId: ctx.companyId },
    orderBy: [{ followUp: 'asc' }, { updatedAt: 'desc' }],
  });
}

export function saveLead(ctx: Ctx, body: unknown, id?: string) {
  const data = lead.parse(body);
  return prisma.$transaction(async (tx) => {
    const companyId = ctx.companyId;
    if (data.customerId && !(await tx.customer.findFirst({ where: { id: data.customerId, companyId } })))
      throw notFound('Customer');
    const row = id
      ? await tx.lead.update({ where: { id, companyId }, data })
      : await tx.lead.create({ data: { companyId, ...data } });
    await audit(tx, ctx, 'Lead', row.id, id ? 'UPDATE' : 'CREATE', { stage: row.stage, followUp: row.followUp });
    return row;
  });
}

export function projects(ctx: Ctx) {
  return prisma.project.findMany({
    where: { companyId: ctx.companyId },
    orderBy: { updatedAt: 'desc' },
    include: {
      customer: { select: { name: true, phone: true } },
      quotation: { select: { number: true } },
      site: { select: { addressLine1: true, city: true } },
      movements: { include: { product: { select: { name: true, unit: true } } } },
    },
  });
}

export function startProject(ctx: Ctx, id: string) {
  return prisma.$transaction(async (tx) => {
    const companyId = ctx.companyId;
    await lockQuotation(tx, ctx, id);
    const q = await tx.quotation.findFirst({
      where: { id, companyId },
      include: { versions: { orderBy: { version: 'desc' }, take: 1 }, project: true },
    });
    if (!q) throw notFound('Quotation');
    if (q.project) return q.project;
    if (!['ACCEPTED', 'CONVERTED'].includes(q.status)) throw conflict('Accept the quotation first');
    const row = await tx.project.create({
      data: {
        companyId,
        customerId: q.customerId,
        siteId: q.siteId,
        quotationId: id,
        systemSizeKw: q.versions[0].systemSizeKw,
      },
    });
    await tx.invoice.updateMany({
      where: { companyId, quotationVersion: { quotationId: id } },
      data: { projectId: row.id },
    });
    await audit(tx, ctx, 'Project', row.id, 'CREATE', { quotation: q.number });
    return row;
  });
}

const project = z.object({
  status: z.nativeEnum(ProjectStatus),
  engineer: optional,
  notes: optional,
  targetDate: day,
  discomApplicationNo: optional,
  portalApplicationNo: optional,
  installedOn: day,
  commissionedOn: day,
  netMeterApprovedOn: day,
  subsidyClaimedOn: day,
});
export function updateProject(ctx: Ctx, id: string, body: unknown) {
  const data = project.parse(body);
  return prisma.$transaction(async (tx) => {
    const row = await tx.project.update({ where: { id, companyId: ctx.companyId }, data });
    await audit(tx, ctx, 'Project', id, 'UPDATE', data);
    return row;
  });
}

const movement = z.object({
  productId: z.string().min(1),
  projectId: z.string().min(1).nullable(),
  quantity: z
    .string()
    .regex(/^\d{1,10}(\.\d{1,3})?$/)
    .refine((v) => D(v).gt(0)),
  kind: z.enum(['RECEIVE', 'DISPATCH', 'RETURN']),
  serial: optional,
  reference: optional,
});
export function moveStock(ctx: Ctx, body: unknown) {
  const { productId, projectId, quantity, kind, reference, serial: input } = movement.parse(body);
  const serial = input?.toUpperCase() || null;
  const companyId = ctx.companyId;
  if ((kind === 'RECEIVE') !== (projectId === null)) throw badRequest('Select a project for dispatches and returns only');
  return prisma.$transaction(async (tx) => {
    // All changes to a product share the same lock, including its serials.
    await tx.$queryRaw`SELECT id FROM "Product" WHERE id=${productId} AND "companyId"=${companyId} FOR UPDATE`;
    const product = await tx.product.findFirst({ where: { id: productId, companyId } });
    if (!product || product.category === 'SERVICE') throw badRequest('Select a stock product');
    if (projectId && !(await tx.project.findFirst({ where: { id: projectId, companyId } }))) throw notFound('Project');
    const qty = D(quantity);
    if (serial && !qty.eq(1)) throw badRequest('Enter one unit per serial number');
    if (['NOS', 'SET'].includes(product.unit) && !qty.isInteger()) throw badRequest('Enter a whole number of units');
    const groups = await tx.stockMovement.groupBy({
      by: ['projectId'],
      where: { companyId, productId, serial },
      _sum: { quantity: true },
    });
    const available = groups.reduce((a, g) => a.plus(g._sum.quantity?.toString() ?? '0'), D(0));
    if (kind === 'RECEIVE' && serial && groups.length)
      throw conflict('Serial already received. Use Return for dispatched items.');
    if (kind === 'DISPATCH' && available.lt(qty)) throw conflict('Insufficient stock for this product and serial');
    const dispatched = D(groups.find((g) => g.projectId === projectId)?._sum.quantity?.toString() ?? '0').negated();
    if (kind === 'RETURN' && dispatched.lt(qty)) throw conflict('Return exceeds this project’s dispatch');
    const row = await tx.stockMovement.create({
      data: {
        companyId,
        productId,
        projectId,
        serial,
        reference,
        quantity: kind === 'DISPATCH' ? qty.negated().toString() : quantity,
      },
    });
    await audit(tx, ctx, 'StockMovement', row.id, 'CREATE', { kind, productId, serial, quantity, projectId });
    return row;
  });
}

export function inventory(ctx: Ctx) {
  return prisma.product.findMany({
    where: { companyId: ctx.companyId, category: { not: 'SERVICE' } },
    orderBy: { name: 'asc' },
    include: {
      movements: {
        orderBy: { createdAt: 'desc' },
        include: { project: { select: { customer: { select: { name: true } } } } },
      },
    },
  });
}
