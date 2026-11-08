# MinuRaamatupidamine — paigaldus (tehniline)

See dokument katab **tehnilise** tootmisseviimise. See ei asenda raamatupidaja ega juriidilist/andmekaitse ülevaatust.

## Eeldused
- Node.js >= 20
- Privaatne host (Windows Server / Windows 11 / Linux) või usaldusväärne sisevõrk
- HTTPS reverse proxy (Caddy / Nginx / IIS)
- Varundatav kettakoht DB + `uploads/` jaoks

## 1. Seadistus
1. Kopeeri `.env.example` → `.env` (ära commiti `.env`).
2. Sea vähemalt:
   - `SESSION_SECRET` — pikk juhuslik string
   - `NODE_ENV=production`
   - `TRUST_PROXY=1` (kui proxy taga)
   - `HTTPS=1` (kui HTTPS proxy taga; secure küpsised)
   - vajadusel `PORT`, `MR_DB_PATH`
3. Paigalda: `npm install --omit=dev` (või `npm ci` lukufailiga).
4. Algseadistus (ainult esmakordselt/testi): `npm run init-db` ja seejärel **vaheta parool** `/account`.

## 2. Käivitamine
- Käsitsi/test: `npm start`
- **PM2** (soovitus): `pm2 start ecosystem.config.cjs` → `pm2 save`
- **Windows teenus:** NSSM või Task Scheduler; töökaust `D:\programmid\MinuRaamatupidamine`, käsk `node src/server.js`.

Kontroll:
- `GET /health` → `{"ok":true,...}`
- `/login` avaneb HTTPS-i kaudu.

## 3. HTTPS reverse proxy
- Rakendus kuulab vaikimisi `127.0.0.1:3000`/`localhost:3000` (hoia see mitteavalikuna).
- Vaata `Caddyfile.example`.
- Proxy peab edastama `X-Forwarded-*` päiseid; sea `TRUST_PROXY=1`.
- Piira ligipääsu (VPN/IP allowlist/autentimine).

## 4. Varundus ja taaste
- `scripts/backup-db.ps1` — ajasta (nt Task Scheduler). **Peata rakendus enne varukoopiat** (sql.js hoiab olekut mälus).
- `scripts/restore-db.ps1` — **ainult testitud protseduuriga**; eelnev DB salvestatakse `.pre-restore` koopiana.
- Varunda ka `uploads/`.

## 5. Turva miinimum enne pärisandmeid
- [ ] Tugev `SESSION_SECRET` + vahetatud admini parool
- [ ] Ainult HTTPS, ligipääs piiratud
- [ ] Varukoopia + taastamistest tehtud
- [ ] `node --check src/server.js`, `node src/smoke-test.js` OK
- [ ] Raamatupidaja ja Eesti nõuete/GDPR ülevaatus tehtud

Vaata täielikku nimekirja: `GO-LIVE-CHECKLIST.md`.
