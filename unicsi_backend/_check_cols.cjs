require('dotenv').config();
const { Sequelize } = require('sequelize');
const config = require('./src/config/database.cjs');
const seq = new Sequelize(config.development);
seq.query("SELECT column_name FROM information_schema.columns WHERE table_name='shopify_orders' AND column_name LIKE '%price%'")
  .then(([r]) => { console.log('Price columns:', r.map(x=>x.column_name)); return seq.close(); })
  .catch(e => { console.error(e.message); seq.close(); });
