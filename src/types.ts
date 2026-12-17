/**
 * Type definitions and utilities for CardSightAI SDK
 */

import type { paths, components } from './generated/types.js';

// Extract operation types for easier use
export type Operations = keyof paths;

// Health check types
export type HealthResponse =
  paths['/health']['get']['responses']['200']['content']['application/json'];
export type AuthHealthResponse =
  paths['/health/auth']['get']['responses']['200']['content']['application/json'];

// Helper type to extract response data
type GetResponseData<
  Path extends keyof paths,
  Method extends keyof paths[Path]
> = paths[Path][Method] extends {
  responses: {
    200: {
      content: {
        'application/json': infer Data;
      };
    };
  };
}
  ? Data
  : never;

// Helper type to extract request body
type GetRequestBody<
  Path extends keyof paths,
  Method extends keyof paths[Path]
> = paths[Path][Method] extends {
  requestBody: {
    content: {
      'application/json': infer Body;
    };
  };
}
  ? Body
  : never;

// Helper type to extract query parameters
type GetQueryParams<
  Path extends keyof paths,
  Method extends keyof paths[Path]
> = paths[Path][Method] extends {
  parameters: {
    query?: infer Query;
  };
}
  ? Query
  : never;

// Export helper types
export type { GetResponseData, GetRequestBody, GetQueryParams };

// Common response types (once we parse the full schema)
export type Card = components['schemas']['Card'] extends object
  ? components['schemas']['Card']
  : any;
export type Set = components['schemas']['Set'] extends object ? components['schemas']['Set'] : any;
export type Collection = components['schemas']['Collection'] extends object
  ? components['schemas']['Collection']
  : any;
export type Manufacturer = components['schemas']['Manufacturer'] extends object
  ? components['schemas']['Manufacturer']
  : any;
export type Release = components['schemas']['Release'] extends object
  ? components['schemas']['Release']
  : any;

// Pagination types
export interface PaginationParams {
  limit?: number;
  offset?: number;
  sort?: string;
  order?: 'asc' | 'desc';
}

// Filter types
export interface CardFilterParams extends PaginationParams {
  year?: number;
  manufacturer?: string;
  set?: string;
  player?: string;
  team?: string;
  parallel?: string;
  attributes?: string[];
}

// Image upload types
export type ImageUpload = Blob | File | Buffer | ArrayBuffer | Uint8Array;

// API Response wrapper type
export interface ApiResponse<T> {
  data?: T;
  error?: string;
  message?: string;
  status: number;
  ok: boolean;
}

// Collection operation types
export interface CreateCollectionData {
  name: string;
  description?: string;
  isPublic?: boolean;
}

export interface AddCardToCollectionData {
  cardId: string;
  quantity?: number;
  condition?: string;
  notes?: string;
  purchasePrice?: number;
  purchaseDate?: string;
}

// Feedback types
export interface GeneralFeedback {
  type: 'bug' | 'feature' | 'improvement' | 'other';
  title: string;
  description: string;
  email?: string;
}

export interface CardFeedback {
  type: 'incorrect' | 'missing' | 'duplicate' | 'other';
  description: string;
  suggestedCorrection?: string;
}

// AI Query types
export interface AIQueryRequest {
  question: string;
  context?: string;
  maxResults?: number;
}

// Card Identification types
export type CardIdentificationResponse = GetResponseData<'/v1/identify/card', 'post'>;
export type CardIdentificationBySegmentResponse = GetResponseData<
  '/v1/identify/card/{segment}',
  'post'
>;

// Card Detection (presence check) types
export type CardDetectionResponse = GetResponseData<'/v1/detect/card', 'post'>;

// Catalog search types
export type CatalogSearchResponse = GetResponseData<'/v1/catalog/search', 'get'>;
export type SearchResult = components['schemas']['SearchResult'];

// Grading/slab detection types (from identify responses)
export type SlabGradingDetail = components['schemas']['SlabGradingDetail'];
export type SlabCompany = components['schemas']['SlabCompany'];
export type SlabGrade = components['schemas']['SlabGrade'];
export type SlabQualifier = components['schemas']['SlabQualifier'];
export type SlabAutoGrade = components['schemas']['SlabAutoGrade'];
export type SlabSubgrades = components['schemas']['SlabSubgrades'];
export type SlabGradeScore = components['schemas']['SlabGradeScore'];

// Server advisory message type (from identify/detect responses)
export type ServerMessage = components['schemas']['ServerMessage'];

// Pricing types (completed sales data)
export type PricingResponse = components['schemas']['PricingResponse'];
export type PricingRecord = components['schemas']['PricingRecord'];
export type BulkPricingResponse = components['schemas']['BulkPricingResponse'];
export type BulkPricingResult = components['schemas']['BulkPricingResult'];

// Pricing time series types (candlestick rollups, v4.0.0)
export type TimeseriesResponse = components['schemas']['TimeseriesResponse'];
export type TimeseriesQueryEcho = components['schemas']['TimeseriesQueryEcho'];
export type RawTimeseriesSection = components['schemas']['RawTimeseriesSection'];
export type TimeseriesCompanyGroup = components['schemas']['TimeseriesCompanyGroup'];
export type TimeseriesGradeGroup = components['schemas']['TimeseriesGradeGroup'];
export type TimeseriesTypeTotals = components['schemas']['TimeseriesTypeTotals'];
export type CandlePeriod = components['schemas']['CandlePeriod'];
export type CandleStats = components['schemas']['CandleStats'];

// Marketplace types (active listings)
export type MarketplaceResponse = components['schemas']['MarketplaceResponse'];
export type MarketplaceRecord = components['schemas']['MarketplaceRecord'];

// Pricing & marketplace search types (free-text title search, v3.7.0)
export type PricingSearchResponse = components['schemas']['PricingSearchResponse'];
export type PricingSearchRecord = components['schemas']['PricingSearchRecord'];
export type PricingSearchQueryEcho = components['schemas']['PricingSearchQueryEcho'];
export type MarketplaceSearchResponse = components['schemas']['MarketplaceSearchResponse'];
export type MarketplaceSearchRecord = components['schemas']['MarketplaceSearchRecord'];
export type MarketplaceSearchQueryEcho = components['schemas']['MarketplaceSearchQueryEcho'];
// Shared search sub-types (used by both pricing and marketplace search)
export type SearchMatchedCard = components['schemas']['SearchMatchedCard'];
export type SearchGrade = components['schemas']['SearchGrade'];
export type SearchMeta = components['schemas']['SearchMeta'];

// Feedback types (v4.0.0) — review status on submitted feedback
export type FeedbackResponse = components['schemas']['FeedbackResponse'];
export type FeedbackStatus = FeedbackResponse['status'];

// Field catalog types (v3.4.2) — flexible card metadata system
export type FieldValue = components['schemas']['FieldValue'];
export type FieldValues = components['schemas']['FieldValues'];
/** Alternative card match (full card record). Only present on Medium/Low confidence detections. */
export type CardSuggestion = components['schemas']['CardSuggestion'];
/** Ranked parallel candidate on identification detections (beta, v4.0.0) */
export type ParallelSuggestion = components['schemas']['ParallelSuggestion'];
export type Field = components['schemas']['Field'];
export type FieldSummary = components['schemas']['FieldSummary'];
export type DetailedFieldResponse = components['schemas']['DetailedFieldResponse'];
export type PaginatedFieldsResponse = components['schemas']['PaginatedFieldsResponse'];
export type FieldsResponse = GetResponseData<'/v1/catalog/fields', 'get'>;

// Release calendar types (v3.4.2)
export type ReleaseCalendarEntry = components['schemas']['ReleaseCalendarEntry'];
export type PaginatedReleaseCalendarResponse =
  components['schemas']['PaginatedReleaseCalendarResponse'];
export type ReleaseCalendarResponse = GetResponseData<'/v1/release-calendar/', 'get'>;

// Population report types (v3.5.1)
export type CardPopulationResponse = components['schemas']['CardPopulationResponse'];
export type SetPopulationResponse = components['schemas']['SetPopulationResponse'];
export type ReleasePopulationResponse = components['schemas']['ReleasePopulationResponse'];
export type PopulationGradeEntry = components['schemas']['PopulationGradeEntry'];
export type PopulationGradingType = components['schemas']['PopulationGradingType'];
export type VariantGradingCompanyPopulation =
  components['schemas']['VariantGradingCompanyPopulation'];
export type CardBasePopulation = components['schemas']['CardBasePopulation'];
export type CardParallelPopulation = components['schemas']['CardParallelPopulation'];
export type AggregatedGradingCompanyPopulation =
  components['schemas']['AggregatedGradingCompanyPopulation'];
export type ReleaseSetRollup = components['schemas']['ReleaseSetRollup'];
export type ReleaseGradingCompanyPopulation =
  components['schemas']['ReleaseGradingCompanyPopulation'];

// Identifiable set pre-flight types (v3.6.0)
export type IdentifiableSet = components['schemas']['IdentifiableSet'];
export type IdentifiableSetsResponse = components['schemas']['IdentifiableSetsResponse'];
export type SetIdentifiableResponse = components['schemas']['SetIdentifiableResponse'];

// CardMagic types (v4.1.0)
export type CardMagicProcessParams = NonNullable<
  paths['/v1/cardmagic/process']['post']['parameters']['query']
>;

/** Metadata about a CardMagic response, read from its headers by `getCardMagicInfo()` */
export interface CardMagicInfo {
  /** Response content type: "image/jpeg", "image/png", or "application/zip" */
  contentType: string;
  /** True when the body is a zip archive (two or more cards, or corners requested) */
  isZip: boolean;
  /** Number of cards found in the photo (X-CardMagic-Count) */
  count?: number;
  /** Single image only: width in pixels, padding included (X-CardMagic-Width) */
  width?: number;
  /** Single image only: height in pixels, padding included (X-CardMagic-Height) */
  height?: number;
  /** Single image only: what the image shows, "card" or "slab" (X-CardMagic-Subject) */
  subject?: string;
  /**
   * Single image of a slabbed card only: the grading company, "psa", "tag", "cgc", "sgc",
   * "beckett", or "other" (X-CardMagic-Grader)
   */
  grader?: string;
  /**
   * Single image only, when `graded: 'slab'` returned the card instead of its slab:
   * "cut_off" (slab runs off the photo) or "unsupported_slab" (X-CardMagic-Fallback)
   */
  fallback?: string;
}

// Image types shared by collection cards and inventory items (v5.0.0)
export type ImageRole = components['schemas']['ImageRole'];
export type ImageSource = components['schemas']['ImageSource'];
export type CollectionCardImage = components['schemas']['CollectionCardImage'];
export type CollectionCardImagesResponse = components['schemas']['CollectionCardImagesResponse'];

// Business and inventory types (v5.0.0)
export type Business = components['schemas']['Business'];
export type PaginatedBusinessesResponse = components['schemas']['PaginatedBusinessesResponse'];
export type Inventory = components['schemas']['Inventory'];
export type PaginatedInventoriesResponse = components['schemas']['PaginatedInventoriesResponse'];
export type InventoryLocation = components['schemas']['InventoryLocation'];
export type PaginatedInventoryLocationsResponse =
  components['schemas']['PaginatedInventoryLocationsResponse'];
export type InventoryCardSummary = components['schemas']['InventoryCardSummary'];
export type InventoryItem = components['schemas']['InventoryItem'];
export type PaginatedInventoryItemsResponse =
  components['schemas']['PaginatedInventoryItemsResponse'];
export type InventoryItemReceiveResult = components['schemas']['InventoryItemReceiveResult'];
export type BulkAddInventoryItemsResult = components['schemas']['BulkAddInventoryItemsResult'];
export type SplitInventoryItemResult = components['schemas']['SplitInventoryItemResult'];
export type TransferInventoryItemResult = components['schemas']['TransferInventoryItemResult'];
export type InventoryItemImage = components['schemas']['InventoryItemImage'];
export type InventoryItemImagesResponse = components['schemas']['InventoryItemImagesResponse'];
export type GradingSendResult = components['schemas']['GradingSendResult'];
export type GradingReturnResponse = components['schemas']['GradingReturnResponse'];
export type InventorySale = components['schemas']['InventorySale'];
export type InventorySaleResult = components['schemas']['InventorySaleResult'];
export type ReverseInventorySaleResult = components['schemas']['ReverseInventorySaleResult'];
export type PaginatedInventorySalesResponse =
  components['schemas']['PaginatedInventorySalesResponse'];
export type InventoryMovement = components['schemas']['InventoryMovement'];
export type PaginatedInventoryMovementsResponse =
  components['schemas']['PaginatedInventoryMovementsResponse'];
export type InventorySku = components['schemas']['InventorySku'];
export type PaginatedInventorySkusResponse =
  components['schemas']['PaginatedInventorySkusResponse'];
export type InventoryOnHandRow = components['schemas']['InventoryOnHandRow'];
export type PaginatedInventoryOnHandResponse =
  components['schemas']['PaginatedInventoryOnHandResponse'];
export type InventoryValue = components['schemas']['InventoryValue'];
export type InventoryValueByCurrency = components['schemas']['InventoryValueByCurrency'];
export type InventoryCostValue = components['schemas']['InventoryCostValue'];
export type RawCondition = components['schemas']['RawCondition'];
export type RawConditionList = components['schemas']['RawConditionList'];

// Inventory request bodies (v5.0.0)
export type CreateBusinessInput = components['schemas']['CreateBusinessInput'];
export type UpdateBusinessInput = components['schemas']['UpdateBusinessInput'];
export type CreateInventoryInput = components['schemas']['CreateInventoryInput'];
export type UpdateInventoryInput = components['schemas']['UpdateInventoryInput'];
export type CreateInventoryLocationInput = components['schemas']['CreateInventoryLocationInput'];
export type UpdateInventoryLocationInput = components['schemas']['UpdateInventoryLocationInput'];
export type CreateInventoryItemInput = components['schemas']['CreateInventoryItemInput'];
export type UpdateInventoryItemInput = components['schemas']['UpdateInventoryItemInput'];
export type BulkInventoryItemRowInput = components['schemas']['BulkInventoryItemRowInput'];
export type BulkAddInventoryItemsInput = components['schemas']['BulkAddInventoryItemsInput'];
export type RemoveInventoryStockInput = components['schemas']['RemoveInventoryStockInput'];
export type SplitInventoryItemInput = components['schemas']['SplitInventoryItemInput'];
export type TransferInventoryItemInput = components['schemas']['TransferInventoryItemInput'];
export type GradingSendInput = components['schemas']['GradingSendInput'];
export type GradingReturnInput = components['schemas']['GradingReturnInput'];
export type GradingReturnGradedResultInput =
  components['schemas']['GradingReturnGradedResultInput'];
export type GradingReturnUngradedResultInput =
  components['schemas']['GradingReturnUngradedResultInput'];
export type CreateInventorySaleInput = components['schemas']['CreateInventorySaleInput'];
export type ReverseInventorySaleInput = components['schemas']['ReverseInventorySaleInput'];
export type UpdateInventorySkuInput = components['schemas']['UpdateInventorySkuInput'];

// Listing types (v5.0.0)
export type ListingDestination = components['schemas']['ListingDestination'];
export type ListingDestinationSettingField =
  components['schemas']['ListingDestinationSettingField'];
export type ListingDestinationLimits = components['schemas']['ListingDestinationLimits'];
export type ListListingDestinationsResponse =
  components['schemas']['ListListingDestinationsResponse'];
export type ListingPreview = components['schemas']['ListingPreview'];
export type ListingPreviewDestination = components['schemas']['ListingPreviewDestination'];
export type ListingSuggestions = components['schemas']['ListingSuggestions'];
export type ListingSuggestionEntry = components['schemas']['ListingSuggestionEntry'];
export type ListingsResponse = components['schemas']['ListingsResponse'];
export type ListingDestinationResult = components['schemas']['ListingDestinationResult'];
export type ListingDestinationError = components['schemas']['ListingDestinationError'];
export type ListingIssue = components['schemas']['ListingIssue'];
export type ListingCardSummary = components['schemas']['ListingCardSummary'];
export type ListingRecord = components['schemas']['ListingRecord'];
export type ListListingsResponse = components['schemas']['ListListingsResponse'];
export type ManageListingResponse = components['schemas']['ManageListingResponse'];
export type MarketplaceListingState = components['schemas']['MarketplaceListingState'];

// Listing request bodies (v5.0.0)
export type CreateListingsInput = components['schemas']['CreateListingsInput'];
export type PreviewListingInput = components['schemas']['PreviewListingInput'];
export type UpdateListingInput = components['schemas']['UpdateListingInput'];
export type ListingTokenRequestInput = components['schemas']['ListingTokenRequestInput'];
export type ListingCardInput = components['schemas']['ListingCardInput'];
export type ListingDetailsInput = components['schemas']['ListingDetailsInput'];
export type ListingDestinationRequestInput =
  components['schemas']['ListingDestinationRequestInput'];
export type ListingPreviewDestinationRequestInput =
  components['schemas']['ListingPreviewDestinationRequestInput'];

/** The fields sent with an image for a collection card or inventory item (v5.0.0) */
export type ImageUploadDetails = Omit<components['schemas']['AddInventoryItemImageInput'], 'image'>;

/** Options for the inventory methods that change stock (v5.0.0) */
export interface IdempotencyOptions {
  /**
   * A key of your own (1 to 255 characters, such as a UUID) that makes a retry safe. Sending the
   * same request with the same key within 24 hours returns the first answer instead of applying
   * the change again; another request with that key is refused (409).
   */
  idempotencyKey?: string;
}

export interface CardDetection {
  confidence: 'High' | 'Medium' | 'Low';
  card: DetectedCard;
  grading?: {
    confidence: 'High' | 'Medium' | 'Low';
    company: {
      id?: string;
      name: string;
    };
    grade?: {
      id?: string;
      value?: string;
      condition?: string;
    };
    qualifier?: {
      id?: string;
      code: string;
    };
    autoGrade?: {
      id?: string;
      value?: string;
      condition?: string;
    };
    /** Certification number read from the slab label. Absent when it could not be read. */
    certNumber?: string;
    /** Subgrades printed on BGS/BVG and HGA-style labels. Present only when all four were read. */
    subgrades?: SlabSubgrades;
    /** Second numeric grade printed beside the 10-point grade (SGC 100-point, TAG 1000-point) */
    gradeScore?: SlabGradeScore;
    /** Beckett label tier. New values may be added. */
    labelTier?: 'black' | 'gold';
    /** Beckett sub-brand printed on the label. New values may be added. */
    subBrand?: 'BGS' | 'BVG' | 'BCCG';
    /** True when the label carries CGC's error/variation designation. Absence does not mean false. */
    errorCard?: boolean;
    /** Card-information lines printed on the label. Raw, unverified OCR: treat as untrusted text. */
    labelText?: string[];
  };
  /**
   * Front-to-back position of this card among all cards found in the image, like CSS z-index:
   * 0 is the card closest to the camera, -1 the next one back, and so on. The ranking covers
   * every card found, so when the closest card is not among the detections (for example, its
   * confidence was too low), the highest value returned is -1 or lower. Omitted when unavailable.
   */
  zIndex?: number;
}

export interface DetectedCard {
  id?: string;
  segmentId?: string;
  releaseId?: string;
  setId?: string;
  year?: string;
  manufacturer?: string;
  releaseName?: string;
  setName?: string;
  name?: string;
  number?: string;
  description?: string;
  /** Print run for numbered cards (e.g., 25 for a /25 card) */
  numberedTo?: number;
  attributes?: string[];
  /** UUID of the parent card when this card is a variation */
  variationOf?: string;
  /** Key-value field properties (e.g., HP, Rarity, Artist). Omitted when the card has no fields. */
  fields?: FieldValue[];
  /**
   * (beta) Possible parallels for this card, best match first, each with an optional
   * `confidence` tier. Ranking and confidence are independent: a later entry may carry a
   * higher confidence than an earlier one. Omitted when there is no parallel evidence.
   */
  parallelSuggestions?: ParallelSuggestion[];
  /**
   * Alternative card matches, best match first. Each entry is a full card record with the
   * same fields as `card`. Only present when the detection confidence is Medium or Low.
   */
  suggestions?: CardSuggestion[];
}

// Server advisory message (e.g., image quality warnings)
export interface ServerMessageInfo {
  type: 'info' | 'warning';
  message: string;
}

// Utility type for easier access to the identification result
export interface IdentifyResult {
  success: boolean;
  requestId: string;
  detections?: CardDetection[];
  /**
   * Number of cards found in the image, whether or not they were identified. Never less than
   * `identifiedCount`. Present on unsuccessful identifications too. Omitted when unavailable.
   */
  detectedCount?: number;
  /**
   * Number of detections whose `card` was matched to the catalog (exact or set-level).
   * Detections with an empty `card`, such as an unidentified slabbed card, are not counted.
   */
  identifiedCount?: number;
  processingTime?: number;
  messages?: ServerMessageInfo[];
}

// Detailed parallel response from GET /v1/catalog/parallels/{id}
export type DetailedParallel = components['schemas']['DetailedParallelResponse'];

// Parallel variant information attached to cards in catalog responses
export interface CardParallel {
  /** Unique identifier for the parallel type (UUID) */
  id: string;
  /** Name of the parallel variant (e.g., "Gold Refractor", "Black Prizm") */
  name: string;
  /** Limited print run number for numbered parallels (e.g., 50 for /50) */
  numberedTo?: number;
}

// Export all generated types
export type { paths, components } from './generated/types.js';
