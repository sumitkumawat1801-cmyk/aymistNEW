import { createAppServer } from './src/app.js';
import { HOST, PORT } from './src/config.js';

const server = createAppServer();

server.listen(PORT, HOST, () => {
  console.log(`AYMIST web app running at http://${HOST}:${PORT}`);
});

function shutdown(signal) {
  console.log(`\nReceived ${signal}, shutting down gracefully...`);
  server.close((err) => {
    if (err) {
      console.error('Error during shutdown:', err);
      process.exit(1);
    }
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
