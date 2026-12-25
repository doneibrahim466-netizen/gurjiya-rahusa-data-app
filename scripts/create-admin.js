import { getDb } from '../server/db/index.js';
import { hashPassword, generateReferralCode } from '../server/utils/crypto.js';
import { normalizeNigerianPhone } from '../server/utils/phone.js';

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith('--')) {
      const key = argv[i].slice(2);
      out[key] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : 'true';
      i += 1;
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const email = (args.email || process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const password = args.password || process.env.ADMIN_PASSWORD || '';
const name = (args.name || process.env.ADMIN_NAME || 'Gurjiya Admin').trim();
const phone = normalizeNigerianPhone(args.phone || process.env.ADMIN_PHONE || '08030000000') || '08030000000';

if (!email || !password || password.length < 8) {
  console.error('Usage: npm run create-admin -- --email admin@example.com --password "StrongPassword123" --name "Your Name" --phone 08030000000');
  process.exit(1);
}

const db = await getDb();
const existing = await db.findUserByEmail(email);
const password_hash = await hashPassword(password);

if (existing) {
  await db.updateUser(existing.id, { role: 'admin', status: 'active', password_hash, full_name: name, phone });
  console.log(`Updated existing user ${email} to admin role.`);
} else {
  await db.createUser({
    full_name: name,
    email,
    phone,
    password_hash,
    role: 'admin',
    referral_code: generateReferralCode(name)
  });
  console.log(`Created admin account for ${email}.`);
}
