import createClient, { type Client as OpenAPIClient } from 'openapi-fetch';
import type { paths } from './generated/types.js';
import type { IdempotencyOptions, ImageUploadDetails } from './types.js';

/**
 * Type helpers for extracting request/response types from OpenAPI paths
 */
type GetQueryParams<T extends keyof paths> = paths[T] extends {
  get: { parameters: { query?: infer Q } };
}
  ? Q
  : never;

type PostQueryParams<T extends keyof paths> = paths[T] extends {
  post: { parameters: { query?: infer Q } };
}
  ? Q
  : never;

type PostBody<T extends keyof paths> = paths[T] extends {
  post: { requestBody?: { content: { 'application/json': infer B } } };
}
  ? B
  : paths[T] extends { post: { requestBody: { content: { 'application/json': infer B } } } }
    ? B
    : never;

type PutBody<T extends keyof paths> = paths[T] extends {
  put: { requestBody?: { content: { 'application/json': infer B } } };
}
  ? B
  : paths[T] extends { put: { requestBody: { content: { 'application/json': infer B } } } }
    ? B
    : never;

type PatchBody<T extends keyof paths> = paths[T] extends {
  patch: { requestBody: { content: { 'application/json': infer B } } };
}
  ? B
  : never;

type DeleteQueryParams<T extends keyof paths> = paths[T] extends {
  delete: { parameters: { query?: infer Q } };
}
  ? Q
  : never;

/**
 * CardSightAI API client configuration options
 */
export interface CardSightAIConfig {
  /**
   * API key for authentication. If not provided, will check CARDSIGHTAI_API_KEY environment variable
   */
  apiKey?: string;

  /**
   * Base URL for the API. Defaults to production URL
   */
  baseUrl?: string;

  /**
   * Custom fetch implementation
   */
  fetch?: typeof fetch;

  /**
   * Request timeout in milliseconds. It covers the whole request, including
   * reading the response body. Defaults to 30000; 0 means no timeout.
   */
  timeout?: number;

  /**
   * Custom headers to include with every request
   */
  headers?: Record<string, string>;
}

/**
 * Error thrown when API requests fail
 */
export class CardSightAIError extends Error {
  constructor(
    message: string,
    public status?: number,
    public response?: any,
    public request?: any
  ) {
    super(message);
    this.name = 'CardSightAIError';
  }
}

/**
 * Error thrown when API key is missing
 */
export class AuthenticationError extends CardSightAIError {
  constructor() {
    super('API key is required. Set it via init() or CARDSIGHTAI_API_KEY environment variable');
    this.name = 'AuthenticationError';
  }
}

/**
 * The openapi-fetch client's request methods that take `(url, options)`
 */
const HTTP_METHODS = ['GET', 'PUT', 'POST', 'DELETE', 'OPTIONS', 'HEAD', 'PATCH', 'TRACE'] as const;

/**
 * A request method of the openapi-fetch client, as the deadline wrapper calls it
 */
type ClientMethod = (...args: unknown[]) => Promise<unknown>;

/**
 * The per-call options the deadline reads and replaces
 */
interface DeadlineOptions {
  signal?: AbortSignal | null;
  fetch?: typeof fetch;
}

/**
 * Runs one client call under the SDK timeout and the caller's own `signal`.
 * Both cover the whole call, including reading the response body. Nothing
 * outlives the call: when it settles, in any way, the timer is cleared and
 * the listener on the caller's signal is removed.
 *
 * The call gets an AbortController of its own, whose signal goes on the
 * Request handed to fetch. A derived signal (`request.signal`,
 * `AbortSignal.any`) is tied to its source only weakly: once the objects in
 * between are garbage collected mid-request, an abort no longer arrives.
 */
async function withDeadline<T>(
  config: Pick<Required<CardSightAIConfig>, 'timeout' | 'fetch'>,
  init: DeadlineOptions | undefined,
  send: (options: DeadlineOptions) => Promise<T>
): Promise<T> {
  const controller = new AbortController();

  const callerSignal = init?.signal;
  const abortForCaller = (): void => controller.abort(callerSignal?.reason);
  if (callerSignal?.aborted) {
    abortForCaller();
  } else {
    callerSignal?.addEventListener('abort', abortForCaller, { once: true });
  }

  const timer = config.timeout ? setTimeout(() => controller.abort(), config.timeout) : undefined;

  const baseFetch = init?.fetch ?? config.fetch;
  // Keeps the Request handed to fetch reachable until the call settles, so the
  // tie between its signal and ours can't be garbage collected before then
  const outgoing: { request?: Request } = {};

  try {
    return await send({
      ...init,
      signal: controller.signal,
      fetch: (request, ext) => {
        outgoing.request = new Request(request, { signal: controller.signal });
        return baseFetch(outgoing.request, ext);
      }
    });
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener('abort', abortForCaller);
  }
}

/**
 * Builds the multipart body for adding an image to a collection card or inventory item
 */
function imageUploadForm(image: Blob | File | ArrayBuffer, details: ImageUploadDetails): FormData {
  const formData = new FormData();

  // Text fields go before the file, so a streaming parser has read them when the file starts
  formData.append('role', details.role);
  if (details.source) {
    formData.append('source', details.source);
  }
  formData.append('image', image instanceof Blob ? image : new Blob([image]));

  return formData;
}

/**
 * Main CardSightAI SDK client
 */
export class CardSightAI {
  private readonly client: OpenAPIClient<paths>;
  private readonly config: Required<CardSightAIConfig>;

  constructor(config?: CardSightAIConfig) {
    // Get API key from config or environment
    const apiKey = config?.apiKey || process.env.CARDSIGHTAI_API_KEY;

    if (!apiKey) {
      throw new AuthenticationError();
    }

    // Set defaults
    this.config = {
      apiKey,
      baseUrl: config?.baseUrl || 'https://api.cardsight.ai',
      fetch: config?.fetch || fetch,
      timeout: config?.timeout ?? 30000,
      headers: config?.headers || {}
    };

    // Create the OpenAPI client
    this.client = createClient<paths>({
      baseUrl: this.config.baseUrl,
      fetch: this.config.fetch,
      headers: {
        'X-API-Key': this.config.apiKey,
        ...this.config.headers
      }
    });

    // Add middleware for request headers and error handling
    this.setupMiddleware();

    // Run every request under the timeout and the caller's own signal
    this.setupDeadline();
  }

  /**
   * Wrap the client's request methods so each call runs under the configured
   * timeout and the caller's own `signal` (see `withDeadline`)
   */
  private setupDeadline(): void {
    const config = this.config;
    const client = this.client as unknown as Record<string, ClientMethod>;

    for (const method of HTTP_METHODS) {
      const send = client[method];
      client[method] = (url, init) =>
        withDeadline(config, init as DeadlineOptions, (options) => send(url, options));
    }

    const request = client.request;
    client.request = (method, url, init) =>
      withDeadline(config, init as DeadlineOptions, (options) => request(method, url, options));
  }

  /**
   * Set up middleware for error handling and request enhancement
   */
  private setupMiddleware(): void {
    // Error handling middleware
    this.client.use({
      onRequest({ request, options }) {
        // Check if body is FormData - if so, don't set Content-Type
        const isFormData = (options as any).body instanceof FormData;

        // Create headers object
        const headers = new Headers(request.headers);

        // Only set Content-Type for a request that has a body, is not FormData, and doesn't
        // already have it. A JSON content type with no body (a DELETE, for example) is refused
        // by servers that then expect JSON to parse.
        if (
          !isFormData &&
          request.body !== null &&
          !headers.has('Content-Type') &&
          request.method !== 'GET' &&
          request.method !== 'HEAD'
        ) {
          headers.set('Content-Type', 'application/json');
        }

        // Return new request with updated headers
        return new Request(request, { headers });
      },

      async onResponse({ response, request }) {
        // Handle errors
        if (!response.ok) {
          let errorMessage = `API request failed with status ${response.status}`;
          let responseData: any;

          try {
            responseData = await response.clone().json();
            if (responseData?.message) {
              errorMessage = responseData.message;
            } else if (responseData?.error) {
              errorMessage = responseData.error;
            }
          } catch {
            // If response isn't JSON, try text
            try {
              const text = await response.clone().text();
              if (text) {
                errorMessage = text;
              }
            } catch {
              // Ignore parsing errors
            }
          }

          throw new CardSightAIError(errorMessage, response.status, responseData, {
            url: response.url,
            method: request.method,
            headers: Object.fromEntries([...(request.headers as any)])
          });
        }

        return response;
      }
    });
  }

  /**
   * Health check endpoints
   */
  public readonly health = {
    /**
     * Basic health check
     */
    check: () => this.client.GET('/health'),

    /**
     * Authenticated health check - validates API key
     */
    checkAuth: () => this.client.GET('/health/auth')
  };

  /**
   * Card identification endpoints
   */
  public readonly identify = {
    /**
     * Identify a card from an image (defaults to baseball segment)
     */
    card: (image: Blob | File | ArrayBuffer, options?: any) => {
      const formData = new FormData();

      if (image instanceof Blob || image instanceof File) {
        formData.append('image', image);
      } else {
        formData.append('image', new Blob([image]));
      }

      return this.client.POST('/v1/identify/card', {
        ...options,
        body: formData as any,
        bodySerializer: (body: any) => body // Don't serialize FormData
      });
    },

    /**
     * Identify a card from an image for a specific segment (sport)
     * @param segment - Segment identifier (UUID or name like "football", "basketball")
     * @param image - Image data to identify
     * @param options - Additional request options
     */
    cardBySegment: (segment: string, image: Blob | File | ArrayBuffer, options?: any) => {
      const formData = new FormData();

      if (image instanceof Blob || image instanceof File) {
        formData.append('image', image);
      } else {
        formData.append('image', new Blob([image]));
      }

      return this.client.POST('/v1/identify/card/{segment}', {
        ...options,
        params: { ...options?.params, path: { segment } },
        body: formData as any,
        bodySerializer: (body: any) => body // Don't serialize FormData
      });
    },

    /**
     * Read graded slab labels only, skipping card identification (`slabOnly=true`).
     * Each slab is returned as a detection with an empty `card` and its `grading`
     * (company, grade, cert number and, where printed, subgrades, second score, label
     * tier and sub-brand). `identifiedCount` is 0; `detectedCount` is the number of slabs
     * found, which can exceed the detections returned. Cards not in a slab are not returned.
     * @param image - Image data containing one or more graded slabs
     * @param options - Additional request options
     */
    slabs: (image: Blob | File | ArrayBuffer, options?: any) => {
      const formData = new FormData();

      if (image instanceof Blob || image instanceof File) {
        formData.append('image', image);
      } else {
        formData.append('image', new Blob([image]));
      }

      return this.client.POST('/v1/identify/card', {
        ...options,
        params: {
          ...options?.params,
          query: { ...options?.params?.query, slabOnly: 'true' }
        },
        body: formData as any,
        bodySerializer: (body: any) => body // Don't serialize FormData
      });
    },

    /**
     * Identifiable set lookups — free pre-flight checks that do NOT count
     * toward billed API usage. Use these to confirm support before identifying.
     */
    sets: {
      /**
       * List every set the system can identify (paginated).
       * @param params - Optional query parameters (take, skip)
       */
      list: (params?: GetQueryParams<'/v1/identify/list/sets'>) =>
        this.client.GET('/v1/identify/list/sets', { params: { query: params } }),

      /**
       * Check whether a single set is identifiable by its set ID.
       * @param setId - Set unique ID to check
       */
      check: (setId: string) =>
        this.client.GET('/v1/identify/check/set/{set_id}', {
          params: { path: { set_id: setId } }
        })
    }
  };

  /**
   * Card detection endpoints
   */
  public readonly detect = {
    /**
     * Detect whether trading cards are present in an image
     * @param image - Image data to check for card presence
     * @param options - Additional request options
     * @returns Detection result with `detected` flag and `count`
     */
    card: (image: Blob | File | ArrayBuffer, options?: any) => {
      const formData = new FormData();

      if (image instanceof Blob || image instanceof File) {
        formData.append('image', image);
      } else {
        formData.append('image', new Blob([image]));
      }

      return this.client.POST('/v1/detect/card', {
        ...options,
        body: formData as any,
        bodySerializer: (body: any) => body // Don't serialize FormData
      });
    }
  };

  /**
   * CardMagic endpoints - Turn a phone photo of cards into listing-ready images
   */
  public readonly cardMagic = {
    /**
     * Process a phone photo into clean, listing-ready card images.
     * The response body is binary and is returned as a Blob in `data`:
     * - One card: `image/jpeg` or `image/png` (per `outputFormat`)
     * - Two or more cards, or `corners: 'true'`: `application/zip` of `card_N.<ext>` files
     * Use `getCardMagicInfo(result.response)` to read the content type, card count, image size,
     * and, for slabbed cards, the subject, grader, and fallback reason.
     * Throws `CardSightAIError` with status 422 (code `NO_CARD_FOUND`) when no card is found.
     * @param image - The original photo (JPEG, PNG, WebP, or HEIC; max 20MB and 8192px per side)
     * @param params - Optional query parameters (mode, paddingPercent, paddingFill, autoLevels, outputFormat, longEdge, corners, graded)
     */
    process: (
      image: Blob | File | ArrayBuffer,
      params?: PostQueryParams<'/v1/cardmagic/process'>
    ) => {
      const formData = new FormData();

      if (image instanceof Blob || image instanceof File) {
        formData.append('image', image);
      } else {
        formData.append('image', new Blob([image]));
      }

      return this.client.POST('/v1/cardmagic/process', {
        params: { query: params },
        body: formData as any,
        bodySerializer: (body: any) => body, // Don't serialize FormData
        parseAs: 'blob' // Image or zip bytes, not JSON
      });
    }
  };

  /**
   * Catalog endpoints
   */
  public readonly catalog = {
    /**
     * Get cards with optional filters
     */
    cards: {
      list: (params?: GetQueryParams<'/v1/catalog/cards'>) =>
        this.client.GET('/v1/catalog/cards', { params: { query: params } }),

      get: (id: string) => this.client.GET('/v1/catalog/cards/{id}', { params: { path: { id } } })
    },

    /**
     * Get sets with optional filters
     */
    sets: {
      list: (params?: GetQueryParams<'/v1/catalog/sets'>) =>
        this.client.GET('/v1/catalog/sets', { params: { query: params } }),

      get: (id: string) => this.client.GET('/v1/catalog/sets/{id}', { params: { path: { id } } }),

      cards: (id: string, params?: GetQueryParams<'/v1/catalog/sets/{id}/cards'>) =>
        this.client.GET('/v1/catalog/sets/{id}/cards', {
          params: { path: { id }, query: params }
        })
    },

    /**
     * Get releases
     */
    releases: {
      list: (params?: GetQueryParams<'/v1/catalog/releases'>) =>
        this.client.GET('/v1/catalog/releases', { params: { query: params } }),

      get: (id: string) =>
        this.client.GET('/v1/catalog/releases/{id}', { params: { path: { id } } }),

      /**
       * @deprecated The API will remove this endpoint in a future release, and it now returns
       * at most 10 cards per page. Use `catalog.sets.cards()` or `catalog.cards.list({ releaseId })`.
       */
      cards: (id: string, params?: GetQueryParams<'/v1/catalog/releases/{id}/cards'>) =>
        this.client.GET('/v1/catalog/releases/{id}/cards', {
          params: { path: { id }, query: params }
        })
    },

    /**
     * Get manufacturers
     */
    manufacturers: (params?: GetQueryParams<'/v1/catalog/manufacturers'>) =>
      this.client.GET('/v1/catalog/manufacturers', { params: { query: params } }),

    /**
     * Get segments
     */
    segments: (params?: GetQueryParams<'/v1/catalog/segments'>) =>
      this.client.GET('/v1/catalog/segments', { params: { query: params } }),

    /**
     * Get parallels
     */
    parallels: {
      list: (params?: GetQueryParams<'/v1/catalog/parallels'>) =>
        this.client.GET('/v1/catalog/parallels', { params: { query: params } }),

      get: (id: string) =>
        this.client.GET('/v1/catalog/parallels/{id}', { params: { path: { id } } })
    },

    /**
     * Get attributes
     */
    attributes: {
      list: (params?: GetQueryParams<'/v1/catalog/attributes'>) =>
        this.client.GET('/v1/catalog/attributes', { params: { query: params } }),

      get: (id: string) =>
        this.client.GET('/v1/catalog/attributes/{id}', { params: { path: { id } } })
    },

    /**
     * Browse flexible card metadata fields (Artist, HP, Rarity, Mana Cost, etc.)
     * with combined usage counts across cards, sets, releases, and segments.
     */
    fields: {
      list: (params?: GetQueryParams<'/v1/catalog/fields'>) =>
        this.client.GET('/v1/catalog/fields', { params: { query: params } }),

      get: (id: string) => this.client.GET('/v1/catalog/fields/{id}', { params: { path: { id } } })
    },

    /**
     * Search across cards, sets, releases, and parallels
     * @param params - Query parameters including q (required), take, skip, type, segment, etc.
     */
    search: (params: GetQueryParams<'/v1/catalog/search'>) =>
      this.client.GET('/v1/catalog/search', { params: { query: params } }),

    /**
     * Get catalog statistics
     */
    statistics: () => this.client.GET('/v1/catalog/statistics'),

    /**
     * Random catalog endpoints for pack opening simulations and discovery
     */
    random: {
      /**
       * Get random cards with optional parallel conversion odds
       * @param params - Query parameters including count, includeParallels, filters
       */
      cards: (params?: GetQueryParams<'/v1/catalog/cards/random'>) =>
        this.client.GET('/v1/catalog/cards/random', { params: { query: params } }),

      /**
       * Get random sets matching specified filters
       * @param params - Query parameters including count and filters
       */
      sets: (params?: GetQueryParams<'/v1/catalog/sets/random'>) =>
        this.client.GET('/v1/catalog/sets/random', { params: { query: params } }),

      /**
       * Get random releases matching specified filters
       * @param params - Query parameters including count and filters
       */
      releases: (params?: GetQueryParams<'/v1/catalog/releases/random'>) =>
        this.client.GET('/v1/catalog/releases/random', { params: { query: params } })
    }
  };

  /**
   * Release calendar — upcoming and recent card product releases sorted by release date.
   */
  public readonly releaseCalendar = {
    /**
     * List release calendar entries with optional filters for segment, manufacturer, and year.
     */
    list: (params?: GetQueryParams<'/v1/release-calendar/'>) =>
      this.client.GET('/v1/release-calendar/', { params: { query: params } })
  };

  /**
   * Collection management endpoints
   */
  public readonly collections = {
    /**
     * List all collections
     */
    list: (params?: GetQueryParams<'/v1/collection/'>) =>
      this.client.GET('/v1/collection/', {
        params: { query: params }
      }),

    /**
     * Get collection details
     */
    get: (collectionId: string) =>
      this.client.GET('/v1/collection/{collectionId}', {
        params: { path: { collectionId } }
      }),

    /**
     * Create a new collection
     */
    create: (data: PostBody<'/v1/collection/'>) =>
      this.client.POST('/v1/collection/', { body: data }),

    /**
     * Update collection
     */
    update: (collectionId: string, data?: PutBody<'/v1/collection/{collectionId}'>) =>
      this.client.PUT('/v1/collection/{collectionId}', {
        params: { path: { collectionId } },
        body: data || {}
      }),

    /**
     * Delete collection
     */
    delete: (collectionId: string) =>
      this.client.DELETE('/v1/collection/{collectionId}', {
        params: { path: { collectionId } }
      }),

    /**
     * Collection cards
     */
    cards: {
      list: (
        collectionId: string,
        params?: GetQueryParams<'/v1/collection/{collectionId}/cards'>
      ) =>
        this.client.GET('/v1/collection/{collectionId}/cards', {
          params: { path: { collectionId }, query: params }
        }),

      add: (collectionId: string, data: PostBody<'/v1/collection/{collectionId}/cards'>) =>
        this.client.POST('/v1/collection/{collectionId}/cards', {
          params: { path: { collectionId } },
          body: data
        }),

      get: (collectionId: string, cardId: string) =>
        this.client.GET('/v1/collection/{collectionId}/cards/{cardId}', {
          params: { path: { collectionId, cardId } }
        }),

      update: (
        collectionId: string,
        cardId: string,
        data?: PutBody<'/v1/collection/{collectionId}/cards/{cardId}'>
      ) =>
        this.client.PUT('/v1/collection/{collectionId}/cards/{cardId}', {
          params: { path: { collectionId, cardId } },
          body: data || {}
        }),

      delete: (collectionId: string, cardId: string) =>
        this.client.DELETE('/v1/collection/{collectionId}/cards/{cardId}', {
          params: { path: { collectionId, cardId } }
        }),

      /**
       * Get the full-resolution image added for a collection card.
       * The image bytes (JPEG or PNG) are on `result.data` as a `Blob`. The SDK has already
       * read `result.response`'s body, so read the bytes from `data`, not from `response`.
       * @param collectionId - Collection UUID
       * @param cardId - Collection card UUID
       */
      getImage: (collectionId: string, cardId: string) =>
        this.client.GET('/v1/collection/{collectionId}/cards/{cardId}/image', {
          params: { path: { collectionId, cardId } },
          parseAs: 'blob' // Image bytes, not JSON
        }),

      /**
       * Get the thumbnail image for a collection card.
       * The image bytes (JPEG or PNG) are on `result.data` as a `Blob`. The SDK has already
       * read `result.response`'s body, so read the bytes from `data`, not from `response`.
       * @param collectionId - Collection UUID
       * @param cardId - Collection card UUID
       */
      getThumbnail: (collectionId: string, cardId: string) =>
        this.client.GET('/v1/collection/{collectionId}/cards/{cardId}/image/thumb', {
          params: { path: { collectionId, cardId } },
          parseAs: 'blob' // Image bytes, not JSON
        }),

      /**
       * The images of a collection card: one front, one back, and any number of corners and
       * other images, at most 12 in all
       */
      images: {
        /**
         * List the current images of a collection card: front, back, corners, then other,
         * each role in position order
         */
        list: (collectionId: string, cardId: string) =>
          this.client.GET('/v1/collection/{collectionId}/cards/{cardId}/images', {
            params: { path: { collectionId, cardId } }
          }),

        /**
         * Add an image to a collection card. A new front or back replaces the current one.
         * Throws `CardSightAIError` with status 409 (code `IMAGE_LIMIT`) beyond 12 images, and
         * 413 (code `IMAGE_TOO_LARGE`) beyond 10MB.
         * @param collectionId - Collection UUID
         * @param cardId - Collection card UUID
         * @param image - The image (JPEG, PNG, WebP, or HEIC; max 10MB)
         * @param details - `role` (front, back, corners, or other) and optional `source` (upload or cardmagic)
         */
        add: (
          collectionId: string,
          cardId: string,
          image: Blob | File | ArrayBuffer,
          details: ImageUploadDetails
        ) =>
          this.client.POST('/v1/collection/{collectionId}/cards/{cardId}/images', {
            params: { path: { collectionId, cardId } },
            body: imageUploadForm(image, details) as any,
            bodySerializer: (body: any) => body // Don't serialize FormData
          }),

        /**
         * Get the bytes of one image, as a `Blob` on `result.data`
         * @param collectionId - Collection UUID
         * @param cardId - Collection card UUID
         * @param imageId - Image UUID, from `list()` or `add()`
         * @param params - Optional query parameters (`size: 'thumb'` for the 250px thumbnail)
         */
        get: (
          collectionId: string,
          cardId: string,
          imageId: string,
          params?: GetQueryParams<'/v1/collection/{collectionId}/cards/{cardId}/images/{imageId}'>
        ) =>
          this.client.GET('/v1/collection/{collectionId}/cards/{cardId}/images/{imageId}', {
            params: { path: { collectionId, cardId, imageId }, query: params },
            parseAs: 'blob' // Image bytes, not JSON
          }),

        /**
         * Set the position of a corners or other image within its role.
         * Front and back images have no position (400).
         */
        update: (
          collectionId: string,
          cardId: string,
          imageId: string,
          data: PatchBody<'/v1/collection/{collectionId}/cards/{cardId}/images/{imageId}'>
        ) =>
          this.client.PATCH('/v1/collection/{collectionId}/cards/{cardId}/images/{imageId}', {
            params: { path: { collectionId, cardId, imageId } },
            body: data
          }),

        /**
         * Delete an image. Deleting the front or back does not bring back an earlier one.
         */
        delete: (collectionId: string, cardId: string, imageId: string) =>
          this.client.DELETE('/v1/collection/{collectionId}/cards/{cardId}/images/{imageId}', {
            params: { path: { collectionId, cardId, imageId } }
          })
      }
    },

    /**
     * Collection binders
     */
    binders: {
      /**
       * List all binders in a collection
       */
      list: (
        collectionId: string,
        params?: GetQueryParams<'/v1/collection/{collectionId}/binders'>
      ) =>
        this.client.GET('/v1/collection/{collectionId}/binders', {
          params: { path: { collectionId }, query: params }
        }),

      /**
       * Create a new binder
       */
      create: (collectionId: string, data?: PostBody<'/v1/collection/{collectionId}/binders'>) =>
        this.client.POST('/v1/collection/{collectionId}/binders', {
          params: { path: { collectionId } },
          body: data || {}
        }),

      /**
       * Get binder details
       */
      get: (collectionId: string, binderId: string) =>
        this.client.GET('/v1/collection/{collectionId}/binders/{binderId}', {
          params: { path: { collectionId, binderId } }
        }),

      /**
       * Update a binder
       */
      update: (
        collectionId: string,
        binderId: string,
        data?: PutBody<'/v1/collection/{collectionId}/binders/{binderId}'>
      ) =>
        this.client.PUT('/v1/collection/{collectionId}/binders/{binderId}', {
          params: { path: { collectionId, binderId } },
          body: data || {}
        }),

      /**
       * Delete a binder (removes all card associations)
       */
      delete: (collectionId: string, binderId: string) =>
        this.client.DELETE('/v1/collection/{collectionId}/binders/{binderId}', {
          params: { path: { collectionId, binderId } }
        }),

      /**
       * Binder cards management
       */
      cards: {
        /**
         * List cards in a binder
         */
        list: (
          collectionId: string,
          binderId: string,
          params?: GetQueryParams<'/v1/collection/{collectionId}/binders/{binderId}/cards'>
        ) =>
          this.client.GET('/v1/collection/{collectionId}/binders/{binderId}/cards', {
            params: { path: { collectionId, binderId }, query: params }
          }),

        /**
         * Add a card to a binder
         */
        add: (
          collectionId: string,
          binderId: string,
          data: PostBody<'/v1/collection/{collectionId}/binders/{binderId}/cards'>
        ) =>
          this.client.POST('/v1/collection/{collectionId}/binders/{binderId}/cards', {
            params: { path: { collectionId, binderId } },
            body: data
          }),

        /**
         * Remove a card from a binder (card stays in collection)
         */
        delete: (collectionId: string, binderId: string, cardId: string) =>
          this.client.DELETE('/v1/collection/{collectionId}/binders/{binderId}/cards/{cardId}', {
            params: { path: { collectionId, binderId, cardId } }
          })
      }
    },

    /**
     * Collection analytics
     */
    analytics: (collectionId: string) =>
      this.client.GET('/v1/collection/{collectionId}/analytics', {
        params: { path: { collectionId } }
      }),

    /**
     * Collection breakdown
     */
    breakdown: (
      collectionId: string,
      params: GetQueryParams<'/v1/collection/{collectionId}/breakdown'>
    ) =>
      this.client.GET('/v1/collection/{collectionId}/breakdown', {
        params: { path: { collectionId }, query: params }
      }),

    /**
     * Set progress tracking
     */
    setProgress: {
      list: (collectionId: string) =>
        this.client.GET('/v1/collection/{collectionId}/set-progress', {
          params: { path: { collectionId } }
        }),

      get: (collectionId: string, setId: string) =>
        this.client.GET('/v1/collection/{collectionId}/set-progress/{setId}', {
          params: { path: { collectionId, setId } }
        }),

      getParallel: (collectionId: string, setId: string, parallelId: string) =>
        this.client.GET('/v1/collection/{collectionId}/set-progress/{setId}/{parallelId}', {
          params: { path: { collectionId, setId, parallelId } }
        })
    }
  };

  /**
   * Business endpoints - Manage multiple businesses, such as several of your own or one for
   * each client. Each has its own inventories, and the reports here cover all the inventories
   * of one business
   */
  public readonly businesses = {
    /**
     * List your businesses, newest first
     */
    list: (params?: GetQueryParams<'/v1/businesses'>) =>
      this.client.GET('/v1/businesses', { params: { query: params } }),

    /**
     * Create a business
     */
    create: (data: PostBody<'/v1/businesses'>) =>
      this.client.POST('/v1/businesses', { body: data }),

    /**
     * Get a business
     */
    get: (businessId: string) =>
      this.client.GET('/v1/businesses/{businessId}', { params: { path: { businessId } } }),

    /**
     * Replace a business's fields. `name` is required; leaving out `externalReference` clears it.
     */
    update: (businessId: string, data: PutBody<'/v1/businesses/{businessId}'>) =>
      this.client.PUT('/v1/businesses/{businessId}', {
        params: { path: { businessId } },
        body: data
      }),

    /**
     * Delete a business and everything in it. Throws `CardSightAIError` with status 409 (code
     * `INVENTORY_HAS_LINKED_LISTINGS`) while a listing linked to one of its items is live.
     * Item images can't be reached afterwards, so delete any you want removed first.
     * @param businessId - Business UUID
     * @param params - Optional `reason` and `actorReference`, kept in the history
     */
    delete: (businessId: string, params?: DeleteQueryParams<'/v1/businesses/{businessId}'>) =>
      this.client.DELETE('/v1/businesses/{businessId}', {
        params: { path: { businessId }, query: params }
      }),

    /**
     * List the items of every inventory of a business, with the same filters as
     * `inventory.items.list()` plus `inventoryId`
     */
    items: (businessId: string, params?: GetQueryParams<'/v1/businesses/{businessId}/items'>) =>
      this.client.GET('/v1/businesses/{businessId}/items', {
        params: { path: { businessId }, query: params }
      }),

    /**
     * Get how many copies of each card a business holds, across all its inventories
     * @param businessId - Business UUID
     * @param params - Optional filters, and `groupBy` ("card" by default, or "condition")
     */
    onHand: (businessId: string, params?: GetQueryParams<'/v1/businesses/{businessId}/on-hand'>) =>
      this.client.GET('/v1/businesses/{businessId}/on-hand', {
        params: { path: { businessId }, query: params }
      }),

    /**
     * Get the value at cost of a business's stock, per currency. Copies with no unit cost are
     * left out of the value and counted in `quantityWithoutCost`.
     */
    value: (businessId: string) =>
      this.client.GET('/v1/businesses/{businessId}/value', { params: { path: { businessId } } }),

    /**
     * List the history of every inventory of a business, newest first
     */
    movements: (
      businessId: string,
      params?: GetQueryParams<'/v1/businesses/{businessId}/movements'>
    ) =>
      this.client.GET('/v1/businesses/{businessId}/movements', {
        params: { path: { businessId }, query: params }
      }),

    /**
     * List the sales of every inventory of a business, newest sold date first
     */
    sales: (businessId: string, params?: GetQueryParams<'/v1/businesses/{businessId}/sales'>) =>
      this.client.GET('/v1/businesses/{businessId}/sales', {
        params: { path: { businessId }, query: params }
      }),

    /**
     * SKUs: one per kind of item (card, parallel, grade, condition, language) in a business
     */
    skus: {
      /**
       * List the SKUs of a business with their quantity on hand, newest first
       */
      list: (businessId: string, params?: GetQueryParams<'/v1/businesses/{businessId}/skus'>) =>
        this.client.GET('/v1/businesses/{businessId}/skus', {
          params: { path: { businessId }, query: params }
        }),

      /**
       * Replace a SKU's code with your own. Codes are unique in a business, ignoring case.
       */
      update: (
        businessId: string,
        skuId: string,
        data: PutBody<'/v1/businesses/{businessId}/skus/{skuId}'>
      ) =>
        this.client.PUT('/v1/businesses/{businessId}/skus/{skuId}', {
          params: { path: { businessId, skuId } },
          body: data
        })
    }
  };

  /**
   * Inventory endpoints - Track the card stock of your business, or of your clients'
   * businesses: items, locations, grading submissions, sales, and history.
   *
   * Methods that change stock take an optional `{ idempotencyKey }`. Sending the same key again
   * within 24 hours returns the first answer instead of applying the change twice, which makes
   * a retry safe after a timeout.
   */
  public readonly inventory = {
    /**
     * List the conditions an ungraded item can have, best first. Send a condition's `code` as
     * an item's `rawCondition`.
     */
    rawConditions: () => this.client.GET('/v1/inventory/raw-conditions'),

    /**
     * List the inventories of a business, newest first
     * @param params - Query parameters (businessId required; limit, offset optional)
     */
    list: (params: GetQueryParams<'/v1/inventory'>) =>
      this.client.GET('/v1/inventory', { params: { query: params } }),

    /**
     * Create an inventory in a business
     */
    create: (data: PostBody<'/v1/inventory'>) => this.client.POST('/v1/inventory', { body: data }),

    /**
     * Get an inventory
     */
    get: (inventoryId: string) =>
      this.client.GET('/v1/inventory/{inventoryId}', { params: { path: { inventoryId } } }),

    /**
     * Replace an inventory's fields. `name` is required; leaving out `label` or `description`
     * clears it.
     */
    update: (inventoryId: string, data: PutBody<'/v1/inventory/{inventoryId}'>) =>
      this.client.PUT('/v1/inventory/{inventoryId}', {
        params: { path: { inventoryId } },
        body: data
      }),

    /**
     * Delete an inventory with its locations and items. Throws `CardSightAIError` with status
     * 409 (code `INVENTORY_HAS_LINKED_LISTINGS`) while a listing linked to one of its items is
     * live. Item images can't be reached afterwards, so delete any you want removed first.
     * @param inventoryId - Inventory UUID
     * @param params - Optional `reason` and `actorReference`, kept in the history
     */
    delete: (inventoryId: string, params?: DeleteQueryParams<'/v1/inventory/{inventoryId}'>) =>
      this.client.DELETE('/v1/inventory/{inventoryId}', {
        params: { path: { inventoryId }, query: params }
      }),

    /**
     * Get how many copies of each card an inventory holds
     * @param inventoryId - Inventory UUID
     * @param params - Optional filters, and `groupBy` ("card" by default, or "condition")
     */
    onHand: (inventoryId: string, params?: GetQueryParams<'/v1/inventory/{inventoryId}/on-hand'>) =>
      this.client.GET('/v1/inventory/{inventoryId}/on-hand', {
        params: { path: { inventoryId }, query: params }
      }),

    /**
     * Get the value at cost of an inventory's stock, per currency. Copies with no unit cost are
     * left out of the value and counted in `quantityWithoutCost`.
     */
    value: (inventoryId: string) =>
      this.client.GET('/v1/inventory/{inventoryId}/value', { params: { path: { inventoryId } } }),

    /**
     * List the history of an inventory, newest first
     */
    movements: (
      inventoryId: string,
      params?: GetQueryParams<'/v1/inventory/{inventoryId}/movements'>
    ) =>
      this.client.GET('/v1/inventory/{inventoryId}/movements', {
        params: { path: { inventoryId }, query: params }
      }),

    /**
     * Places within an inventory, such as a display case or a storage room
     */
    locations: {
      /**
       * List the locations of an inventory, newest first
       */
      list: (
        inventoryId: string,
        params?: GetQueryParams<'/v1/inventory/{inventoryId}/locations'>
      ) =>
        this.client.GET('/v1/inventory/{inventoryId}/locations', {
          params: { path: { inventoryId }, query: params }
        }),

      /**
       * Create a location
       */
      create: (inventoryId: string, data: PostBody<'/v1/inventory/{inventoryId}/locations'>) =>
        this.client.POST('/v1/inventory/{inventoryId}/locations', {
          params: { path: { inventoryId } },
          body: data
        }),

      /**
       * Rename a location
       */
      update: (
        inventoryId: string,
        locationId: string,
        data: PutBody<'/v1/inventory/{inventoryId}/locations/{locationId}'>
      ) =>
        this.client.PUT('/v1/inventory/{inventoryId}/locations/{locationId}', {
          params: { path: { inventoryId, locationId } },
          body: data
        }),

      /**
       * Delete a location. Its items are not touched.
       * @param inventoryId - Inventory UUID
       * @param locationId - Location UUID
       * @param params - Optional `reason` and `actorReference`, kept in the history
       */
      delete: (
        inventoryId: string,
        locationId: string,
        params?: DeleteQueryParams<'/v1/inventory/{inventoryId}/locations/{locationId}'>
      ) =>
        this.client.DELETE('/v1/inventory/{inventoryId}/locations/{locationId}', {
          params: { path: { inventoryId, locationId }, query: params }
        })
    },

    /**
     * Items: a number of identical copies of a card
     */
    items: {
      /**
       * List the items of an inventory. Sold-out items are left out unless `includeEmpty` is
       * `'true'`.
       */
      list: (inventoryId: string, params?: GetQueryParams<'/v1/inventory/{inventoryId}/items'>) =>
        this.client.GET('/v1/inventory/{inventoryId}/items', {
          params: { path: { inventoryId }, query: params }
        }),

      /**
       * Add copies of a card to an inventory. When it already holds an identical item, the
       * copies are added to that one (`result: 'merged'`); otherwise a new item is created
       * (`result: 'created'`).
       * @param inventoryId - Inventory UUID
       * @param data - The card, quantity, and optional details such as condition, cost, and location
       * @param options - Optional idempotency key
       */
      add: (
        inventoryId: string,
        data: PostBody<'/v1/inventory/{inventoryId}/items'>,
        options?: IdempotencyOptions
      ) =>
        this.client.POST('/v1/inventory/{inventoryId}/items', {
          params: {
            path: { inventoryId },
            header: { 'idempotency-key': options?.idempotencyKey }
          },
          body: data
        }),

      /**
       * Add 1 to 500 rows of stock in one request (max 1MB). Each row is saved or refused on
       * its own: check `results` for rows with status `'error'`, and send only the corrected
       * rows again, under a new key.
       * @param inventoryId - Inventory UUID
       * @param data - The rows to add. A row may carry the `grading` of an identify detection
       * @param options - The idempotency key, required here
       */
      bulkAdd: (
        inventoryId: string,
        data: PostBody<'/v1/inventory/{inventoryId}/items/bulk'>,
        options: Required<IdempotencyOptions>
      ) =>
        this.client.POST('/v1/inventory/{inventoryId}/items/bulk', {
          params: {
            path: { inventoryId },
            header: { 'idempotency-key': options.idempotencyKey }
          },
          body: data
        }),

      /**
       * Get an item
       */
      get: (inventoryId: string, itemId: string) =>
        this.client.GET('/v1/inventory/{inventoryId}/items/{itemId}', {
          params: { path: { inventoryId, itemId } }
        }),

      /**
       * Change the given fields of an item; `null` clears a field. `quantity` is the new total
       * and must come with `expectedQuantity`, the quantity you last read: the edit is refused
       * (409) when the quantity has changed since.
       */
      update: (
        inventoryId: string,
        itemId: string,
        data: PatchBody<'/v1/inventory/{inventoryId}/items/{itemId}'>,
        options?: IdempotencyOptions
      ) =>
        this.client.PATCH('/v1/inventory/{inventoryId}/items/{itemId}', {
          params: {
            path: { inventoryId, itemId },
            header: { 'idempotency-key': options?.idempotencyKey }
          },
          body: data
        }),

      /**
       * Delete an item, such as one added by mistake. To write off lost or damaged copies, use
       * `removeStock()`. Throws `CardSightAIError` with status 409 (code
       * `INVENTORY_HAS_LINKED_LISTINGS`) while a listing linked to the item is live.
       * The item's images can't be reached afterwards, so delete any you want removed first.
       * @param inventoryId - Inventory UUID
       * @param itemId - Item UUID
       * @param params - Optional `reason` and `actorReference`, kept in the history
       */
      delete: (
        inventoryId: string,
        itemId: string,
        params?: DeleteQueryParams<'/v1/inventory/{inventoryId}/items/{itemId}'>
      ) =>
        this.client.DELETE('/v1/inventory/{inventoryId}/items/{itemId}', {
          params: { path: { inventoryId, itemId }, query: params }
        }),

      /**
       * Write off copies that were lost, damaged, or are otherwise gone. The item stays, at
       * quantity 0 when all its copies are written off.
       */
      removeStock: (
        inventoryId: string,
        itemId: string,
        data: PostBody<'/v1/inventory/{inventoryId}/items/{itemId}/remove'>,
        options?: IdempotencyOptions
      ) =>
        this.client.POST('/v1/inventory/{inventoryId}/items/{itemId}/remove', {
          params: {
            path: { inventoryId, itemId },
            header: { 'idempotency-key': options?.idempotencyKey }
          },
          body: data
        }),

      /**
       * Split copies off an item into a new one, for example to price or place them apart.
       * The new item is the same as the original, with `changes` applied.
       */
      split: (
        inventoryId: string,
        itemId: string,
        data: PostBody<'/v1/inventory/{inventoryId}/items/{itemId}/split'>,
        options?: IdempotencyOptions
      ) =>
        this.client.POST('/v1/inventory/{inventoryId}/items/{itemId}/split', {
          params: {
            path: { inventoryId, itemId },
            header: { 'idempotency-key': options?.idempotencyKey }
          },
          body: data
        }),

      /**
       * Transfer copies to another inventory of the same business. Without `quantity`, all
       * copies go. To move an item within its inventory, `update()` its `locationId`.
       */
      transfer: (
        inventoryId: string,
        itemId: string,
        data: PostBody<'/v1/inventory/{inventoryId}/items/{itemId}/transfer'>,
        options?: IdempotencyOptions
      ) =>
        this.client.POST('/v1/inventory/{inventoryId}/items/{itemId}/transfer', {
          params: {
            path: { inventoryId, itemId },
            header: { 'idempotency-key': options?.idempotencyKey }
          },
          body: data
        }),

      /**
       * List the history of an item, whichever inventory it was in, newest first
       */
      movements: (
        inventoryId: string,
        itemId: string,
        params?: GetQueryParams<'/v1/inventory/{inventoryId}/items/{itemId}/movements'>
      ) =>
        this.client.GET('/v1/inventory/{inventoryId}/items/{itemId}/movements', {
          params: { path: { inventoryId, itemId }, query: params }
        }),

      /**
       * The images of an item: one front, one back, and any number of corners and other
       * images, at most 12 in all
       */
      images: {
        /**
         * List the current images of an item: front, back, corners, then other, each role in
         * position order
         */
        list: (inventoryId: string, itemId: string) =>
          this.client.GET('/v1/inventory/{inventoryId}/items/{itemId}/images', {
            params: { path: { inventoryId, itemId } }
          }),

        /**
         * Add an image to an item. A new front or back replaces the current one.
         * Throws `CardSightAIError` with status 409 (code `INVENTORY_IMAGE_LIMIT`) beyond 12
         * images, and 413 (code `IMAGE_TOO_LARGE`) beyond 10MB.
         * @param inventoryId - Inventory UUID
         * @param itemId - Item UUID
         * @param image - The image (JPEG, PNG, WebP, or HEIC; max 10MB)
         * @param details - `role` (front, back, corners, or other) and optional `source` (upload or cardmagic)
         */
        add: (
          inventoryId: string,
          itemId: string,
          image: Blob | File | ArrayBuffer,
          details: ImageUploadDetails
        ) =>
          this.client.POST('/v1/inventory/{inventoryId}/items/{itemId}/images', {
            params: { path: { inventoryId, itemId } },
            body: imageUploadForm(image, details) as any,
            bodySerializer: (body: any) => body // Don't serialize FormData
          }),

        /**
         * Get the bytes of one image (a JPEG), as a `Blob` on `result.data`
         * @param inventoryId - Inventory UUID
         * @param itemId - Item UUID
         * @param imageId - Image UUID, from `list()` or `add()`
         * @param params - Optional query parameters (`size: 'thumb'` for the 250px thumbnail)
         */
        get: (
          inventoryId: string,
          itemId: string,
          imageId: string,
          params?: GetQueryParams<'/v1/inventory/{inventoryId}/items/{itemId}/images/{imageId}'>
        ) =>
          this.client.GET('/v1/inventory/{inventoryId}/items/{itemId}/images/{imageId}', {
            params: { path: { inventoryId, itemId, imageId }, query: params },
            parseAs: 'blob' // Image bytes, not JSON
          }),

        /**
         * Set the position of a corners or other image within its role.
         * Front and back images have no position (400).
         */
        update: (
          inventoryId: string,
          itemId: string,
          imageId: string,
          data: PatchBody<'/v1/inventory/{inventoryId}/items/{itemId}/images/{imageId}'>
        ) =>
          this.client.PATCH('/v1/inventory/{inventoryId}/items/{itemId}/images/{imageId}', {
            params: { path: { inventoryId, itemId, imageId } },
            body: data
          }),

        /**
         * Delete an image. Deleting the front or back does not bring back an earlier one.
         */
        delete: (inventoryId: string, itemId: string, imageId: string) =>
          this.client.DELETE('/v1/inventory/{inventoryId}/items/{itemId}/images/{imageId}', {
            params: { path: { inventoryId, itemId, imageId } }
          })
      },

      /**
       * Grading submissions
       */
      grading: {
        /**
         * Mark copies of an ungraded item as out for grading. Without `quantity`, all copies
         * go; with fewer, they are split off into a new item and the rest is in `remaining`.
         * Copies out for grading can't be sold, split, transferred, or written off.
         */
        send: (
          inventoryId: string,
          itemId: string,
          data: PostBody<'/v1/inventory/{inventoryId}/items/{itemId}/grading/send'>,
          options?: IdempotencyOptions
        ) =>
          this.client.POST('/v1/inventory/{inventoryId}/items/{itemId}/grading/send', {
            params: {
              path: { inventoryId, itemId },
              header: { 'idempotency-key': options?.idempotencyKey }
            },
            body: data
          }),

        /**
         * Record copies that came back from grading, one entry in `results` per copy. Copies
         * you leave out stay out for grading. Without an idempotency key, sending the same
         * return twice records two returns.
         */
        return: (
          inventoryId: string,
          itemId: string,
          data: PostBody<'/v1/inventory/{inventoryId}/items/{itemId}/grading/return'>,
          options?: IdempotencyOptions
        ) =>
          this.client.POST('/v1/inventory/{inventoryId}/items/{itemId}/grading/return', {
            params: {
              path: { inventoryId, itemId },
              header: { 'idempotency-key': options?.idempotencyKey }
            },
            body: data
          })
      },

      /**
       * The sales of one item
       */
      sales: {
        /**
         * List the sales of an item, newest sold date first
         */
        list: (
          inventoryId: string,
          itemId: string,
          params?: GetQueryParams<'/v1/inventory/{inventoryId}/items/{itemId}/sales'>
        ) =>
          this.client.GET('/v1/inventory/{inventoryId}/items/{itemId}/sales', {
            params: { path: { inventoryId, itemId }, query: params }
          }),

        /**
         * Record a sale and take the copies off the item's stock. `soldPrice` is the total for
         * all the copies, not a price per copy. A sale can't be edited, only reversed with
         * `inventory.sales.reverse()`. Recording the same `channel` and `orderReference` again
         * for an item writes nothing and returns the first sale with `duplicate: true`.
         */
        record: (
          inventoryId: string,
          itemId: string,
          data: PostBody<'/v1/inventory/{inventoryId}/items/{itemId}/sales'>,
          options?: IdempotencyOptions
        ) =>
          this.client.POST('/v1/inventory/{inventoryId}/items/{itemId}/sales', {
            params: {
              path: { inventoryId, itemId },
              header: { 'idempotency-key': options?.idempotencyKey }
            },
            body: data
          })
      }
    },

    /**
     * The sales of an inventory. Record a sale with `inventory.items.sales.record()`.
     */
    sales: {
      /**
       * List the sales of an inventory, newest sold date first
       */
      list: (inventoryId: string, params?: GetQueryParams<'/v1/inventory/{inventoryId}/sales'>) =>
        this.client.GET('/v1/inventory/{inventoryId}/sales', {
          params: { path: { inventoryId }, query: params }
        }),

      /**
       * Reverse a sale and put its copies back in stock. The sale stays in the lists with
       * `reversedAt` set. A sale can be reversed once.
       * @param saleId - Sale UUID
       * @param data - Optional `reason` and `actorReference`, kept in the history
       * @param options - Optional idempotency key
       */
      reverse: (
        saleId: string,
        data?: PostBody<'/v1/inventory/sales/{saleId}/reverse'>,
        options?: IdempotencyOptions
      ) =>
        this.client.POST('/v1/inventory/sales/{saleId}/reverse', {
          params: {
            path: { saleId },
            header: { 'idempotency-key': options?.idempotencyKey }
          },
          body: data || {}
        })
    }
  };

  /**
   * Listing endpoints - List your own cards for sale on a marketplace (eBay US, Buy It Now).
   * To search listings that are already on the market, use `marketplace`.
   *
   * Posting, refreshing, updating, and ending a listing use the seller's own marketplace OAuth
   * token, sent as `access_token` with each request. CardSight AI does not store it.
   */
  public readonly listings = {
    /**
     * List the marketplaces you can post to, with the OAuth scopes, settings, and limits of each
     */
    destinations: () => this.client.GET('/v1/listings/destinations'),

    /**
     * Preview what each destination would post, with blocking issues and warnings. Posts
     * nothing and takes no marketplace token.
     */
    preview: (data: PostBody<'/v1/listings/preview'>) =>
      this.client.POST('/v1/listings/preview', { body: data }),

    /**
     * Post a card to one or more destinations. A destination that fails does not throw: check
     * `outcome` and each result's `status`. If the request itself times out, retry with the
     * same `idempotency_key`; that never lists the card twice. If a status is `unknown`, check
     * the marketplace before you retry.
     * @param data - A `collection_card_id` or a `card` (with `image_ids`), the price in USD, and the destinations
     */
    create: (data: PostBody<'/v1/listings'>) => this.client.POST('/v1/listings', { body: data }),

    /**
     * List the listings you posted, newest first. `status` is the last one CardSight AI saw;
     * use `refreshStatus()` to check the marketplace.
     */
    list: (params?: GetQueryParams<'/v1/listings'>) =>
      this.client.GET('/v1/listings', { params: { query: params } }),

    /**
     * Ask the marketplace for a listing's current state and record it
     * @param id - CardSight AI listing UUID (`listing_id` on a create result)
     * @param data - The seller's `access_token`
     */
    refreshStatus: (id: string, data: PostBody<'/v1/listings/{id}/status'>) =>
      this.client.POST('/v1/listings/{id}/status', { params: { path: { id } }, body: data }),

    /**
     * Change the price, quantity, title, description, or settings of a live listing. Only the
     * fields you send change. Throws `CardSightAIError` with status 409 (code `LISTING_ENDED`)
     * when the listing has ended.
     * @param id - CardSight AI listing UUID
     * @param data - The seller's `access_token` and at least one field to change
     */
    update: (id: string, data: PatchBody<'/v1/listings/{id}'>) =>
      this.client.PATCH('/v1/listings/{id}', { params: { path: { id } }, body: data }),

    /**
     * End a listing. Ending one that has already ended succeeds.
     * @param id - CardSight AI listing UUID
     * @param data - The seller's `access_token`
     */
    end: (id: string, data: PostBody<'/v1/listings/{id}/end'>) =>
      this.client.POST('/v1/listings/{id}/end', { params: { path: { id } }, body: data })
  };

  /**
   * Autocomplete endpoints for search
   */
  public readonly autocomplete = {
    cards: (query: string) =>
      this.client.GET('/v1/autocomplete/cards', {
        params: { query: { q: query } }
      }),

    sets: (query: string) =>
      this.client.GET('/v1/autocomplete/sets', {
        params: { query: { q: query } }
      }),

    manufacturers: (query: string) =>
      this.client.GET('/v1/autocomplete/manufacturers', {
        params: { query: { q: query } }
      }),

    releases: (query: string) =>
      this.client.GET('/v1/autocomplete/releases', {
        params: { query: { q: query } }
      }),

    segments: (query: string) =>
      this.client.GET('/v1/autocomplete/segments', {
        params: { query: { q: query } }
      }),

    years: (query: string) =>
      this.client.GET('/v1/autocomplete/years', {
        params: { query: { q: query } }
      })
  };

  /**
   * AI query endpoint
   */
  public readonly ai = {
    query: (data: PostBody<'/v1/ai/query'>) =>
      this.client.POST('/v1/ai/query', {
        body: data
      })
  };

  /**
   * Collectors endpoints - Manage card collectors
   */
  public readonly collectors = {
    /**
     * List all collectors
     */
    list: (params?: GetQueryParams<'/v1/collectors/'>) =>
      this.client.GET('/v1/collectors/', {
        params: { query: params }
      }),

    /**
     * Create a new collector
     */
    create: (data?: PostBody<'/v1/collectors/'>) =>
      this.client.POST('/v1/collectors/', {
        body: data || {}
      }),

    /**
     * Get a specific collector by ID
     */
    get: (collectorId: string) =>
      this.client.GET('/v1/collectors/{collectorId}', {
        params: { path: { collectorId } }
      }),

    /**
     * Update a collector
     */
    update: (collectorId: string, data?: PutBody<'/v1/collectors/{collectorId}'>) =>
      this.client.PUT('/v1/collectors/{collectorId}', {
        params: { path: { collectorId } },
        body: data || {}
      }),

    /**
     * Delete a collector (also deletes associated collections)
     */
    delete: (collectorId: string) =>
      this.client.DELETE('/v1/collectors/{collectorId}', {
        params: { path: { collectorId } }
      })
  };

  /**
   * Lists endpoints - Manage card lists (want lists, wishlists, etc.)
   */
  public readonly lists = {
    /**
     * Get all lists
     */
    list: (params?: GetQueryParams<'/v1/lists/'>) =>
      this.client.GET('/v1/lists/', {
        params: { query: params }
      }),

    /**
     * Create a new list
     */
    create: (data: PostBody<'/v1/lists/'>) =>
      this.client.POST('/v1/lists/', {
        body: data
      }),

    /**
     * Get a specific list
     */
    get: (listId: string) =>
      this.client.GET('/v1/lists/{listId}', {
        params: { path: { listId } }
      }),

    /**
     * Update a list
     */
    update: (listId: string, data?: PutBody<'/v1/lists/{listId}'>) =>
      this.client.PUT('/v1/lists/{listId}', {
        params: { path: { listId } },
        body: data || {}
      }),

    /**
     * Delete a list (removes all card associations)
     */
    delete: (listId: string) =>
      this.client.DELETE('/v1/lists/{listId}', {
        params: { path: { listId } }
      }),

    /**
     * Cards in lists
     */
    cards: {
      /**
       * Get cards in a list
       */
      list: (listId: string, params?: GetQueryParams<'/v1/lists/{listId}/cards'>) =>
        this.client.GET('/v1/lists/{listId}/cards', {
          params: { path: { listId }, query: params }
        }),

      /**
       * Add card(s) to a list
       */
      add: (listId: string, data: PostBody<'/v1/lists/{listId}/cards'>) =>
        this.client.POST('/v1/lists/{listId}/cards', {
          params: { path: { listId } },
          body: data
        }),

      /**
       * Remove a card from a list
       */
      delete: (listId: string, cardId: string) =>
        this.client.DELETE('/v1/lists/{listId}/cards/{cardId}', {
          params: { path: { listId, cardId } }
        })
    }
  };

  /**
   * Grades endpoints - Manage grading companies, types, and grades
   */
  public readonly grades = {
    /**
     * Grading companies
     */
    companies: {
      /**
       * List all grading companies
       */
      list: () => this.client.GET('/v1/grades/companies'),

      /**
       * Get grading types for a specific company
       */
      types: (companyId: string) =>
        this.client.GET('/v1/grades/companies/{companyId}/types', {
          params: { path: { companyId } }
        }),

      /**
       * Get grades for a specific grading type
       */
      grades: (companyId: string, typeId: string) =>
        this.client.GET('/v1/grades/companies/{companyId}/types/{typeId}/grades', {
          params: { path: { companyId, typeId } }
        })
    }
  };

  /**
   * Images endpoints
   */
  public readonly images = {
    /**
     * Get card image by ID
     * With `format: 'raw'` (the default), the image bytes (JPEG or PNG) are on `result.data`
     * as a `Blob`. The SDK has already read `result.response`'s body, so read the bytes from
     * `data`, not from `response`.
     * @param id - Card ID
     * @param params - Optional query parameters
     * @param params.format - Image format: 'raw' (returns image binary, default) or 'json' (returns metadata with base64)
     */
    getCard: async (id: string, params?: GetQueryParams<'/v1/images/cards/{id}'>) => {
      // For raw format, we need to handle the response differently
      // since openapi-fetch doesn't know it's binary data
      if (params?.format === 'raw' || !params?.format) {
        // Raw is the default, so handle both explicit raw and undefined
        const response = await this.client.GET('/v1/images/cards/{id}', {
          params: { path: { id }, query: params },
          // Tell openapi-fetch not to parse the response
          parseAs: 'blob'
        } as any);

        return response;
      } else {
        // JSON format - let openapi-fetch handle normally
        return this.client.GET('/v1/images/cards/{id}', {
          params: { path: { id }, query: params }
        });
      }
    }
  };

  /**
   * Subscription endpoints
   */
  public readonly subscription = {
    /**
     * Get subscription information
     */
    get: () => this.client.GET('/v1/subscription/')
  };

  /**
   * Feedback endpoints
   */
  public readonly feedback = {
    general: (data: PostBody<'/v1/feedback/general'>) =>
      this.client.POST('/v1/feedback/general', { body: data }),

    card: (id: string, data: PostBody<'/v1/feedback/card/{id}'>) =>
      this.client.POST('/v1/feedback/card/{id}', {
        params: { path: { id } },
        body: data
      }),

    identify: (id: string, data: PostBody<'/v1/feedback/identify/{id}'>) =>
      this.client.POST('/v1/feedback/identify/{id}', {
        params: { path: { id } },
        body: data
      }),

    release: (id: string, data: PostBody<'/v1/feedback/release/{id}'>) =>
      this.client.POST('/v1/feedback/release/{id}', {
        params: { path: { id } },
        body: data
      }),

    set: (id: string, data: PostBody<'/v1/feedback/set/{id}'>) =>
      this.client.POST('/v1/feedback/set/{id}', {
        params: { path: { id } },
        body: data
      }),

    manufacturer: (id: string, data: PostBody<'/v1/feedback/manufacturer/{id}'>) =>
      this.client.POST('/v1/feedback/manufacturer/{id}', {
        params: { path: { id } },
        body: data
      }),

    segment: (id: string, data: PostBody<'/v1/feedback/segment/{id}'>) =>
      this.client.POST('/v1/feedback/segment/{id}', {
        params: { path: { id } },
        body: data
      }),

    /**
     * Get feedback by ID (GET endpoint)
     */
    get: (id: string) =>
      this.client.GET('/v1/feedback/{id}', {
        params: { path: { id } }
      })
  };

  /**
   * Pricing endpoints - Get completed sales pricing data for cards
   */
  public readonly pricing = {
    /**
     * Get completed sales pricing for a single card
     * @param cardId - Card UUID
     * @param params - Optional query parameters (parallel_id, grade_id, period, as_of_date, listing_type, limit, source)
     */
    get: (cardId: string, params?: GetQueryParams<'/v1/pricing/{card_id}'>) =>
      this.client.GET('/v1/pricing/{card_id}', {
        params: { path: { card_id: cardId }, query: params }
      }),

    /**
     * Get pricing for multiple cards in bulk (up to 100 cards; `limit` max 50 listings per card)
     * @param data - Request body with card_ids and optional filters
     */
    bulk: (data: PostBody<'/v1/pricing/'>) => this.client.POST('/v1/pricing/', { body: data }),

    /**
     * Get listing price time series (candlestick rollups) for a single card.
     * Returns per-bucket mean/median/high/low/count, split into raw (ungraded) and
     * graded (per company → per grade) series, each further split by listing type.
     * Statistics are descriptive summaries of listings — not valuations.
     * @param cardId - Card UUID
     * @param params - Query parameters (interval required; periods, as_of_date, listing_type, parallel_id, grade_id, source optional)
     */
    timeseries: (cardId: string, params: GetQueryParams<'/v1/pricing/{card_id}/timeseries'>) =>
      this.client.GET('/v1/pricing/{card_id}/timeseries', {
        params: { path: { card_id: cardId }, query: params }
      }),

    /**
     * Search completed sales pricing by free-text listing title.
     * Returns a flat, relevance-ranked list spanning multiple cards (including
     * listings never matched to a canonical card).
     * @param params - Query parameters (q required; period, listing_type, limit, source optional)
     */
    search: (params: GetQueryParams<'/v1/pricing/search'>) =>
      this.client.GET('/v1/pricing/search', { params: { query: params } })
  };

  /**
   * Marketplace endpoints - Get active marketplace listings for cards
   */
  public readonly marketplace = {
    /**
     * Get active marketplace listings for a single card
     * @param cardId - Card UUID
     * @param params - Optional query parameters (parallel_id, grade_id, listing_type, limit, source)
     */
    get: (cardId: string, params?: GetQueryParams<'/v1/marketplace/{card_id}'>) =>
      this.client.GET('/v1/marketplace/{card_id}', {
        params: { path: { card_id: cardId }, query: params }
      }),

    /**
     * Search active marketplace listings by free-text listing title.
     * Returns a flat, relevance-ranked list spanning multiple cards (including
     * listings never matched to a canonical card).
     * @param params - Query parameters (q required; listing_type, limit, source optional)
     */
    search: (params: GetQueryParams<'/v1/marketplace/search'>) =>
      this.client.GET('/v1/marketplace/search', { params: { query: params } })
  };

  /**
   * Population report endpoints - Graded population counts by card, set, or release
   */
  public readonly population = {
    /**
     * Get the graded population report for a single card across all grading companies.
     * Response is structured by card variant (base + parallels), nested
     * grading company → grading type → grade with qualified/unqualified counts.
     * @param cardId - Card UUID
     * @param params - Optional query parameters (grading_company_id)
     */
    card: (cardId: string, params?: GetQueryParams<'/v1/population/card/{card_id}'>) =>
      this.client.GET('/v1/population/card/{card_id}', {
        params: { path: { card_id: cardId }, query: params }
      }),

    /**
     * Get the graded population report for an entire set, sourced from each
     * grading company's authoritative per-set figures.
     * @param setId - Set UUID
     * @param params - Optional query parameters (grading_company_id)
     */
    set: (setId: string, params?: GetQueryParams<'/v1/population/set/{set_id}'>) =>
      this.client.GET('/v1/population/set/{set_id}', {
        params: { path: { set_id: setId }, query: params }
      }),

    /**
     * Get the graded population report for an entire release, with rollups
     * across the release plus per-set breakdowns for each grading company.
     * @param releaseId - Release UUID
     * @param params - Optional query parameters (grading_company_id)
     */
    release: (releaseId: string, params?: GetQueryParams<'/v1/population/release/{release_id}'>) =>
      this.client.GET('/v1/population/release/{release_id}', {
        params: { path: { release_id: releaseId }, query: params }
      })
  };

  /**
   * Direct access to the underlying OpenAPI client for advanced use cases
   */
  public get raw(): OpenAPIClient<paths> {
    return this.client;
  }
}

/**
 * Initialize the CardSightAI client
 */
export function init(config?: CardSightAIConfig): CardSightAI {
  return new CardSightAI(config);
}

// Default export
export default CardSightAI;
