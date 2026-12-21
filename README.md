# AYMIST Web Application (Node.js)

Storefront for **AYMIST Personal Care**, converted from a static HTML/CSS/JS site into a Node.js + Express web application with a JSON-backed REST API.

## Requirements

- Node.js `>= 18`

## Getting Started

```bash
# Install dependencies
npm install

# Start the server
npm start

# Start with auto-reload during development
npm run dev

# Validate catalog, check syntax, and build production bundle into dist/
npm run build

# Run the automated test suite
npm test
```

By default the app runs at `http://127.0.0.1:3000`. Configure using environment variables (see `.env.example`):

- `PORT` (default: `3000`)
- `HOST` (default: `127.0.0.1`)

## Project Structure

```text
aymist_website/
├── server.js              # HTTP server entry point & graceful shutdown
├── package.json           # Scripts and project metadata (ES modules)
├── data/
│   └── products.json      # Store config, product catalog, and prices
├── scripts/
│   └── build.js           # Validates catalog & syntax, creates dist/ build
├── src/
│   ├── app.js             # Express app, API routes, static serving & security headers
│   ├── catalog.js         # Catalog loader (mtime-cached), filters & WhatsApp order builder
│   └── config.js          # Paths, HOST and PORT configuration
├── public/
│   ├── index.html         # Storefront UI
│   ├── css/style.css      # Stylesheet
│   ├── js/app.js          # Frontend script consuming /api/*
│   └── images/            # Product and banner images
└── test/
    └── server.test.js     # Integration tests (node:test)
```

## Updating Products & Prices

Edit [`data/products.json`](data/products.json). Changes are picked up automatically on the next request without restarting the server.

- Set `"price": 199` (any number `> 0`) to show a price like `₹199` and calculate cart totals.
- Set `"price": 0` to display **Price on request**.

## API Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Server health check |
| `GET` | `/api/config` | Public store contact & currency settings |
| `GET` | `/api/categories` | Unique product categories |
| `GET` | `/api/products?category=&q=` | List/filter products by category and search term |
| `GET` | `/api/products/:id` | Get single product details |
| `POST` | `/api/orders/whatsapp` | Validate cart items against catalog and return WhatsApp order URL |
