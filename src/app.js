import http from 'node:http';
import express from 'express';
import {
  buildWhatsAppOrder,
  filterProducts,
  findProductById,
  getCategories,
  loadCatalog,
} from './catalog.js';
import { DATA_FILE, PUBLIC_DIR } from './config.js';

const NOT_FOUND_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>404 | AYMIST</title>
  <link rel="stylesheet" href="/css/style.css">
</head>
<body>
  <section style="text-align:center;padding:120px 5%">
    <h2>Page not found</h2>
    <p class="lead">The page you are looking for does not exist.</p>
    <a class="btn" href="/">Back to home</a>
  </section>
</body>
</html>`;

export function createApp({ dataFile = DATA_FILE, publicDir = PUBLIC_DIR } = {}) {
  const app = express();
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '64kb' }));

  const methodNotAllowed = (req, res) => {
    res.status(405).json({ error: 'Method not allowed' });
  };

  app.route('/api/health')
    .get((req, res) => {
      res.set('Cache-Control', 'no-store').json({
        status: 'ok',
        timestamp: new Date().toISOString(),
      });
    })
    .all(methodNotAllowed);

  app.route('/api/config')
    .get((req, res) => {
      const catalog = loadCatalog(dataFile);
      res.set('Cache-Control', 'no-store').json({ store: catalog.store });
    })
    .all(methodNotAllowed);

  app.route('/api/categories')
    .get((req, res) => {
      const catalog = loadCatalog(dataFile);
      res.set('Cache-Control', 'no-store').json({ categories: getCategories(catalog) });
    })
    .all(methodNotAllowed);

  app.route('/api/products')
    .get((req, res) => {
      const catalog = loadCatalog(dataFile);
      const category = typeof req.query.category === 'string' ? req.query.category : '';
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const products = filterProducts(catalog, { category, q });
      res.set('Cache-Control', 'no-store').json({ products, total: products.length });
    })
    .all(methodNotAllowed);

  app.route('/api/products/:id')
    .get((req, res) => {
      const catalog = loadCatalog(dataFile);
      const product = findProductById(catalog, req.params.id);
      if (!product) {
        res.status(404).json({ error: 'Product not found' });
        return;
      }
      res.set('Cache-Control', 'no-store').json({ product });
    })
    .all(methodNotAllowed);

  app.route('/api/orders/whatsapp')
    .post((req, res) => {
      const catalog = loadCatalog(dataFile);
      const order = buildWhatsAppOrder(catalog, req.body || {});
      res.set('Cache-Control', 'no-store').json(order);
    })
    .all(methodNotAllowed);

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  app.use(
    express.static(publicDir, {
      dotfiles: 'ignore',
      maxAge: '1h',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        } else if (/\.(png|jpe?g|webp|gif|svg|ico|woff2?)$/i.test(filePath)) {
          res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
        }
      },
    })
  );

  app.use((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.status(405).type('text/plain').send('Method Not Allowed');
      return;
    }
    res.status(404).type('text/html').send(NOT_FOUND_HTML);
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    const statusCode = Number(err && (err.statusCode || err.status)) || 500;
    const isJsonParseError = err && err.type === 'entity.parse.failed';
    const message = isJsonParseError
      ? 'Invalid JSON body.'
      : statusCode >= 500
        ? 'Internal server error'
        : err.message;

    if (statusCode >= 500) {
      console.error('[server error]', err);
    }

    if (res.headersSent) {
      res.end();
      return;
    }
    res.status(statusCode).json({ error: message });
  });

  return app;
}

export function createAppServer(options) {
  return http.createServer(createApp(options));
}
