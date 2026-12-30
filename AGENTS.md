# AGENTS.md – pokyny pro AI agenty

Tento repozitář je lokální česká aplikace **Faktury** (React + Vite + TypeScript, data v IndexedDB, bez backendu). Popis funkcí, spouštění a testů je v `README.md`.

Repozitář používá dvě dlouhodobé větve:

- **`develop`** – výchozí vývojová (base) větev. Nové změny se z ní zakládají a po schválení se do ní slučují.
- **`main`** – produkční větev. Je automaticky nasazovaná na Netlify (produkční adresa <https://adeli-faktury.netlify.app/>). Mění se jen sloučením `develop` po výslovném schválení uživatele.

## Git workflow – vývoj vždy z `develop` na nové branchi

Netlify je propojené s GitHubem: každý push do `main` spustí nový build a produkční deploy, což spotřebovává Netlify kredity. Push do `develop` ani do vývojových větví produkční deploy nespouští. Proto platí:

1. **Nikdy necommituj ani nepushuj přímo do `main`.** Do `main` se změny dostávají pouze sloučením `develop` po výslovném schválení uživatele (např. „schvaluji vydání“, „mergni do mainu“, „deployni“).
2. **Výchozí base branch pro vývoj je `develop`.** Každou změnu (funkci, opravu, dokumentaci) dělej na nové větvi vytvořené z aktuálního `develop` – nejdřív `git switch develop && git pull`, pak např. `git switch -c feat/<nazev>`, `fix/<nazev>` nebo `docs/<nazev>`.
3. Na branchi commituj a pushuj jen tuto větev (`git push -u origin <branch>`). Produkční deploy se tím nespustí.
4. **Do `develop` sluč branch až po výslovném schválení uživatele** (např. „schvaluji“, „mergni to“). Teprve potom proveď merge do `develop` (ideálně `git merge --no-ff <branch>`) a push `develop`. Po sloučení můžeš větev smazat (lokálně i na `origin`).
5. Do `main` sluč `develop` až po samostatném výslovném schválení uživatele (typicky při vydání nové verze); teprve tím se spustí produkční deploy na Netlify.
6. Neotvírej pull request, pokud o to uživatel nepožádá – PR spouští na Netlify Deploy Preview build.
7. Bez schválení uživatele nespouštěj `npm run deploy:pages` ani žádné jiné nasazení.

## Ověřování před sloučením

- Před předložením změny ke schválení spusť `npm run verify` (typecheck + lint + unit testy + build) a podle potřeby `npx playwright test`.
- Do commitu nezahrnuj nesouvisející soubory ani vygenerované výstupy (`dist/`, `test-results/`, `playwright-report/`).
- Lokální aplikace se spouští přes `start.cmd` (origin `http://127.0.0.1:47821`), E2E testy používají port 47822.
