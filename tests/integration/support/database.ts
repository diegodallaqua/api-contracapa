/** The tests erase the whole database, so a mistake here must not reach real data. */
export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL;

  if (!url) throw new Error('Set TEST_DATABASE_URL to run the integration tests.');
  if (!URL.parse(url)?.pathname.includes('test')) {
    throw new Error('The database in TEST_DATABASE_URL must have "test" in its name.');
  }

  return url;
}
