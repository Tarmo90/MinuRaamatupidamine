# MinuRaamatupidamine + Nutifix — kasutusjuhend

See juhend kirjeldab, kuidas paigaldada, käivitada, kasutada ja GitHubi kaudu teises arvutis jätkata **MinuRaamatupidamine** rakendust koos **Nutifix arvegeneraatoriga**.

> **Oluline:** MinuRaamatupidamine on prototüüp/demo (üks Eesti käibemaksukohustuslaseta OÜ, lihtsustatud). **Ära kasuta päris ettevõtte andmeid**, enne kui `GO-LIVE-CHECKLIST.md` on läbitud (HTTPS/ligipääs, tugevad saladused, varundus+taastamistest, raamatupidaja ning Eesti nõuete/GDPR ülevaatus).

---

## 1. Mis on mis

| Komponent | Asukoht (selles masinas) | Eesmärk |
|---|---|---|
| MinuRaamatupidamine | `D:\programmid\MinuRaamatupidamine` | Node/Express veebirakendus: arved, pangatehingud, sobitamine, žurnaal, aruanded, eksport/varundus. |
| Nutifix arvegeneraator | `D:\programmid\Nutifix-arvegeneraator` | Eraldi Python-põhine arvegeneraator; MinuRaamatupidamine saab importida Nutifixi `nutifix_arved_logi.csv` andmeid. |
| Andmebaas | `data\minuraamatupidamine.sqlite` (või `MR_DB_PATH`) | `sql.js` SQLite. **Ei ole Git-is.** |
| Saladused | `.env` | **Ei ole Git-is.** Luuakse `.env.example` põhjal. |

---

## 2. Eeldused

- **Node.js >= 20** (MinuRaamatupidamine)
- **Python 3 + pip** (Nutifix, kui käivitad lähtekoodist; `requirements.txt`)
- Soovitus tootmiseks/HTTPS: **Caddy** + **NSSM** (Windows teenus)
- GitHub konto (privaatsete repode jaoks)

---

## 3. Uue arvuti seadistus (GitHubist)

### 3.1 MinuRaamatupidamine
```powershell
git clone https://github.com/<SINU_KASUTAJA>/MinuRaamatupidamine.git D:\programmid\MinuRaamatupidamine
cd D:\programmid\MinuRaamatupidamine
npm install
Copy-Item .env.example .env
notepad .env
npm run prod:check
npm run smoke
```

Täida `.env` (vähemalt): `SESSION_SECRET` (pikk juhuslik), `NODE_ENV`, `TRUST_PROXY`, `HTTPS`, `HOST=127.0.0.1`, `PORT=3000`, vajadusel `MR_DB_PATH`.

`SESSION_SECRET` genereerimine:
```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### 3.2 Nutifix arvegeneraator
```powershell
git clone https://github.com/<SINU_KASUTAJA>/Nutifix-arvegeneraator.git D:\programmid\Nutifix-arvegeneraator
cd D:\programmid\Nutifix-arvegeneraator
pip install -r requirements.txt
```

- `nutifix_arve_seadistus.json` **ei ole Git-is** (võib sisaldada ettevõtte/panga seadeid). Taasta see turvaliselt eraldi või loo Nutifixi kaudu uuesti.
- EXE-d ei ole Git-is. Vajadusel ehita `ehita_exe.bat` / PyInstaller `.spec` failide järgi.

### 3.3 Andmed ja saladused (ei tule Git-ist)
- **`.env`**: loo igas masinas/keskkonnas eraldi; ära pane GitHubi.
- **SQLite DB** (`data\minuraamatupidamine.sqlite`): kui tahad samu andmeid jätkata, kopeeri see fail **turvaliselt** (krüpteeritud kandja/VPN). **Peata rakendus enne kopeerimist** (sql.js hoiab olekut mälus).
- **`uploads/`**: kopeeri eraldi, kui seal on vajalikke dokumente.
- Puhas algus: `npm run init-db` (loob/algseadistab vastavalt skriptile; kontrolli README/init loogikat) ja sea parool.

---

## 4. Käivitamine

### 4.1 Arendus / ajutine
```powershell
cd D:\programmid\MinuRaamatupidamine
npm start
# Ava: http://localhost:3000
```
Tervisekontroll: `http://127.0.0.1:3000/health` → `{"ok":true,...}`

### 4.2 Windows teenusena (NSSM, soovitus)
NSSM paigaldatud nt `C:\tools\nssm\nssm.exe`:
```powershell
cd D:\programmid\MinuRaamatupidamine
powershell -ExecutionPolicy Bypass -File .\scripts\install-nssm-service.ps1 -NssmExe "C:\tools\nssm\nssm.exe"
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:3000/health
```
Logid: `logs\service-stdout.log`, `logs\service-stderr.log`. Eemaldamine: `scripts\uninstall-nssm-service.ps1`.

### 4.3 HTTPS (Caddy, vaikimisi kohalik)
Valmis fail: `Caddyfile` (host `raamat.local` → `127.0.0.1:3000`, `tls internal`).
```powershell
# Lisa hosts: 127.0.0.1 raamat.local (C:\Windows\System32\drivers\etc\hosts)
cd D:\programmid\MinuRaamatupidamine
caddy run --config .\Caddyfile
# Ava: https://raamat.local
```
`tls internal` nõuab Caddy lokaalse CA usaldamist kliendis. Avalik domeen/Let’s Encrypt: muuda `Caddyfile` vastavalt. Vaata `Caddyfile.example` ja `DEPLOY.md`.

---

## 5. Igapäevane kasutamine (MinuRaamatupidamine)

Sisselogimine: `/login`. Esimene/parooli muutmine: `/account`.

### 5.1 Müügiarved (`/sales`)
- Lisa klient (valikuline) ja loo müügiarve (nr, klient, kuupäev/tähtaeg, read/summa).
- **Registreeri laekumine:** valib panga/kassa (nt 1000/1001) ja kuupäeva; süsteem teeb/värskendab kandeid ja staatust (demo-loogika).
- **Tühista arve:** loob storno-kirjendi (lubatud vastavalt ärireeglitele; makstud/laekumistega arvel piirangud).
- Filtreeri otsingu/staatuse/perioodi järgi.

### 5.2 Ostuarved (`/purchases`)
- Sama põhimõte tarnijaga: loomine, makse registreerimine, tühistamine/storno, filtrid.

### 5.3 Pank ja kassa (`/cash-bank`)
- Lisa käsitsi tehing või **impordi panga väljavõte (CSV)**.
- **Sobitamise soovitused:** sidumata tehingud, mille summa kattub avatud arvega — kinnita sobitus; žurnaal/arve staatus uueneb (demo).
- **Käsitsi seo/eemalda seos:** vali tehingule müügi-/ostuarve viide või eemalda seos.
- Kontrolli alati sobitusi enne kinnitamist.

### 5.4 Žurnaal, aruanded, graafikud
- `/journal` — kahekordsed kirjed, filtrid.
- `/reports` — bilanss (seisu kuupäev) ja kasumiaruanne (periood).
- `/charts` — tulu/kulu ülevaade.
- `/annual-report` — majandusaasta ettevalmistuse koond/checklist (demo).

### 5.5 Dokumendid, integratsioonid, audit, varundus
- `/documents` — failide üleslaadimine/säilitamine (lokaalne `uploads/`).
- `/integrations` — Nutifixi tee/seadistus, Nutifixi CSV import, varukoopia/eksport/juhised.
- `/audit-log` — tegevuste logi/eksport.
- Varundus: `scripts/backup-db.ps1`, taaste: `scripts/restore-db.ps1` (peata rakendus usaldusväärseks koopiaks/taasteks; testi eraldi).

---

## 6. Nutifixi integratsioon (MinuRaamatupidamises)

1. Käivita Nutifix arvegeneraator ja hoia selle väljund/kaust kättesaadav (nt `D:\programmid\Nutifix-arvegeneraator\dist`).
2. MinuRaamatupidamine → **Integratsioonid/Seaded** (vastav leht rakenduses) → sea Nutifixi kaust/`nutifix_arved_logi.csv` asukoht.
3. Kasuta **Nutifixi CSV importi**. Duplikaate kontrollitakse (nt arve numbri alusel).
4. PDF-i *sisu* (arve number tekstina PDF-is) tuleb vajadusel parandada/regenereerida Nutifixi arvegeneraatoris — rakendus ei kirjuta olemasoleva PDF-i sisu üle.

---

## 7. GitHub töövoog (mõlemad repod)

**MinuRaamatupidamine** (`D:\programmid\MinuRaamatupidamine`):
```powershell
git status
git add -A
git commit -m "Kirjeldus"
git push
```

**Nutifix arvegeneraator** (`D:\programmid\Nutifix-arvegeneraator`):
```powershell
git status
git add -A
git commit -m "Kirjeldus"
git push
```

**Ära commiti:** `.env`, `data/*.sqlite`, `uploads/` sisu, `backups/`, `logs/`, Nutifixi `nutifix_arve_seadistus.json`, suuri `.exe` faile (vastavalt `.gitignore`).

---

## 8. Kontrollid ja hooldus

```powershell
cd D:\programmid\MinuRaamatupidamine
npm run smoke      # ajutise DB koopiaga smoke-test
npm run prod:check # .env/tootmisseadete kontroll
node --check src/server.js
```

- **Enne pärisandmeid:** läbi `GO-LIVE-CHECKLIST.md`.
- **Uuendused:** vaata sõltuvusi (`npm audit` / uuendused), testi stagingus.

---

## 9. Tõrkeotsing

| Sümptom | Kontrolli |
|---|---|
| `/health` ei vasta | Kas teenus/protsess töötab? Port 3000 vaba? `logs\service-stdout.log`, `.env`, `HOST/PORT`. |
| `https://raamat.local` ei avane | Hosts kirje, Caddy töötab, Caddyfile õige, rakendus kuulab `127.0.0.1:3000`. |
| CSRF viga vormil | Värskenda leht; kontrolli, et POST-vormidel on `_csrf` (tavavormid); multipart import kasutab erikäsitlust. |
| Login ei õnnestu / rate limit | Kontrolli kasutajat/parooli; liiga palju katseid võib ajutiselt piirata. |
| Andmed kadusid pärast taaskäivitust | Kontrolli õiget DB teed (`MR_DB_PATH`/`data`), failiõigusi ja kas salvestus toimus; vaata varukoopiaid. |
| PDF numbrid valed | Paranda/regenereeri Nutifixi arvegeneraatoris; olemasoleva PDF teksti rakendus ei muuda. |

---

## 10. Olulised viited
- `GO-LIVE-CHECKLIST.md` — päriskasutuse kontrollnimekiri
- `DEPLOY.md` — tehniline paigaldus
- `.env.example` — seadete näidis
- `scripts/` — backup/restore, NSSM, Task Scheduler, prod-check, setup
- `README.md`, `ARENDUSPLAAN.md` — taust/projekt
