CREATE TABLE categories (
  category_id text        PRIMARY KEY,
  name        text        NOT NULL UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE photos (
  photo_id    text        PRIMARY KEY,
  category_id text        NOT NULL REFERENCES categories (category_id),
  url         text        NOT NULL,
  uploaded_at timestamptz NOT NULL DEFAULT now()
);

-- Serves GET /api/categories/:id/photos (filter by category, newest first).
CREATE INDEX photos_category_id_uploaded_at_idx ON photos (category_id, uploaded_at DESC);
