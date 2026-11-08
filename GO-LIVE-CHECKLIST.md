# MinuRaamatupidamine — go-live kontrollnimekiri

> **Hoiatus:** See on prototüüp/demo ühe Eesti käibemaksukohustuslaseta OÜ näitel.  
> **Ära kasuta päris ettevõtte andmeid**, enne kui turvalisus, varundus/taaste, majutus ja raamatupidamis-/õiguslik ülevaatus on tehtud. Rakendus ei väida juriidilist ega raamatupidamislikku vastavust.

## 0. Enne alustamist
- [ ] Töötad eraldi test-/staging andmetega (mitte pärisandmed).
- [ ] `npm audit` üle vaadatud ja teadaolevad riskid käsitletud (0 haavatavust pole garantii).
- [ ] `node src/smoke-test.js` läbib (8/8) puhtas keskkonnas.
- [ ] Viimane kood/vaated on üle kontrollitud (sh `/sales`, `/purchases`, `/cash-bank`, import/sobitamine, aruanded).

## 1. Saladused ja kontod
- [ ] `.env` on loodud `.env.example` põhjal ja **ei ole** versioonihalduses.
- [ ] `SESSION_SECRET` on pikk juhuslik väärtus (nt `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`).
- [ ] Admini parool on vahetatud (`/account`) tugevaks unikaalseks parooliks.
- [ ] `BOOTSTRAP_*` väärtusi ei kasutata päris paroolidena; vajadusel eemalda/ignori pärast esmast seadistust.
- [ ] `.env` ja `data/minuraamatupidamine.sqlite` failiõigused on piiratud (ainult vajalikud kasutajad/protsess).

## 2. HTTPS ja võrk
- [ ] Rakendus on kättesaadav **ainult HTTPS** kaudu.
- [ ] Reverse proxy (soovitus: Caddy / Nginx / IIS) lõpetab TLS-i ja edastab liikluse rakendusele (vaikimisi `http://127.0.0.1:3000`).
- [ ] Tootmises `NODE_ENV=production` ja vajadusel `HTTPS=1` (vt `.env.example`) — secure küpsised.
- [ ] Ligipääs on piiratud: VPN, IP allowlist, või usaldusväärne autentimine proxy tasemel. **Mitte avalik internet ilma lisakaitseta.**
- [ ] Server ei kuula avalikul liidesel otse, kui proxy on ees (eelista `127.0.0.1`).

## 3. Käitamine (Windows näide)
- [ ] Töökaust: `D:\programmid\MinuRaamatupidamine`
- [ ] Käsk: `npm start` (`node src/server.js`), Node >= 20.
- [ ] Protsessihaldus: **NSSM** / Windows Task Scheduler (käivitamine sisselogimisel või teenusena) / **PM2** (`pm2 start src/server.js --name minuraamatupidamine`).
- [ ] Logid suunatud faili/teenuse logisse; vead jälgitavad.
- [ ] Teenus/protsess taaskäivitub pärast serveri restarti.

## 4. Andmebaas ja varundus (`sql.js` / SQLite)
- [ ] DB asukoht teada: vaikimisi `data/minuraamatupidamine.sqlite` või `MR_DB_PATH`.
- [ ] **Automaatne varundus** ajastatud eraldi asukohta (vt `scripts/backup-db.ps1`).
- [ ] Varundatakse ka `uploads/` ja vajadusel ekspordid/dokumendid.
- [ ] **Taastamistest tehtud:** varukoopia põhjal taastamine eraldi testkaustas/protsessiga ja andmete kontroll (`/login`, koondandmed, arved/žurnaal/aruanded).
- [ ] Enne DB-faili asendamist/välist muutmist **peata Node protsess** (`sql.js` hoiab andmeid mälus).

## 5. Rakenduse funktsionaalne kontroll
- [ ] Sisselogimine, paroolivahetus (`/account`), väljalogimine, sessioon aegub.
- [ ] CSRF kaitse toimib (tavalised vormid + multipart/üleslaadimised/import).
- [ ] Müügi-/ostuarved, laekumine/makse, staatused, tühistamine/storno (ärireeglite järgi).
- [ ] Panga CSV import, sobitamissoovitused, käsitsi sidumine/eemaldamine, žurnaali korrigeerimine.
- [ ] Bilanss/kasumiaruanne (perioodid), žurnaal, eksportid/CSV, auditilogi (`/audit-log`).
- [ ] Nutifix: 4 õiget arvet, numbrid/logid kooskõlas; PDF-i sisu vajab vajadusel Nutifixi-poolset regenereerimist.

## 6. Raamatupidamis- ja õiguslik ülevaatus
- [ ] **Raamatupidaja** on üle vaadanud: kontoplaan, automaatkanded, bilanss/kasumiaruanne, nõuded/kohustused, storno/sobitamine, perioodid ja aruandlus.
- [ ] **Eesti nõuded** kinnitatud (käibemaksu staatus, säilitustähtajad, aruandlus, e-arved/pangaliidesed kui vaja).
- [ ] **GDPR/privaatsus:** ligipääsud, säilitus, kustutamine/eksport, logimine, majutaja/töötleja rollid.
- [ ] PDF/arved vastavad kasutatavatele nõuetele (Nutifixi generaator kui allikas).

## 7. Pärisandmete kasutuselevõtt
- [ ] Kõik ülaltoodud punktid läbitud.
- [ ] Alusta piiratud mahuga või paralleelselt/võrdluses senise protsessiga.
- [ ] Esimene täisvarukoopia + taastamistest tehtud vahetult enne pärisandmete sisestust.
- [ ] Vastutav isik teab, kuidas peatada rakendus, võtta varukoopia ja taastada.

## Kiired viited
- Käivitus: `npm start` / `node src/server.js`
- Smoke-test: `node src/smoke-test.js`
- Varundus: `scripts/backup-db.ps1`
- Taaste: `scripts/restore-db.ps1` (testi eraldi!)
- Seaded: `.env.example` → `.env`
