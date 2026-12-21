import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createAppServer } from '../src/app.js';
import { DATA_FILE, PUBLIC_DIR } from '../src/config.js';

describe('AYMIST Node.js web app', () => {
  let server;
  let baseUrl;

  before(async () => {
    server = createAppServer({ dataFile: DATA_FILE, publicDir: PUBLIC_DIR });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('serves the storefront HTML and static assets with security headers', async () => {
    const home = await fetch(`${baseUrl}/`);
    assert.equal(home.status, 200);
    assert.match(home.headers.get('content-type'), /text\/html/);
    assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(home.headers.get('x-frame-options'), 'DENY');
    const html = await home.text();
    assert.match(html, /AYMIST/);
    assert.match(html, /\/js\/app\.js/);

    const css = await fetch(`${baseUrl}/css/style.css`);
    assert.equal(css.status, 200);
    assert.match(css.headers.get('content-type'), /text\/css/);

    const js = await fetch(`${baseUrl}/js/app.js`);
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type'), /text\/javascript/);

    const img = await fetch(`${baseUrl}/images/img-8a4784da.png`);
    assert.equal(img.status, 200);
    assert.equal(img.headers.get('content-type'), 'image/png');
  });

  it('blocks path traversal attempts', async () => {
    const res = await fetch(`${baseUrl}/%2e%2e/data/products.json`);
    assert.ok(res.status === 403 || res.status === 404);
    const body = await res.text();
    assert.doesNotMatch(body, /whatsappNumber/);
  });

  it('responds to /api/health, /api/config, and /api/categories', async () => {
    const health = await fetch(`${baseUrl}/api/health`);
    assert.equal(health.status, 200);
    const healthData = await health.json();
    assert.equal(healthData.status, 'ok');

    const config = await fetch(`${baseUrl}/api/config`);
    assert.equal(config.status, 200);
    const configData = await config.json();
    assert.equal(configData.store.name, 'AYMIST');
    assert.equal(configData.store.currency, 'INR');

    const cats = await fetch(`${baseUrl}/api/categories`);
    assert.equal(cats.status, 200);
    const catsData = await cats.json();
    assert.deepEqual(catsData.categories, ['Odor Control', 'Perfume', 'Skin Care']);
  });

  it('filters products by category and search query', async () => {
    const allRes = await fetch(`${baseUrl}/api/products`);
    const allData = await allRes.json();
    assert.equal(allRes.status, 200);
    assert.equal(allData.total, 6);

    const perfumeRes = await fetch(`${baseUrl}/api/products?category=Perfume`);
    const perfumeData = await perfumeRes.json();
    assert.equal(perfumeData.total, 3);
    assert.ok(perfumeData.products.every((p) => p.cat === 'Perfume'));

    const searchRes = await fetch(`${baseUrl}/api/products?q=oud`);
    const searchData = await searchRes.json();
    assert.equal(searchData.total, 1);
    assert.equal(searchData.products[0].id, 'oud');
  });

  it('returns single product or 404', async () => {
    const okRes = await fetch(`${baseUrl}/api/products/spray`);
    assert.equal(okRes.status, 200);
    const okData = await okRes.json();
    assert.equal(okData.product.name, 'Odor Control Body Spray');

    const missRes = await fetch(`${baseUrl}/api/products/does-not-exist`);
    assert.equal(missRes.status, 404);
  });

  it('builds WhatsApp orders and validates payloads', async () => {
    const orderRes = await fetch(`${baseUrl}/api/orders/whatsapp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [
          { id: 'spray', qty: 2 },
          { id: 'haze', qty: 1 },
        ],
        name: 'Asha',
        address: 'Jodhpur',
      }),
    });
    assert.equal(orderRes.status, 200);
    const order = await orderRes.json();
    assert.equal(order.total, null);
    assert.match(order.url, /^https:\/\/wa\.me\/916375864957\?text=/);
    assert.match(order.message, /Odor Control Body Spray × 2/);
    assert.match(order.message, /Name: Asha/);

    const badQty = await fetch(`${baseUrl}/api/orders/whatsapp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: [{ id: 'spray', qty: 0 }] }),
    });
    assert.equal(badQty.status, 400);

    const unknownItem = await fetch(`${baseUrl}/api/orders/whatsapp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: [{ id: 'unknown', qty: 1 }] }),
    });
    assert.equal(unknownItem.status, 404);

    const wrongMethod = await fetch(`${baseUrl}/api/orders/whatsapp`);
    assert.equal(wrongMethod.status, 405);
  });

  it('computes authoritative totals when product prices are set', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aymist-test-'));
    const tmpCatalog = path.join(tmpDir, 'products.json');
    const source = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    source.products = source.products.map((p) =>
      p.id === 'spray' ? { ...p, price: 249 } : p.id === 'haze' ? { ...p, price: 499 } : p
    );
    fs.writeFileSync(tmpCatalog, JSON.stringify(source));

    const pricedServer = createAppServer({ dataFile: tmpCatalog, publicDir: PUBLIC_DIR });
    await new Promise((resolve) => pricedServer.listen(0, '127.0.0.1', resolve));
    const pricedUrl = `http://127.0.0.1:${pricedServer.address().port}`;

    try {
      const res = await fetch(`${pricedUrl}/api/orders/whatsapp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [
            { id: 'spray', qty: 2 },
            { id: 'haze', qty: 1 },
          ],
        }),
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.total, 997);
      assert.match(data.message, /Total: ₹997/);
    } finally {
      await new Promise((resolve) => pricedServer.close(resolve));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('returns 404 for unknown pages and API routes', async () => {
    const api404 = await fetch(`${baseUrl}/api/unknown`);
    assert.equal(api404.status, 404);
    const apiBody = await api404.json();
    assert.ok(apiBody.error);

    const page404 = await fetch(`${baseUrl}/no-such-page`);
    assert.equal(page404.status, 404);
    assert.match(await page404.text(), /Page not found/);
  });
});
