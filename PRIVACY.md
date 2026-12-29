# Polityka Prywatności — ChaosHub

**ChaosHub** to aplikacja desktopowa dla *League of Legends (tryb ARAM: Mayhem)*.

1. **Przetwarzanie lokalne:** Ustawienia aplikacji, ulubione karty i historia meczów przechowywane są wyłącznie lokalnie na komputerze użytkownika (`%APPDATA%\MayhemOverlay`).
2. **Połączenia z grą:** Aplikacja komunikuje się wyłącznie z lokalnym klientem *League of Legends* (`127.0.0.1`) oraz pobiera statyczne grafiki gry z oficjalnych serwerów Riot Data Dragon.
3. **Opcjonalna integracja z Discordem i weryfikacja rang:**
   - W przypadku dobrowolnego zalogowania przez Discord (zakres `identify`) aplikacja pobiera nazwę użytkownika, awatar oraz identyfikator **`discord_id`** w celu uwierzytelnienia po stronie serwera (Supabase Edge Function `ranks` weryfikuje token bezpośrednio w Discord API `oauth2/@me`).
   - Po weryfikacji serwer wystawia losowy 256-bitowy token sesji (ważny 7 dni): **po stronie bazy danych przechowywany jest wyłącznie jego skrót SHA-256** (nigdy jawny token ani token OAuth Discorda), a **lokalnie na komputerze użytkownika token sesji jest szyfrowany natywnie przez Windows DPAPI** w pliku `%APPDATA%\MayhemOverlay\rank_session.dpapi` (nigdy w `localStorage` ani jawnym `config.json`).
   - Wylogowanie z Discorda w aplikacji natychmiast unieważnia sesję na serwerze i usuwa lokalny plik DPAPI.
   - Rangi w pokojach party (`DEV` / `PREMIUM` / `free`) i status obecności (Rich Presence) pochodzą wyłącznie ze zweryfikowanej sesji serwerowej.
4. **Efemeryczne pokoje party („Wspólny Lider”):** Pokoje przechowują wyłącznie tymczasowy 6-znakowy kod, losowy token członka pokoju, skróconą etykietę (max 16 znaków) oraz stan slotów (automatyczne wygasanie po 4–6 h). Nie są zapisywane adresy IP ani PUUID.
5. **Brak śledzenia:** ChaosHub nie sprzedaje danych, nie śledzi lokalizacji ani nie wysyła danych bez wyraźnej zgody użytkownika.
6. **Kontakt:** Sprawy dotyczące aplikacji można zgłaszać w repozytorium projektu: https://github.com/xdddddp1t/chaoshud-aram-mayhem
