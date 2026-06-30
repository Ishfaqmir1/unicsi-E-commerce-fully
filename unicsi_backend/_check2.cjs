require('dotenv').config();
const { Sequelize } = require('sequelize');
const config = require('./src/config/database.cjs');
const seq = new Sequelize(config.development);
seq.query("SELECT column_name FROM information_schema.columns WHERE table_name='shopify_orders' AND column_name IN ('supplier_payout','cost_price','platform_margin','dropshipper_margin')")
  .then(([r]) => { console.log('Financial columns:', r.map(x=>x.column_name)); return seq.close(); })
  .catch(e => { console.error(e.message); seq.close(); });
