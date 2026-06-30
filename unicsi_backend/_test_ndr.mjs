import db from './src/config/database.js';

// Check NDR status
const [ndr] = await db.query('SELECT ndr_id, status, customer_response, remarks FROM ndr_cases');
console.log('NDR:', JSON.stringify(ndr, null, 2));

// Check notifications
const [notif] = await db.query(`SELECT title, message, user_type FROM notifications WHERE type = 'NDR' ORDER BY created_at DESC LIMIT 5`);
console.log('Notifications:', JSON.stringify(notif, null, 2));

process.exit(0);
