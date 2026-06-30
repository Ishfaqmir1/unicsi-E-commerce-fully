import 'dotenv/config';
import sequelize from './src/config/database.js';

const [rows] = await sequelize.query(
  `SELECT column_name FROM information_schema.columns WHERE table_name='supplier_gst_details' ORDER BY ordinal_position`
);
console.log('supplier_gst_details columns:', rows.map(r => r.column_name));
await sequelize.close();
