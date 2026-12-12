import * as SQLite from 'expo-sqlite';

export async function openNativeSqliteDatabase(name: string): Promise<SQLite.SQLiteDatabase> {
  return SQLite.openDatabaseAsync(name);
}
