require('dotenv').config();
const fs = require('fs');
const path = require('path');

const problems = [];
const warns = [];

const secret = process.env.SESSION_SECRET || '';
if (!process.env.SESSION_SECRET) problems.push('SESSION_SECRET puudub (.env).');
else if (secret.length < 24 || /muuda|asenda|dev-secret/i.test(secret)) problems.push('SESSION_SECRET on nõrk/vaikeväärtus.');

if (process.env.NODE_ENV !== 'production') warns.push('NODE_ENV ei ole production (tootmises soovitatav).');
if (process.env.NODE_ENV === 'production' && !process.env.TRUST_PROXY) warns.push('TRUST_PROXY puudub (reverse proxy taga sea TRUST_PROXY=1).');
if (process.env.NODE_ENV === 'production' && process.env.TRUST_PROXY && process.env.HTTPS !== '1') warns.push('HTTPS!=1 koos production+proxy (kontrolli secure küpsiste/tootluse vajadust).');

const host = process.env.HOST || '127.0.0.1';
if (host === '0.0.0.0' || host === '::') warns.push('HOST kuulab kõikidel liidestel; reverse proxy taga eelista 127.0.0.1.');

const projectDir = process.cwd();
const dbPath = process.env.MR_DB_PATH ? path.resolve(projectDir, process.env.MR_DB_PATH) : path.join(projectDir, 'data', 'minuraamatupidamine.sqlite');
if (!fs.existsSync(path.dirname(dbPath))) warns.push(`DB kausta pole: ${path.dirname(dbPath)}`);

for (const d of ['data','uploads','logs','backups']) {
  if (!fs.existsSync(path.join(projectDir, d))) warns.push(`Kaust puudub: ${d}/`);
}

console.log('MinuRaamatupidamine prod-check');
console.log('HOST=' + host, 'PORT=' + (process.env.PORT||3000), 'NODE_ENV=' + (process.env.NODE_ENV||'(unset)'), 'TRUST_PROXY=' + (process.env.TRUST_PROXY||'(unset)'), 'HTTPS=' + (process.env.HTTPS||'(unset)'));
if (warns.length) { console.log('\nHoiatused:'); warns.forEach(w=>console.log('- '+w)); }
if (problems.length) { console.log('\nProbleemid:'); problems.forEach(p=>console.log('- '+p)); process.exitCode = 1; }
else { console.log('\nKriitilisi probleeme ei leitud (see ei asenda turva/raamatupidamise ülevaatust).'); }
