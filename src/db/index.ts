import * as SQLite from "expo-sqlite";
import { initSchema } from "./schema";

// 1. Hold the database instance in memory
let dbInstance: SQLite.SQLiteDatabase | null = null;

// 2. Create an async getter that components can use
export const getDB = async () => {
  if (dbInstance) return dbInstance;
  
  // PC/Web MUST open the database asynchronously to allow the WASM engine to boot
  dbInstance = await SQLite.openDatabaseAsync("app.db");
  return dbInstance;
};

// 3. Update your initializer to be async
export const initDB = async () => {
  const db = await getDB();
  await initSchema(db);
};