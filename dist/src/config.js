import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '..');
export const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
export const DATA_FILE = path.join(ROOT_DIR, 'data', 'products.json');

export const HOST = process.env.HOST || '127.0.0.1';
export const PORT = Number.parseInt(process.env.PORT || '3000', 10);
