import sequelize from './src/config/database.js';

const [cases] = await sequelize.query(`SELECT awb, reason, status FROM ndr_cases`);
console.log("=== NDR CASES ===");
console.table(cases);

const [notifs] = await sequelize.query(`SELECT user_type, title FROM notifications WHERE type = 'NDR' ORDER BY created_at DESC`);
console.log("\n=== NDR NOTIFICATIONS ===");
console.table(notifs);

process.exit(0);
