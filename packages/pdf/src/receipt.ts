import { formatINR, amountInWords } from '@solar-epc/core';
import { esc, fmtDate, page } from './styles';
import { sellerHeader } from './quotation';
import type { SellerDoc } from './types';

export function renderReceipt(
  seller: SellerDoc,
  buyer: string,
  invoice: string,
  p: {
    id: string;
    amount: { toString(): string };
    receivedOn: Date;
    mode: string;
    reference: string | null;
  },
) {
  return page(
    'Payment receipt ' + p.id,
    '',
    `<section class="page">
    <div class="head">${sellerHeader(seller)}<div class="doc-title">PAYMENT RECEIPT</div></div>
    <div class="rule"></div><div class="label">Receipt ID · ${esc(p.id)}</div>
    <h2>Received from ${esc(buyer)}</h2>
    <div class="box tint"><div class="label">Amount received · ${fmtDate(p.receivedOn)}</div>
    <h1>₹${formatINR(p.amount.toString())}</h1>${amountInWords(p.amount.toString())}</div>
    <h2>Payment details</h2><table class="grid">
    <tr><th>Against invoice</th><td>${esc(invoice)}</td></tr>
    <tr><th>Mode</th><td>${esc(p.mode.replace('_', ' / '))}</td></tr>
    <tr><th>Reference</th><td>${esc(p.reference || '—')}</td></tr></table>
    <div class="foot">Acknowledgement of payment · ${esc(seller.name)}</div></section>`,
  );
}
