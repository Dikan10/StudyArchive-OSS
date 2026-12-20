import { createHmac } from 'node:crypto';
import type { ClientRateLimitInfo, Options, Store } from 'express-rate-limit';
import { config } from './config.js';
import { query, queryOne } from './db.js';

/**
 * Counts requests in the database, so a limit holds across every server instance. On Vercel a new instance can start
 * at any moment and memory is not shared, so counters kept in memory would let someone start over by reaching a fresh
 * instance. The key is a keyed hash of the visitor's address (never the address), and the daily maintenance job removes
 * a counter soon after its window ends.
 */
export class PostgresRateLimitStore implements Store {
  // The counters are shared between instances (express-rate-limit uses this to decide which warnings apply).
  localKeys = false;
  private windowMs = 60_000;

  constructor(private readonly scope: string) {}

  init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  private keyFor(client: string): string {
    const hash = createHmac('sha256', config.anonKeySecret).update(`rate-limit:${client}`).digest('hex').slice(0, 40);
    return `${this.scope}:${hash}`;
  }

  async increment(client: string): Promise<ClientRateLimitInfo> {
    const row = await queryOne<{ hits: number; reset_at: Date }>(
      `insert into rate_limit_hits (key, hits, reset_at) values ($1, 1, now() + ($2::float8 * interval '1 millisecond'))
       on conflict (key) do update set
         hits     = case when rate_limit_hits.reset_at <= now() then 1 else rate_limit_hits.hits + 1 end,
         reset_at = case when rate_limit_hits.reset_at <= now() then now() + ($2::float8 * interval '1 millisecond') else rate_limit_hits.reset_at end
       returning hits, reset_at`,
      [this.keyFor(client), this.windowMs],
    );
    return { totalHits: row!.hits, resetTime: row!.reset_at };
  }

  async decrement(client: string): Promise<void> {
    await query('update rate_limit_hits set hits = greatest(hits - 1, 0) where key = $1', [this.keyFor(client)]);
  }

  async resetKey(client: string): Promise<void> {
    await query('delete from rate_limit_hits where key = $1', [this.keyFor(client)]);
  }
}
