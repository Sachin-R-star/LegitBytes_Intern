const config = require('./config');
const { pool } = require('./db/pool');
const { migrate } = require('../db/migrate');
const { recoverStaleScans } = require('./services/scanQueue');
const { createApp } = require('./app');

async function start() {
  try {
    await pool.query('SELECT 1');
    console.log('Connected to PostgreSQL.');

    if (process.env.AUTO_MIGRATE !== 'false') {
      await migrate();
    }

    await recoverStaleScans();
  } catch (err) {
    console.error('Failed to initialize PostgreSQL:', err.message);
    process.exit(1);
  }

  const app = createApp();
  app.listen(config.port, () => {
    console.log(`CodeScan API listening on http://localhost:${config.port}`);
  });
}

start();
