# FifaDataAnalyse (FC Napló)

Helyi meccsnapló és elemző EA FC 27 Kick-Off meccsekhez.

    python3 server.py

Utána: http://localhost:8027

Asztali ikon és figyelő telepítése (a `windows` mappa módosítása után is ezt futtasd): `bash windows/install.sh`

- **Figyelő:** `windows/watcher.ps1`. Amíg az FC 27 van elöl, pár másodpercenként megnézi a képernyőt, és helyben futó Windows OCR-rel kiszűri a meccs végi képernyőket (eredménycsík, Match Results, záró menü, Match Facts, Player Performance). A meccs közben megnyitott statisztikát kihagyja. A játékhoz nem nyúl. Kiolvasás csak gombnyomásra indul.
- **iPad, telefon:** a Beállítások oldalon lévő kulcsos linkkel, ugyanazon a hálózaton. Kulcs nélkül más eszköz nem fér hozzá.
- **Tesztek:** `python3 -B -m unittest discover tests`, a felismerésé Windows alatt: `watcher.ps1 -SelfTest`. A `-TestImage <mappa>` kiírja, mit lát a figyelő a megadott képeken.
- **Adatok:** `data/fc.db` (SQLite) és `data/images/`. Biztonsági mentéshez a `data` mappát másold.
- **Képfelismerés:** a telepített `claude` parancsot hívja, a képeket elküldi az Anthropicnak, és a Claude-keretet fogyasztja. Nélküle kézzel is kitölthető minden.
- **Környezeti változók:** `FC_PORT` (8027), `FC_MODEL` (sonnet), `FC_DATA` (adatmappa).
