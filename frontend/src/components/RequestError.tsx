import { ApiError } from '../api/client';
import { errorMessage } from '../async-state';

/** Explains a failed outfit or shopping request, with the next step that fits the error. */
export function RequestError({
  error,
  onRetry,
  onGoToCloset,
}: {
  error: unknown;
  onRetry: () => void;
  onGoToCloset: () => void;
}) {
  const code = error instanceof ApiError ? error.code : null;

  if (code === 'ai_not_configured') {
    return (
      <div className="state-message" role="alert">
        <p>Suggestions aren’t switched on yet.</p>
        <p className="muted">The server needs an Anthropic API key (ANTHROPIC_API_KEY) to pick outfits and find pieces.</p>
      </div>
    );
  }

  if (code === 'not_enough_items') {
    return (
      <div className="state-message" role="alert">
        <p>{errorMessage(error)}</p>
        <button type="button" className="button" onClick={onGoToCloset}>
          Go to your closet
        </button>
      </div>
    );
  }

  return (
    <div className="state-message" role="alert">
      <p>Something went wrong. {errorMessage(error)}</p>
      <button type="button" className="button button--secondary" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}
