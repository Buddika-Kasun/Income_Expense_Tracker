#!/usr/bin/env bash
set -euo pipefail

# Start the app immediately so Vercel can connect to the port
echo "==> Starting application ..."
exec "$@" &
APP_PID=$!

# Now do the slow database setup in the background
echo "==> Waiting for Postgres ..."
ATTEMPTS=0
until pg_isready -h "${SQL_HOST}" -p "${SQL_PORT:-5432}" -U "${SQL_ADMIN_USER}" -d "${SQL_DB_NAME}" >/dev/null 2>&1; do
  ATTEMPTS=$((ATTEMPTS + 1))
  if [ "$ATTEMPTS" -ge 30 ]; then
    echo "ERROR: Postgres not reachable after 30 attempts" >&2
    exit 1
  fi
  sleep 2
done
echo "==> Postgres is reachable."

echo "==> Applying Drizzle migrations ..."
/app/node_modules/.bin/drizzle-kit migrate --config src/db/drizzle.config.ts

echo "==> Checking if seed is needed ..."
NEEDS_SEED=$(psql "postgresql://${SQL_ADMIN_USER}:${SQL_ADMIN_PASSWORD}@${SQL_HOST}:${SQL_PORT:-5432}/${SQL_DB_NAME}" -tAc "SELECT CASE WHEN to_regclass('public.users') IS NULL THEN 'yes' WHEN (SELECT count(*) FROM users) = 0 THEN 'yes' ELSE 'no' END;")

if [ "${NEEDS_SEED}" = "yes" ]; then
  echo "==> No users found — running initial seed ..."
  tsx -e "
    import('dotenv/config');
    import('./src/db/index.ts').then(async ({ db }) => {
      const { users } = await import('./src/db/schema.ts');
      const { ensureUserWorkspaceSeeded } = await import('./src/db/seed.ts');
      const existing = await db.select({ id: users.id }).from(users).limit(1);
      let userId;
      if (existing.length === 0) {
        const inserted = await db.insert(users).values({
          uid: 'bootstrap',
          email: process.env.ADMIN_EMAILS?.split(',')[0] || 'admin@example.com',
          name: 'Bootstrap Admin',
          avatarUrl: '',
          isAdminClaimed: true,
        }).returning({ id: users.id });
        userId = inserted[0].id;
        console.log('Created bootstrap admin user id=' + userId);
      } else {
        userId = existing[0].id;
      }
      await ensureUserWorkspaceSeeded(userId);
      console.log('Seed complete for user ' + userId);
      process.exit(0);
    }).catch((e) => { console.error(e); process.exit(1); });
  "
else
  echo "==> Users already exist — skipping seed."
fi

# Keep the container alive by waiting on the server process
wait $APP_PID
