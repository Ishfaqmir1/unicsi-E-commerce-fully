const { Sequelize } = require('sequelize');
const config = require('./src/config/database.cjs');
const env = process.env.NODE_ENV || 'development';
const dbConfig = config[env] || config.development;
const s = new Sequelize(dbConfig.database, dbConfig.username, dbConfig.password, {
  host: dbConfig.host,
  port: dbConfig.port,
  dialect: dbConfig.dialect,
  dialectOptions: dbConfig.dialectOptions,
  logging: false,
});

(async () => {
  const [cols] = await s.query(`SELECT column_name FROM information_schema.columns WHERE table_name='orders' AND column_name IN ('gst_number','gstin','gst') ORDER BY column_name`);
  console.log('GST columns in orders:', cols);
  
  if (cols.length === 0) {
    console.log('Adding gst_number column...');
    await s.query(`ALTER TABLE orders ADD COLUMN gst_number VARCHAR(20)`);
    console.log('Done!');
  }
  await s.close();
})();
