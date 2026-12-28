import type { QuotationStatus } from '@prisma/client';
import { D, computeSubsidy, computeTax, estimateSavings, lineAmount, splitMilestones } from '@solar-epc/core';
import { prisma, type Tx } from '../db';
import { audit } from '../lib/audit';
import { badRequest, conflict, notFound, type Ctx } from '../lib/http';
import { nextDocNumber } from '../lib/numbering';
import { buyerSnapshot, sellerSnapshot, taxSnapshot } from '../lib/snapshots';
import type { QuotationCreateInput, QuotationVersionInput } from '../schemas';
import { activeSubsidyScheme, activeTaxConfig } from './settings.service';

const m = (d: { toFixed(n: number): string }) => d.toFixed(2);

const detailInclude = {
  project: { select: { id: true } },
  customer: true,
  site: true,
  versions: {
    orderBy: { version: 'desc' as const },
    include: {
      lines: { orderBy: { sortOrder: 'asc' as const } },
      milestones: { orderBy: { sortOrder: 'asc' as const } },
      invoices: { select: { id: true, type: true, status: true, number: true, total: true } },
    },
  },
};

export function listQuotations(ctx: Ctx, opts: { skip?: number; q?: string; status?: QuotationStatus }) {
  const term = opts.q?.trim();
  return prisma.quotation.findMany({
    where: {
      companyId: ctx.companyId,
      ...(opts.status ? { status: opts.status } : {}),
      ...(term
        ? {
            OR: [
              { number: { contains: term, mode: 'insensitive' } },
              { customer: { name: { contains: term, mode: 'insensitive' } } },
              { customer: { phone: { contains: term } } },
            ],
          }
        : {}),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: opts.skip,
    take: opts.skip === undefined ? 200 : 51,
    include: {
      customer: { select: { name: true, phone: true } },
      versions: {
        orderBy: { version: 'desc' },
        take: 1,
        select: { version: true, total: true, systemSizeKw: true, contractValue: true },
      },
    },
  });
}

export async function getQuotation(ctx: Ctx, id: string) {
  const q = await prisma.quotation.findFirst({
    where: { id, companyId: ctx.companyId },
    include: {
      ...detailInclude,
      versions: {
        ...detailInclude.versions,
        include: { ...detailInclude.versions.include, estimate: ctx.role !== 'SALES' },
      },
    },
  });
  if (!q) throw notFound('Quotation');
  return q;
}

/**
 * Everything stored on a version is computed here from the lines and settings.
 * Totals sent by the browser are ignored: the server is the source of truth.
 */
async function buildVersion(ctx: Ctx, input: QuotationVersionInput, customerId: string, siteId: string | null) {
  const [company, customer, site, cfg] = await Promise.all([
    prisma.company.findUniqueOrThrow({ where: { id: ctx.companyId } }),
    prisma.customer.findFirst({ where: { id: customerId, companyId: ctx.companyId } }),
    siteId ? prisma.site.findFirst({ where: { id: siteId, customerId } }) : null,
    activeTaxConfig(ctx.companyId),
  ]);
  if (!customer) throw notFound('Customer');
  if (siteId && !site) throw notFound('Site');

  const ids = [...new Set(input.lines.flatMap((l) => (l.productId == null ? [] : [l.productId])))];
  const products = await prisma.product.findMany({
    where: { companyId: ctx.companyId, id: { in: ids } },
    include: { cost: true },
  });
  if (products.length !== ids.length) throw badRequest('Unknown product');
  if (input.kitId != null && !(await prisma.kit.findFirst({ where: { companyId: ctx.companyId, id: input.kitId } })))
    throw badRequest('Unknown kit');
  const catalog = new Map(products.map((p) => [p.id, p]));
  let cost = D(0),
    installed = D(0),
    panels = 0,
    missing = 0;
  for (const line of input.lines) {
    const product = catalog.get(line.productId ?? '');
    if (!product?.cost || product.unit !== line.unit) missing++;
    else cost = cost.plus(lineAmount(line.quantity, product.cost.price));
    if (product?.category === 'MODULE') {
      if (!D(line.quantity).isInteger() || !product.wattPeak || line.unit !== 'NOS')
        throw badRequest('Modules need whole panel quantities and wattage');
      panels += Number(line.quantity);
      installed = installed.plus(D(line.quantity).times(product.wattPeak).div(1000));
    }
  }
  if (
    input.includeSubsidy &&
    (!panels ||
      input.supplyType !== 'EPC_COMPOSITE' ||
      products.some((p) => p.category === 'MODULE' && /non[- ]?dcr/i.test([p.sku, p.name, p.specification].join(' '))))
  )
    throw badRequest('Check subsidy eligibility and module selection');
  const lines = input.lines.map((l, i) => ({
    category: catalog.get(l.productId ?? '')?.category,
    productId: l.productId ?? null,
    sortOrder: i,
    kind: l.kind,
    name: l.name,
    specification: l.specification,
    hsnSac: l.hsnSac,
    unit: l.unit,
    quantity: l.quantity,
    unitPrice: m(D(l.unitPrice)),
    amount: m(lineAmount(l.quantity, l.unitPrice)),
    showPrice: l.showPrice ?? false,
  }));
  const linesTotal = lines.reduce((a, l) => a.plus(l.amount), D(0));
  const contractValue = input.contractValue != null ? D(input.contractValue) : linesTotal;
  if (contractValue.lte(0)) throw badRequest('The contract value must be more than zero');

  const placeOfSupply = site?.stateCode ?? customer.stateCode;
  const tax = computeTax({
    contractValue,
    supplyType: input.supplyType,
    sellerStateCode: company.stateCode,
    buyerStateCode: placeOfSupply,
    config: cfg,
    systemSizeKw: input.systemSizeKw,
  });

  const scheme = input.includeSubsidy ? await activeSubsidyScheme(ctx.companyId) : null;
  if (input.includeSubsidy && !scheme) throw badRequest('No active subsidy scheme');
  const subsidy = scheme ? computeSubsidy(installed, scheme.slabs, scheme.maxAmount) : D(0);
  const netCost = tax.total.minus(subsidy);

  if (netCost.lt(0)) throw badRequest('Check system price and subsidy before saving');
  const hasSavings = input.tariffPerUnit != null && input.unitsPerKwDay != null && D(input.tariffPerUnit).gt(0);
  const savings = hasSavings
    ? estimateSavings({
        systemSizeKw: panels ? installed : input.systemSizeKw,
        unitsPerKwDay: input.unitsPerKwDay!,
        tariffPerUnit: input.tariffPerUnit!,
        netCost,
      })
    : null;

  const percentTotal = input.milestones.reduce((a, x) => a.plus(x.percent), D(0));
  if (input.milestones.length && !percentTotal.eq(100)) throw badRequest('Payment milestones must add up to 100%');
  const milestoneAmounts = splitMilestones(
    tax.total,
    input.milestones.map((x) => x.percent),
  );

  return {
    data: {
      supplyType: input.supplyType,
      systemSizeKw: input.systemSizeKw,
      panelCount: panels || null,
      installedKw: panels ? installed.toString() : null,
      validUntil: input.validUntil ?? null,
      lumpSum: input.contractValue != null,
      estimate: { create: { amount: m(cost), missing } },
      kitId: input.kitId ?? null,
      placeOfSupplyStateCode: placeOfSupply,
      isInterState: tax.isInterState,
      sellerSnapshot: { ...sellerSnapshot(company) },
      buyerSnapshot: { ...buyerSnapshot(customer, site) },
      taxSnapshot: {
        ...taxSnapshot(cfg),
        subsidySchemeName: scheme?.name ?? null,
        unitsPerKwDay: input.unitsPerKwDay ?? null,
      },
      contractValue: m(contractValue),
      goodsValue: m(tax.goodsValue),
      serviceValue: m(tax.serviceValue),
      cgst: m(tax.cgst),
      sgst: m(tax.sgst),
      igst: m(tax.igst),
      roundOff: m(tax.roundOff),
      total: m(tax.total),
      subsidyAmount: m(subsidy),
      netCostToCustomer: m(netCost),
      annualGenerationKwh: savings ? m(savings.annualGenerationKwh) : null,
      annualSavings: savings ? m(savings.annualSavings) : null,
      paybackYears: savings?.paybackYears ? savings.paybackYears.toFixed(2) : null,
      tariffPerUnit: hasSavings ? input.tariffPerUnit : null,
      terms: input.terms ?? company.defaultTerms,
      notes: input.notes,
      createdById: ctx.userId,
      lines: { create: lines },
      milestones: {
        create: input.milestones.map((x, i) => ({
          sortOrder: i,
          label: x.label,
          percent: x.percent,
          amount: m(milestoneAmounts[i]),
        })),
      },
    },
  };
}

export async function createQuotation(ctx: Ctx, input: QuotationCreateInput) {
  const { customerId, siteId, ...versionInput } = input;
  const { data } = await buildVersion(ctx, versionInput, customerId, siteId ?? null);
  return prisma.$transaction(async (tx: Tx) => {
    const number = await nextDocNumber(tx, ctx.companyId, 'QUOTATION');
    const q = await tx.quotation.create({
      data: {
        companyId: ctx.companyId,
        customerId,
        siteId: siteId ?? null,
        number,
        validUntil: input.validUntil ?? null,
        createdById: ctx.userId,
        versions: { create: { ...data, version: 1 } },
      },
    });
    await audit(tx, ctx, 'Quotation', q.id, 'CREATE', { number, version: 1, total: data.total });
    return q;
  });
}

/** A revision is always a new version; earlier versions are never touched. */
export async function reviseQuotation(ctx: Ctx, id: string, input: QuotationVersionInput) {
  const q = await getQuotation(ctx, id);
  if (q.project) throw conflict('A project is already underway for this quotation');
  if (q.status === 'CONVERTED') throw conflict('This quotation has been invoiced and can no longer be revised');
  const { data } = await buildVersion(ctx, input, q.customerId, q.siteId);
  return prisma.$transaction(async (tx: Tx) => {
    await lockQuotation(tx, ctx, id);
    if (await tx.project.findUnique({ where: { quotationId: id } }))
      throw conflict('A project is already underway for this quotation');
    const current = await tx.quotation.findUniqueOrThrow({ where: { id } });
    if (current.status === 'CONVERTED' || current.updatedAt.getTime() !== q.updatedAt.getTime())
      throw conflict('Quotation changed. Reload first.');
    const last = await tx.quotationVersion.findFirst({ where: { quotationId: id }, orderBy: { version: 'desc' } });
    const version = (last?.version ?? 0) + 1;
    await tx.quotationVersion.create({ data: { ...data, quotationId: id, version } });
    const updated = await tx.quotation.update({ where: { id }, data: { status: 'DRAFT', validUntil: data.validUntil } });
    await audit(tx, ctx, 'Quotation', id, 'UPDATE', { version, total: data.total });
    return updated;
  });
}

export async function setQuotationStatus(ctx: Ctx, id: string, status: QuotationStatus) {
  const q = await getQuotation(ctx, id);
  if (q.project) throw conflict('A project is already underway for this quotation');
  if (q.status === 'CONVERTED') throw conflict('This quotation has been invoiced; its status is fixed');
  return prisma.$transaction(async (tx: Tx) => {
    await lockQuotation(tx, ctx, id);
    if (await tx.project.findUnique({ where: { quotationId: id } }))
      throw conflict('A project is already underway for this quotation');
    const current = await tx.quotation.findUniqueOrThrow({ where: { id } });
    if (current.status === 'CONVERTED' || current.updatedAt.getTime() !== q.updatedAt.getTime())
      throw conflict('Quotation changed. Reload first.');
    if (
      status === 'ACCEPTED' &&
      q.validUntil &&
      q.validUntil.toISOString().slice(0, 10) < new Date(Date.now() + 19800000).toISOString().slice(0, 10)
    )
      throw conflict('Quotation expired. Revise the validity first.');
    const updated = await tx.quotation.update({ where: { id }, data: { status } });
    await audit(tx, ctx, 'Quotation', id, 'STATUS', { from: q.status, to: status });
    return updated;
  });
}

export async function lockQuotation(tx: Tx, ctx: Ctx, id: string) {
  await tx.$queryRaw`SELECT id FROM "Quotation" WHERE id=${id} AND "companyId"=${ctx.companyId} FOR UPDATE`;
}
