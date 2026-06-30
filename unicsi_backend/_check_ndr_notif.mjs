import sequelize from './src/config/database.js';

const [rows] = await sequelize.query(
  `SELECT notification_id, user_id, user_type, title, type, reference_id, created_at FROM notifications WHERE type = 'NDR' ORDER BY created_at DESC LIMIT 10`
);
console.log(JSON.stringify(rows, null, 2));
process.exit(0);
