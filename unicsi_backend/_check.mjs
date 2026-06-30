import 'dotenv/config';
import seq from './src/config/database.js';
const [r] = await seq.query("SELECT column_name FROM information_schema.columns WHERE table_name='users' ORDER BY ordinal_position");
console.log(r.map(c=>c.column_name).join(', '));
process.exit();
