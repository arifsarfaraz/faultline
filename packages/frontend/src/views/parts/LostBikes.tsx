import type { Assessment, IndexedNetwork } from '@rayfin-app/shared';

import { money, percent } from '@/ui/format';

import './lost-bikes.css';

/** Share of each bike's sales that is lost, the costliest first. */
export function LostBikes({
  net,
  assessment,
}: {
  net: IndexedNetwork;
  assessment: Assessment;
}) {
  const lost = assessment.products
    .map((p) => ({ ...p, share: p.lostUnits / Math.max(1e-9, p.plannedUnits) }))
    .filter((p) => p.share > 0.0005)
    .sort((a, b) => b.lostProfitUsd - a.lostProfitUsd);
  if (lost.length === 0) return null;
  const spared = net.products.length - lost.length;
  return (
    <section className="panel-part">
      <h2>Bikes not sold</h2>
      <ul className="lost-bikes">
        {lost.map((p) => (
          <li key={p.item}>
            <span>{net.item.get(p.item)!.name}</span>
            <span className="lost-bikes-bar" aria-hidden="true">
              <i style={{ width: `${p.share * 100}%` }} />
            </span>
            <b className="number">
              {percent(p.share)}, {money(p.lostProfitUsd)}
            </b>
          </li>
        ))}
      </ul>
      {spared > 0 && (
        <p className="quiet">
          {spared === 1 ? 'The other bike keeps' : `The other ${spared} bikes keep`}{' '}
          selling as usual.
        </p>
      )}
    </section>
  );
}
