// Staging and production share one Neon project and login, each with its own database on it.
// DATABASE_NAME picks the database; without it the connection string is used as it is.

export function databaseUrl({ DATABASE_URL, DATABASE_NAME } = process.env) {
  if (!DATABASE_URL) throw new Error("DATABASE_URL is not set");
  if (!DATABASE_NAME) return DATABASE_URL;
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(DATABASE_NAME))
    throw new Error("DATABASE_NAME must be lower-case letters, digits and underscores");
  const url = new URL(DATABASE_URL);
  url.pathname = `/${DATABASE_NAME}`;
  return url.toString();
}
