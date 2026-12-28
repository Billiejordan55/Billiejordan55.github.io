// Counts something per key and time window. True while it is within the limit.
export async function within(db, key, max, seconds, now = Date.now()) {
  const slot = Math.floor(now / 1000 / seconds) * seconds;
  const row = await db.prepare('INSERT INTO tally (key, slot, n) VALUES (?, ?, 1) ON CONFLICT (key, slot) DO UPDATE SET n = n + 1 RETURNING n').bind(key, slot).first();
  return row.n <= max;
}
