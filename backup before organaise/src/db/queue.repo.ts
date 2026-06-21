export const addToQueue = async (db: any, item: any) => {
  await db.runAsync(
    `INSERT INTO sync_queue 
    (id, type, endpoint, method, payload, file_paths, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      item.id,
      item.type,
      item.endpoint,
      item.method,
      item.payload,
      item.file_paths,
      "pending",
      new Date().toISOString(),
    ]
  );
};

export const getPendingQueue = async (db: any) => {
  return await db.getAllAsync(
    "SELECT * FROM sync_queue WHERE status != 'synced'"
  );
};