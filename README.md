# FifaDataAnalyse (FC Napló)

Helyi meccsnapló és elemző EA FC 27 Kick-Off meccsekhez.

    python3 server.py

Utána: http://localhost:8027

Asztali ikon és figyelő telepítése (a `windows` mappa módosítása után is ezt futtasd): `bash windows/install.sh`

- **Figyelő:** `windows/watcher.ps1`. Amíg az FC 27 van elöl, pár másodpercenként megnézi a képernyőt, és helyben futó Windows OCR-rel kiszűri a meccs végi képernyőket (eredménycsík, Match Results, záró menü, Match Facts, Player Performance). A meccs közben, a hosszabbítás előtti szünetben is megnyitott statisztikát kihagyja. Az Events fülről lemaradt gólszerzőket a kiolvasás a játékoslistából pótolja, perc nélkül. A játékhoz nem nyúl. Öt perccel az utolsó kép után a szerver magától kiolvassa a meccset (a Beállításokban kikapcsolható), menteni kézzel kell.
- **Játékosok:** a Beállításokban bármennyi embert felvehetsz. Kettőnél több embernél az oldalak tetején választható ki, kinek a meccsei látszanak: mindenkié (ranglistával), egy emberé bárki ellen, vagy két ember párharca. A meccs felvételekor állítsd be, ki volt a hazai és a vendég.
- **Kétfős állapot:** a `ketten-v1` git tag az utolsó változat, amely csak két embert ismert.
- **Öv:** minden hónapnak saját öve van. Az első győztes viszi el, aki legyőzi a birtokosát, azé lesz, és akinél a hónap végén van, az a bajnok. Az egészet a meccsekből számolja, visszamenőleg is.
- **Kupa:** 2 embernél párharc, 3–8 embernél körmérkőzés döntővel vagy anélkül, vagy egyenes kiesés. A szerver csak a sorsolást tárolja (`cups` tábla), az indulás után egymás ellen játszott meccsek maguktól a helyükre kerülnek.
- **Tippek:** a Tippek fülön beállítható, kik és milyen csapattal játszanak. A többiek QR-kóddal lépnek be telefonról (`/tipp`), kiválasztják magukat a játékosok közül, meccsenként egy tippjük van (győztes, gólok vagy lapok száma, különleges események, akár kötésben), és találatért annyi pontot kapnak, amennyi az odds. Az esélyek alapja az Élő-pontszám, a csapatok ereje, a sorozatok, az egymás elleni mérleg és az, kinek melyik csapat fekszik. A meccs mentése után a szerver magától kiosztja a pontokat. A tippelő link a naplóhoz nem ad hozzáférést.
- **Párbaj:** alapból mindenki látszik az utolsó 5 meccsel, fent lehet emberekre szűrni. A grafikonon egy meccsre koppintva alatta látszik az eredmény és a pontcsere. Két embernél jön az esély és a csapatsorsolás. iPadre és telefonra is méretezve.
- **Élő-pontcsere:** a meccsek mellett látszik, hány pont cserélt gazdát. Rákattintva kiderül, miért annyi.
- **Újság:** minden este egy lapszám, minden meccsről cikk, jegyzőkönyv és visszajátszható percről percre közvetítés. A képek a játékosok arcképéből összerakott, a meccs történetéhez választott jelenetek. A szöveg sablonmondatokból áll össze a mentett adatokból, Claude-keretet nem fogyaszt. A 60. meccstől a cikkekben elemzés (cserék, statisztikák), vicces rovatok és három kép is van; a korábbiak lezárt archívum, nem változnak. Az egész lapszám PDF-be menthető.
- **Nyilvános oldal:** a Közzététel gomb egy csak olvasható oldalt tölt fel a GitHub Pagesre (címlap, cikkek, Élő-ranglista, játékosok lapjai, szűrhető archívum, öv). Csak a `site_data()` listájában szereplő adatok kerülnek ki, gamertag, jegyzet és képernyőkép nem. Forrása: `static/site`, a tároló neve a `FC_SITE_REPO` változóval írható át.
- **Bajnokság:** a Premier League 2026/27 valódi sorsolása (forrás: [openfootball](https://github.com/openfootball/football.json), közkincs). Mindig az első be nem fejezett forduló él, a mentett meccsek a csapatnevek alapján kerülnek a helyükre.
- **Képek:** az arcképeket, címereket, hőtérképeket és lövéstérképeket a saját képernyőképeidből vágja ki a böngésző (16:9-es képernyőn), a `data/art/` mappába. Játékosnak akkor van arcképe, ha a Performance listában ráálltál, vagy az Events fülön szerepel.
- **Képek újraolvasása:** a meccs oldalán. A hiányzó adatokat pótolja, az eredményhez, gólokhoz és lapokhoz nem nyúl.
- **iPad, telefon:** a Beállítások oldalon lévő kulcsos linkkel, ugyanazon a hálózaton. Kulcs nélkül más eszköz nem fér hozzá.
- **Tesztek:** `python3 -B -m unittest discover tests`, a felismerésé Windows alatt: `watcher.ps1 -SelfTest`. A `-TestImage <mappa>` kiírja, mit lát a figyelő a megadott képeken.
- **Adatok:** `data/fc.db` (SQLite) és `data/images/`. Naponta készül egy adatbázis-másolat a `data/backup/` mappába (az utolsó 14 marad meg), de ugyanarra a gépre: gépcsere vagy lemezhiba ellen a `data` mappát másold máshová.
- **Képfelismerés:** a telepített `claude` parancsot hívja, a képeket elküldi az Anthropicnak, és a Claude-keretet fogyasztja. Nélküle kézzel is kitölthető minden.
- **Környezeti változók:** `FC_PORT` (8027), `FC_MODEL` (sonnet), `FC_DATA` (adatmappa).
