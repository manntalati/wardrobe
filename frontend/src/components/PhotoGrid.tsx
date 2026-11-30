import { useState } from 'react';
import type { Photo } from '../api/client';
import type { AsyncState } from '../async-state';

interface Props {
  photos: AsyncState<Photo[]>;
  categoryName: string;
  onRetry: () => void;
  onAddPhoto: () => void;
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export function PhotoGrid({ photos, categoryName, onRetry, onAddPhoto }: Props) {
  if (photos.status === 'loading') {
    return (
      <ul className="photo-grid" aria-busy="true" aria-label="Loading photos">
        {Array.from({ length: 8 }, (_, i) => (
          <li key={i} className="photo-card photo-card--skeleton" />
        ))}
      </ul>
    );
  }

  if (photos.status === 'error') {
    return (
      <div className="state-message" role="alert">
        <p>Couldn’t load photos. {photos.error}</p>
        <button type="button" className="button button--secondary" onClick={onRetry}>
          Try again
        </button>
      </div>
    );
  }

  if (photos.data.length === 0) {
    return (
      <div className="state-message">
        <p>No {categoryName.toLowerCase()} yet.</p>
        <button type="button" className="button" onClick={onAddPhoto}>
          Add the first one
        </button>
      </div>
    );
  }

  return (
    <ul className="photo-grid" aria-label={`${categoryName} photos`}>
      {photos.data.map((photo) => (
        <PhotoCard key={photo.id} photo={photo} categoryName={categoryName} />
      ))}
    </ul>
  );
}

function PhotoCard({ photo, categoryName }: { photo: Photo; categoryName: string }) {
  const [broken, setBroken] = useState(false);
  const uploaded = dateFormat.format(new Date(photo.uploaded_at));

  return (
    <li className="photo-card">
      <a href={photo.url} target="_blank" rel="noreferrer" className="photo-card__link">
        {broken ? (
          <span className="photo-card__broken">Image unavailable</span>
        ) : (
          <img
            src={photo.url}
            alt={photo.description ?? `${categoryName} item added ${uploaded}`}
            loading="lazy"
            decoding="async"
            onError={() => setBroken(true)}
          />
        )}
      </a>
      {photo.description && <p className="photo-card__description">{photo.description}</p>}
      <time className="photo-card__date" dateTime={photo.uploaded_at}>
        {uploaded}
      </time>
    </li>
  );
}
