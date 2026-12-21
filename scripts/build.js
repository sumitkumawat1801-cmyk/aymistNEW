import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_FILE = path.join(ROOT, 'data', 'products.json');

function validateCatalog() {
  const raw = fs.readFileSync(DATA_FILE, 'utf8');
  const catalog = JSON.parse(raw);

  if (!catalog || !catalog.store || !catalog.store.name) {
    throw new Error('data/products.json is missing required "store.name".');
  }
  if (!Array.isArray(catalog.products) || catalog.products.length === 0) {
    throw new Error('data/products.json must contain a non-empty "products" array.');
  }

  const seenIds = new Set();
  for (const product of catalog.products) {
    if (!product.id || !product.name || !product.cat) {
      throw new Error(`Product is missing required id/name/cat: ${JSON.stringify(product)}`);
    }
    if (seenIds.has(product.id)) {
      throw new Error(`Duplicate product id found: "${product.id}"`);
    }
    seenIds.add(product.id);

    const price = Number(product.price);
    if (!Number.isFinite(price) || price < 0) {
      throw new Error(`Invalid price for product "${product.id}": ${product.price}`);
    }

    if (!Array.isArray(product.img) || product.img.length === 0) {
      throw new Error(`Product "${product.id}" must include at least one image.`);
    }

    for (const imgPath of product.img) {
      const relativeImg = imgPath.replace(/^\/+/, '');
      const fullPath = path.join(PUBLIC_DIR, relativeImg);
      if (!fs.existsSync(fullPath)) {
        throw new Error(`Missing image "${imgPath}" referenced by product "${product.id}".`);
      }
    }
  }

  return catalog;
}

function checkSyntax(filePaths) {
  for (const file of filePaths) {
    execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
  }
}

function countFilesAndBytes(dir) {
  let files = 0;
  let bytes = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = countFilesAndBytes(full);
      files += sub.files;
      bytes += sub.bytes;
    } else {
      files += 1;
      bytes += fs.statSync(full).size;
    }
  }
  return { files, bytes };
}

function main() {
  const started = Date.now();
  console.log('Building AYMIST web application...');

  const catalog = validateCatalog();
  console.log(`✔ Validated catalog (${catalog.products.length} products, all images present)`);

  const jsFilesToCheck = [
    path.join(ROOT, 'server.js'),
    ...fs
      .readdirSync(path.join(ROOT, 'src'))
      .filter((f) => f.endsWith('.js'))
      .map((f) => path.join(ROOT, 'src', f)),
    path.join(PUBLIC_DIR, 'js', 'app.js'),
  ];
  checkSyntax(jsFilesToCheck);
  console.log(`✔ Syntax check passed (${jsFilesToCheck.length} JS files)`);

  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  fs.cpSync(path.join(ROOT, 'server.js'), path.join(DIST, 'server.js'));
  fs.cpSync(path.join(ROOT, 'src'), path.join(DIST, 'src'), { recursive: true });
  fs.cpSync(path.join(ROOT, 'data'), path.join(DIST, 'data'), { recursive: true });
  fs.cpSync(PUBLIC_DIR, path.join(DIST, 'public'), { recursive: true });

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const distPkg = {
    name: pkg.name,
    version: pkg.version,
    description: pkg.description,
    type: pkg.type,
    main: pkg.main,
    scripts: {
      start: 'node server.js',
    },
    engines: pkg.engines,
    dependencies: pkg.dependencies,
    private: true,
  };
  fs.writeFileSync(path.join(DIST, 'package.json'), JSON.stringify(distPkg, null, 2) + '\n');

  const { files, bytes } = countFilesAndBytes(DIST);
  const mb = (bytes / (1024 * 1024)).toFixed(2);
  console.log(`✔ Production build written to dist/ (${files} files, ${mb} MB) in ${Date.now() - started}ms`);
}

main();
