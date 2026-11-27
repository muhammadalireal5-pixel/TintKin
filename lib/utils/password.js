import { createRequire } from 'node:module';
import bcrypt from 'bcryptjs';

const ARGON_OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

// Loaded lazily through a runtime require with a non-literal specifier so the bundler
// (Turbopack dev on Windows rewrites externals to hashed names it can't resolve) never
// touches it. If the native binding is unavailable, a failure surfaces only when a
// password is actually hashed/verified, instead of crashing every auth route (incl. /api/auth/session).
let argon;
function loadArgon() {
  if (argon !== undefined) return argon;
  try {
    const name = ['@node-rs', 'argon2'].join('/');
    argon = createRequire(`${process.cwd()}/package.json`)(name);
  } catch (err) {
    console.error('[password] @node-rs/argon2 unavailable:', err.message);
    argon = null;
  }
  return argon;
}

export const isArgonHash = (hash) => typeof hash === 'string' && hash.startsWith('$argon2');

export async function hashPassword(password) {
  const a = loadArgon();
  if (a) return a.hash(password, ARGON_OPTIONS);
  return bcrypt.hash(password, 12); // dev fallback; needsRehash() upgrades it later
}

export async function verifyPassword(password, hash) {
  if (typeof hash !== 'string' || !hash) return false;
  if (isArgonHash(hash)) {
    const a = loadArgon();
    if (!a) return false;
    return a.verify(hash, password).catch(() => false);
  }
  return bcrypt.compare(password, hash);
}

export const needsRehash = (hash) => !isArgonHash(hash);
