import { useId, useState, type FormEvent } from 'react';
import type { ApiClient, Place } from '../api/client';
import { errorMessage } from '../async-state';
import type { SavedLocation } from '../preferences';

interface Props {
  client: ApiClient;
  onChoose: (location: SavedLocation) => void;
  onCancel?: () => void;
}

export function LocationPicker({ client, onChoose, onCancel }: Props) {
  const searchId = useId();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[] | null>(null);
  const [busy, setBusy] = useState<'locating' | 'searching' | null>(null);
  const [error, setError] = useState<string | null>(null);

  function useMyLocation() {
    if (!('geolocation' in navigator)) {
      setError('This browser can’t share your location. Search for your city instead.');
      return;
    }
    setBusy('locating');
    setError(null);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setBusy(null);
        onChoose({
          label: 'Current location',
          latitude: Number(coords.latitude.toFixed(3)),
          longitude: Number(coords.longitude.toFixed(3)),
          country: null,
        });
      },
      (err) => {
        setBusy(null);
        setError(
          err.code === err.PERMISSION_DENIED
            ? 'Location access was blocked. Search for your city instead.'
            : 'Couldn’t get your location. Search for your city instead.',
        );
      },
      { timeout: 10_000, maximumAge: 30 * 60 * 1000 },
    );
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (query.trim().length < 2) return;
    setBusy('searching');
    setError(null);
    try {
      const places = await client.searchPlaces(query.trim());
      setResults(places);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="location-picker">
      <button type="button" className="button" onClick={useMyLocation} disabled={busy !== null}>
        {busy === 'locating' ? 'Locating…' : 'Use my location'}
      </button>
      <span className="location-picker__or">or</span>
      <form className="location-picker__search" onSubmit={search} role="search">
        <label htmlFor={searchId} className="visually-hidden">
          City
        </label>
        <input
          id={searchId}
          className="input"
          type="search"
          placeholder="Search for your city"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoComplete="address-level2"
        />
        <button type="submit" className="button button--secondary" disabled={busy !== null || query.trim().length < 2}>
          {busy === 'searching' ? 'Searching…' : 'Search'}
        </button>
      </form>
      {onCancel && (
        <button type="button" className="link-button" onClick={onCancel}>
          Cancel
        </button>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {results && (
        <ul className="location-picker__results" aria-label="Matching places">
          {results.length === 0 && <li className="muted">No places found.</li>}
          {results.map((place) => {
            const label = [place.name, place.region, place.country].filter(Boolean).join(', ');
            return (
              <li key={`${place.latitude},${place.longitude}`}>
                <button
                  type="button"
                  className="location-picker__result"
                  onClick={() =>
                    onChoose({
                      label: [place.name, place.region].filter(Boolean).join(', '),
                      latitude: place.latitude,
                      longitude: place.longitude,
                      country: place.country,
                    })
                  }
                >
                  {label}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
