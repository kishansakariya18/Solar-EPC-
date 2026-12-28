// Run against a migrated, disposable database only. Each run creates an isolated test company.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createApp } from '../src/app';
import { prisma } from '../src/db';
import { signToken } from '../src/middleware/auth';
import { closeBrowser } from '../src/services/pdf.service';

assert.equal(process.env.EPC_TEST_DATABASE, 'disposable');
const server = createApp().listen(0, '127.0.0.1');
await once(server, 'listening');
const addr = server.address();
assert(addr && typeof addr !== 'string');
const base = 'http://127.0.0.1:' + addr.port + '/api';

try {
  const co = await prisma.company.create({
    data: {
      name: 'Pilot test',
      stateCode: '24',
      city: 'Surat',
      pincode: '395007',
      addressLine1: 'Demo',
      gstin: '24ABCDE1234F1Z5',
    },
  });
  const companyId = co.id;
  await prisma.taxConfig.create({
    data: {
      companyId,
      effectiveFrom: new Date('2024-01-01'),
      goodsRate: 5,
      serviceRate: 18,
      epcGoodsShare: 0.7,
      goodsHsn: '8541',
      serviceSac: '9954',
    },
  });
  async function token(role: 'ADMIN' | 'SALES') {
    const user = await prisma.user.create({
      data: { name: role, email: randomUUID() + '@example.test', memberships: { create: { role, companyId } } },
    });
    return signToken({ userId: user.id, companyId });
  }
  const admin = await token('ADMIN'),
    sales = await token('SALES');
  async function call(path: string, body?: unknown, method = body ? 'POST' : 'GET', auth = admin, expected?: number) {
    const r = await fetch(base + path, {
      method,
      headers: { authorization: 'Bearer ' + auth, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (expected) assert.equal(r.status, expected, path);
    else if (!r.ok) throw new Error(path + ' ' + r.status + ' ' + (await r.text()));
    if (r.headers.get('content-type')?.includes('application/pdf')) {
      const pdf = Buffer.from(await r.arrayBuffer());
      assert(pdf.length > 5000 && pdf.subarray(0, 4).toString() === '%PDF');
      return pdf;
    }
    return r.status === 204 ? null : r.json();
  }
  const customer = await call('/customers', {
    name: 'Pilot',
    phone: '9000000000',
    addressLine1: 'Test',
    city: 'Surat',
    stateCode: '24',
    pincode: '395007',
  });
  const lead = await call('/leads', {
    name: 'Pilot',
    phone: '9000000000',
    stage: 'NEW',
    customerId: customer.id,
    followUp: '2024-01-01',
  });
  assert.equal((await call('/reports')).leads[0].id, lead.id);
  const product = await call('/products', {
    name: 'Panel',
    category: 'MODULE',
    unit: 'NOS',
    wattPeak: 590,
    price: '15000',
    purchasePrice: '12456',
    gstRate: 5,
    hsnSac: '8541',
  });
  assert.equal((await call('/products', undefined, 'GET', sales))[0].cost, undefined);
  const input = {
    customerId: customer.id,
    contractValue: '100000',
    validUntil: '2099-01-01',
    systemSizeKw: '3.3',
    lines: [
      { productId: product.id, name: 'Panel', quantity: 6, unitPrice: '15000', kind: 'GOODS', unit: 'NOS', hsnSac: '8541' },
    ],
  };
  const q = await call('/quotations', input);
  const path = '/quotations/' + q.id;
  await call(path + '/revise', { ...input, validUntil: '2099-02-01' });
  const v = (await call(path)).versions[0];
  assert.equal(v.installedKw, '3.54');
  assert.equal(v.estimate.amount, '74736');
  assert.equal(v.lumpSum, true);
  assert.equal((await call(path, undefined, 'GET', sales)).versions[0].estimate, undefined);
  const html = await (
    await fetch(base + path + '/versions/1/document?template=premium&format=html', {
      headers: { authorization: 'Bearer ' + admin },
    })
  ).text();
  assert(html.includes('01-01-2099') && html.includes('SOLAR PROPOSAL') && !html.includes('74,736'));
  await call(path + '/status', { status: 'ACCEPTED' });
  const project = await call('/projects/from/' + q.id, {});
  assert.equal((await call('/projects/from/' + q.id, {})).id, project.id);
  await call('/projects/' + project.id, { status: 'INSTALLED', installedOn: '2025-04-02' }, 'PUT');
  await call(path + '/revise', input, 'POST', admin, 409);
  await call('/quotations', { ...input, kitId: 'unavailable' }, 'POST', admin, 400);
  const stock = { kind: 'RECEIVE', projectId: null, productId: product.id, serial: 'PV-A1', quantity: '1' };
  await call('/inventory', stock, 'POST', sales, 403);
  await call('/inventory', stock);
  await call('/inventory', stock, 'POST', admin, 409);
  const dispatch = { ...stock, kind: 'DISPATCH', projectId: project.id };
  await call('/inventory', dispatch);
  await call('/inventory', dispatch, 'POST', admin, 409);
  await call('/inventory', { ...dispatch, kind: 'RETURN' });
  assert.equal((await call('/inventory'))[0].movements.length, 3);
  const bill = { type: 'TAX_INVOICE', quotationId: q.id };
  await call('/invoices', { ...bill, version: 1 }, 'POST', admin, 409);
  const attempts = await Promise.allSettled([call('/invoices', bill), call('/invoices', bill)]);
  assert.equal(attempts.filter((a) => a.status === 'fulfilled').length, 1, JSON.stringify(attempts));
  assert(attempts.some((a) => a.status === 'rejected' && a.reason.message.includes('409')));
  const draft = (await call('/invoices'))[0];
  await call('/invoices/' + draft.id, undefined, 'DELETE');
  assert.equal((await call(path)).status, 'ACCEPTED');
  const invoice = await call('/invoices', bill);
  const inv = '/invoices/' + invoice.id;
  await call(inv + '/issue', {});
  await call(inv + '/issue', {}, 'POST', admin, 409);
  await call('/invoices', bill, 'POST', admin, 409);
  await call(path + '/status', { status: 'DRAFT' }, 'POST', admin, 409);
  await call(inv + '/payments', { amount: '0.001', mode: 'UPI', receivedOn: '2025-05-01' }, 'POST', admin, 400);
  const pay = await call(inv + '/payments', { amount: '20000', mode: 'UPI', receivedOn: '2025-05-01' });
  const report = await call('/reports');
  assert.equal(report.profit.amount, '25264.00');
  assert.equal((await call('/reports', undefined, 'GET', sales)).profit, null);
  assert.equal((await call('/customers/' + customer.id + '/ledger')).at(-1).balance, '88900.00');
  assert.equal((await call('/dashboard')).outstanding, '88900.00');
  if (process.env.TEST_PDF) {
    const proposal = await call(path + '/versions/2/document?template=premium');
    const receipt = await call('/payments/' + pay.id + '/receipt');
    console.log('PDF bytes', proposal.length, receipt.length);
  }
  await call(inv + '/credit-notes', { taxableValue: '100000', reason: 'Cancellation' });
  assert.equal((await call('/dashboard')).creditsDue, '20000.00');
  console.log('Operations checks passed');
} finally {
  server.close();
  await closeBrowser();
  await prisma.$disconnect();
}
