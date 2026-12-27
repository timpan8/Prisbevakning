# Prisbevakning

Prisbevakning av inköpslistan (Todoist): bästa pris per vara, bästa butikspaket, flest varor i en butik, prishistorik och begagnat.

**Sida:** https://timpan8.github.io/Prisbevakning/ (låst med kod)

## Så fungerar det
- `collector/*.js` – skript som körs i Chrome (Claude in Chrome) på Prisjakt, Tradera och Blocket. De hämtar data direkt (Prisjakts pris-API och sökresultat) i stället för att klicka runt.
- `collector/extra-shops.json` – vilka butikskategorier varje vara hör till. Butikerna finns i det gemensamma registret `C:\Users\TimLi\Dev\Automation\registry\butiker.json`; se `collector/extra-shops.md`.
- `tools/update.mjs` – slår ihop en insamling i databasen, håller koll på bästa pris vi sett och en daglig prislogg. Prishistorik från Prisjakt hämtas max en gång per dag och produkt.
- `data/data.enc.json` – databasen, krypterad med AES-GCM (nyckel från koden via PBKDF2). Sidan dekrypterar i webbläsaren.
- `gemensam.js` – kryptering och skrivning till GitHub som sidan (`index.html`) och fliken Boende (`boende/sida.js`) delar.
- Tester: `node --test boende/` (bedömning, prishistorik, arkivering, dubbletter och notiser i `boende/lib.mjs`).
- `local/` – insamlingen som körs på Tims dator utan AI (07:45, 11:45, 19:45) via den gemensamma jobbköraren i `C:\Users\TimLi\Dev\Automation` (jobbfil `jobs\prisbevakning.json`). Hämtar Prisjakt och Blocket med paus mellan förfrågningarna, kontrollerar resultatet, uppdaterar databasen och pushar. Kontrollfilen `senaste-kontroll.json` hamnar i `Automation\output\prisbevakning\`.
- Claude-rutinen "Prisbevakning – inköpslistan" (08:15 och 20:15) synkar varor från Todoist, granskar datan, hämtar Tradera (har botspärr mot annat än webbläsare) och butikerna utanför Prisjakt enligt butiksregistret, och skickar notiser. Rutinen pushar aldrig själv: den lägger sina resultat i `inbox/` (ignoreras av git) och jobbet `prisbevakning-inkorg` på datorn tillämpar och publicerar dem inom 15 minuter. Se `RUTIN.md`.

## Nyår (fliken Nyår, öppen utan kod)
Nyårsresor 2026/27 från Stockholm (Arlanda, Skavsta, Västerås och Bromma) till 26 städer i Europa, med omröstning. Dela https://timpan8.github.io/Prisbevakning/#/nyar.
- `data/nyar.json` – städer, årets nyårsprogram med källa, flyg, hotell och paket. Alla priser på sidan visas per person när två delar rum (i filen är hotellets `pris` för hela rummet). Insamlat för hand 2026-12-27 (Google Flights, Booking, Reseguiden, SAS Holidays); **inget jobb uppdaterar filen**. Läs om flyg- och hotellpriserna så här: kör `collector/nyar.js` i en flik på Google Flights (`nyarFlyg()`) och en på Booking (`nyarHotell()`), och sedan `node nyar/uppdatera.mjs <filerna>` (`--prov` visar bara ändringarna). Paketen läses om för hand. Resor vars utresa har gått döljs, och när alla har gått försvinner fliken ur menyn.
- Villkor vid urvalet: framme senast kl. 15 på nyårsafton, ingen hemresa före kl. 12 den 1 januari, hem senast 3 januari. Hotell som bokas separat: eget badrum, betyg minst 8, minst 20 recensioner, högst 3 km från centrum. Paketens hotell: betyg minst 7,3 om det finns, högst 5 km från centrum (eller i Malmö). Hotellpriset är det utan inloggning; Bookings medlemspris visas bredvid. Inget alternativ över 8 000 kr per person tas med.
- Sökningen: antal personer (2 eller 4), dagar för ut- och hemresa, högsta pris på ett reglage där varje prick är en stad, avreseflygplats och önskemål (`NY_VILL` i `nyar/sida.js`: fyrverkeri, gångavstånd till festen, direktflyg, paket, stjärnor med mera). Inget valt = allt går bra. Under resultatet föreslås den ändring som ger flest städer till (`nyNastan`). Valen sparas i webbläsaren (`nyar-filter`). Topplistan, kortet på översikten och den delade länken bryr sig inte om dem.
- Tåg, buss och båt: sträckor med `satt` (tåg, buss eller båt) i stället för flyg. De visas bara när de gör resan billigare. Hemresedagen (`hem`) är dagen man lämnar staden, även med nattbåt. Priserna läses av för hand hos SJ, FlixBus och Tallink Silja och läses inte om av `collector/nyar.js`.
- Båt för fyra: `pris4` och `url4` på en sträcka är priset per person när fyra delar en hytt. Det räknas när boendet också är för fyra.
- Tillägg: `tillagg` på en resa är något som behövs på plats och räknas in i priset, till exempel tåget över bron för den som bor i Malmö.
- Boenden utanför Booking (Airbnb, Accor, Citybox) har `sajt` och läses inte om av uppdatera.mjs.
- Anslutning (`anslut` på en sträcka): buss mellan flygplatsen och staden när flygplatsen ligger i en annan stad, till exempel Kraków–Katowice. Priset räknas in i totalen.
- Fyra personer: boenden med `pers: 4` i datan (familjerum, lägenhet) visas bara då, och `pris` är hela boendet. Övriga hotell räknas som två dubbelrum, alltså samma pris per person.
- Städerna visas som kort eller som lista. Knappen "Tips efter tolvslaget" (`tips` per stad) visar vad som är öppet på natten och 1–3 januari; den öppnas med musen eller ett tryck.
- Paketlänkar till SAS Holidays och Norwegian Holidays ska sparas **utan** `packagePrice`: med den i adressen upprepar sidan det gamla priset.
- Paket (flyg och hotell i en bokning, högst 6 500 kr per person) har ett eget filter. Priset lästes av hos arrangören, för Reseguidens lista kan vara gammal. ”Mest för pengarna” är hotellet som ger mest standard och läge för priset (`nyVarde` i `nyar/poang.js`).
- Nyårsguiden (knappen på varje kort) byggs av tre listor per stad: `natt` (`typ`: `kvall`, `tolv`, `alternativ`, `sed`, `efter`, `hem`), `mat` (`ratt`, `enkelt`, `middag`, `skal`, `frukost`) och `tips` (dagarna efter). Avsnitt och ordning styrs av `NY_GUIDE` i `nyar/sida.js`. `plats` ger en kartlänk och kvällens rutt från boendet (`pos`; `langt` på festplatsen ger kollektivtrafik i stället för promenad), `boka` visar att man bör boka. Bygger ett tips på förra årets uppgifter står det i texten. Vädret vid tolvslaget hämtar besökarens webbläsare från Open-Meteo; bara städernas lägen skickas.
- `nyar/poang.js` – poängen 0–100 per resa och hotell: pris 35, nyårsfirande 17, boende 14 (gästbetyg och stjärnor), läge 13 (till centrum och till platsen där nyår firas), dagar 12 (antal nätter och hemresa 2–3 januari hellre än 1 januari), restider 9. **Ändra vikterna där.** Kortet visar uppdelningen.
- `nyar/sida.js` och `nyar/sida.css` – fliken. Höj `?v=` på filerna i `index.html` när de ändras, annars kan webbläsare köra en gammal kopia. Rösterna har ingen server: de sparas i webbläsaren och följer med i den delade länken (`#/nyar?r=…`), så att den som öppnar den får allas röster.

## Resor (fliken Resor)
Letar riktigt billiga resor för två från Stockholm: weekend, vecka i värmen, långresa och billigaste Malaga-flyg.
- `resor/installningar.json` – mål och maxpriser per kategori (totalt för två; Malaga per person).
- `resor/kallor.json` – **listan över resesajter**, fyll gärna på. `hamtning`: `dator` (parser i `resor/kallor/`), `rss` eller `webblasare` (AI-rutinen i Chrome).
- `resor/klimat.json` – ungefärlig temperatur per resmål och månad, avgör "varmt" (≥ 25 °C).
- `resor/run.mjs` – datorns dagliga jobb (06:40, `Automation\jobs\resor.json`): Nazar och Ryanair (Malaga-kalendern), sparar `data/resor.json`, publicerar och skickar pushnotis via Homey för nya fynd under målet.
- `collector/reseguiden.js` – skript för Reseguiden i Chrome: priskalender (`rgKalender`) och resor i listan (`rgRead`). Sökningen styrs av adressen; se RUTIN.md, avsnitt 5b.
- `resor/merge.mjs` – inkorgsjobbet slår ihop AI-rutinens `inbox/resor-*.json` (och Reseguiden-filerna).

## Stugor (fliken Stugor)
Letar weekendstugor i Sverige (fre–sön) för gänget: hela hus med bubbelpool/badtunna, minst 4 bäddar, högst ca 3 h från Stockholm, Göteborg eller Jönköping, under 8 000 kr för hela helgen (notis under 6 000). Bonus för bastu, sjötomt, restaurang nära och avskilt läge. Bilder från annonserna visas på sidan.
- `stugor/installningar.json` – krav, bonuspoäng, utgångspunkter och priser.
- `stugor/kallor.json` – **sajtlistan**, fyll gärna på (`dator` med parser i `stugor/kallor/`, annars `webblasare` för AI-rutinen).
- `stugor/run.mjs` – datorns dagliga jobb (06:55, `Automation\jobs\stugor.json`): Novasols öppna sök-API för alla helger 6 månader fram, detaljsidorna en gång per hus (badtunna eller bubbelbadkar, bastu, avstånd), sparar `data/stugor.json`, publicerar och skickar notis.
- `stugor/merge.mjs` – inkorgsjobbet slår ihop AI-rutinens `inbox/stugor-*.json` (Airbnb, Booking m.fl.). Se RUTIN.md, avsnitt 5c.

## Boende (fliken Boende, bakom koden)
Letar bostadsrätt åt Tim: helst 3 rum, utropspris högst 4 mkr, högst 40 min kollektivt till Solna strand, inte i Polisens utsatta områden. Bonus för takterrass, vattenutsikt, balkong, grill, nära centrum, låg avgift, unikt, nära tunnelbana, nära pendeltåg/lokalbana/spårväg (när T-banan inte redan gett bonus), kort restid och stor tvåa (≥ 55 kvm, plats för arbetsplats – sorteras först bland tvåorna och ger notis). Bilder, karta med förklaring (kortet markeras på kartan, "Visa på kartan" öppnar punkten), dagar ute, prisändringar/budgivning, märket Kommande för annonser utan pris, kr/kvm mot sålda (eller andra till salu) i närheten, sålda med slutpris i ett arkiv. Gilla/ogilla på sidan.
- Filter på sidan: rullistor Rum, Sortera, Visa och Våning, reglage för restid, storlek, avgift, utropspris och kostnad per månad, knappar "Måste ha". Kostnad per månad = avgift + ränta efter ränteavdrag + amortering; egen kontantinsats och ränta anges på sidan. Filter och kalkyl sparas i webbläsaren.
- `boende/installningar.json` – krav, bonuspoäng, nyckelord, uteslutna områden och inlärda regler (`larda`). `boende/spar.json` – stationer för pendeltåg, lokalbanor och spårväg (OpenStreetMap). `boende/vatten.json` – strandlinjer för avståndet till vatten (OpenStreetMap, byggs med `boende/vatten-bygg.mjs`).
- Källor: Hemnet och Booli (i Chrome), mäklarnas egna listor (`boende/maklare.mjs`, `boende/maklare.json`: Svensk Fast, Erik Olsson, Bjurfors, Skandiamäklarna, HusmanHagberg – ger kommande bostäder innan de kommer ut på Hemnet; följer robots.txt) och Boolis slutpriser för jämförelsen (`collector/slutpriser.js`, sparas i `data/boende-salda.enc.json`). Booli-annonsernas text hämtas från mäklarens sida.
- `boende/kallor.json` – sajterna (Hemnet och Booli). Båda spärrar serveranrop, så AI-rutinen läser dem i Chrome med `collector/hemnet.js` och `collector/booli.js` (RUTIN.md, avsnitt 5d). Samma bostad på båda visas en gång.
- `boende/merge.mjs` – inkorgsjobbet slår ihop `inbox/boende-*.json` på några sekunder, bedömer, arkiverar sålda och skickar notiser. `--plan` ger rutinen vad som ska hämtas.
- `boende/berika.mjs` – startas av merge i bakgrunden när något saknas: restid med SL:s öppna reseplanerare (`boende/sl.mjs`, tunnelbanestationerna i `boende/tbana.json`) och annonstext från mäklarens sida, samtidigt. Sparas löpande i cacher i `Automationstate` (restid per läge ≈ 100 m, text per URL), så ett avbrott tappar inget; när den är klar lägger den en tom `boende-berika-*.json` i inkorgen så att resultatet läggs in och publiceras.
- `data/boende.enc.json` – databasen, krypterad med koden. `data/boende-val.enc.json` – gillningar/ogillningar, skrivs av sidan via GitHub (samma nyckel som arkivet).

Koden är ett enkelt lås, inte stark säkerhet – en kort kod går att gissa. `data/resor.json`, `data/stugor.json` och `data/nyar.json` är inte krypterade (bara offentliga erbjudanden).
