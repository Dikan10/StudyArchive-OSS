// Usage: npm run admin:create -- admin@example.com
//        (asks for the password in the terminal without showing it; use this one for a real database)
//    or: npm run admin:create -- admin@example.com "a-long-password"
//
// This is needed once, for the first administrator. After that, an administrator adds the others on the website.
import { hashPassword } from '../auth.js';
import { pool, query } from '../db.js';

const [email, passwordArg] = process.argv.slice(2);
if (!email) {
  console.error('Usage: npm run admin:create -- <email> [password]');
  process.exit(1);
}

/**
 * Reads one line from the terminal without showing what is typed. An Enter with nothing typed is ignored: it is a stray
 * line end from an earlier question, or pressed too early, and an empty password is never valid anyway.
 */
function askHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const { stdin, stdout } = process;
    if (!stdin.isTTY) {
      reject(new Error('There is no terminal to ask in. Give the password as the second argument instead.'));
      return;
    }
    stdout.write(question);
    let value = '';
    const finish = (): void => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write('\n');
    };
    const onData = (chunk: string): void => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          if (value.length === 0) continue;
          finish();
          resolve(value);
          return;
        }
        if (ch === '\u0003') { finish(); reject(new Error('Cancelled.')); return; } // Ctrl+C
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1); // backspace
        else if (ch >= ' ') value += ch; // ignore other control characters (arrow keys and the like)
      }
    };
    stdin.setEncoding('utf8');
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on('data', onData);
  });
}

let password = passwordArg ?? '';
try {
  // Three tries, so one slip (too short, or the two did not match) does not mean starting the whole command again.
  for (let attempt = 0; !password && attempt < 3; attempt++) {
    const first = await askHidden('Password (at least 12 characters, not shown): ');
    if (first.length < 12) {
      console.error('That is too short. Use at least 12 characters.');
      continue;
    }
    if ((await askHidden('Type it again: ')) !== first) {
      console.error('The two did not match. Try again.');
      continue;
    }
    password = first;
  }
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
if (!password) {
  console.error('No password was set. Nothing was saved.');
  process.exit(1);
}
if (password.length < 12) {
  console.error('Use a password of at least 12 characters.');
  process.exit(1);
}

// The first account becomes the owner, the only administrator who can add the others on the website. When an owner
// exists already, a new account is an ordinary administrator. Setting the password of an account that already exists
// also ends the sessions opened before it, switches the account on and leaves its role as it was.
await query(
  `insert into admins (email, password_hash, role)
   values ($1, $2, case when exists (select 1 from admins where role = 'owner') then 'admin' else 'owner' end)
   on conflict (email) do update set password_hash = excluded.password_hash, is_active = true, password_changed_at = $3`,
  [email.trim().toLowerCase(), await hashPassword(password), new Date()],
);
console.log(`Admin account ready: ${email.trim().toLowerCase()}`);
await pool.end();
