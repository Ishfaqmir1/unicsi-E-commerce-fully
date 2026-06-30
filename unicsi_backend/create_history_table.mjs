import "dotenv/config";
import sequelize from "./src/config/database.js";

(async () => {
  try {
    await sequelize.authenticate();
    console.log("Connected!");
    await sequelize.query(`CREATE TABLE IF NOT EXISTS report_download_history (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      supplier_id VARCHAR(255) NOT NULL,
      report_type VARCHAR(20) NOT NULL CHECK (report_type IN ('sales','gst','aggregated')),
      start_date DATE,
      end_date DATE,
      file_name VARCHAR(255) NOT NULL,
      downloaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
    console.log("Table report_download_history created!");
    await sequelize.close();
  } catch (e) {
    console.error("Error:", e.message);
    process.exit(1);
  }
})();
