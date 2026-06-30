# UNICSI Backend — Developer Guide

## Tech Stack

| Layer          | Technology         |
| -------------- | ------------------ |
| Runtime        | Node.js v20+       |
| Framework      | Express.js v5      |
| Frontend (SSR) | Next.js + React.js |
| Database       | PostgreSQL         |
| ORM            | Sequelize v6       |
| File Storage   | AWS S3             |
| Auth           | JWT + bcrypt       |

---

## ⚠️ Module System (VERY IMPORTANT)

This project uses:

* ✅ **ES Modules (ESM)** for application code (`import/export`)
* ⚠️ **CommonJS** for Sequelize CLI (migrations, seeders, config)

### 🚨 Rule:

| File Type        | Extension | Syntax            |
| ---------------- | --------- | ----------------- |
| App code         | `.js`     | `import / export` |
| Migrations       | `.cjs`    | `module.exports`  |
| Seeders          | `.cjs`    | `module.exports`  |
| Sequelize config | `.cjs`    | `module.exports`  |

> Sequelize CLI does NOT support ESM. Using `.js` for migrations will break.

---

## Project Structure

```
unicsi_backend/
├── .sequelizerc
├── .env
├── package.json
└── src/
    ├── config/
    │   ├── database.js     ← ESM (used by app)
    │   ├── database.cjs    ← CommonJS (used by Sequelize CLI)
    ├── migrations/         ← ⚠️ MUST be .cjs files
    ├── models/
    ├── controllers/
    ├── routes/
    ├── services/
    └── server.js
```

---

## Getting Started

```bash
git clone https://github.com/Bitsandgigs/Unicsi_backend.git
cd unicsi_backend
npm install
cp .env.example .env
npm run migrate
npm run dev
```

---

## Available Scripts

| Command                           | Description                   |
| --------------------------------- | ----------------------------- |
| `npm run dev`                     | Start dev server              |
| `npm run start`                   | Run migrations + start server |
| `npm run migrate`                 | Run migrations                |
| `npm run migrate:undo`            | Undo last migration           |
| `npm run migrate:generate <name>` | Generate migration            |

---

## ⭐ Migrations (CRITICAL SECTION)

### 🚨 Golden Rules

* Never modify DB manually
* Always use migrations
* Never edit a migration after it has run
* Always write `down()` function

---

## 🔥 IMPORTANT: Migration Workflow (ESM Fix)

### Step 1: Generate migration

```bash
npm run migrate:generate add-velocity-warehouse-id
```

### Step 2: Convert to `.cjs`

```bash
mv src/migrations/*add-velocity-warehouse-id.js \
   src/migrations/*add-velocity-warehouse-id.cjs
```

---

### Step 3: Use CommonJS syntax

```js
'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('warehouses', 'velocity_warehouse_id', {
      type: Sequelize.STRING,
      allowNull: true,
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('warehouses', 'velocity_warehouse_id');
  },
};
```

---

## ⚠️ Common Migration Errors

### ❌ Error: `require() of ES Module not supported`

👉 Cause: Migration file is `.js`
👉 Fix: Rename to `.cjs`

---

### ❌ Error: `Unexpected token export`

👉 Cause: Using `export` in `.cjs`
👉 Fix: Use `module.exports`

---

### ❌ Error: `column does not exist`

👉 Cause: Migration not created or not run
👉 Fix:

```bash
npm run migrate
```

---

## 🔍 Debugging DB Issues

### Check columns:

```sql
\d warehouses;
```

### Check migration status:

```bash
npx sequelize-cli db:migrate:status
```

---

## ⚡ Dev Shortcut (Use Carefully)

```js
await sequelize.sync({ alter: true });
```

✔ Auto adds missing columns
❌ Never use in production

---

## Migration Naming Convention

```bash
# ✅ Good
add-gst-number-to-suppliers
create-orders-table
remove-temp-token-from-users

# ❌ Bad
update-db
fix-issue
changes
```

---

## Git Workflow

```bash
git checkout -b feature/add-warehouse-field

npm run migrate:generate add-velocity-warehouse-id
# rename to .cjs
# edit file

npm run migrate

git add src/migrations/*.cjs
git commit -m "feat: add velocity warehouse id"
git push
```

---

## 🚀 Production

```json
"start": "sequelize-cli db:migrate && node src/server.js"
```

✔ Migrations auto-run on deploy
✔ No manual DB changes

---

## 🧠 Final Rule

> Models define structure
> Migrations apply structure

---

## 👨‍💻 Team Note

If you see ANY of these errors:

* `require() of ES Module`
* `Unexpected token export`

👉 It means migration file is wrong format.

Fix:

1. Rename `.js → .cjs`
2. Replace `export` with `module.exports`

---
