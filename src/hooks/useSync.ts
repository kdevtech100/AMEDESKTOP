import { useEffect, useState } from 'react';
import { initDB } from '../db';

// ── useSync ───────────────────────────────────────────────
// Mount once in _layout.tsx.
// Responsibility: Initialise the SQLite DB asynchronously and
// return a ready state so the layout can hold the splash screen.
export const useSync = () => {
  const [isDbReady, setIsDbReady] = useState(false);
  const [dbError, setDbError] = useState<Error | null>(null);

  useEffect(() => {
    // We create an internal async function because useEffect itself cannot be async
    const setupDatabase = async () => {
      try {
        await initDB();
        setIsDbReady(true); // DB is fully built and ready!
      } catch (error: any) {
        console.error("Critical Error: Failed to initialize SQLite database.", error);
        setDbError(error);
      }
    };

    setupDatabase();
  }, []);

  return { isDbReady, dbError };
};