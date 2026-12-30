# AGENTS.md – pokyny pro AI agenty

Tento repozitář je lokální česká aplikace **Faktury** (React + Vite + TypeScript, data v IndexedDB, bez backendu). Popis funkcí, spouštění a testů je v `README.md`.

Hlavní větev `main` je automaticky nasazovaná na Netlify (produkční adresa <https://adeli-faktury.netlify.app/>).

## Git workflow – změny vždy na nové branchi

Netlify je propojené s GitHubem: každý push do `main` spustí nový build a produkční deploy, což spotřebovává Netlify kredity. Proto platí:

1. **Nikdy necommituj ani nepushuj přímo do `main`.** Každou změnu (funkci, opravu, dokumentaci) dělej na nové větvi vytvořené z aktuálního `main` – např. `git switch -c feat/<nazev>`, `fix/<nazev>` nebo `docs/<nazev>`.
2. Na branchi commituj a pushuj jen tuto větev (`git push -u origin <branch>`). Produkční deploy se tím nespustí.
3. **Do `main` sluč branch až po výslovném schválení uživatele** (např. „schvaluji“, „mergni to“, „deployni“). Teprve potom proveď merge do `main` (ideálně `git merge --no-ff <branch>`) a push `main`. Po sloučení můžeš větev smazat (lokálně i na `origin`).
4. Neotvírej pull request, pokud o to uživatel nepožádá – PR spouští na Netlify Deploy Preview build.
5. Bez schválení uživatele nespouštěj `npm run deploy:pages` ani žádné jiné nasazení.

## Ověřování před sloučením

- Před předložením změny ke schválení spusť `npm run verify` (typecheck + lint + unit testy + build) a podle potřeby `npx playwright test`.
- Do commitu nezahrnuj nesouvisející soubory (např. rozpracovaný `TODO.md`) ani vygenerované výstupy (`dist/`, `test-results/`, `playwright-report/`).
- Lokální aplikace se spouští přes `start.cmd` (origin `http://127.0.0.1:47821`), E2E testy používají port 47822.
