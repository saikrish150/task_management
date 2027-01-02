import fs from 'node:fs';
import path from 'node:path';

const targetPath = path.join('src', 'environments', 'environment.ts');
fs.mkdirSync(path.dirname(targetPath), { recursive: true });

const allowSignupsRaw = (process.env.ALLOW_SIGNUPS ?? 'false').trim().toLowerCase();
const allowSignups = allowSignupsRaw === 'true' || allowSignupsRaw === '1';

const content = `export const environment = {
  production: true,
  supabaseUrl: ${JSON.stringify(process.env.SUPABASE_URL ?? '')},
  supabaseAnonKey: ${JSON.stringify(process.env.SUPABASE_ANON_KEY ?? '')},
  allowSignups: ${allowSignups},
  ownerEmail: ${JSON.stringify(process.env.OWNER_EMAIL ?? '')}
};
`;

fs.writeFileSync(targetPath, content, 'utf8');
console.log(`Generated ${targetPath} (supabaseUrl set: ${Boolean(process.env.SUPABASE_URL)})`);
