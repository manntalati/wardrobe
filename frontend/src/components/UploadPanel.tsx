import { useEffect, useId, useState, type DragEvent, type FormEvent } from 'react';
import type { ApiClient, Category, UploadedPhoto } from '../api/client';
import { errorMessage } from '../async-state';

interface Props {
  client: ApiClient;
  categories: Category[];
  defaultCategoryId: string | null;
  onUploaded: (photo: UploadedPhoto) => void;
  onCancel: () => void;
}

const ACCEPT = 'image/jpeg,image/png,image/gif,image/webp,image/avif';

export function UploadPanel({ client, categories, defaultCategoryId, onUploaded, onCancel }: Props) {
  const ids = { file: useId(), category: useId(), error: useId() };
  const [categoryId, setCategoryId] = useState(defaultCategoryId ?? categories[0]?.id ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!file || typeof URL.createObjectURL !== 'function') return;
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
      setPreviewUrl(null);
    };
  }, [file]);

  function chooseFile(next: File | undefined) {
    setError(null);
    if (!next) return;
    if (!next.type.startsWith('image/')) {
      setError('Choose an image file (JPEG, PNG, GIF, WebP or AVIF).');
      return;
    }
    setFile(next);
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    chooseFile(event.dataTransfer.files[0]);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) {
      setError('Choose a photo to upload.');
      return;
    }
    setUploading(true);
    setError(null);
    try {
      onUploaded(await client.uploadPhoto(categoryId, file));
    } catch (err) {
      setError(errorMessage(err));
      setUploading(false);
    }
  }

  return (
    <form className="upload-panel" onSubmit={handleSubmit} aria-label="Upload a photo" noValidate>
      <label
        htmlFor={ids.file}
        className={`dropzone${dragging ? ' dropzone--active' : ''}${previewUrl ? ' dropzone--filled' : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        {previewUrl ? (
          <img src={previewUrl} alt="" className="dropzone__preview" />
        ) : (
          <span className="dropzone__hint">
            <strong>Choose a photo</strong> or drag it here
          </span>
        )}
        {file && <span className="dropzone__filename">{file.name}</span>}
      </label>
      <input
        id={ids.file}
        className="visually-hidden"
        type="file"
        name="file"
        accept={ACCEPT}
        aria-describedby={error ? ids.error : undefined}
        onChange={(event) => chooseFile(event.target.files?.[0])}
      />

      <div className="upload-panel__controls">
        <label htmlFor={ids.category} className="field-label">
          Category
        </label>
        <select
          id={ids.category}
          className="select"
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
        >
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>

        {error && (
          <p id={ids.error} className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="upload-panel__actions">
          <button type="button" className="button button--secondary" onClick={onCancel} disabled={uploading}>
            Cancel
          </button>
          <button type="submit" className="button" disabled={uploading || !categoryId}>
            {uploading ? 'Uploading…' : 'Upload'}
          </button>
        </div>
      </div>
    </form>
  );
}
