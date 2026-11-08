# MinuRaamatupidamine — etapiviisiline arendusplaan (MVP + järgnev)

> **Staatus:** prototüüp/demo (mitte tootmisküps raamatupidamistarkvara).  
> **Kontekst:** üks Eesti OÜ, 1 kasutaja, käibemaksukohustuslasena registreerimata, töötajaid pole, teenusettevõte, väike tehingumaht.  
> **Keel:** eesti. **Kujundus:** tume mereväe sinine + valge, reageeriv (töölaud/mobiil).  
> **Oluline:** ära kasuta päris ettevõtte andmeid arenduse/testimise ajal. Ärge eeldage õiguslikku või raamatupidamislikku vastavust enne spetsialistide valideerimist.

## 0. Põhimõtted ja piirangud
- **Prototüüp vs tootmine:** MVP demonstreerib töövooge ja andmemudelit; tootmiseks on vaja turvaauditti, varundust, logimist, õiguste haldust, testimist, migratsioone ja juriidilist/raamatupidamislikku ülevaatust.
- **Vastavus (Eesti):** enne päriskasutust kontrollida vastavust muu hulgas raamatupidamise seadusele, Maksu- ja Tolliameti nõuetele/asjakohastele aruandlusprotsessidele, dokumendi säilitamise nõuetele ning isikuandmete kaitse (sh GDPR) nõuetele. See plaan **ei asenda** nõustamist.
- **Turvalisus:** tugev paroolihash (nt scrypt/argon2/bcrypt), sessioonihaldus, CSRF-kaitse, sisendi valideerimine, failide tüübikontroll, ligipääsukontroll, HTTPS tootmises, varukoopiad, saladuste haldus (`.env`), eraldi privaatne andmekataloog.

## 1. Soovitud moodulid (sihtpilt)
| Moodul | MVP (etapp 1–2) | Hiljem (etapp 3+) |
|---|---|---|
| Müügiarved | Arve loomine/vaade, read, summa, staatus (mustand/makstud osaliselt), demo PDF/print vaade | Numbriseeriad, e-arve/XML, meil, makselink, viivised |
| Ostuarved | Sisestus, tarnija, tähtaeg, staatus, manus | OCR, korduvad kulud, hankijate register |
| Pank ja kassa | Tehingute sisestus, konto (pank/kassa), sidumine arvega (lihtne) | Pangaväljavõtte import (CSV/CAMT), sobitamine, reeglid |
| Automaatne kahekordne raamatupidamine | Lihtne kontoplaan, žurnaalikirjendid arve/makse sündmustest, tasakaalukontroll | Laiendatud kontoplaan, perioodi sulgemine, korrigeerimised, auditi jälg |
| Bilanss ja kasumiaruanne | Aruanded valitud kuupäevavahemiku/perioodi alusel (demo) | Võrdlusperioodid, eksport, ametlikud vormingud vastavuse järel |
| Dokumentide säilitamine | Faili üleslaadimine, seos tehingu/arvega, privaatne kaust | Versioonid, säilituspoliitika, krüpteerimine, otsing |
| Majandusaasta aruande ettevalmistamine | Kontrollnimekiri + koondandmete vaade/eksport (demo) | Ettevõtte-spetsiifiline töövoog, aruandlusvormide integratsioonid pärast valideerimist |
| Tulu-/kulugraafikud | Lihtsad graafikud (kuu/periood) | Filtrid, prognoos (ainult informatiivne) |

## 2. Tehniline plaan (MVP)
- **Platvorm:** Node.js (Express), server-rendered vaated (EJS) + vähene kliendipoolne JS.
- **Andmebaas:** SQLite (üksik fail `data/minuraamatupidamine.sqlite`), migratsioonilaadne algschema.
- **Autentimine:** 1 kasutaja, paroolihash `bcrypt`, sessioon `express-session` + turvalised cookie seaded (tootmises `secure`, HTTPS).
- **Salvestus:** üleslaetud dokumendid kaustas `uploads/` (privaatne, mitte avalik staatiline serveerimine ilma kontrollita).
- **Käivitamine:** lokaalne `npm start`; `.env` konfiguratsioon.
- **Testandmed:** ainult näidisandmed/seederi skript (valikuline), mitte pärisandmed.

## 3. Etapid
### Etapp A — Alus (MVP v0.1)
- Projekti struktuur, sõltuvused, `.env.example`, README.
- SQLite skeem: kasutaja, kontod/kontoplaan, kliendid/tarnijad (minimaalne), müügiarved+read, ostuarved, panga/kassa tehingud, žurnaalikirjendid, dokumendid.
- Sisselogimine/väljalogimine, kaitstud marsruudid.
- Tume mereväe sinine + valge UI raamistik, mobiilne nav.

### Etapp B — Põhitehingud (MVP v0.2)
- Müügiarvete CRUD (lihtne), staatuse muutus.
- Ostuarvete CRUD.
- Pank/kassa tehingud; makse seos arvega.
- Automaatne kahekordne kirjendamine põhisündmustele (nt müügitulu + nõue; ostukulu + kohustus; makse pank/kassa). **Tasakaalu kontroll** (deebet = kreedit).

### Etapp C — Aruanded ja dokumendid (MVP v0.3)
- Bilanss ja kasumiaruanne (lihtsad reeglid, selgelt märgitud demo).
- Tulu/kulu graafikud (Chart.js või samaväärne).
- Dokumentide üleslaadimine ja allalaadimine (autenditud).
- Majandusaasta aruande ettevalmistuse leht: kontrollnimekiri + koondnumbrid.

### Etapp D — Tugevdamine (enne päriskasutust)
- Turvaülevaatus: CSRF, rate limiting, paroolipoliitika, sessiooni aegumine, HTTPS, varundus/taaste.
- Andmemudeli valideerimine raamatupidaja/eksperdiga.
- Eesti vastavuse ülevaatus (aruandlus, säilitamine, maksud, KMKR erijuhtumid mitteasjakohased, kuid kinnitada).
- Logimine/audit, ekspordid, testid, migratsioonid.

## 4. MVP aktsepteerimiskriteeriumid
- Rakendus käivitub lokaalselt, on eestikeelne ja tumeda/navy+valge kujundusega.
- Üks kasutaja saab turvaliselt sisse/välja logida.
- Saab sisestada demo müügi-/ostuarve ja panga/kassa tehingu.
- Süsteem loob seotud kahekordsed kirjendid ja näitab žurnaali; kirjendid on tasakaalus.
- Kuvab demo bilansi, kasumiaruande ja lihtsa graafiku.
- Saab lisada/alla laadida dokumendi (autenditud).
- Kõigis asjakohastes kohtades on hoiatused: prototüüp, mitte pärisandmed, vaja vastavuse/turva ülevaatust.

## 5. Järgmised sammud pärast MVP-d
1. Vali päriskasutuse host (nt VPS/Eesti pilv) ja seadista HTTPS + varundus.
2. Kinnita kontoplaan ja aruannete loogika raamatupidajaga.
3. Lisa impordid (panga CSV), paremad otsingud/filtrid, PDF-i kvaliteet.
4. Tee turva- ja vastavusaudit enne reaalse raamatupidamise andmete sisestamist.
