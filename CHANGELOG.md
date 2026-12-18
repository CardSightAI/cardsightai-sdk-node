# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed

- **Delete methods failed with a 400** — The SDK set `Content-Type: application/json` on every request other than GET and HEAD, including requests with no body. The API refused a JSON content type with an empty body, so every delete method (`lists.delete()`, `collections.delete()`, `collectors.delete()`, `businesses.delete()`, `inventory.delete()`, and the other delete and remove methods) failed with `400 Bad Request`. The SDK now sets the header only when the request has a body. The API has also been changed to accept such requests, so earlier SDK versions work again without an upgrade.

## [5.0.0] - 2026-12-17

This release adds inventory management and marketplace listings. The major version marks the size of the addition: nothing was removed or renamed, and code written for 4.5.0 needs no changes.

### Added

- **Inventory management** — Track the card stock of your business, or of your clients' businesses, with two new namespaces. These endpoints are free.
  - `businesses` lets you manage multiple businesses, such as several of your own or one for each client (`list`, `create`, `get`, `update`, `delete`). Each business has its own inventories, SKUs, and sales, and you can store your own ID for it in `externalReference`. Reports cover all the inventories of a business: `items()`, `onHand()`, `value()`, `movements()`, and `sales()`. `skus.list()` and `skus.update()` manage its SKUs.
  - `inventory` manages inventories (`list`, `create`, `get`, `update`, `delete`) and their `locations`, with the reports `onHand()`, `value()`, and `movements()`. `rawConditions()` lists the conditions an ungraded card can have.
  - `inventory.items` adds stock one row at a time (`add()`) or up to 500 rows at once (`bulkAdd()`), and has `list()`, `get()`, `update()`, `split()`, `transfer()`, `removeStock()`, `delete()`, and `movements()`.
  - `inventory.items.images` manages up to 12 images per item, `inventory.items.grading` sends copies to a grading company and records their return, and `inventory.items.sales` records and lists sales.
  - `inventory.sales` lists the sales of an inventory and reverses a sale.
- **Safe retries** — The inventory methods that change stock take an `{ idempotencyKey }` as their last argument. Sending a request again with the same key within 24 hours applies the change once and returns the first answer. The key is required for `inventory.items.bulkAdd()`.
- **Marketplace listings** — The new `listings` namespace lists your own cards for sale on eBay US as Buy It Now listings: `destinations()`, `preview()`, `create()`, `list()`, `refreshStatus()`, `update()`, and `end()`. Posting and managing a listing use the seller's own eBay OAuth token, sent with each request and never stored. A destination that fails does not throw, so check `outcome` and each result's `status`. These endpoints are free.
- **Multiple images per collection card** — `collections.cards.images` manages up to 12 images per card (front, back, corners, and other): `list()`, `add()`, `get()`, `update()`, and `delete()`.
- **`source` filter on pricing and marketplace** — `pricing.get()`, `pricing.bulk()`, `pricing.timeseries()`, `pricing.search()`, `marketplace.get()`, and `marketplace.search()` accept `source` (`"ebay"` or `"fanatics"`) to use one marketplace only. Limits, outlier filtering, and statistics are then computed from that marketplace alone.
- **Cert numbers on collection cards** — Collection cards have an optional `certNumber`, which you can set in `collections.cards.add()` and `collections.cards.update()`.
- New exported types for the request bodies and responses above, such as `InventoryItem`, `CreateInventoryItemInput`, `ListingsResponse`, and `CreateListingsInput`, plus `IdempotencyOptions` and `ImageUploadDetails`.

## [4.5.0] - 2026-12-07

### Fixed

- **A failed request kept the process alive for up to 30 seconds** — When a request failed before any response arrived (connection refused, DNS failure, socket reset), the SDK never cleared its timeout timer, so a script or CLI could not exit until the timeout ran out. The timer is now cleared as soon as a call settles, however it settles.
- **The timeout did not cover the response body** — `timeout` stopped counting once the response headers arrived, so a server that sent headers and then stalled the body held the call for Node's own 300-second body timeout. The timeout now covers the whole call, including reading the body. It still rejects with an `AbortError`.
- **A caller's `AbortSignal` was ignored** — A `signal` passed to a request (`client.identify.card(image, { signal })`, `client.raw.GET(path, { signal })`) was replaced by the SDK's timeout signal, so a caller could not cancel a request or give it a shorter deadline. The request now stops when the caller's signal aborts or the timeout runs out, whichever comes first. When the caller's signal stops it, the call rejects with that signal's abort reason (for example a `TimeoutError` from `AbortSignal.timeout()`).
- A new unit test (`test/timeout.test.js`) covers all three against a local server, so it needs no API key.

### Changed

- **Node.js 22 is now the minimum** — The SDK now requires Node.js 22 or later (`engines.node` is `>=22.0.0`). Node 20 reached end of life in April 2026, and 22 is the oldest LTS line still maintained. On Node 20, npm prints an engine warning on install, and package managers that enforce `engines` (Yarn 1, or npm with `engine-strict`) refuse to install.
- **`timeout: 0` now means no timeout** — It used to fall back silently to the 30-second default. The default itself is unchanged.
- **Timeout docs** — The README's Configuration section has a new "Timeouts and Cancellation" part. One limit to know: a `client.raw` call with `parseAs: 'stream'` returns before the body is read, so the timeout and the caller's signal stop applying once it returns. No SDK method streams.
- Regenerated types from the latest OpenAPI spec. No endpoints, methods, or parameters were added, removed, or renamed.

## [4.4.1] - 2026-11-24

### Fixed

- **`collections.cards.getImage()` and `getThumbnail()` threw on every successful call** — Both methods failed with `SyntaxError: Unexpected token '�' ... is not valid JSON` because the SDK let openapi-fetch parse the JPEG/PNG bytes as JSON. They now request the body as binary, like `images.getCard()` already did, so `result.data` is a `Blob` holding the image. Error responses still throw `CardSightAIError`. This dates back to 1.0.3, when the methods were added. A new unit test (`test/images.test.js`) runs all three image methods against a local server, so it needs no API key.

### Changed

- **Image docs** — The JSDoc for `images.getCard()`, `collections.cards.getImage()`, and `collections.cards.getThumbnail()`, and the README's Image Retrieval section, now say that the image bytes are on `result.data` (a `Blob`). The SDK has already read `result.response`'s body, so reading `result.response.arrayBuffer()` throws `TypeError: Body is unusable`.

## [4.4.0] - 2026-11-05

### Added

- **Card depth order** — Identification detections (and the SDK's `CardDetection`) gained an optional `zIndex`: the card's front-to-back position among all cards found in the image, like CSS `z-index`. `0` is the card closest to the camera, `-1` the next one back, and so on, so the detection with the highest `zIndex` is the card held up to the camera rather than one in the background. The ranking covers every card found, not only the detections returned, so when the closest card is not among `detections` (for example, its confidence was too low), the highest value returned is `-1` or lower. `zIndex` is omitted when unavailable.
- **Marvel and Disney identification** — The API now identifies Marvel and Disney cards, bringing identifiable sets to 11,000+. No SDK changes are needed: pass the Marvel or Disney segment (by UUID or name) to `identify.cardBySegment()`. The README now lists both segments.

### Changed

- Regenerated types from the latest OpenAPI spec. No endpoints, methods, or parameters were added, removed, or renamed.

## [4.3.0] - 2026-10-19

### Added

- **Slab-only identification** — New `identify.slabs(image, options?)` reads graded slab labels without identifying the card, by calling `POST /v1/identify/card` with the new `slabOnly=true` query parameter. Each slab comes back as a detection with an empty `card` and its `grading`. `identifiedCount` is `0`, and `detectedCount` is the number of slabs found, which can exceed the detections returned when a slab is dropped for low confidence or an unreadable label. Cards not in a slab are not returned. The flag is also accepted by `identify.card()` and `identify.cardBySegment()` via `{ params: { query: { slabOnly: 'true' } } }`.
- **More slab label fields** — `SlabGradingDetail` (and `CardDetection.grading`) gained optional `subgrades` (`{ centering, corners, edges, surface }`, BGS/BVG and HGA-style labels, present only when all four were read), `gradeScore` (`{ value, scale }`, the SGC 100-point or TAG 1000-point score with `scale` `"sgc100" | "tag1000"`), `labelTier` (`"black" | "gold"`, Beckett), `subBrand` (`"BGS" | "BVG" | "BCCG"`), `errorCard` (CGC error/variation designation; absence does not mean `false`), and `labelText` (raw, unverified OCR of the label's card lines; treat as untrusted text). `labelTier`, `subBrand`, and `scale` may gain new values. New exported types: `SlabSubgrades` and `SlabGradeScore`.
- **CardMagic slabs** — `cardMagic.process()` accepts a new `graded` option (`"card"`, the default, returns the card inside a slab; `"slab"` returns the whole slab, label included). `getCardMagicInfo()` now also returns `subject` (`"card"` or `"slab"`), `grader` (`"psa"`, `"tag"`, `"cgc"`, `"sgc"`, `"beckett"`, or `"other"`), and `fallback` (`"cut_off"` or `"unsupported_slab"`, when `graded: "slab"` returned the card instead), read from the new `X-CardMagic-Subject`, `X-CardMagic-Grader`, and `X-CardMagic-Fallback` headers on single-image responses. `CardMagicInfo` gained the matching optional fields. `mode: "process"` now squares mini cards (such as T206 or Allen & Ginter minis) at their own proportions.
- **Bulk pricing request messages** — `BulkPricingResponse` gained an optional request-level `messages` array (`ServerMessage[]`), e.g. when `limit` was reduced. Per-card messages remain on each result.

### Changed

- **Bulk pricing `limit` capped at 50** — `pricing.bulk()` now returns at most 50 most-recent listings per card (was 100). Larger values (up to 100) are still accepted but reduced to 50, with a warning in the response's `messages`.
- **`catalog.releases.cards()` deprecated** — The API marks `GET /v1/catalog/releases/{id}/cards` as deprecated and will remove it in a future release. It now returns at most 10 cards per page (larger `take` values are reduced; the response's `take` reports the page size used). The SDK method is marked `@deprecated`; use `catalog.sets.cards()` or `catalog.cards.list({ releaseId })` instead.
- Regenerated types from the latest OpenAPI spec, which adds Terms of Service notices to the catalog card and card image endpoint descriptions.

### Fixed

- **`identify.cardBySegment()` dropped caller query params** — Any `options.params` passed to `cardBySegment()` were overwritten by the segment path param, so query params never reached the API. They are now merged with the segment.

## [4.2.0] - 2026-10-03

### Added

- **Identification counts** — `IdentifyCardResponse` (and the SDK's `IdentifyResult`) gained optional `detectedCount` and `identifiedCount`. `detectedCount` is the number of cards found in the image whether or not they were identified, and is present on unsuccessful identifications too, so a caller can tell "no card in the image" (`0`) from "a card was found but not identified". `identifiedCount` is the number of detections whose `card` matched the catalog (exact or set-level); detections with an empty `card` are not counted, so `detectedCount - identifiedCount` is how many cards were found but not identified. `detectedCount` is omitted when the count is unavailable.
- **Slab certification number** — Graded-slab detections (`SlabGradingDetail`, and `CardDetection.grading`) gained an optional `certNumber` holding the certification number read from the slab label. It is absent when the label could not be read.
- **Card variations** — Catalog card records gained an optional `variations: string[]` listing the UUIDs of the cards that are variations of this card (each of which carries this card's UUID in `variationOf`). It is omitted when the card has no variations. Applies to `catalog.cards.list()`, `catalog.cards.get()`, `catalog.sets.cards()`, `catalog.releases.cards()`, and `catalog.random.cards()` results.

### Changed

- **Unidentified slabbed cards** — A card inside a graded slab that could not be identified is now returned as a detection with an empty `card` and its `grading`. Code that assumes every detection with `grading` has a matched card should check `isExactMatch()` / `isSetLevelMatch()` first.
- Regenerated types from the latest OpenAPI spec. No endpoints, methods, or parameters were added, removed, or renamed.

## [4.1.0] - 2026-09-23

### Added

- **CardMagic** — New top-level `cardMagic` namespace. `cardMagic.process(image, params?)` calls `POST /v1/cardmagic/process` (operation `processCardImage`), which turns a phone photo of one or more cards into clean, listing-ready card images without a scanner or custom hardware. The photo is uploaded as multipart form data, the same way as `identify.card()`, and accepts a `Blob`, `File`, or `ArrayBuffer` (JPEG, PNG, WebP, or HEIC/HEIF; max 20MB and 8192px per side).
  - Query options: `mode` (`"process"`, the default, straightens and squares each card as if scanned; `"crop"` trims to the card as photographed), `paddingPercent` (0–50, default 5), `paddingFill` (`"background"` or `#RRGGBB`), `autoLevels` (`"true" | "false"`, default `"true"`), `outputFormat` (`"jpeg" | "png"`), `longEdge` (32–2100 px), and `corners` (`"true" | "false"`; adds four 600x600 corner close-ups per card plus a combined 1210x1210 sheet).
  - The response is binary and `data` is typed as a `Blob`: a single `image/jpeg` or `image/png` for one card, or an `application/zip` of `card_N.<ext>` files in reading order for two or more cards. With `corners: "true"` the response is always a zip. No card in the photo throws `CardSightAIError` with status `422` and `response.code === "NO_CARD_FOUND"`.
  - New helper `getCardMagicInfo(response)` reads the response headers into `{ contentType, isZip, count?, width?, height? }` (from `Content-Type`, `X-CardMagic-Count`, `X-CardMagic-Width`, and `X-CardMagic-Height`).
  - New exported types: `CardMagicProcessParams` and `CardMagicInfo`.

## [4.0.0] - 2026-09-10

### Breaking

- **`card.parallel` replaced by `card.parallelSuggestions[]` (beta)** — Identification detections no longer carry a single `parallel` object. The API now returns a ranked array of parallel candidates, best match first, each with an optional `confidence` tier (`"High" | "Medium" | "Low"`; a missing value means "not assessed", not Low). The array is present whenever there is any parallel evidence: a single High-confidence entry when one parallel was identified, or several entries when more than one remains possible. Ranking and confidence are independent — a later entry may carry a higher confidence than an earlier one. Parallel identification has launched in beta for baseball.
  - `DetectedCard.parallel` was removed from the SDK types; `DetectedCard.parallelSuggestions?: ParallelSuggestion[]` was added. New exported type `ParallelSuggestion`.
  - New helpers: `hasParallelSuggestions()`, `getParallelSuggestions()`, `getBestParallelSuggestion()`, `filterParallelSuggestionsByConfidence(detection, minConfidence)` (preserves ranking, drops unassessed entries), and `formatParallelSuggestion(suggestion)` (e.g. `"Gold Refractor /50 - High confidence"`).
  - The legacy helpers `hasParallel()`, `getParallelInfo()`, `isNumberedParallel()`, and `formatParallelDisplay()` still work but are **deprecated**: they now read the best-match entry (`parallelSuggestions[0]`). Note the semantic shift — `hasParallel()` is now true for _any_ parallel evidence, including lower-confidence candidates. To keep the old "confirmed parallel" behaviour, check `getBestParallelSuggestion(detection)?.confidence === 'High'`.

### Added

- **Pricing time series** — `pricing.timeseries(cardId, params)` calls the new `GET /v1/pricing/{card_id}/timeseries` endpoint (operation `getCardPricingTimeseries`) and returns candlestick rollups (mean, median, high, low, count per bucket). `interval` (`"daily" | "weekly" | "monthly"`) is required; `periods`, `as_of_date`, `listing_type`, `parallel_id`, and `grade_id` are optional. The response (`TimeseriesResponse`) is split into `raw` (ungraded) and `graded` (company → grade) series, each further keyed by listing type (`auction` = completed sales, `fixed` = Buy It Now asking prices). Empty buckets, types, and grades are omitted rather than zero-filled, and the `query` echo reports the effective (defaulted or clamped) values. New exported types: `TimeseriesResponse`, `TimeseriesQueryEcho`, `RawTimeseriesSection`, `TimeseriesCompanyGroup`, `TimeseriesGradeGroup`, `TimeseriesTypeTotals`, `CandlePeriod`, `CandleStats`.
- **Full card records in `suggestions`** — `CardSuggestion` entries now carry the same fields as `card` (`segmentId`, `releaseId`, `setId`, `year`, `manufacturer`, `releaseName`, `setName`, `name`, `number`, `description`, `numberedTo`, `attributes`, `variationOf`, `fields`), so `formatCardDisplay(suggestion)` works directly. Suggestions are now only included when the detection `confidence` is Medium or Low.
- **New feedback statuses** — `FeedbackResponse.status` gained `"confirmed_bug"`, `"enhancement_backlog"`, `"enhancement_planned"`, `"released"`, `"not_an_issue"`, and `"closed"`. The values `"not_reviewed"`, `"fixed"`, `"wont_fix"`, `"duplicate"`, and `"need_info"` are deprecated and only appear on feedback submitted before August 2026. New exported types `FeedbackResponse` and `FeedbackStatus`.
- **Catalog search result fields** — `SearchResult` gained optional `segmentName`, `cardNumber`, and `matchKind` (`"exact" | "fuzzy"`; present on every result of the page only when fuzzy matching engaged, and exact results always sort first). `SearchResult` is now exported from the package root.
- Documented error responses: `409` on all feedback submit endpoints; `408` and `503` on `catalog.search()`.

### Changed

- Regenerated types from the latest OpenAPI spec. `SearchResult.relevance` is now documented as opaque and order-only (its magnitude may change between backend versions). `catalog.search()` trims surrounding whitespace before applying the 2-character minimum. The parallel catalog endpoints (`getParallels`, `getParallel`) are no longer labelled free in the spec.
- **Runtime dependency** — `openapi-fetch` 0.17.0 (from 0.14.1). No changes to the client or middleware APIs the SDK uses; 0.15.2 improved handling of empty response bodies.
- **Toolchain** — TypeScript 6.0.3 (from 5.9.3), ESLint 10.10.0 and `@eslint/js` 10.0.1 (from 9.x), `lint-staged` 17.5.1 (from 16.x; requires Node ≥ 22.22.1), `typescript-eslint` 8.70.0, Prettier 3.9.6, `@types/node` 24.13.4. `tsconfig.json` now uses `moduleResolution: "bundler"`; the CommonJS build keeps `node10` resolution under `ignoreDeprecations: "6.0"`. `openapi-typescript` 7.13.0 still declares a `typescript@^5.x` peer, so `package.json` carries an `overrides` entry pointing that edge at the project's TypeScript — its generated output is byte-identical under 6.0.3. Consumers are unaffected: the published declarations still work with TypeScript 5.0+.

### Fixed

- **CommonJS entry point** — `require('cardsightai')` failed with `Cannot find module './client.js'` because the root `package.json` declares `"type": "module"` and `dist/cjs/` carried no override, so Node treated the CommonJS output as ES modules. The `build:cjs` script now writes a `dist/cjs/package.json` with `"type": "commonjs"`, and a unit test loads the CJS build via `require()`. This predates 4.0.0.

## [3.8.1] - 2026-07-30

### Added
- **Card language detection** — identification detections may now include a `CARD_LANGUAGE` entry in `card.fields` holding the **ISO 639-1** code of the scanned card's language (e.g. `"ja"`, `"en"`). Read it with the existing helper: `getFieldValue(detection, 'CARD_LANGUAGE')`, and map it to a display name with `new Intl.DisplayNames(['en'], { type: 'language' }).of(code)`. No new types or methods.
- **`"new"` feedback status** — `FeedbackResponse.status` gained a `"new"` value. Newly submitted feedback now comes back as `"new"` rather than `"not_reviewed"`; the remaining values are still set by the review team. Runtime-additive, but note that a hard `status === 'not_reviewed'` check on a fresh submission no longer matches, and an exhaustive TypeScript `switch` over `status` will need a `"new"` branch.

### Changed
- **Title search minimum query length relaxed** — `pricing.search()` and `marketplace.search()` now accept a `q` of **2–300** characters (was 3–300).
- Regenerated types from the latest OpenAPI spec. No endpoints, methods, parameters, or response fields were added, removed, or renamed; no `client.ts` / `utils.ts` / `types.ts` changes were required.

## [3.8.0] - 2026-07-14

### Added
- **Pricing history paging** — `pricing.get()` now accepts an optional `as_of_date` query param (`GET /v1/pricing/{card_id}`). Each call returns the most-recent listings up to a 500-row cap ending at `as_of_date` ("YYYY-MM-DD", US Eastern; default today, future dates clamped). To page further back through history, set `as_of_date` to the oldest `date` in the previous response (the boundary day may repeat a few rows — duplicates, never gaps).
- **Catalog search slash notation** — `catalog.search()` `q` now supports a standalone `/N` term (e.g. `"aaron judge /25"`) to hard-filter results to cards and parallels serial-numbered to that value. Matching `SearchResult` rows expose a new optional `numberedTo` field (also present on parallel results generally).
- **Server advisory messages** — Added optional `messages` arrays (`ServerMessage[]`) to the `catalog.cards.list`, `catalog.search`, and `pricing.get` responses (`PaginatedCardsResponse`, `CatalogSearchResponse`, `PricingResponse`). These surface non-fatal advisories such as an ignored query parameter or a row-cap warning. The `ServerMessage` type was already exported.

### Changed
- Regenerated types from the latest OpenAPI spec; parallel catalog endpoints (`getParallels`, `getParallel`) are now marked free, and pricing endpoint descriptions were expanded to document the row caps and paging behavior. `pricing.bulk()`'s `limit` remains optional (its server-applied default of 25 is now documented in the field description).

## [3.7.1] - 2026-07-06

### Fixed
- **Documentation** — Corrected inaccurate code examples throughout the README so every example type-checks against the actual SDK surface and generated types. Documentation only; no runtime or API changes. Highlights:
  - **Catalog** — `catalog.cards.list` filters by player/subject via `name` (not `player`); `catalog.manufacturers()`, `catalog.segments()`, and `catalog.statistics()` are direct callables (not `.list()`/`.get()`); `year`/`min_year`/`max_year` are string-typed; `releases.list` uses `min_year`/`max_year` (not `yearFrom`/`yearTo`); statistics totals read from `data.cards.total` / `data.sets.total`.
  - **Random** — `catalog.random.cards()` filters use `name` and `manufacturer` (not `playerName`/`manufacturerId`).
  - **Collections / Binders / Lists** — Corrected positional arguments and request-body shapes for `collections.cards.add`, `collections.breakdown`, `binders.cards.add` (`collectionCardId`), `lists.create` (requires `collectorId`), and `lists.cards.add`; analytics fields read from `data.overview` / `data.financials`.
  - **Feedback** — Request bodies use `feedback_type` + `message`.
  - **Autocomplete** — Methods take a bare query string; removed the non-existent `autocomplete.parallels`.
  - **Types** — Import only exported members (`paths` / `components`); advanced type access is path-based; card response fields are `releaseYear` / `releaseName`; `CardSightAIError` exposes `request` (not `requestId`).
  - **Node image input** — Convert a `Buffer` to an `ArrayBuffer` (e.g. `new Uint8Array(buffer).buffer`) before passing it to `identify.card()` / `detect.card()`.

## [3.7.0] - 2026-06-30

### Added
- **Pricing & Marketplace Title Search Endpoints** - Two new free-text search methods for finding listings by title when you don't have a canonical card ID. Both return a flat, relevance-ranked list (spanning multiple cards, including listings never matched to a card) rather than the raw/graded grouping of the existing `get()`/`bulk()` methods:
  - `pricing.search(params)` - `GET /v1/pricing/search`. Completed sales search. Query: `q` (required, 3–300 chars), `period?` ("7d", "2w", "3m", "1y", "all"), `listing_type?` (auction/fixed/both), `limit?` (default 100, cap 500). Returns `PricingSearchResponse` with `query` (echo), `results[]` (`PricingSearchRecord`), and `meta` (`SearchMeta` with `sources[]` and `total_records`).
  - `marketplace.search(params)` - `GET /v1/marketplace/search`. Active listings search. Same params as pricing search except no `period`. Returns `MarketplaceSearchResponse` with the same `query`/`results[]`/`meta` shape (`MarketplaceSearchRecord`).
  - Each result record may include an optional `matched_card` (`SearchMatchedCard`, omitted when unmatched) and `grade` (`SearchGrade`, omitted when ungraded).
  - New type exports: `PricingSearchResponse`, `PricingSearchRecord`, `PricingSearchQueryEcho`, `MarketplaceSearchResponse`, `MarketplaceSearchRecord`, `MarketplaceSearchQueryEcho`, and the shared `SearchMatchedCard`, `SearchGrade`, `SearchMeta`.

## [3.6.0] - 2026-06-02

### Added
- **Identifiable Set Pre-flight Endpoints** - New nested `identify.sets` sub-namespace exposing two **free** read-only endpoints that let you confirm set identifiability before spending a billed identify call (these calls do not count toward your billed API usage):
  - `identify.sets.list(params?)` - `GET /v1/identify/list/sets`. Paginated list of every set the system can identify. Accepts `take` (1–100, default 20) and `skip` (default 0) query params. Returns `IdentifiableSetsResponse` with `sets[]` (each `IdentifiableSet`: `year`, `release_name`, `segment_name`, `set_name`, `set_id`), `total_count`, `skip`, `take`.
  - `identify.sets.check(setId)` - `GET /v1/identify/check/set/{set_id}`. Reports whether a single set is identifiable by its set ID (returns 404 if no set matches). Returns `SetIdentifiableResponse` with `set_id` and `is_identifiable` (boolean).
  - New type exports: `IdentifiableSet`, `IdentifiableSetsResponse`, `SetIdentifiableResponse`.

## [3.5.1] - 2026-05-06

### Added
- **Population Report Endpoints** - New top-level `population` namespace exposing graded population reports sourced from each grading company:
  - `population.card(cardId, params?)` - Get the population report for a single card across all grading companies. Response is structured by variant: optional `base` plus `parallels[]`, each with `grading_companies[] → grading_types[] → grades[]` and per-level `total_population` rollups.
  - `population.set(setId, params?)` - Get the population report for an entire set, sourced from each grading company's authoritative per-set figures (matches the company's own website even when card-level matching is incomplete).
  - `population.release(releaseId, params?)` - Get the population report for an entire release, with each grading company entry containing both an aggregated `grading_types[]` rollup across the whole release and a `sets[]` per-set breakdown.
  - All three accept an optional `grading_company_id` query param to filter to a single grading company.
  - Every grade defined for a present company is enumerated; grades with no recorded data are reported as `population: 0, qualified_population: 0`.
  - Grades assigned with a qualifier (e.g. PSA "8Q") count toward `qualified_population` rather than `population`.
  - New type exports: `CardPopulationResponse`, `SetPopulationResponse`, `ReleasePopulationResponse`, `PopulationGradeEntry`, `PopulationGradingType`, `VariantGradingCompanyPopulation`, `CardBasePopulation`, `CardParallelPopulation`, `AggregatedGradingCompanyPopulation`, `ReleaseSetRollup`, `ReleaseGradingCompanyPopulation`.

## [3.4.1] - 2026-04-01

### Changed
- **Unified `listing_type` filter** - Pricing and marketplace endpoints now share the same `listing_type` parameter (`"auction"` | `"fixed"` | `"both"`). The `price_type` field on pricing has been removed.
- **Flexible date periods** - The `period` filter on pricing endpoints is now a freeform string supporting any combination of `d` (days), `w` (weeks), `m` (months), and `y` (years) — e.g., `"7d"`, `"2w"`, `"3m"`, `"1y"`, `"all"`. Replaces the previous fixed enum of `"30d"` | `"90d"` | `"6m"` | `"1y"` | `"all"`.

## [3.4.0] - 2026-04-01

### Added
- **Pricing Endpoints** - New `pricing` namespace for completed sales pricing data:
  - `pricing.get(cardId, params?)` - Get completed sales data for a single card, grouped into raw (ungraded) and graded sections organized by grading company and grade value
  - `pricing.bulk(data)` - Get pricing for up to 100 cards in a single request; each card is processed independently and can succeed or fail without affecting others
  - Supports filtering by `parallel_id`, `grade_id`, `period`, `listing_type` (auction/fixed/both), and `limit`
  - New type exports: `PricingResponse`, `PricingRecord`, `BulkPricingResponse`, `BulkPricingResult`
- **Marketplace Endpoint** - New `marketplace` namespace for active marketplace listings:
  - `marketplace.get(cardId, params?)` - Get active marketplace listings for a single card, grouped into raw and graded sections
  - Includes a marketplace search link as the last record in the raw section
  - Supports filtering by `parallel_id`, `grade_id`, `listing_type` (bid/ask/both), and `limit`
  - New type exports: `MarketplaceResponse`, `MarketplaceRecord`

### Breaking Changes
- **Removed `prices` field** - The inline `prices` object (`{ raw?, "psa-10"?, "psa-9"? }`) has been removed from `Card`, `DetailedParallelResponse`, and `ParallelSummary` schemas
  - Code accessing `card.prices` or `parallel.prices` will need to be updated
  - Use the new `pricing.get(cardId)` endpoint instead for detailed, filterable pricing data

## [3.3.0] - 2026-03-20

### Added
- **Enhanced Grading/Slab Detection** - `SlabGradingDetail` now includes detailed grade, qualifier, and autograph grade information:
  - `grade?: SlabGrade` - Grade detected on the slab label (`value`, `condition`, and optional catalog `id`)
  - `qualifier?: SlabQualifier` - Defect qualifier detected on the slab label (e.g., OC, MC, PD, ST)
  - `autoGrade?: SlabAutoGrade` - Autograph grade detected on the slab label (`value`, `condition`, and optional catalog `id`)
  - New type exports: `SlabGrade`, `SlabQualifier`, `SlabAutoGrade`
- **Server Advisory Messages** - Identify and detect responses now include an optional `messages` array:
  - Each message has `type` (`"info"` or `"warning"`) and `message` (human-readable text)
  - Used for server advisories such as image quality warnings
  - New `ServerMessage` type export
- **Image Placeholder Support** - `images.getCard()` now accepts a `default` parameter:
  - When `"true"`, returns a default placeholder image if the card image is not available
  - When `"false"` (default), returns 404 if no image exists

### Enhanced
- **`formatGradingDisplay()` Updated** - Now includes grade value and condition when available (e.g., `"PSA 10 GEM MINT - High confidence"` instead of `"PSA - High confidence"`)
- **Improved Feedback Documentation** - Better JSDoc descriptions on `FeedbackInput` and `FeedbackResponse` schema fields (documentation-only, no structural changes)

## [3.2.0] - 2026-03-09

### Added
- **Catalog Search Endpoint** - New `catalog.search()` method for fuzzy search across cards, sets, releases, and parallels:
  - `client.catalog.search({ q: 'Michael Jordan Baseball' })` - Global search with required query string
  - Supports filtering by `type` (card|set|release|parallel), `segment`, `manufacturer`, `year`, `min_year`, `max_year`
  - Pagination via `take` and `skip` parameters
  - Response includes `results` array with `type`, `id`, `name`, `relevance`, and optional context fields
  - New `CatalogSearchResponse` type export
- **Grading/Slab Detection on Identifications** - Card detections now include optional grading data when a card is inside a graded slab:
  - `detection.grading` contains `confidence` ("High"|"Medium"|"Low") and `company` ({ id?, name })
  - New `SlabGradingDetail` and `SlabCompany` type exports
  - Updated `CardDetection` interface with optional `grading` field
- **Grading Utility Functions** - New helpers for working with slab detection data:
  - `hasGrading(detection)` - Check if detection includes grading/slab info
  - `getGradingInfo(detection)` - Extract grading details safely
  - `formatGradingDisplay(detection)` - Format grading info for display (e.g., "PSA - High confidence")

## [3.1.0] - 2026-02-23

### Added
- **Card Detection Endpoint** - New lightweight `detect.card()` method to check if trading cards are present in an image without full identification:
  - `client.detect.card(image)` - Returns whether cards are detected and how many
  - Same image input pattern as `identify.card()` (accepts `Blob`, `File`, or `ArrayBuffer`)
  - New `CardDetectionResponse` type export
  - Faster and cheaper than full identification when you only need presence detection
- **`is_identifiable` Field** - Segment, Release, and Set entities now include an `is_identifiable` boolean field indicating whether AI identification is supported
- **`is_identifiable` Filter** - Catalog list endpoints for segments, releases, and sets now support filtering by `is_identifiable` query parameter

## [3.0.0] - 2026-02-08

### Breaking Changes
- **`AIIdentification` type removed** - The `AIIdentification` interface and all references to `aiIdentification` have been removed from the SDK. Detections no longer include a separate AI result object.
- **`CardDetection.card` is now required** - The `card` field on `CardDetection` is always present (no longer optional). Its fields are populated based on match level:
  - **Exact match**: `card.id` present, all fields populated
  - **Set-level match**: `card.setId` present but no `card.id`, release/set info available
  - **No match**: `card` is an empty object `{}`
- **`DetectedCard` fields are now all optional** - Fields like `id`, `year`, `manufacturer`, `releaseName`, and `name` that were previously required are now optional. Add null checks when accessing these fields.
- **`getDetectedCards()` behavior changed** - Now returns only exact matches (detections where `card.id` is defined), instead of all detections with a card object.
- **`formatCardDisplay()` handles optional fields** - Returns `'Unknown Card'` when no fields are available, instead of producing strings with `undefined`.

### Added
- **Segment-Specific Identification** - New `identify.cardBySegment(segment, image)` method for identifying cards in specific sports segments:
  - Accepts segment UUID or name (e.g., `"football"`, `"basketball"`)
  - `identify.card()` continues to default to baseball
  - New `CardIdentificationBySegmentResponse` type export
- **Match-Level Utility Functions** - New helpers for the 3-tier match system:
  - `isExactMatch(detection)` - Check if detection has a card ID (exact match)
  - `isSetLevelMatch(detection)` - Check if detection matched at set level only
  - `getExactMatches(result)` - Get all exact match detections from a result
- **New `DetectedCard` fields** - `segmentId`, `releaseId`, and `setId` fields for set-level and exact matches

### Migration Guide

**Updating from v2.x to v3.0:**

1. **Remove `AIIdentification` imports and usage:**
   ```typescript
   // Before (v2.x)
   import { AIIdentification } from 'cardsightai';
   const ai = detection.aiIdentification;

   // After (v3.0) — removed, use detection.card directly
   const card = detection.card;
   ```

2. **Update `detection.card` access (no longer optional):**
   ```typescript
   // Before (v2.x)
   if (detection.card) {
     console.log(detection.card.name);
   }

   // After (v3.0) — card is always present, check match level
   if (detection.card.id) {
     console.log(detection.card.name);  // Exact match
   } else if (detection.card.setId) {
     console.log(detection.card.setName);  // Set-level match
   }
   ```

3. **Add null checks for `DetectedCard` fields:**
   ```typescript
   // Before (v2.x)
   console.log(detection.card.name);  // string (required)

   // After (v3.0)
   console.log(detection.card.name ?? 'Unknown');  // string | undefined
   ```

4. **Use new match-level utilities:**
   ```typescript
   import { isExactMatch, isSetLevelMatch, getExactMatches } from 'cardsightai';

   if (isExactMatch(detection)) { /* exact card match */ }
   if (isSetLevelMatch(detection)) { /* set-level match */ }
   const exactOnly = getExactMatches(result.data);
   ```

## [2.4.0] - 2026-01-10

### Added
- **Card Parallels on Catalog Cards** - Cards from catalog endpoints now include a `parallels` array listing all available parallel variants:
  - Each parallel contains: `id` (UUID), `name` (e.g., "Gold Refractor"), and optional `numberedTo` (print run)
  - Allows displaying all available parallels without separate API calls
  - New `CardParallel` type export for TypeScript users
- **Card Parallel Utility Functions** - New helper functions for working with catalog card parallels:
  - `getCardParallels(card)` - Get all parallels for a catalog card
  - `hasCardParallels(card)` - Check if a card has any parallel variants
  - `findParallelByName(card, name)` - Find a specific parallel by name (case-insensitive)
  - `getNumberedParallels(card)` - Get only numbered parallels (those with limited print runs)
  - `formatCardParallel(parallel)` - Format a parallel for display (e.g., "Gold Refractor /50")
- **Grade Condition Field** - The `Grade` schema now includes a `condition` field:
  - Provides human-readable condition descriptors (e.g., "GEM MINT", "MINT", "PRISTINE")
  - Useful for display: "PSA 10 - GEM MINT"

### Breaking Changes
- **Removed `note` field** - The `note` field was removed from `GradingCompany` and `GradingType` schemas
  - This field was nullable and rarely used
  - Code accessing `gradingCompany.note` or `gradingType.note` will need to be updated

### Notes
- Card parallel utilities (`getCardParallels`, etc.) are for catalog cards with `parallels[]` array
- Detection parallel utilities (`hasParallel`, `getParallelInfo`, etc.) are for identify responses with `card.parallel` object
- These serve different purposes: catalog shows all available parallels, identify shows the detected parallel

## [2.3.0] - 2026-01-02

### Breaking Changes
- **`catalog.parallels` restructured** - Changed from a function to an object with `list()` and `get()` methods:
  ```typescript
  // Before (v2.2.x)
  await client.catalog.parallels({ setId: '...' });

  // After (v2.3.0)
  await client.catalog.parallels.list({ setId: '...' });
  ```

### Added
- **Get Parallel by ID** - New endpoint to retrieve detailed parallel information:
  - `catalog.parallels.get(id)` - Returns parallel details with set and release context
  - Response includes: `id`, `name`, `description`, `numberedTo`, `isPartial`, `setId`, `setName`, `releaseId`, `releaseName`, `releaseYear`, and `cards` array for partial parallels
- **`AIIdentification` type** - New type export for raw AI identification results
- **`DetailedParallel` type** - New type export for the detailed parallel response

### Enhanced
- **Partial Parallel Support** - Parallels that only apply to specific cards now include:
  - `isPartial: true` flag when parallel applies to subset of cards
  - `cards: string[]` array of card UUIDs for partial parallels
- **Card Variation Tracking** - Cards now include `variationOf` field (UUID of base card for variation cards)
- **AI Identification Always Present** - `CardDetection` now includes `aiIdentification` field containing raw AI results, even when no exact catalog match is found
- **Enhanced Catalog Statistics** - `CatalogCardStats` now includes `parallels` count for total parallel card instances
- **Breakdown IDs** - `CatalogSegmentBreakdownItem` and `CatalogManufacturerBreakdownItem` now include `id` field

### API Changes (Documentation Only)
- Identify endpoint now supports files up to 20MB (was 10MB)
- Added HEIF and HEIC image format support
- Confidence thresholds adjusted: Medium 75-89% (was 70-89%), Low 50-74% (was <70%)
- Pagination max `take` increased to 100 (was 50) on most endpoints

## [2.2.0] - 2025-11-14

### Added
- **Parallel Variant Detection** - The identify endpoint now detects parallel variants (special editions like Refractors, Prizms, numbered parallels, etc.):
  - New optional `parallel` object in card detection responses
  - Fields: `id` (parallel UUID), `name` (e.g., "Gold Refractor"), `description`, `numberedTo` (for limited print runs)
  - Base cards have `parallel` as `undefined`
- **Parallel Utility Functions** - New helper functions for working with parallel detections:
  - `hasParallel(detection)` - Check if detection is a parallel variant
  - `getParallelInfo(detection)` - Extract parallel details safely
  - `isNumberedParallel(detection)` - Check if it's a numbered parallel (limited print run)
  - `formatParallelDisplay(detection)` - Format parallel info for display (e.g., "Gold Refractor /50")

### Enhanced
- **Documentation** - Added comprehensive parallel detection examples to README
- **Type Support** - Full TypeScript support for parallel object structure via OpenAPI-generated types

### Notes
- No breaking changes - the `parallel` field is optional and only present on parallel variants
- Parallel detection structure differs from random endpoint parallel generation:
  - Identify endpoint: Nested `parallel` object with `{ id, name, description?, numberedTo? }`
  - Random endpoint: Flat fields `{ isParallel, parallelId, parallelName, numberedTo }`

## [2.1.1] - 2025-11-04

### Internal
- **Improved Type Definitions** - Updated to use OpenAPI specification with named component schemas
  - Better IDE IntelliSense and autocomplete for all types
  - Clearer type hints in error messages (references `IdentifyCardResponse` instead of anonymous inline types)
  - Smaller generated type file (10,231 lines vs 11,690 lines - 14% reduction)
  - All endpoint operations now have semantic operationIds for better documentation
- **No Breaking Changes** - All existing code remains fully compatible
  - Runtime API unchanged
  - Type signatures structurally identical
  - Zero consumer code changes required

### Developer Experience Improvements
- Type definitions now reference named schemas from `components.schemas`
- Advanced users can access operation types via `operations['operationId']`
- Better TypeScript error messages when types don't match

## [2.1.0] - 2025-10-26

### Added
- **Random Catalog Endpoints** - New endpoints for pack opening simulations and discovery features:
  - `catalog.random.cards()` - Get random cards with optional parallel conversion odds
  - `catalog.random.sets()` - Get random sets matching specified filters
  - `catalog.random.releases()` - Get random releases matching specified filters
- **Pack Opening Simulation** - The `catalog.random.cards()` endpoint supports a parallel odds system:
  - Set `includeParallels: true` to enable weighted probability for parallel variants
  - Numbered parallels (e.g., /1, /10, /50) have individual boosted odds from rarest to most common
  - Unlimited parallels (e.g., Refractor, Rainbow) have collective odds with random selection
  - Parallel cards include `isParallel`, `parallelId`, `parallelName`, and `numberedTo` fields
- **Flexible Filtering** - All random endpoints support standard catalog filters:
  - Cards: `setId`, `releaseId`, `playerName`, `year`, `manufacturerId`, `attributeIds`
  - Sets: `releaseId`, `year`, `manufacturerId`
  - Releases: `year`, `manufacturerId`, `segmentId`
- **Count Parameter** - All endpoints support `count` parameter (1-200) for batch requests

### Notes
- If `count` exceeds available records, returns all matching records without duplicates
- `setId` and `releaseId` are mutually exclusive on the cards endpoint

## [2.0.0] - 2025-10-20

### Changed
- **BREAKING CHANGE: Multi-Card Detection Support** - The card identification endpoint now supports detecting multiple cards in a single image:
  - Response structure changed from single card to array of detections
  - Old: `result.data.card` contained a single card object
  - New: `result.data.detections[]` contains an array of detection objects
  - Each detection includes:
    - `confidence`: Confidence level ("High", "Medium", or "Low")
    - `card`: Detected card details (id, year, manufacturer, name, etc.)
  - The first detection in the array is typically the highest confidence match
  - Response includes `requestId` for feedback and `processingTime` for performance metrics

### Added
- **Type Definitions for Card Identification** - New TypeScript types for better developer experience:
  - `CardIdentificationResponse` - Full response type from the identification endpoint
  - `CardDetection` - Individual card detection with confidence level
  - `DetectedCard` - Detailed card information structure
  - `IdentifyResult` - Simplified result interface for easier access
- **Utility Functions** - Helper functions to simplify working with multi-card responses:
  - `getHighestConfidenceDetection()` - Get the best match based on confidence
  - `filterByConfidence()` - Filter detections by minimum confidence level
  - `getDetectedCards()` - Extract all detected card objects
  - `hasDetections()` - Check if any cards were detected
  - `isSuccessful()` - Check if identification was successful
  - `getFirstDetection()` - Get first detection (migration helper for v1.x behavior)
  - `countByConfidence()` - Count detections by confidence level
  - `formatCardDisplay()` - Format card details for display
- **Migration Guide** - Comprehensive documentation for upgrading from v1.x to v2.0
- **Enhanced Examples** - Updated README with:
  - Multi-card detection examples
  - Response structure documentation
  - Confidence level filtering examples
  - TypeScript usage with new types

## [1.1.6] - 2025-10-15

### Changed
- **Enhanced Update Methods** - Improved flexibility for collection update operations:
  - `collections.update()` - Data parameter is now optional, allowing empty updates
  - `collections.cards.update()` - Data parameter is now optional, allowing empty updates
  - Both methods can now be called with just an ID parameter for streamlined usage

### Improved
- **Documentation Updates** - Enhanced README with clearer examples and accurate field references:
  - Updated `collections.create()` example to highlight the `collectorId` field
  - Improved `collections.cards.add()` examples with proper field names: `buyPrice`, `buyDate`
  - Added comprehensive list of optional fields: `parallelId`, `gradeId`, `sellPrice`, `soldPrice`, `soldDate`
  - Clarified that price fields use string format for precision
  - Enhanced Quick Reference table with complete Collectors endpoint information

## [1.1.5] - 2025-10-13

### Added
- **Collector Name Field** - Collectors now support an optional `name` field:
  - `collectors.create({ name: 'Eric' })` - Create collectors with a friendly name (e.g., "Mike", "Eric")
  - `collectors.update(id, { name: 'Mike' })` - Update collector names
  - `collectors.get(id)` - Returns collector details including name if set
  - `collectors.list()` - Returns all collectors with their names
  - The name field is optional and provides a human-readable identifier for collectors
  - Updated documentation with examples showing proper usage of the name field

## [1.1.4] - 2025-01-09

### Added
- **Complete Lists Management** - Full CRUD operations for card lists (want lists, wishlists, etc.):
  - `lists.create()` - Create new lists for tracking cards you want or are interested in
  - `lists.update()` - Update list properties (name, description)
  - `lists.delete()` - Delete a list (removes all card associations)
  - `lists.cards.add()` - Add one or multiple cards to lists (supports batch operations)
  - These complement the existing read operations (list, get, cards.list, cards.delete)
  - Lists are now fully functional for tracking cards users want vs Collections for cards they own

## [1.1.3] - 2025-01-09

### Fixed
- **Raw Image Response Handling** - Fixed JSON.parse error when requesting raw image format:
  - `format: 'raw'` now correctly returns binary Blob data without attempting JSON parsing
  - `format: 'json'` continues to return parsed JSON metadata
  - Properly handles default format (raw) without errors
  - Response is parsed as blob for raw format, JSON for json format

## [1.1.2] - 2025-01-09

### Fixed
- **Card Images Format Parameter** - `images.getCard()` now properly supports the `format` query parameter:
  - `format: 'raw'` - Returns the raw JPEG binary (default)
  - `format: 'json'` - Returns image metadata with base64 data
  - Backwards compatible - existing code without params continues to work (returns raw by default)

## [1.1.1] - 2025-01-09

### Added
- **Complete Binder Management** - Full CRUD operations for collection binders:
  - `collections.binders.create()` - Create new binders to organize cards
  - `collections.binders.update()` - Update binder properties (name, description)
  - `collections.binders.delete()` - Delete a binder (cards remain in collection)
  - `collections.binders.cards.add()` - Add collection cards to binders
  - `collections.binders.cards.delete()` - Remove cards from binders

## [1.1.0] - 2025-01-09

### Changed
- **BREAKING CHANGE**: Full TypeScript type safety implementation
  - All API methods now use proper types extracted from OpenAPI specification
  - Removed all `any` types in favor of strongly-typed parameters
  - IDE autocomplete now provides accurate suggestions for all API parameters
  - Compile-time error checking prevents invalid API calls
  - **Breaking**: `collections.breakdown()` now correctly requires `params` with mandatory `groupBy` field
  - **Breaking**: `ai.query()` signature changed from `(question: string, options?: any)` to `(data: PostBody<'/v1/ai/query'>)` requiring `{ query: string, ... }` object

### Added
- Type extraction utilities for leveraging auto-generated OpenAPI types
- Full type inference for all GET query parameters, POST/PUT request bodies
- Comprehensive type checking across all 50+ API endpoints
- Better developer experience with accurate IntelliSense support

### Fixed
- Headers compatibility issue with `entries()` method for broader Node.js support

## [1.0.5] - 2025-01-09

### Added
- **Grades endpoints** - Complete grading system integration:
  - `grades.companies.list()` - Get all grading companies (PSA, BGS, SGC, CGC, etc.)
  - `grades.companies.types()` - Get grading types for a company (e.g., PSA Regular, BGS Black Label)
  - `grades.companies.grades()` - Get specific grades for a grading type (1-10 with half grades)
  - Enables full grading support when saving cards to collections

## [1.0.4] - 2024-10-08

### Added
- Enhanced `collections.list()` with advanced filtering and pagination support:
  - Filter by collection name with partial matching
  - Filter by specific collector ID
  - Pagination with `take` and `skip` parameters
  - Sort collections by name in ascending or descending order
  - Improved performance for large collection sets

## [1.0.3] - 2024-10-08

### Added
- Complete API coverage - all available endpoints from OpenAPI specification now implemented
- **Collectors** - Full CRUD operations:
  - `collectors.list()` - List all collectors
  - `collectors.create()` - Create a new collector
  - `collectors.get()` - Get a specific collector
  - `collectors.update()` - Update a collector
  - `collectors.delete()` - Delete a collector
- **Lists** - Card list management:
  - `lists.list()` - Get all lists
  - `lists.get()` - Get a specific list
  - `lists.cards.list()` - Get cards in a list
  - `lists.cards.delete()` - Remove card from list
- **Images** - Direct card image access:
  - `images.getCard()` - Get card image by ID
- **Subscription**:
  - `subscription.get()` - Get subscription information
- **Extended Feedback** - Additional entity feedback endpoints:
  - `feedback.release()` - Submit release feedback
  - `feedback.set()` - Submit set feedback
  - `feedback.manufacturer()` - Submit manufacturer feedback
  - `feedback.segment()` - Submit segment feedback
  - `feedback.get()` - Get feedback by ID
- **Collection Enhancements**:
  - `collections.binders.list()` - List binders in collection
  - `collections.binders.get()` - Get specific binder
  - `collections.binders.cards.list()` - List cards in binder
  - `collections.cards.getImage()` - Get card image from collection
  - `collections.cards.getThumbnail()` - Get card thumbnail from collection

## [1.0.2] - 2024-10-08

### Fixed
- Critical fix for FormData/multipart uploads in card identification endpoint
- Resolved Content-Type header conflict preventing image uploads
- Improved header handling to support both JSON and multipart/form-data requests

## [1.0.1] - 2024-10-08

### Added
- Integration test suite for core SDK functionality
- Test documentation with setup instructions
- Enhanced README with API key signup information

### Changed
- Improved request timeout handling using WeakMap for better memory management
- Updated Node.js requirement to 20.0+ for improved performance and stability
- Simplified API type generation to use production endpoint directly

### Fixed
- Request middleware compatibility with frozen option objects
- TypeScript build configuration for proper module exports

### Removed
- Local OpenAPI specification file dependency
- Redundant configuration options

## [1.0.0] - 2024-10-08

### Added
- Initial release of CardSightAI Node.js SDK
- Full TypeScript support with auto-generated types from OpenAPI specification
- Complete API coverage for all CardSightAI endpoints
- Built-in authentication handling via API key
- Support for both ESM and CommonJS module systems
- Comprehensive error handling with typed error classes
- Request timeout configuration
- Card identification from images (File, Blob, Buffer, ArrayBuffer)
- Full catalog operations (cards, sets, releases, manufacturers, segments)
- Collection management with CRUD operations
- AI-powered natural language search
- Autocomplete functionality for all entity types
- Feedback submission system
- Direct access to underlying OpenAPI client for advanced use cases
- Minimal dependencies (only openapi-fetch)
- Node.js 18+ native fetch support
- Comprehensive documentation and examples