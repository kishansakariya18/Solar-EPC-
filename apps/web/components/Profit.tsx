import { D } from '@solar-epc/core';
import { inr } from '@/lib/format';

export function Profit({ value, estimate }: { value: string; estimate: { amount: string; missing: number } }) {
  const profit = D(value).minus(estimate.amount);
  return (
    <div className="rounded-lg border border-line bg-white p-4 text-sm">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Internal · before GST</p>
      <div>
        Known costs <b className="float-right">{inr(estimate.amount)}</b>
      </div>
      {estimate.missing ? (
        <p className="mt-2 text-amber-800">{estimate.missing} lines need matching unit costs to calculate profit.</p>
      ) : (
        <div className={profit.lt(0) ? 'text-red-700' : 'text-emerald-700'}>
          Est. profit{' '}
          <b className="float-right">
            {inr(profit.toString())} · {D(value).gt(0) ? profit.times(100).div(value).toFixed(1) + '%' : '—'}
          </b>
        </div>
      )}
    </div>
  );
}
