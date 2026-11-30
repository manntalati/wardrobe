import type { LayerPlan, LayerSlot } from '../api/client';
import type { TemperatureUnit } from '../preferences';

export const LAYER_LABELS: Record<LayerSlot, string> = { base: 'Base', mid: 'Mid', outer: 'Outer' };

/** Today's layering plan, worked out from the forecast. */
export function LayerPlanBanner({ plan, unit }: { plan: LayerPlan; unit: TemperatureUnit }) {
  const deg = (c: number, f: number) => `${unit === 'f' ? f : c}°`;
  const layerWord = plan.layer_count === 1 ? 'layer' : 'layers';

  return (
    <section className="layer-plan" aria-label="Layering plan">
      <div className="layer-plan__layers" aria-hidden="true">
        {(['base', 'mid', 'outer'] as const).map((slot) => (
          <span key={slot} className={`layer-pill${plan.layers.includes(slot) ? ' layer-pill--on' : ''}`}>
            {LAYER_LABELS[slot]}
          </span>
        ))}
      </div>
      <p className="layer-plan__text">
        <strong>
          {plan.layer_count} {layerWord} today
        </strong>{' '}
        · feels like {deg(plan.coldest_c, plan.coldest_f)} to {deg(plan.warmest_c, plan.warmest_f)}
        {plan.wet && ' · rain or snow likely, so wear a water-resistant outer layer'}
        {plan.carry_layer && ' · bring a light layer'}
        {plan.accessories.length > 0 && ` · add a ${joinWords(plan.accessories)}`}
      </p>
    </section>
  );
}

function joinWords(words: string[]): string {
  return words.length <= 1 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}
