import { useEffect, useId, useState, type FormEvent } from 'react';
import type { ApiClient, Budget, Category, ShoppingSuggestion, ShoppingSuggestions } from '../api/client';
import { ItemThumbs } from '../components/ItemThumbs';
import { RequestError } from '../components/RequestError';
import { browserCountry, hostname, isWebUrl, type SavedLocation } from '../preferences';
import { useRequest } from '../use-request';

const BUDGETS: { value: Budget; label: string }[] = [
  { value: 'any', label: 'Any budget' },
  { value: 'under_50', label: 'Under $50' },
  { value: '50_150', label: '$50–150' },
  { value: '150_300', label: '$150–300' },
  { value: 'over_300', label: '$300+' },
];

interface Props {
  client: ApiClient;
  categories: Category[];
  location: SavedLocation | null;
  /** Needs handed over from the outfits view; replaces the notes when it changes. */
  needs: { text: string; requestId: number } | null;
  onGoToCloset: () => void;
}

export function ShopView({ client, categories, location, needs, onGoToCloset }: Props) {
  const ids = { budget: useId(), notes: useId() };
  const [budget, setBudget] = useState<Budget>('any');
  const [notes, setNotes] = useState(needs?.text ?? '');
  const suggestions = useRequest<ShoppingSuggestions>();

  useEffect(() => {
    if (needs) setNotes(needs.text);
  }, [needs]);

  function search(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    void suggestions.run((signal) =>
      client.suggestShopping(
        {
          ...(location ? { latitude: location.latitude, longitude: location.longitude } : {}),
          budget,
          country: location?.country ?? browserCountry() ?? undefined,
          notes: notes.trim() || undefined,
        },
        signal,
      ),
    );
  }

  return (
    <>
      <header className="main__header">
        <div>
          <h1>Shop</h1>
          <p className="main__subtitle">Pieces that would add the most to the closet you already have.</p>
        </div>
      </header>

      <form className="card shop-form" onSubmit={search} aria-label="Shopping options">
        <div className="shop-form__fields">
          <div>
            <label htmlFor={ids.budget} className="field-label">
              Budget per piece
            </label>
            <select
              id={ids.budget}
              className="select"
              value={budget}
              onChange={(event) => setBudget(event.target.value as Budget)}
            >
              {BUDGETS.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label}
                </option>
              ))}
            </select>
          </div>
          <div className="shop-form__notes">
            <label htmlFor={ids.notes} className="field-label">
              Looking for anything in particular? <span className="muted">(optional)</span>
            </label>
            <textarea
              id={ids.notes}
              className="input textarea"
              rows={2}
              maxLength={300}
              placeholder="e.g. a warm coat, shoes for work, something in the new colours"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>
        </div>
        <div className="shop-form__footer">
          <p className="muted small">
            {location ? `Using the season and weather for ${location.label}.` : 'Set a location on the Outfits tab to factor in your weather.'}
          </p>
          <button type="submit" className="button" disabled={suggestions.state.status === 'loading'}>
            {suggestions.state.status === 'loading' ? 'Searching…' : 'Find pieces'}
          </button>
        </div>
      </form>

      <div className="results" aria-live="polite">
        {suggestions.state.status === 'loading' && (
          <div className="state-message" aria-busy="true">
            <span className="spinner" aria-hidden="true" />
            <p>Searching stores for pieces that fit your closet…</p>
            <p className="muted">This usually takes a minute or two.</p>
          </div>
        )}

        {suggestions.state.status === 'error' && (
          <RequestError error={suggestions.state.error} onRetry={() => search()} onGoToCloset={onGoToCloset} />
        )}

        {suggestions.state.status === 'ready' &&
          (suggestions.state.data.suggestions.length === 0 ? (
            <div className="state-message">
              <p>No suggestions this time. Try a different budget or describe what you’re after.</p>
            </div>
          ) : (
            <ul className="suggestion-list" aria-label="Pieces to consider">
              {suggestions.state.data.suggestions.map((suggestion, i) => (
                <SuggestionCard key={`${i}-${suggestion.name}`} suggestion={suggestion} categories={categories} />
              ))}
            </ul>
          ))}
      </div>
    </>
  );
}

function SuggestionCard({ suggestion, categories }: { suggestion: ShoppingSuggestion; categories: Category[] }) {
  const category = categories.find((c) => c.id === suggestion.category_id);
  const links = suggestion.links.filter((link) => isWebUrl(link.url));

  return (
    <li className="card suggestion-card">
      <div className="suggestion-card__header">
        <h2 className="suggestion-card__title">{suggestion.name}</h2>
        <p className="suggestion-card__meta">
          {category && <span className="chip">{category.name}</span>}
          {suggestion.price_range && <span>{suggestion.price_range}</span>}
        </p>
      </div>
      <p>{suggestion.why}</p>

      {suggestion.pairs_with.length > 0 && (
        <div className="suggestion-card__pairs">
          <span className="field-label">Goes with</span>
          <ItemThumbs items={suggestion.pairs_with} size="small" />
        </div>
      )}

      {links.length > 0 && (
        <ul className="suggestion-card__links" aria-label={`Where to buy ${suggestion.name}`}>
          {links.map((link) => (
            <li key={link.url}>
              <a href={link.url} target="_blank" rel="noopener noreferrer">
                {link.title || hostname(link.url)}
              </a>
              <span className="muted">
                {[link.retailer || hostname(link.url), link.price].filter(Boolean).join(' · ')}
              </span>
            </li>
          ))}
        </ul>
      )}
      {isWebUrl(suggestion.search_url) && (
        <a className="suggestion-card__search" href={suggestion.search_url} target="_blank" rel="noopener noreferrer">
          {links.length > 0 ? 'Compare more stores' : 'Search stores for this'}
        </a>
      )}
    </li>
  );
}
