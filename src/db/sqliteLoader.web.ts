export async function openNativeSqliteDatabase(_name: string): Promise<never> {
  throw new Error('Native SQLite is not used on web; LocalStoreRepository handles web persistence.');
}
