import { Sequelize } from "sequelize";
import dotenv from "dotenv";



dotenv.config();

const parseIntegerEnv = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  if (Number.isFinite(parsed) && parsed >= 0) {
    return parsed;
  }
  return fallback;
};

const poolMax = parseIntegerEnv(process.env.DB_POOL_MAX, 5);
const poolMin = Math.min(parseIntegerEnv(process.env.DB_POOL_MIN, 1), poolMax);
const poolAcquireMs = parseIntegerEnv(process.env.DB_POOL_ACQUIRE_MS, 60000);
const poolIdleMs = parseIntegerEnv(process.env.DB_POOL_IDLE_MS, 10000);
const poolEvictMs = parseIntegerEnv(process.env.DB_POOL_EVICT_MS, 1000);

const sequelize = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASSWORD,
  {
    host: process.env.DB_HOST,
    dialect: "postgres",
    port: process.env.DB_PORT,
    dialectOptions: {
      ssl: {
        require: true,
        rejectUnauthorized: false,
      },
      connectTimeoutMS: 30000,
    },
    pool: {
      max: poolMax,
      min: poolMin,
      acquire: poolAcquireMs,
      idle: poolIdleMs,
      evict: poolEvictMs,
    },
    retry: {
      max: 3,
    },
    logging: false,
  }
);

export const connectDB = async (retries = 3) => {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await sequelize.authenticate();
      console.log("✅ PostgreSQL connected successfully!");
      return;
    } catch (error) {
      console.error(`❌ DB connection attempt ${attempt}/${retries} failed:`, error.message);
      if (attempt === retries) {
        console.error("❌ All DB connection attempts exhausted. Exiting.");
        process.exit(1);
      }
      // Wait before retry (5s, 10s)
      const delay = attempt * 5000;
      console.log(`   Retrying in ${delay / 1000}s...`);
      await new Promise((r) => setTimeout(r, delay));
    }
  }
};

export default sequelize;


// import { Sequelize } from "sequelize";
// import dotenv from "dotenv";

// dotenv.config();

// console.log(process.env.DB_NAME)

// const sequelize = new Sequelize(
//   process.env.DB_NAME,
//   process.env.DB_USER,
//   process.env.DB_PASSWORD,
//   {
//     host: process.env.DB_HOST,
//     dialect: "postgres",
//     port: process.env.DB_PORT,
//     // dialectOptions: {
//     //   ssl: {
//     //     require: true,
//     //     rejectUnauthorized: false, // Render requires this to avoid self-signed certificate errors
//     //   },
//     // },
//     logging: false,
//   }
// );

// export const connectDB = async () => {
//   try {
//     await sequelize.authenticate();
//     console.log("✅ PostgreSQL connected successfully!");
//   } catch (error) {
//     console.error("❌ Database connection failed:", error.message);
//     process.exit(1);
//   }
// };

// export default sequelize;

