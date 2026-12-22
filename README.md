# FifaDataAnalyse (FC Napló)

Helyi meccsnapló és elemző EA FC 27 Kick-Off meccsekhez.

    python3 server.py

Utána: http://localhost:8027

Asztali ikon és figyelő telepítése (a `windows` mappa módosítása után is ezt futtasd): `bash windows/install.sh`

- **Figyelő:** `windows/watcher.ps1`. Amíg az FC 27 van elöl, pár másodpercenként megnézi a képernyőt, helyben futó Windows OCR-rel kiszűri a meccs végi képernyőket, és elmenti őket. A játékhoz nem nyúl. Kiolvasás csak gombnyomásra indul.
- **Adatok:** `data/fc.db` (SQLite) és `data/images/`. Biztonsági mentéshez a `data` mappát másold.
- **Képfelismerés:** a telepített `claude` parancsot hívja, a képeket elküldi az Anthropicnak, és a Claude-keretet fogyasztja. Nélküle kézzel is kitölthető minden.
- **Környezeti változók:** `FC_PORT` (8027), `FC_MODEL` (sonnet), `FC_DATA` (adatmappa).
