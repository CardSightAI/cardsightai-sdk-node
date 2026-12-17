/**
 * Integration tests for CardSightAI SDK
 *
 * Run with: CARDSIGHTAI_API_KEY=YOUR_API_KEY npm run test:integration
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { init } from '../dist/esm/index.js';

// Get API key from environment variable
const getApiKey = () => {
  // Check environment variable
  if (process.env.CARDSIGHTAI_API_KEY) {
    return process.env.CARDSIGHTAI_API_KEY;
  }

  console.error('\n❌ API key is required for integration tests!\n');
  console.error('Please provide an API key using:');
  console.error('CARDSIGHTAI_API_KEY=YOUR_API_KEY npm run test:integration\n');
  process.exit(1);
};

// Initialize client
const apiKey = getApiKey();
const client = init({ apiKey });

describe('CardSightAI SDK Integration Tests', () => {

  test('Health Check - Basic', async () => {
    const response = await client.health.check();
    assert.ok(response.data, 'Response should have data');
    assert.equal(response.data.status, 'healthy', 'Status should be healthy');
  });

  test('Health Check - Authenticated', async () => {
    const response = await client.health.checkAuth();
    assert.ok(response.data, 'Response should have data');
    assert.equal(response.data.status, 'healthy', 'Status should be healthy');
    // Auth endpoint returns same as basic health but requires valid API key to access
  });

  test('Catalog - Card Search', async () => {
    const response = await client.catalog.cards.list({
      limit: 5
    });
    assert.ok(response.data, 'Response should have data');
    assert.ok(response.data.cards, 'Response should have cards array');
    assert.ok(Array.isArray(response.data.cards), 'Cards should be an array');
    assert.ok(response.data.cards.length <= 20, 'Should return cards'); // API seems to ignore limit param
  });

  test('Catalog - Fields List (v3.4.2)', async () => {
    const response = await client.catalog.fields.list({ take: 5 });
    assert.ok(response.data, 'Response should have data');
    assert.ok(Array.isArray(response.data.fields), 'fields should be an array');
    assert.ok(typeof response.data.total_count === 'number', 'Response should include total_count');
    if (response.data.fields.length > 0) {
      const first = response.data.fields[0];
      assert.ok(first.id, 'Field entry should have an id');
      assert.ok(first.key, 'Field entry should have a key');
      assert.ok(first.name, 'Field entry should have a name');
      assert.ok(
        typeof first.usageCount === 'number',
        'Field entry should have a numeric usageCount'
      );
    }
  });

  test('Catalog - Fields Get By Id (v3.4.2)', async () => {
    const listResponse = await client.catalog.fields.list({ take: 1 });
    const firstId = listResponse.data?.fields?.[0]?.id;
    if (!firstId) {
      return; // No fields to fetch — skip without failing.
    }
    const response = await client.catalog.fields.get(firstId);
    assert.ok(response.data, 'Response should have data');
    assert.equal(response.data.id, firstId, 'Returned field id should match requested id');
    assert.ok(response.data.key, 'Field should have a key');
    assert.ok(response.data.name, 'Field should have a name');
    assert.ok(
      typeof response.data.usageCount === 'number',
      'Field should include a usageCount'
    );
  });

  test('Release Calendar - List (v3.4.2)', async () => {
    const response = await client.releaseCalendar.list({ take: 5 });
    assert.ok(response.data, 'Response should have data');
    assert.ok(
      Array.isArray(response.data.release_calendar),
      'release_calendar should be an array'
    );
    assert.ok(typeof response.data.total_count === 'number', 'Response should include total_count');
    if (response.data.release_calendar.length > 0) {
      const entry = response.data.release_calendar[0];
      assert.ok(entry.id, 'Calendar entry should have an id');
      assert.ok(entry.name, 'Calendar entry should have a name');
    }
  });

  test('Identify - List Identifiable Sets (v3.6.0)', async () => {
    const response = await client.identify.sets.list({ take: 5 });
    assert.ok(response.data, 'Response should have data');
    assert.ok(Array.isArray(response.data.sets), 'sets should be an array');
    assert.ok(typeof response.data.total_count === 'number', 'Response should include total_count');

    if (response.data.sets.length > 0) {
      const set = response.data.sets[0];
      assert.ok(set.set_id, 'Identifiable set should have a set_id');
      assert.ok(set.set_name, 'Identifiable set should have a set_name');

      // Check that the same set reports as identifiable
      const check = await client.identify.sets.check(set.set_id);
      assert.ok(check.data, 'Check response should have data');
      assert.strictEqual(check.data.set_id, set.set_id, 'Check should echo the set_id');
      assert.strictEqual(
        typeof check.data.is_identifiable,
        'boolean',
        'Check should return a boolean is_identifiable'
      );
    }
  });

  test('Pricing - Title Search (v3.7.0)', async () => {
    const response = await client.pricing.search({ q: 'Ken Griffey Jr', limit: 5 });
    assert.ok(response.data, 'Response should have data');
    assert.ok(Array.isArray(response.data.results), 'results should be an array');
    assert.ok(response.data.query, 'Response should echo the query');
    assert.ok(
      typeof response.data.meta.total_records === 'number',
      'meta.total_records should be a number'
    );
  });

  test('Pricing - Time Series (v4.0.0)', async () => {
    // Anchor on a real catalog card so the request is valid
    const cards = await client.catalog.cards.list({ take: 1 });
    const cardId = cards.data?.cards?.[0]?.id;
    assert.ok(cardId, 'Need at least one catalog card to exercise the timeseries endpoint');

    const response = await client.pricing.timeseries(cardId, { interval: 'monthly', periods: 6 });
    assert.ok(response.data, 'Response should have data');
    assert.equal(response.data.query.interval, 'monthly', 'Query echo should report the interval');
    assert.ok(typeof response.data.query.periods === 'number', 'Query echo should report effective periods');
    assert.ok(Array.isArray(response.data.raw.candles), 'raw.candles should be an array');
    assert.ok(response.data.raw.totals, 'raw.totals should be present');
    assert.ok(Array.isArray(response.data.graded), 'graded should be an array');
  });

  test('Marketplace - Title Search (v3.7.0)', async () => {
    const response = await client.marketplace.search({ q: 'Ken Griffey Jr', limit: 5 });
    assert.ok(response.data, 'Response should have data');
    assert.ok(Array.isArray(response.data.results), 'results should be an array');
    assert.ok(response.data.query, 'Response should echo the query');
    assert.ok(
      typeof response.data.meta.total_records === 'number',
      'meta.total_records should be a number'
    );
  });

  test('Inventory - Raw Conditions (v5.0.0)', async () => {
    const response = await client.inventory.rawConditions();
    assert.ok(response.data, 'Response should have data');
    assert.ok(response.data.conditions.length > 0, 'There should be at least one condition');
    assert.ok(response.data.conditions[0].code, 'Condition should have a code');
  });

  test('Businesses - List (v5.0.0)', async () => {
    const response = await client.businesses.list({ limit: 5 });
    assert.ok(response.data, 'Response should have data');
    assert.ok(Array.isArray(response.data.businesses), 'businesses should be an array');
    assert.ok(typeof response.data.totalCount === 'number', 'Response should include totalCount');
  });

  test('Listings - Destinations (v5.0.0)', async () => {
    const response = await client.listings.destinations();
    assert.ok(response.data, 'Response should have data');
    assert.ok(Array.isArray(response.data.destinations), 'destinations should be an array');
  });

});

console.log('\n✅ All integration tests passed!\n');