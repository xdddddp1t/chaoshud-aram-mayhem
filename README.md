# ChaosHUD — ARAM: Mayhem (Chaos) Overlay & Companion

Natywna aplikacja desktopowa oraz przezroczysta nakładka (in-game overlay) dla trybu **League of Legends: ARAM: Mayhem (Chaos)** napisana w **Rust (Tauri v2)** + **React / Vite**.

## Główne funkcje
- **Silnik rekomendacji 244 kart (Augments)** — dopasowuje oceny i werdykty (MUST HAVE / S / A / B / Reroll) pod wybranego bohatera (173 postacie), aktywny build, kupione przedmioty, synergie z poprzednimi kartami (63 zweryfikowane kombosy + *Bread Sandwich*) oraz skład przeciwników.
- **Natywny WinRT OCR w Ruście** — automatycznie rozpoznaje karty na ekranie wyboru w grze (PL i EN) bez czytania pamięci gry, nakładając oceny nad kartami z opcją podglądu synergii przedmiotów i notatek po najechaniu.
- **Hover-Sync (`Lewy Alt + A`)** — wczytywanie wcześniej wybranych kart po uruchomieniu nakładki w połowie meczu (wystarczy najechać kursorem na swoje ikonki kart obok portretu lub w tabeli `TAB`).
- **Dokładny pikselowy pasek XP + podświetlenie Q/W/E/R** — automatyczna kalibracja pod `GlobalScale` z `PersistedSettings.json` oraz bezpośredni odczyt fioletowego łuku XP z HUD-u LoL-a.
- **Eksport ZESTAWÓW LoL + dynamiczne kontry** — automatyczne tworzenie zestawów przedmiotów w katalogu konkretnego bohatera (`Config/Champions/<Champion>/Recommended/`) z adaptacją pod wybrane karty i zawsze Core #1 przed butami oraz tabela słabości 5 wrogów (`Lewy Alt + T`).
- **Integracja z Lobby (LCU) i Historią** — dokładne mapowanie faz gry, bezpieczny Auto-Pick ograniczony wyłącznie do kolejki **ARAM: Mayhem (`queueId 2400`)** z obsługą postaci z Xbox Game Pass / wypożyczeń, podgląd drużyny, ławki, skórek, czarów przywoływacza, linków `playaram.gg` oraz paginowana historia meczów Mayhem z live wersją patcha LoL.
- **Niskie zużycie zasobów** — tryb **Eco (30 FPS · 0% w tle)**, uśpienie ukrytej nakładki poza meczem oraz opcjonalny **Ultra Eco**.

## Skróty klawiszowe w grze (Lewy Alt — nie kolidują z polskimi znakami `AltGr`)
- `Lewy Alt + M` — pokaż / ukryj nakładkę HUD
- `Lewy Alt + S` — wymuś czysty reskan kart na ekranie
- `Lewy Alt + A` — tryb Hover-Sync (wczytaj posiadane karty najechaniem myszką)
- `Lewy Alt + B` — przełącz aktywny build bohatera
- `Lewy Alt + H` — przełącz podświetlenie levelowania Q / W / E / R
- `Lewy Alt + T` — otwórz / zamknij taktyczną tabelę słabości wrogów

> **Wymaganie:** ustaw w League of Legends tryb wyświetlania **Bez ramek (Borderless)**.

## Wymagania i budowanie ze źródeł (Windows 10/11)
- [Node.js](https://nodejs.org/) (18+)
- [Rust + Cargo](https://rustup.rs/) (MSVC toolchain)

```powershell
npm install
npm run build
cd src-tauri
cargo build --release
```

Gotowa przenośna binarka (wszystkie zasoby wbudowane w jeden plik `.exe`) powstanie w:
`src-tauri\target\release\mayhem-overlay.exe`
