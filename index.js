const mysql = require('mysql2/promise');

require('dotenv').config();

const SOURCE_CONFIG = {
  host: process.env.SOURCE_HOST,
  user: process.env.SOURCE_USER,
  password: process.env.SOURCE_PASSWORD,
  database: process.env.SOURCE_DATABASE,
  port: Number(process.env.SOURCE_PORT)
};

const TARGET_CONFIG = {
  host: process.env.TARGET_HOST,
  user: process.env.TARGET_USER,
  password: process.env.TARGET_PASSWORD,
  database: process.env.TARGET_DATABASE,
  port: Number(process.env.TARGET_PORT)
};

async function migrateTable(source, target, tableName) {
  console.log(`\n🔄 Starting migration for table: ${tableName}`);

  // Get CREATE TABLE statement
  const [[{ 'Create Table': createStmt }]] = await source.query(`SHOW CREATE TABLE \`${tableName}\``);

  // Fix quotes for compatibility with target MySQL (replace " with `)
  const fixedCreateStmt = createStmt.replace(/"/g, '`');

  // Drop and recreate table in target
  await target.query(`DROP TABLE IF EXISTS \`${tableName}\``);
  await target.query(fixedCreateStmt);
  console.log(`✅ Table structure created for ${tableName}`);

  // Fetch all rows
  const [rows] = await source.query(`SELECT * FROM \`${tableName}\``);

  if (rows.length > 0) {
    const keys = Object.keys(rows[0]);
    const placeholders = keys.map(() => '?').join(', ');
    const insertSQL = `INSERT INTO \`${tableName}\` (${keys.join(', ')}) VALUES (${placeholders})`;

    const insertPromises = rows.map(row =>
      target.query(insertSQL, Object.values(row))
    );

    // Insert all rows in parallel (be cautious with large tables)
    await Promise.all(insertPromises);
    console.log(`✅ Data migrated for table: ${tableName} (${rows.length} rows)`);
  } else {
    console.log(`⚠ Table ${tableName} is empty, skipping data migration`);
  }
}

async function migrate() {
  const source = await mysql.createConnection(SOURCE_CONFIG);
  const target = await mysql.createConnection(TARGET_CONFIG);

  const [tables] = await source.query(`SHOW TABLES`);
  const tableKey = `Tables_in_${SOURCE_CONFIG.database}`;
  const tableNames = tables.map(row => row[tableKey]);

  // Run all table migrations in parallel
  await Promise.all(
    tableNames.map(tableName => migrateTable(source, target, tableName))
  );

  await source.end();
  await target.end();

  console.log(`\n🎉 All tables migrated from ${SOURCE_CONFIG.host} to ${TARGET_CONFIG.host}`);
}

migrate().catch(err => console.error('❌ Error:', err));
