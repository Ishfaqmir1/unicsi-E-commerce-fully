import "dotenv/config";
import sequelize from "./src/config/database.js";

const [results] = await sequelize.query("SELECT email, role FROM users WHERE role='SUPPLIER' LIMIT 3");
console.log(results);
process.exit();
