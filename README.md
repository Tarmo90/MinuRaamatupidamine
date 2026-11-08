# MinuRaamatupidamine (MVP prototüüp/demo)

Privaatne eestikeelne veebipõhine raamatupidamisrakenduse prototüüp (üks Eesti OÜ, 1 kasutaja, mitte-käibemaksukohustuslane, töötajateta, teenusettevõte).

> **HOIATUS:** See on **prototüüp/demo**, mitte tootmisküps raamatupidamistarkvara.  
> - Ära kasuta päris ettevõtte andmeid enne turva- ja vastavuse ülevaatust.  
> - Ära eelda õiguslikku/raamatupidamislikku vastavust.  
> - Enne päriskasutust on vaja **Eesti-spetsiifilist vastavuse ja turvalisuse ülevaatust** (raamatupidamine, aruandlus, andmekaitse/GDPR, varundus, ligipääsud).

## Mis on kaasas (MVP)
- Ühe kasutaja sisselogimine (paroolihash, sessioon)
- Müügiarved, ostuarved
- Pank ja kassa tehingud
- Lihtsustatud automaatne **kahekordne raamatupidamine** (žurnaalikirjendid põhisündmustest, tasakaalukontroll)
- Bilanss ja kasumiaruanne (demo)
- Tulu/kulu graafikud
- Dokumentide üleslaadimine/säilitamine (lokaalne `uploads/`)
- Majandusaasta aruande ettevalmistuse checklist/koond (demo)
- Tume mereväe sinine + valge, reageeriv UI

## Käivitamine
1. Kopeeri `.env.example` → `.env` ja muuda `SESSION_SECRET`, `BOOTSTRAP_USER`, `BOOTSTRAP_PASSWORD`.
2. Paigalda sõltuvused (kui vaja): `npm install`
3. Initsialiseeri andmebaas/kasutaja: `npm run init-db`
4. Käivita: `npm start`
5. Ava: http://localhost:3000

## Kaustad
- `src/` — rakenduse kood
- `data/` — SQLite andmebaas (privaatne; ei kuulu avalikku repo)
- `uploads/` — üleslaetud dokumendid (privaatsed)
- `ARENDUSPLAAN.md` — etapiviisiline plaan

## Tootmiseks vajalikud sammud (miinimum)
- HTTPS, turvalised küpsised (`secure`), tugevad saladused
- CSRF-kaitse, rate limiting, sisendi/failide tugevam valideerimine
- Varundus/taaste ja säilituspoliitika
- Auditilogid ja rollid (kui laieneb)
- Raamatupidaja valideeritud kontoplaan/aruanded
- Eesti õigus-/aruandlusnõuete ülevaatus
