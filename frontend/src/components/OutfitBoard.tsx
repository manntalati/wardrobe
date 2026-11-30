import type { ClosetItem, Outfit } from '../api/client';
import { LAYER_LABELS } from './LayerPlanBanner';

const WARMTH_TEXT = { right: 'Warm enough', too_cool: 'Might be cold', too_warm: 'Might be warm' } as const;

/** One outfit laid out like a flat lay: top layers stacked outer-in-front, then bottom, shoes and accessories. */
export function OutfitBoard({ outfit }: { outfit: Outfit }) {
  const outerFirst = [...outfit.layers].reverse();
  const others: { label: string; item: ClosetItem }[] = [
    ...(outfit.one_piece ? [{ label: 'One-piece', item: outfit.one_piece }] : []),
    ...(outfit.bottom ? [{ label: 'Bottom', item: outfit.bottom }] : []),
    ...(outfit.footwear ? [{ label: 'Shoes', item: outfit.footwear }] : []),
  ];

  return (
    <li className="card outfit-board">
      <div className="outfit-board__header">
        <h2 className="outfit-board__title">{outfit.title}</h2>
        <span className={`warmth warmth--${outfit.warmth.fit}`}>{WARMTH_TEXT[outfit.warmth.fit]}</span>
      </div>

      <div className="outfit-board__flatlay">
        {outerFirst.length > 0 && (
          <figure className="layer-stack">
            <div className="layer-stack__tiles">
              {outerFirst.map(({ slot, item }, i) => (
                <img
                  key={item.id}
                  src={item.url}
                  alt={`${LAYER_LABELS[slot]} layer: ${item.description ?? 'item'}`}
                  style={{ zIndex: outerFirst.length - i }}
                  loading="lazy"
                />
              ))}
            </div>
            <figcaption>
              <ol className="layer-stack__list" aria-label="Layers, outer to inner">
                {outerFirst.map(({ slot, item }) => (
                  <li key={item.id}>
                    <span className="layer-tag">{LAYER_LABELS[slot]}</span> {item.description ?? 'Item'}
                  </li>
                ))}
              </ol>
            </figcaption>
          </figure>
        )}

        {others.map(({ label, item }) => (
          <figure key={item.id} className="flatlay-piece">
            <img src={item.url} alt={`${label}: ${item.description ?? 'item'}`} loading="lazy" />
            <figcaption>
              <span className="layer-tag">{label}</span> {item.description ?? 'Item'}
            </figcaption>
          </figure>
        ))}

        {outfit.accessories.length > 0 && (
          <figure className="flatlay-piece flatlay-piece--accessories">
            <div className="flatlay-accessories">
              {outfit.accessories.map((item) => (
                <img key={item.id} src={item.url} alt={`Accessory: ${item.description ?? 'item'}`} loading="lazy" />
              ))}
            </div>
            <figcaption>
              <span className="layer-tag">Accessories</span>{' '}
              {outfit.accessories.map((item) => item.description ?? 'Item').join(', ')}
            </figcaption>
          </figure>
        )}
      </div>

      <div className="outfit-board__notes">
        <p>{outfit.why_it_works}</p>
        {outfit.trend_connection && (
          <p className="outfit-card__trend">
            <strong>On trend:</strong> {outfit.trend_connection}
          </p>
        )}
        {outfit.styling_tip && (
          <p className="outfit-card__tip">
            <strong>Tip:</strong> {outfit.styling_tip}
          </p>
        )}
        {outfit.warnings.length > 0 && (
          <ul className="outfit-warnings" aria-label="Things to check">
            {outfit.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}
