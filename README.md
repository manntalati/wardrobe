# Wardrobe

Photograph your clothes and browse them by category. A React gallery with a category sidebar, backed by an Express API that stores images in S3 and metadata in Postgres.

| Part     | Stack                                                    | Hosted on |
| -------- | -------------------------------------------------------- | --------- |
| Frontend | React 19, Vite, TypeScript                               | Vercel    |
| Backend  | Node 22, Express 5, TypeScript, multer                   | Render    |
| Storage  | AWS S3 (or any S3-compatible store); local disk for dev  |           |
| Database | Postgres 16                                              | Render    |
| CI/CD    | GitHub Actions: test on every PR, deploy on push to main |           |

```
wardrobe/
  frontend/                 React app
    src/api/client.ts       API client (reads VITE_API_BASE_URL)
    src/App.tsx             Layout, data loading, URL state (?category=tops)
    src/components/         CategoryNav, PhotoGrid, UploadPanel
  backend/                  Express API
    migrations/             SQL migrations, applied in filename order
    src/routes/             HTTP layer: parse the request, shape the response
    src/services/           Business logic: validation, upload flow
    src/repositories/       Data access (Postgres)
    src/storage/            File storage (S3, local disk)
    test/                   API, unit and Postgres integration tests
  .github/workflows/        CI and deploys
  render.yaml               Render Blueprint (API + Postgres)
  docker-compose.yml        Local Postgres
```

## API

All errors use one shape: `{ "error": { "code": "category_not_found", "message": "Category \"hats\" not found" } }`.

### Upload a photo

`POST /api/photos`, `multipart/form-data` with fields `category_id` and `file`.

```bash
curl -F category_id=tops -F file=@shirt.jpg http://localhost:4000/api/photos
```

`201 Created`

```json
{
  "id": "photo_3f9a1c2b7d4e8f01",
  "category_id": "tops",
  "url": "https://storage.example.com/photos/photo_3f9a1c2b7d4e8f01.jpg",
  "uploaded_at": "2026-11-30T18:32:00.000Z"
}
```

| Status | `code`                  | When                                                            |
| ------ | ----------------------- | --------------------------------------------------------------- |
| 400    | `file_missing`          | No file, or an empty one                                        |
| 400    | `category_id_missing`   | No `category_id`                                                |
| 400    | `unsupported_file_type` | Not a JPEG, PNG, GIF, WebP or AVIF image                        |
| 400    | `unexpected_file_field` | File sent under a field other than `file`, or more than one file |
| 404    | `category_not_found`    | `category_id` doesn't exist                                     |
| 413    | `file_too_large`        | Larger than `MAX_UPLOAD_BYTES` (10 MB by default)               |

The image type comes from the file's bytes, not the client's `Content-Type` or filename, and the stored object gets that type. Inputs are validated and the category checked before anything is written to storage. If the database insert fails afterwards, the stored file is deleted.

### Get photos for a category

`GET /api/categories/:id/photos`, newest first.

`200 OK`

```json
{
  "category": "tops",
  "photos": [
    {
      "id": "photo_3f9a1c2b7d4e8f01",
      "url": "https://storage.example.com/photos/photo_3f9a1c2b7d4e8f01.jpg",
      "uploaded_at": "2026-11-30T18:32:00.000Z"
    }
  ]
}
```

`404 category_not_found` if the category doesn't exist.

### Also available

- `GET /api/categories` returns `{ "categories": [{ "id": "tops", "name": "Tops", "photo_count": 6 }] }`. The sidebar uses it.
- `GET /healthz` returns `200 {"status":"ok"}` when the database is reachable, and `503` when it isn't. Render uses it as the health check.

## Data model

```sql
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

CREATE INDEX photos_category_id_uploaded_at_idx ON photos (category_id, uploaded_at DESC);
```

Each photo belongs to exactly one category. The public storage URL lives in `url`, so the frontend loads images straight from storage and the API never proxies image bytes. Timestamps are `timestamptz` so they always come back as UTC.

Migration `002_seed_categories.sql` adds Tops, Bottoms, Dresses, Outerwear, Shoes and Accessories. To add a category, write a new numbered migration (for example `003_add_swimwear.sql`). `npm run migrate` applies pending files in order, each in a transaction, and records them in `schema_migrations`.

## Local development

You need Node 22 and either Docker or a local Postgres.

```bash
docker compose up -d db
```

```bash
cd backend && cp .env.example .env && npm install && npm run migrate:dev && npm run dev
```

```bash
cd frontend && npm install && npm run dev
```

Open http://localhost:5173. The API runs on http://localhost:4000. With the default `STORAGE_DRIVER=local`, uploads are saved to `backend/uploads/` and served at `/uploads`, so you don't need AWS for development.

### Tests

```bash
cd backend && npm test
```

```bash
cd frontend && npm test
```

The backend's Postgres integration tests run when `TEST_DATABASE_URL` is set. Each run creates and drops its own schema, so you can point it at your dev database:

```bash
cd backend && TEST_DATABASE_URL=postgres://wardrobe:wardrobe@localhost:5432/wardrobe npm test
```

CI always runs them against a Postgres service container.

## Configuration

### Backend (`backend/.env`, or the Render dashboard)

| Variable                                     | Default                                     | Notes                                                                              |
| -------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------- |
| `DATABASE_URL`                               | required                                    | Postgres connection string                                                         |
| `PORT`                                       | `4000`                                      | Render sets this automatically                                                     |
| `CORS_ORIGIN`                                | `http://localhost:5173`                     | Frontend origin(s), comma-separated, or `*`                                        |
| `MAX_UPLOAD_BYTES`                           | `10485760`                                  | 10 MB                                                                              |
| `STORAGE_DRIVER`                             | `local`                                     | `local` or `s3`                                                                    |
| `LOCAL_UPLOAD_DIR`                           | `./uploads`                                 | local driver only                                                                  |
| `PUBLIC_BASE_URL`                            | `http://localhost:$PORT`                    | local driver only; used to build photo URLs                                        |
| `S3_BUCKET`, `S3_REGION`                     | required for s3                             |                                                                                    |
| `S3_PUBLIC_BASE_URL`                         | `https://<bucket>.s3.<region>.amazonaws.com` | Where objects are publicly readable, e.g. a CloudFront domain                      |
| `S3_ENDPOINT`, `S3_FORCE_PATH_STYLE`         | unset                                       | For S3-compatible stores (Cloudflare R2, MinIO). `S3_PUBLIC_BASE_URL` is then required |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` |                                             | Read by the AWS SDK                                                                |
| `LOG_LEVEL`                                  | `info`                                      | pino log level                                                                     |

### Frontend

| Variable            | Notes                                                                                                                                                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VITE_API_BASE_URL` | API base URL with no trailing slash. `.env.development` sets `http://localhost:4000` for `npm run dev`. In production, set it in the Vercel project's environment variables. It is baked in at build time, so redeploy after changing it. |

## Deployment

Pushing to `main` runs the workflow for whichever side changed:

- `.github/workflows/backend.yml` typechecks, tests against Postgres and builds, then calls Render's deploy hook. Render builds the service, runs `npm run migrate` and starts it.
- `.github/workflows/frontend.yml` typechecks, tests and builds, then uses the Vercel CLI to build and deploy to production.

Pull requests run the test jobs only. If a deploy's secrets aren't set yet, its job passes with a warning instead of failing, so the pipeline stays green until you finish the setup below.

### One-time setup

**1. S3 bucket**

1. Create a bucket, for example `my-wardrobe-photos`.
2. Make `photos/*` publicly readable. Either:
   - turn off "Block public access" for the bucket's policies and add this policy:
     ```json
     {
       "Version": "2012-10-17",
       "Statement": [
         {
           "Sid": "PublicReadPhotos",
           "Effect": "Allow",
           "Principal": "*",
           "Action": "s3:GetObject",
           "Resource": "arn:aws:s3:::my-wardrobe-photos/photos/*"
         }
       ]
     }
     ```
   - or keep the bucket private, put CloudFront in front of it with origin access control, and set `S3_PUBLIC_BASE_URL` to the CloudFront domain.
3. Create an IAM user for the API that can only `s3:PutObject` and `s3:DeleteObject` on `arn:aws:s3:::my-wardrobe-photos/photos/*`, and create an access key for it.

**2. Render (API and Postgres)**

1. In the Render dashboard, choose New → Blueprint and select this repo. `render.yaml` creates the `wardrobe-api` web service and the `wardrobe-db` database, and wires `DATABASE_URL` between them.
2. Fill in the variables Render asks for: `S3_BUCKET`, `S3_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, optionally `S3_PUBLIC_BASE_URL`, and `CORS_ORIGIN`. Set `CORS_ORIGIN` to your Vercel URL once you have it.
3. In the service's Settings → Deploy Hook, copy the URL.

The Blueprint uses the free plans. Render's free Postgres expires after 30 days, so switch `plan` in `render.yaml` for anything you want to keep.

**3. Vercel (frontend)**

1. Choose Add New → Project and import this repo. Set **Root Directory** to `frontend`. The framework preset is Vite.
2. Under Environment Variables, add `VITE_API_BASE_URL` with your Render URL, for example `https://wardrobe-api.onrender.com`.
3. `frontend/vercel.json` turns off Vercel's own Git deploys, so only GitHub Actions deploys, and only after tests pass.
4. Create a token at https://vercel.com/account/tokens. The project ID is in Project Settings → General. The org ID is your Team ID (Team Settings), or your user ID (Account Settings) on a personal account.

**4. GitHub secrets**

In the repo's Settings → Secrets and variables → Actions, add these as repository secrets, or as secrets on the `production` environment the deploy jobs use:

| Secret                   | From              |
| ------------------------ | ----------------- |
| `RENDER_DEPLOY_HOOK_URL` | Render deploy hook |
| `VERCEL_TOKEN`           | Vercel token       |
| `VERCEL_ORG_ID`          | Vercel team/user ID |
| `VERCEL_PROJECT_ID`      | Vercel project ID  |

## Known limitations

- **No authentication.** Anyone who can reach the API can upload photos. Put auth in front of `POST /api/photos` before sharing the URL widely.
- The `local` storage driver is for development only. On Render the disk is wiped on every deploy, so production uses `s3`.
- There is no delete or edit endpoint yet. The `photos` table stores only the URL, so a delete endpoint would derive the object key from it (`photos/<photo_id>.<ext>`).
