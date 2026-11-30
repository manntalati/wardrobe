# Wardrobe

Photograph your clothes, and Wardrobe works as a stylist for the closet you already have:

- **Phone app:** install it on your home screen. Take photos, or add a whole batch from your camera roll (including photos from Meta glasses).
- **Every item in its own picture:** Claude finds each item in a photo (laid on a bed, hanging up, worn in a mirror) and Wardrobe cuts each one out into the same format: a 1024×1024 square with the item centred on a matching background. The original photo is kept.
- **Closet:** browse items by category. Each item records what it is: type, colours, material, warmth, formality, seasons, style, and how it layers (base, mid or outer layer, bulk, hood).
- **Outfits:** pick a location and an occasion. A layering engine works out how many layers the day calls for, and Claude builds outfits from your own items (for example a tee under a hoodie under a jacket), drawing on this season's trends. Each outfit is checked for slot rules, bulk, rain and warmth. You can also ask for outfits built around a particular trend.
- **Shop:** suggestions for pieces that would add the most to your closet (gaps, pieces that unlock more outfits, trends that suit your style), with links to real products.

| Part     | Stack                                                                | Hosted on |
| -------- | -------------------------------------------------------------------- | --------- |
| Frontend | React 19, Vite, TypeScript                                           | Vercel    |
| Backend  | Node 22, Express 5, TypeScript, multer, sharp                        | Render    |
| AI       | Claude API (`@anthropic-ai/sdk`), model `claude-opus-5-5` by default |           |
| Weather  | Open-Meteo (forecasts and city search)                               |           |
| Storage  | AWS S3 (or any S3-compatible store); local disk for dev              |           |
| Database | Postgres 16                                                          | Render    |
| CI/CD    | GitHub Actions: test on every PR, deploy on push to main             |           |

```
wardrobe/
  frontend/                 React app
    src/api/client.ts       API client (reads VITE_API_BASE_URL)
    src/App.tsx             Shell: section nav, categories, URL state (?view=outfits, ?category=tops)
    src/views/              Closet, Outfits, Add photos and Shop screens
    src/pwa.ts              Service worker registration and share-sheet hand-off
    public/manifest.webmanifest, public/sw.js
                            Install metadata, share target, offline app shell
    src/components/         Gallery, upload, weather, location picker, trends
  backend/                  Express API
    migrations/             SQL migrations, applied in filename order
    src/routes/             HTTP layer: validate the request, shape the response
    src/services/           Business logic: uploads, tagging, trends, outfits, shopping
    src/repositories/       Data access (Postgres)
    src/storage/            File storage (S3, local disk)
    src/ai/                 Claude client, prompts and response schemas
    src/weather/            Open-Meteo client
    test/                   API, unit and Postgres integration tests
  .github/workflows/        CI and deploys
  render.yaml               Render Blueprint (API + Postgres)
  docker-compose.yml        Local Postgres
```

## Using it on your phone

Wardrobe is an installable web app (PWA): it opens full screen from your home screen with a bottom tab bar, and loads instantly because the app is cached on the phone. There's no app store step. Open your Vercel URL on the phone, then:

- **iPhone:** in Safari, tap Share, then **Add to Home Screen**.
- **Android:** in Chrome, tap the menu, then **Install app** (or **Add to Home screen**).

**Adding clothes.** Tap the **+** tab. **Take photo** opens the camera, and **Choose photos** lets you pick many at once from the camera roll. With an Anthropic key set, the category defaults to **Detect automatically**: every item in each photo (say, a hoodie, jeans and sneakers laid on the bed) is cut out into its own picture and filed under Tops, Bottoms, Shoes and so on, and anything that isn't clothing is skipped. Photos are shrunk on the phone to at most 2048 px before upload. Up to two upload at a time, and each shows its own status with a Retry button if it fails.

**Photos from Meta glasses.** The Meta AI app imports photos from Ray-Ban Meta and Oakley Meta glasses into your phone's photo library. Then:

- **iPhone:** open Wardrobe, tap **+**, then **Choose photos**, and select the new glasses photos.
- **Android:** you can also select the photos in Google Photos or the Meta AI app, tap **Share**, and choose **Wardrobe**. The installed app receives them directly and opens the upload screen. iOS doesn't let web apps appear in the share sheet, so on an iPhone use **Choose photos**.

Shooting straight from the glasses into Wardrobe ("hey Meta, add this to my closet") would need a native iOS or Android app built with Meta's Wearables Device Access Toolkit. That toolkit is still a developer preview, and apps built with it can't yet be published to everyone.

## How the stylist works

1. **Cutting items out.** `POST /api/captures` sends a downscaled copy of the photo to Claude, which returns a box and a description for each wearable item. The server crops each box (with a 6% margin) from the full-resolution original, after applying the camera's rotation, and places it centred on a 1024×1024 canvas. The canvas is filled with the average colour around the crop's edges and saved as WebP. Single-item uploads (`POST /api/photos`) are normalised the same way, so every closet image has the same shape and size. The code is in `backend/src/lib/item-image.ts`.
2. **Tagging.** After an upload is saved, the API sends a downscaled copy of the photo to Claude in the background and stores the result in `photos.description` and `photos.attributes`. The upload response doesn't wait for this. Photos that were never tagged (uploaded while no key was set, or where tagging failed) are tagged the next time you ask for outfits or shopping ideas.
3. **Trends.** Claude researches current everyday-fashion trends for the season and hemisphere with web search. The report is cached in `trend_reports` for 7 days per season, so most requests reuse it. If research fails, outfits are still suggested, just without trends.
4. **Layering.** `backend/src/stylist/layering.ts` is plain code, not AI, and does three things:
   - **Plans the day's layers.** Using the coldest feels-like temperature of the day, it decides how many layers to wear on top: 1 from 22°C, 2 from 9°C, and 3 below that. A wet day always gets an outer layer. Freezing days add a beanie, scarf and gloves.
   - **Checks each outfit Claude proposes.** It enforces the slots each item can fill. A base top can be worn as a mid layer (an open shirt over a tee), and a mid layer can be the outer layer on a mild day. There's one item per slot, and a dress replaces the bottom.
   - **Scores warmth and flags problems.** It scores warmth against the plan and warns about things like a bulky piece under a thin one, rain without a water-resistant outer layer, or a missing bottom or shoes.
5. **Outfits.** Claude receives today's forecast, the layer plan, the tagged closet (including layer, bulk and hood), the trend report and the occasion. It returns each item with a slot. The layering engine then repairs and checks the outfit, and unknown IDs are dropped. Claude also lists what the closet is missing and which of your items already fit each trend. Pass `trend` to have at least one outfit built around a chosen trend.
6. **Shopping.** Claude searches the web for real products that fill gaps or bring in trends that suit your style. The API keeps only links that appeared in Claude's search results, so a made-up URL never reaches the page. Each suggestion also gets a store-search link as a fallback.

Requests use Claude's server-side refusal fallback, structured outputs (tagging and outfits), and a validated "submit" tool after web research (trends and shopping).

## API

All errors use one shape: `{ "error": { "code": "category_not_found", "message": "Category \"hats\" not found" } }`.

### Upload a photo

`POST /api/photos`, `multipart/form-data` with fields `category_id` and `file`. The photo is stored as a normalised 1024×1024 WebP item image, so `url` ends in `.webp`.

Set `category_id` to `auto` to let Claude pick the category (needs `ANTHROPIC_API_KEY`). The photo is described first, then filed by the kind of item: top → `tops`, bottom → `bottoms`, one-piece → `dresses`, outerwear → `outerwear`, footwear → `shoes`, accessory → `accessories`. The response then includes the `description` straight away.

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
| 400    | `heic_not_supported`    | An iPhone HEIC file (the app converts these before uploading)    |
| 422    | `not_clothing`          | `auto` only: the photo doesn't show clothing, shoes or an accessory |
| 422    | `category_undetected`   | `auto` only: no category matches the kind of item                |
| 503    | `ai_not_configured`     | `auto` only: `ANTHROPIC_API_KEY` isn't set                       |
| 404    | `category_not_found`    | `category_id` doesn't exist                                     |
| 413    | `file_too_large`        | Larger than `MAX_UPLOAD_BYTES` (10 MB by default)               |

The image type comes from the file's bytes, not the client's `Content-Type` or filename, and the stored object gets that type. Inputs are validated and the category checked before anything is written to storage. If the database insert fails afterwards, the stored file is deleted.

### Add a photo of several items (capture)

`POST /api/captures`, `multipart/form-data` with field `file`. Needs `ANTHROPIC_API_KEY`. This is what the app's **Detect automatically** mode uses.

`201 Created`

```json
{
  "capture": { "id": "capture_…", "url": "https://…/captures/capture_….jpg", "uploaded_at": "…" },
  "items": [
    { "id": "photo_…", "category_id": "tops", "url": "https://…/photos/photo_….webp", "uploaded_at": "…", "description": "Oatmeal fleece hoodie" }
  ],
  "skipped": 0
}
```

`skipped` counts things Claude saw but that weren't added: not wearable, no matching category, or failed to save. Errors: `400` for a missing or unsupported file, `422 no_items_found`, `502` if Claude fails, `503 ai_not_configured`.

### Remove an item

`DELETE /api/photos/:id` returns `204` and deletes the stored image too. Returns `404 photo_not_found` if there's no such item.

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

### Weather and places

- `GET /api/weather?latitude=41.85&longitude=-87.65` returns the current conditions and today's forecast, in both °C and °F. Responses are cached for 10 minutes per ~1 km.
- `GET /api/locations?query=Chicago` returns up to 5 matching places (`name`, `region`, `country`, `latitude`, `longitude`).

### Suggest outfits

`POST /api/outfits/suggestions` with JSON:

```json
{ "latitude": 41.85, "longitude": -87.65, "occasion": "work", "notes": "walking a lot", "trend": "Off-duty layering" }
```

`occasion` is one of `everyday` (default), `work`, `date_night`, `workout`, `formal_event`, `outdoors` or `travel`. `notes` (up to 300 characters) and `trend` (a trend name to build at least one outfit around) are optional.

`200 OK`

```json
{
  "weather": { "current": { "temperature_f": 38, "conditions": "Overcast", "...": "..." }, "today": { "high_f": 39, "low_f": 31, "precipitation_chance_pct": 0 } },
  "layer_plan": { "layer_count": 3, "layers": ["base", "mid", "outer"], "carry_layer": false, "wet": true, "coldest_f": 31, "warmest_f": 39, "accessories": ["beanie", "scarf", "gloves"], "...": "..." },
  "trends": { "season": "Fall 2026", "summary": "…", "researched_at": "…", "trends": [{ "name": "…", "description": "…", "how_to_wear": "…", "key_pieces": [], "source_urls": [] }] },
  "outfits": [
    {
      "title": "Weekend layers",
      "layers": [
        { "slot": "base", "item": { "id": "photo_…", "category_id": "tops", "url": "https://…", "description": "White cotton tee", "layer": "base" } },
        { "slot": "mid", "item": { "description": "Oatmeal fleece hoodie", "...": "..." } },
        { "slot": "outer", "item": { "description": "Mid-wash denim jacket", "...": "..." } }
      ],
      "one_piece": null,
      "bottom": { "description": "Dark straight-leg jeans", "...": "..." },
      "footwear": { "description": "White leather sneakers", "...": "..." },
      "accessories": [{ "description": "Rust knit beanie", "...": "..." }],
      "warmth": { "score": 6, "target": 7, "fit": "right" },
      "warnings": ["Rain or snow is likely and the Mid-wash denim jacket isn’t water-resistant."],
      "why_it_works": "…",
      "trend_connection": "…",
      "styling_tip": "…"
    }
  ],
  "missing_pieces": ["A water-resistant coat for wet days"],
  "trend_matches": [{ "trend": "Off-duty layering", "items": [{ "description": "Oatmeal fleece hoodie", "...": "..." }] }],
  "skipped_items": 0
}
```

`layers` lists the top layers from inner to outer. `warmth.fit` is `too_cool`, `right` or `too_warm`.

### Suggest pieces to buy

`POST /api/shopping/suggestions` with JSON. Every field is optional:

```json
{ "latitude": 41.85, "longitude": -87.65, "budget": "50_150", "country": "United States", "notes": "a warm coat" }
```

`budget` is one of `any` (default), `under_50`, `50_150`, `150_300` or `over_300`. Send `latitude` and `longitude` together or not at all.

The response has a `suggestions` list. Each suggestion has `name`, `category_id` (or `null`), `why`, `price_range`, `pairs_with` (closet items), `links` (`title`, `url`, `retailer`, `price`, taken only from search results) and `search_url`.

| Status | `code`                | When                                                             |
| ------ | --------------------- | ---------------------------------------------------------------- |
| 400    | `invalid_request`     | Bad coordinates, occasion, budget, or notes too long             |
| 422    | `not_enough_items`    | Fewer than 2 clothing items for outfits, or none for shopping    |
| 429    | `rate_limited`        | More than `AI_REQUESTS_PER_HOUR` requests from one IP in an hour |
| 502    | `weather_unavailable` | Open-Meteo failed or is over its quota                           |
| 502    | `ai_*`                | Claude declined, returned something unusable, or errored         |
| 503    | `ai_not_configured`   | `ANTHROPIC_API_KEY` isn't set                                    |

Outfit requests usually take 10–30 seconds, and longer the first time each season while trends are researched. Shopping takes a minute or two because of the web searches.

### Also available

- `GET /api/config` returns `{ "ai_enabled": true, "max_upload_bytes": 10485760 }`, so the app knows whether to offer automatic categories and suggestions.
- `GET /api/categories/:id/photos` also returns each photo's `description` (`null` until it has been tagged).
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

-- Added by 003: what Claude saw in each photo, and cached trend research.
ALTER TABLE photos ADD COLUMN description text, ADD COLUMN attributes jsonb, ADD COLUMN tagged_at timestamptz;

CREATE TABLE trend_reports (
  trend_report_id text        PRIMARY KEY,
  season_key      text        NOT NULL,  -- e.g. 2026-winter-northern
  report          jsonb       NOT NULL,
  source_urls     jsonb       NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- Added by 004: the original photos items are cut out of, and where each item came from.
CREATE TABLE captures (
  capture_id  text        PRIMARY KEY,
  url         text        NOT NULL,
  storage_key text        NOT NULL,
  uploaded_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE photos
  ADD COLUMN storage_key text,                                                   -- for deleting the image
  ADD COLUMN capture_id  text REFERENCES captures (capture_id) ON DELETE SET NULL,
  ADD COLUMN crop_box    jsonb;                                                  -- fractions of the capture's width/height
```

Items tagged before layering existed have no `layer` in their attributes, so they're tagged again the next time outfits are requested.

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

To turn on the stylist features, put an Anthropic API key in `backend/.env` as `ANTHROPIC_API_KEY`. Without one, the closet works normally and the Outfits and Shop tabs explain that suggestions are off.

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
| `ANTHROPIC_API_KEY`                          | unset                                       | Turns on tagging, outfits, trends and shopping                                     |
| `ANTHROPIC_MODEL`                            | `claude-opus-5-5`                           | Claude model used for every AI call                                                |
| `AI_REQUESTS_PER_HOUR`                       | `30`                                        | Outfit and shopping requests allowed per client IP per hour                        |
| `OPEN_METEO_API_KEY`                         | unset                                       | Optional paid Open-Meteo key; uses their customer API hosts                        |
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
2. Fill in the variables Render asks for: `S3_BUCKET`, `S3_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `ANTHROPIC_API_KEY`, `CORS_ORIGIN`, and optionally `S3_PUBLIC_BASE_URL` and `OPEN_METEO_API_KEY`. Set `CORS_ORIGIN` to your Vercel URL once you have it. Get an Anthropic key from the Claude Console (https://platform.claude.com).
3. In the service's Settings → Deploy Hook, copy the URL.

The Blueprint uses the free plans. Render's free Postgres expires after 30 days, so switch `plan` in `render.yaml` for anything you want to keep.

**3. Vercel (frontend)**

1. Choose Add New → Project and import this repo. Set **Root Directory** to `frontend`. The framework preset is Vite.
2. Under Environment Variables, add `VITE_API_BASE_URL` with your Render URL, for example `https://wardrobe-api.onrender.com`.
3. `frontend/vercel.json` turns off Vercel's own Git deploys, so only GitHub Actions deploys, and only after tests pass. It also stops `sw.js` from being cached, so app updates reach installed phones.
4. Create a token at https://vercel.com/account/tokens. The project ID is in Project Settings → General. The org ID is your Team ID (Team Settings), or your user ID (Account Settings) on a personal account.

**4. GitHub secrets**

In the repo's Settings → Secrets and variables → Actions, add these as repository secrets, or as secrets on the `production` environment the deploy jobs use:

| Secret                   | From              |
| ------------------------ | ----------------- |
| `RENDER_DEPLOY_HOOK_URL` | Render deploy hook |
| `VERCEL_TOKEN`           | Vercel token       |
| `VERCEL_ORG_ID`          | Vercel team/user ID |
| `VERCEL_PROJECT_ID`      | Vercel project ID  |

## Costs

Each AI feature spends Anthropic API credits. These are rough estimates at Claude Opus 5.5 prices; check the Console's usage page for real numbers.

- **Tagging or cutting items out of a photo:** about 2 cents per photo. A photo with several items is one call, not one per item.
- **Outfit suggestions:** typically under 10 cents each, more for very large closets.
- **Trend research:** a few tens of cents, about once per week per season.
- **Shopping:** a few tens of cents per search, mostly web-search fees and reading results.

`AI_REQUESTS_PER_HOUR` caps outfit and shopping requests per IP. Set `ANTHROPIC_MODEL=claude-sonnet-5-5` for a cheaper model.

## Known limitations

- **No authentication.** Anyone who can reach the API can upload photos and trigger paid Claude requests. The per-IP rate limit only slows abuse. Add sign-in before sharing the URL widely.
- **One shared closet.** There are no user accounts, so everyone sees the same closet.
- **Open-Meteo's free API is for non-commercial use** and has a daily quota per IP. Render's outbound IPs are shared between customers, so the quota can run out. A paid key (`OPEN_METEO_API_KEY`) avoids that.
- **AI output can be wrong.** Tags are best guesses from a photo, outfits only cover items Claude recognised as clothing, and prices and stock in shopping links can change after the search.
- **Crops are rectangles, not cutouts.** Each item keeps a little of its surroundings, and on a crowded bed a neighbouring item can show at the edge. Cutting the item out of its background entirely would need a segmentation model or a background-removal API, which is the natural next step for cleaner layered flat lays.
- **Box accuracy depends on Claude.** If a box is too small or invalid, the whole photo is used for that item. There's no manual re-crop in the app yet, but the original photo and each crop box are stored, so items can be re-cut later.
- The `local` storage driver is for development only. On Render the disk is wiped on every deploy, so production uses `s3`.
- Outfits aren't saved, and there's no "worn today" history yet, so suggestions don't avoid repeats.
- There is no delete or edit endpoint yet. The `photos` table stores only the URL, so a delete endpoint would derive the object key from it (`photos/<photo_id>.<ext>`).
