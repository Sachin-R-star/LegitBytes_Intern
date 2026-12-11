const { Pool } = require('pg');
const config = require('../config');

const requiresSsl =
  process.env.DATABASE_SSL === 'true' ||
  /sslmode=require|neon\.tech|supabase|render\.com/i.test(config.databaseUrl);

let activePool = new Pool({
  connectionString: config.databaseUrl,
  ...(requiresSsl ? { ssl: { rejectUnauthorized: false } } : {}),
});

function getPool() {
  return activePool;
}

function setPool(customPool) {
  activePool = customPool;
}

async function query(text, params) {
  return activePool.query(text, params);
}

const poolProxy = {
  query: (...args) => activePool.query(...args),
  connect: (...args) => activePool.connect(...args),
  end: (...args) => activePool.end(...args),
};

module.exports = {
  pool: poolProxy,
  getPool,
  setPool,
  query,
};
