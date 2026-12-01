-- Original photos (e.g. from Meta glasses) that closet items were cut out of.
CREATE TABLE captures (
  capture_id  text        PRIMARY KEY,
  url         text        NOT NULL,
  storage_key text        NOT NULL,
  uploaded_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE photos
  -- Where the image lives in storage, so it can be deleted. NULL for photos uploaded before this migration.
  ADD COLUMN storage_key text,
  -- The capture an item was cut out of, and where (fractions of the capture's width and height).
  ADD COLUMN capture_id  text REFERENCES captures (capture_id) ON DELETE SET NULL,
  ADD COLUMN crop_box    jsonb;

CREATE INDEX photos_capture_id_idx ON photos (capture_id);
