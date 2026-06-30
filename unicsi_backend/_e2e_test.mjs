import Sequelize from 'sequelize';
const seq = new Sequelize.Sequelize('defaultdb', 'avnadmin', process.env.DB_PASSWORD || 'YOUR_DB_PASSWORD', {
  host: process.env.DB_HOST || 'pg-c9762e5-mohdzaid130399.l.aivencloud.com',
  port: process.env.DB_PORT || 13631,
  dialect: 'postgres',
  dialectOptions: { ssl: { rejectUnauthorized: false } },
  logging: false,
});

const [tables] = await seq.query(`SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename`);
tables.forEach(t => console.log(t.tablename));

const [zaid] = await seq.query(`SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name LIKE '%user%'`);
console.log('USER TABLES:', JSON.stringify(zaid));

await seq.close();
