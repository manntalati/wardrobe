import { useId, useRef, useState, type FormEvent } from 'react';
import type { ApiClient, Occasion, OutfitSuggestions } from '../api/client';
import { LayerPlanBanner } from '../components/LayerPlanBanner';
import { LocationPicker } from '../components/LocationPicker';
import { OutfitBoard } from '../components/OutfitBoard';
import { RequestError } from '../components/RequestError';
import { TrendsPanel } from '../components/TrendsPanel';
import { WeatherCard } from '../components/WeatherCard';
import type { SavedLocation, TemperatureUnit } from '../preferences';
import { useRequest } from '../use-request';

export const OCCASIONS: { value: Occasion; label: string }[] = [
  { value: 'everyday', label: 'Everyday' },
  { value: 'work', label: 'Work' },
  { value: 'date_night', label: 'Date night' },
  { value: 'workout', label: 'Workout' },
  { value: 'formal_event', label: 'Formal event' },
  { value: 'outdoors', label: 'Outdoors' },
  { value: 'travel', label: 'Travel' },
];

interface Props {
  client: ApiClient;
  location: SavedLocation | null;
  onLocationChange: (location: SavedLocation) => void;
  unit: TemperatureUnit;
  onUnitChange: (unit: TemperatureUnit) => void;
  onGoToCloset: () => void;
  /** Opens the shop with these needs pre-filled. */
  onShopFor: (needs: string) => void;
}

export function OutfitsView({ client, location, onLocationChange, unit, onUnitChange, onGoToCloset, onShopFor }: Props) {
  const ids = { occasion: useId(), notes: useId() };
  const [changingLocation, setChangingLocation] = useState(false);
  const [occasion, setOccasion] = useState<Occasion>('everyday');
  const [notes, setNotes] = useState('');
  const [focusTrend, setFocusTrend] = useState<string | null>(null);
  const suggestions = useRequest<OutfitSuggestions>();
  const resultsRef = useRef<HTMLDivElement>(null);

  function suggest(event?: FormEvent<HTMLFormElement>, trend: string | null = focusTrend) {
    event?.preventDefault();
    if (!location) return;
    void suggestions.run((signal) =>
      client.suggestOutfits(
        {
          latitude: location.latitude,
          longitude: location.longitude,
          occasion,
          notes: notes.trim() || undefined,
          trend: trend ?? undefined,
        },
        signal,
      ),
    );
    resultsRef.current?.focus();
  }

  function buildAroundTrend(trend: string) {
    setFocusTrend(trend);
    suggest(undefined, trend);
    resultsRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }

  const showPicker = !location || changingLocation;

  return (
    <>
      <header className="main__header">
        <div>
          <h1>Today’s outfits</h1>
          <p className="main__subtitle">
            {location ? (
              <>
                {location.label}
                {!changingLocation && (
                  <>
                    {' · '}
                    <button type="button" className="link-button" onClick={() => setChangingLocation(true)}>
                      Change
                    </button>
                  </>
                )}
              </>
            ) : (
              'Picked from your closet for the weather and this season’s trends.'
            )}
          </p>
        </div>
      </header>

      {showPicker && (
        <section className="card" aria-labelledby="location-heading">
          <h2 id="location-heading" className="card__title">
            Where are you today?
          </h2>
          <p className="muted">Outfits are chosen for your local weather.</p>
          <LocationPicker
            client={client}
            onChoose={(next) => {
              setChangingLocation(false);
              suggestions.reset();
              onLocationChange(next);
            }}
            onCancel={location ? () => setChangingLocation(false) : undefined}
          />
        </section>
      )}

      {location && (
        <div className="outfit-controls">
          <WeatherCard client={client} location={location} unit={unit} onUnitChange={onUnitChange} />
          <form className="card outfit-form" onSubmit={suggest} aria-label="Outfit options">
            <label htmlFor={ids.occasion} className="field-label">
              Occasion
            </label>
            <select
              id={ids.occasion}
              className="select"
              value={occasion}
              onChange={(event) => setOccasion(event.target.value as Occasion)}
            >
              {OCCASIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <label htmlFor={ids.notes} className="field-label">
              Anything else? <span className="muted">(optional)</span>
            </label>
            <input
              id={ids.notes}
              className="input"
              maxLength={300}
              placeholder="e.g. walking a lot, want to wear the green jacket"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
            {focusTrend && (
              <p className="trend-focus">
                <span className="chip">Trend: {focusTrend}</span>
                <button
                  type="button"
                  className="link-button"
                  aria-label={`Stop focusing on ${focusTrend}`}
                  onClick={() => setFocusTrend(null)}
                >
                  Clear
                </button>
              </p>
            )}
            <button type="submit" className="button" disabled={suggestions.state.status === 'loading'}>
              {suggestions.state.status === 'loading' ? 'Picking outfits…' : 'Suggest outfits'}
            </button>
          </form>
        </div>
      )}

      <div ref={resultsRef} tabIndex={-1} className="results" aria-live="polite">
        {suggestions.state.status === 'loading' && (
          <div className="state-message" aria-busy="true">
            <span className="spinner" aria-hidden="true" />
            <p>Looking through your closet and this season’s trends…</p>
            <p className="muted">This can take a minute, longer the first time each season.</p>
          </div>
        )}

        {suggestions.state.status === 'error' && (
          <RequestError error={suggestions.state.error} onRetry={() => suggest()} onGoToCloset={onGoToCloset} />
        )}

        {suggestions.state.status === 'ready' && (
          <OutfitResults
            result={suggestions.state.data}
            unit={unit}
            onShopFor={onShopFor}
            onGoToCloset={onGoToCloset}
            onBuildAroundTrend={buildAroundTrend}
          />
        )}
      </div>
    </>
  );
}

function OutfitResults({
  result,
  unit,
  onShopFor,
  onGoToCloset,
  onBuildAroundTrend,
}: {
  result: OutfitSuggestions;
  unit: TemperatureUnit;
  onShopFor: (needs: string) => void;
  onGoToCloset: () => void;
  onBuildAroundTrend: (trend: string) => void;
}) {
  return (
    <>
      <LayerPlanBanner plan={result.layer_plan} unit={unit} />

      {result.outfits.length === 0 ? (
        <div className="state-message">
          <p>Couldn’t put together a full outfit from your closet for today.</p>
          <button type="button" className="button button--secondary" onClick={onGoToCloset}>
            Add more items
          </button>
        </div>
      ) : (
        <ul className="outfit-list" aria-label="Suggested outfits">
          {result.outfits.map((outfit, i) => (
            <OutfitBoard key={`${i}-${outfit.title}`} outfit={outfit} />
          ))}
        </ul>
      )}

      {result.missing_pieces.length > 0 && (
        <section className="card missing-pieces" aria-labelledby="missing-heading">
          <h2 id="missing-heading" className="card__title">
            Your closet could use
          </h2>
          <ul>
            {result.missing_pieces.map((piece) => (
              <li key={piece}>{piece}</li>
            ))}
          </ul>
          <button
            type="button"
            className="button button--secondary"
            onClick={() => onShopFor(result.missing_pieces.join('; '))}
          >
            Find pieces to buy
          </button>
        </section>
      )}

      {result.skipped_items > 0 && (
        <p className="muted small">
          {result.skipped_items} {result.skipped_items === 1 ? 'photo was' : 'photos were'} left out because they
          couldn’t be recognised as clothing.
        </p>
      )}

      {result.trends && (
        <TrendsPanel trends={result.trends} matches={result.trend_matches} onBuildAround={onBuildAroundTrend} />
      )}
    </>
  );
}
