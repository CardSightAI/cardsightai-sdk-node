import { test, before, after } from 'node:test';
import assert from 'node:assert';
import { createServer } from 'node:http';
import { init, CardSightAIError } from '../dist/esm/index.js';

// Runs the businesses, inventory, listings and collection card image methods against a
// local server and checks the request each one sends, so it needs no API key.
// The image download methods (binary responses) are covered in images.test.js.

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

let server;
let client;
let lastRequest;

before(async () => {
  server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    lastRequest = {
      method: req.method,
      url: req.url,
      headers: req.headers,
      body: Buffer.concat(chunks)
    };

    if (req.url.includes('linked')) {
      res.writeHead(409, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({ error: 'End the listings first', code: 'INVENTORY_HAS_LINKED_LISTINGS' })
      );
    } else if (req.method === 'DELETE') {
      res.writeHead(204);
      res.end();
    } else {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ requestId: 'request-1' }));
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  client = init({ apiKey: 'test-key', baseUrl: `http://127.0.0.1:${server.address().port}` });
});

after(() => {
  server.close();
});

const KEY = { idempotencyKey: 'key-1' };
const REASON = { reason: 'Duplicate', actorReference: 'user-1' };
const REASON_QUERY = '?reason=Duplicate&actorReference=user-1';
const TOKEN = { access_token: 'seller-token' };
const ITEM = '/v1/inventory/inv-1/items/item-1';

// [method name, call, HTTP method, URL, JSON body (undefined when none is sent)]
const requests = [
  // Businesses
  [
    'businesses.list',
    (c) => c.businesses.list({ limit: 10 }),
    'GET',
    '/v1/businesses?limit=10'
  ],
  [
    'businesses.create',
    (c) => c.businesses.create({ name: 'Shop' }),
    'POST',
    '/v1/businesses',
    { name: 'Shop' }
  ],
  ['businesses.get', (c) => c.businesses.get('biz-1'), 'GET', '/v1/businesses/biz-1'],
  [
    'businesses.update',
    (c) => c.businesses.update('biz-1', { name: 'New' }),
    'PUT',
    '/v1/businesses/biz-1',
    { name: 'New' }
  ],
  [
    'businesses.delete',
    (c) => c.businesses.delete('biz-1', REASON),
    'DELETE',
    `/v1/businesses/biz-1${REASON_QUERY}`
  ],
  [
    'businesses.items',
    (c) => c.businesses.items('biz-1', { referenceCode: 'A1' }),
    'GET',
    '/v1/businesses/biz-1/items?referenceCode=A1'
  ],
  [
    'businesses.onHand',
    (c) => c.businesses.onHand('biz-1', { groupBy: 'condition' }),
    'GET',
    '/v1/businesses/biz-1/on-hand?groupBy=condition'
  ],
  ['businesses.value', (c) => c.businesses.value('biz-1'), 'GET', '/v1/businesses/biz-1/value'],
  [
    'businesses.movements',
    (c) => c.businesses.movements('biz-1', { itemId: 'item-1' }),
    'GET',
    '/v1/businesses/biz-1/movements?itemId=item-1'
  ],
  [
    'businesses.sales',
    (c) => c.businesses.sales('biz-1', { includeReversed: false }),
    'GET',
    '/v1/businesses/biz-1/sales?includeReversed=false'
  ],
  [
    'businesses.skus.list',
    (c) => c.businesses.skus.list('biz-1', { code: 'SKU1' }),
    'GET',
    '/v1/businesses/biz-1/skus?code=SKU1'
  ],
  [
    'businesses.skus.update',
    (c) => c.businesses.skus.update('biz-1', 'sku-1', { code: 'SKU2' }),
    'PUT',
    '/v1/businesses/biz-1/skus/sku-1',
    { code: 'SKU2' }
  ],

  // Inventory
  [
    'inventory.rawConditions',
    (c) => c.inventory.rawConditions(),
    'GET',
    '/v1/inventory/raw-conditions'
  ],
  [
    'inventory.list',
    (c) => c.inventory.list({ businessId: 'biz-1' }),
    'GET',
    '/v1/inventory?businessId=biz-1'
  ],
  [
    'inventory.create',
    (c) => c.inventory.create({ businessId: 'biz-1', name: 'Main' }),
    'POST',
    '/v1/inventory',
    { businessId: 'biz-1', name: 'Main' }
  ],
  ['inventory.get', (c) => c.inventory.get('inv-1'), 'GET', '/v1/inventory/inv-1'],
  [
    'inventory.update',
    (c) => c.inventory.update('inv-1', { name: 'Back room' }),
    'PUT',
    '/v1/inventory/inv-1',
    { name: 'Back room' }
  ],
  [
    'inventory.delete',
    (c) => c.inventory.delete('inv-1', REASON),
    'DELETE',
    `/v1/inventory/inv-1${REASON_QUERY}`
  ],
  [
    'inventory.onHand',
    (c) => c.inventory.onHand('inv-1', { setId: 'set-1' }),
    'GET',
    '/v1/inventory/inv-1/on-hand?setId=set-1'
  ],
  ['inventory.value', (c) => c.inventory.value('inv-1'), 'GET', '/v1/inventory/inv-1/value'],
  [
    'inventory.movements',
    (c) => c.inventory.movements('inv-1', { limit: 5 }),
    'GET',
    '/v1/inventory/inv-1/movements?limit=5'
  ],

  // Locations
  [
    'inventory.locations.list',
    (c) => c.inventory.locations.list('inv-1', { offset: 25 }),
    'GET',
    '/v1/inventory/inv-1/locations?offset=25'
  ],
  [
    'inventory.locations.create',
    (c) => c.inventory.locations.create('inv-1', { name: 'Case' }),
    'POST',
    '/v1/inventory/inv-1/locations',
    { name: 'Case' }
  ],
  [
    'inventory.locations.update',
    (c) => c.inventory.locations.update('inv-1', 'loc-1', { name: 'Vault' }),
    'PUT',
    '/v1/inventory/inv-1/locations/loc-1',
    { name: 'Vault' }
  ],
  [
    'inventory.locations.delete',
    (c) => c.inventory.locations.delete('inv-1', 'loc-1', REASON),
    'DELETE',
    `/v1/inventory/inv-1/locations/loc-1${REASON_QUERY}`
  ],

  // Items
  [
    'inventory.items.list',
    (c) => c.inventory.items.list('inv-1', { graded: 'true', sort: 'unitCost' }),
    'GET',
    '/v1/inventory/inv-1/items?graded=true&sort=unitCost'
  ],
  ['inventory.items.get', (c) => c.inventory.items.get('inv-1', 'item-1'), 'GET', ITEM],
  [
    'inventory.items.delete',
    (c) => c.inventory.items.delete('inv-1', 'item-1', REASON),
    'DELETE',
    `${ITEM}${REASON_QUERY}`
  ],
  [
    'inventory.items.movements',
    (c) => c.inventory.items.movements('inv-1', 'item-1', { limit: 5 }),
    'GET',
    `${ITEM}/movements?limit=5`
  ],
  [
    'inventory.items.images.list',
    (c) => c.inventory.items.images.list('inv-1', 'item-1'),
    'GET',
    `${ITEM}/images`
  ],
  [
    'inventory.items.images.update',
    (c) => c.inventory.items.images.update('inv-1', 'item-1', 'img-1', { position: 2 }),
    'PATCH',
    `${ITEM}/images/img-1`,
    { position: 2 }
  ],
  [
    'inventory.items.images.delete',
    (c) => c.inventory.items.images.delete('inv-1', 'item-1', 'img-1'),
    'DELETE',
    `${ITEM}/images/img-1`
  ],
  [
    'inventory.items.sales.list',
    (c) => c.inventory.items.sales.list('inv-1', 'item-1', { channel: 'ebay' }),
    'GET',
    `${ITEM}/sales?channel=ebay`
  ],
  [
    'inventory.sales.list',
    (c) => c.inventory.sales.list('inv-1', { from: '2026-12-01' }),
    'GET',
    '/v1/inventory/inv-1/sales?from=2026-12-01'
  ],

  // Listings
  [
    'listings.destinations',
    (c) => c.listings.destinations(),
    'GET',
    '/v1/listings/destinations'
  ],
  [
    'listings.preview',
    (c) => c.listings.preview({ collection_card_id: 'card-1', price: 20, destinations: [] }),
    'POST',
    '/v1/listings/preview',
    { collection_card_id: 'card-1', price: 20, destinations: [] }
  ],
  [
    'listings.create',
    (c) => c.listings.create({ collection_card_id: 'card-1', price: 20, destinations: [] }),
    'POST',
    '/v1/listings',
    { collection_card_id: 'card-1', price: 20, destinations: [] }
  ],
  [
    'listings.list',
    (c) => c.listings.list({ inventory_item_id: 'item-1', status: 'posted' }),
    'GET',
    '/v1/listings?inventory_item_id=item-1&status=posted'
  ],
  [
    'listings.refreshStatus',
    (c) => c.listings.refreshStatus('listing-1', TOKEN),
    'POST',
    '/v1/listings/listing-1/status',
    TOKEN
  ],
  [
    'listings.update',
    (c) => c.listings.update('listing-1', { ...TOKEN, price: 18 }),
    'PATCH',
    '/v1/listings/listing-1',
    { ...TOKEN, price: 18 }
  ],
  [
    'listings.end',
    (c) => c.listings.end('listing-1', TOKEN),
    'POST',
    '/v1/listings/listing-1/end',
    TOKEN
  ],

  // Collection card images
  [
    'collections.cards.images.list',
    (c) => c.collections.cards.images.list('col-1', 'card-1'),
    'GET',
    '/v1/collection/col-1/cards/card-1/images'
  ],
  [
    'collections.cards.images.update',
    (c) => c.collections.cards.images.update('col-1', 'card-1', 'img-1', { position: 0 }),
    'PATCH',
    '/v1/collection/col-1/cards/card-1/images/img-1',
    { position: 0 }
  ],
  [
    'collections.cards.images.delete',
    (c) => c.collections.cards.images.delete('col-1', 'card-1', 'img-1'),
    'DELETE',
    '/v1/collection/col-1/cards/card-1/images/img-1'
  ]
];

// Writes that take an idempotency key: [method name, call(client, options), HTTP method, URL, body]
const idempotentRequests = [
  [
    'inventory.items.add',
    (c, options) => c.inventory.items.add('inv-1', { cardId: 'card-1', quantity: 2 }, options),
    'POST',
    '/v1/inventory/inv-1/items',
    { cardId: 'card-1', quantity: 2 }
  ],
  [
    'inventory.items.update',
    (c, options) => c.inventory.items.update('inv-1', 'item-1', { askingPrice: '9.99' }, options),
    'PATCH',
    ITEM,
    { askingPrice: '9.99' }
  ],
  [
    'inventory.items.removeStock',
    (c, options) => c.inventory.items.removeStock('inv-1', 'item-1', { quantity: 1 }, options),
    'POST',
    `${ITEM}/remove`,
    { quantity: 1 }
  ],
  [
    'inventory.items.split',
    (c, options) => c.inventory.items.split('inv-1', 'item-1', { quantity: 1 }, options),
    'POST',
    `${ITEM}/split`,
    { quantity: 1 }
  ],
  [
    'inventory.items.transfer',
    (c, options) =>
      c.inventory.items.transfer('inv-1', 'item-1', { toInventoryId: 'inv-2' }, options),
    'POST',
    `${ITEM}/transfer`,
    { toInventoryId: 'inv-2' }
  ],
  [
    'inventory.items.grading.send',
    (c, options) =>
      c.inventory.items.grading.send(
        'inv-1',
        'item-1',
        { gradingCompanyId: 'psa', submissionReference: 'SUB-1' },
        options
      ),
    'POST',
    `${ITEM}/grading/send`,
    { gradingCompanyId: 'psa', submissionReference: 'SUB-1' }
  ],
  [
    'inventory.items.grading.return',
    (c, options) =>
      c.inventory.items.grading.return(
        'inv-1',
        'item-1',
        { results: [{ ungraded: true }] },
        options
      ),
    'POST',
    `${ITEM}/grading/return`,
    { results: [{ ungraded: true }] }
  ],
  [
    'inventory.items.sales.record',
    (c, options) =>
      c.inventory.items.sales.record(
        'inv-1',
        'item-1',
        { quantity: 1, soldPrice: '25.00', soldDate: '2026-12-17' },
        options
      ),
    'POST',
    `${ITEM}/sales`,
    { quantity: 1, soldPrice: '25.00', soldDate: '2026-12-17' }
  ],
  [
    'inventory.sales.reverse',
    (c, options) => c.inventory.sales.reverse('sale-1', { reason: 'Returned' }, options),
    'POST',
    '/v1/inventory/sales/sale-1/reverse',
    { reason: 'Returned' }
  ]
];

function assertRequest(method, url, body) {
  assert.strictEqual(lastRequest.method, method);
  assert.strictEqual(lastRequest.url, url);
  assert.strictEqual(lastRequest.headers['x-api-key'], 'test-key');
  if (body === undefined) {
    assert.strictEqual(lastRequest.body.length, 0);
    // No body, no content type: a JSON content type with an empty body is a 400 on some servers.
    assert.strictEqual(lastRequest.headers['content-type'], undefined);
  } else {
    assert.deepStrictEqual(JSON.parse(lastRequest.body.toString()), body);
    assert.strictEqual(lastRequest.headers['content-type'], 'application/json');
  }
}

for (const [name, call, method, url, body] of requests) {
  test(`${name} sends ${method} ${url}`, async () => {
    const result = await call(client);
    assertRequest(method, url, body);
    if (method === 'DELETE') {
      assert.strictEqual(result.response.status, 204);
    } else {
      assert.strictEqual(result.data.requestId, 'request-1');
    }
  });
}

for (const [name, call, method, url, body] of idempotentRequests) {
  test(`${name} sends ${method} ${url} with an optional idempotency key`, async () => {
    await call(client, KEY);
    assertRequest(method, url, body);
    assert.strictEqual(lastRequest.headers['idempotency-key'], 'key-1');

    await call(client);
    assertRequest(method, url, body);
    assert.ok(!('idempotency-key' in lastRequest.headers));
  });
}

test('inventory.items.bulkAdd sends the rows with its idempotency key', async () => {
  const body = { items: [{ cardId: 'card-1', quantity: 1 }] };
  await client.inventory.items.bulkAdd('inv-1', body, KEY);
  assertRequest('POST', '/v1/inventory/inv-1/items/bulk', body);
  assert.strictEqual(lastRequest.headers['idempotency-key'], 'key-1');
});

test('inventory.sales.reverse sends an empty object when no details are given', async () => {
  await client.inventory.sales.reverse('sale-1');
  assertRequest('POST', '/v1/inventory/sales/sale-1/reverse', {});
});

test('array filters repeat the query parameter', async () => {
  await client.inventory.movements('inv-1', { type: ['sold', 'removed'] });
  assert.strictEqual(lastRequest.url, '/v1/inventory/inv-1/movements?type=sold&type=removed');

  await client.businesses.items('biz-1', { customField: ['BOX:A12', 'ROW:3'] });
  const query = new URL(lastRequest.url, 'http://localhost').searchParams;
  assert.deepStrictEqual(query.getAll('customField'), ['BOX:A12', 'ROW:3']);
});

const uploads = [
  [
    'inventory.items.images.add',
    (image, details) => client.inventory.items.images.add('inv-1', 'item-1', image, details),
    `${ITEM}/images`
  ],
  [
    'collections.cards.images.add',
    (image, details) => client.collections.cards.images.add('col-1', 'card-1', image, details),
    '/v1/collection/col-1/cards/card-1/images'
  ]
];

async function lastForm() {
  return new Response(lastRequest.body, {
    headers: { 'Content-Type': lastRequest.headers['content-type'] }
  }).formData();
}

for (const [name, call, url] of uploads) {
  test(`${name} uploads the image with its role and source`, async (t) => {
    await t.test('from a Blob', async () => {
      await call(new Blob([JPEG], { type: 'image/jpeg' }), { role: 'front', source: 'cardmagic' });
      assert.strictEqual(lastRequest.method, 'POST');
      assert.strictEqual(lastRequest.url, url);
      const form = await lastForm();
      assert.strictEqual(form.get('role'), 'front');
      assert.strictEqual(form.get('source'), 'cardmagic');
      assert.strictEqual(form.get('image').type, 'image/jpeg');
      assert.deepStrictEqual(Buffer.from(await form.get('image').arrayBuffer()), JPEG);
      // Text fields go before the file, so a streaming parser has read them when the file starts
      assert.deepStrictEqual([...form.keys()], ['role', 'source', 'image']);
    });

    await t.test('from an ArrayBuffer, leaving out a source that is not given', async () => {
      await call(new Uint8Array(JPEG).buffer, { role: 'other' });
      const form = await lastForm();
      assert.deepStrictEqual([...form.keys()], ['role', 'image']);
      assert.deepStrictEqual(Buffer.from(await form.get('image').arrayBuffer()), JPEG);
    });
  });
}

test('an API error carries its message and code', async () => {
  await assert.rejects(
    () => client.inventory.items.delete('inv-1', 'linked-item'),
    (error) => {
      assert.ok(error instanceof CardSightAIError);
      assert.strictEqual(error.status, 409);
      assert.strictEqual(error.message, 'End the listings first');
      assert.strictEqual(error.response.code, 'INVENTORY_HAS_LINKED_LISTINGS');
      return true;
    }
  );
});
