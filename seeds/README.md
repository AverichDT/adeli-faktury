# Syntetická data pro testování

Složka obsahuje vygenerované zálohy se smyšlenými daty. Nejsou v nich žádné údaje skutečných studentů ani odběratelů.

## Jak seed použít

1. V aplikaci si nejdřív stáhněte zálohu svých současných dat (**Nastavení → Stáhnout zálohu**). Obnova seedu stávající data v prohlížeči nahradí.
2. Otevřete **Nastavení → Obnovit ze zálohy** a vyberte příslušný soubor JSON ze složky `seeds/`.
3. Potvrďte obnovu. Aplikace přejde na přehled faktur a data jsou připravená k testování.
4. Pro návrat k původním datům použijte zálohu z kroku 1.

Seed je běžná záloha formátu verze 5, takže projde stejnou validací jako každá jiná záloha. Načíst ho lze i na úvodní obrazovce prvního spuštění.

## Vygenerovaný seed

- `synthetic-faktury-2026.json` – výchozí seed pro rok 2026.

### Co obsahuje

- 1 dodavatele, 3 odběratele a 5 studentů ve všech stavech (Pravidelný, Nepravidelný, Pauza, Ukončeno).
- 46 lekcí, část s poznámkou a část bez poznámky.
- 24 faktur: vystavené, zaplacené, stornovanou, koncept a fakturu s hotovostí. Vystavené a zaplacené faktury mají vyplněné datum odeslání, jedna vystavená faktura i datum upomínky.
- 4 uložené měsíční kalkulace (únor, březen, září, listopad).
- datum poslední zálohy je záměrně 15. 11. daného roku – k 31. 12. je tedy starší než 30 dní, takže úvodní přehled zobrazí upozornění na zálohu.

### Úvodní přehled (landing page)

Seed je připravený tak, aby na úvodním přehledu byly vidět všechny části včetně upozornění. Hodnoty platí k 31. 12. 2026; v jiném roce se mohou termíny splatnosti vůči aktuálnímu dni lišit.

- **K vyřízení:** 9 faktur po splatnosti (14 035 Kč), 1 aktivní student s přečerpanými hodinami (Tomáš Dvořák, −1 h), záloha starší než 30 dní a 1 koncept.
- **Karty modulů:** k úhradě 15 635 Kč za 10 faktur, zbývá odučit 30,5 h, 4 aktivní studenti, poslední záloha je zobrazená jen v upozornění.
- **Filtr Po splatnosti:** na stránce Faktury zobrazí 9 faktur; odkaz z přehledu na něj vede přímo.

### Očekávané hodnoty pro rok 2026

Faktury se do měsíce počítají podle data splatnosti.

| Měsíc | Fakturováno | Hodiny | Počet faktur |
| --- | ---: | ---: | ---: |
| Leden | 3 000,00 Kč | 8 h | 2 |
| Únor | 2 950,00 Kč | 7 h | 2 |
| Březen | 3 415,00 Kč | 8,5 h | 2 |
| Duben | 760,00 Kč | 2 h | 1 |
| Květen | 2 950,00 Kč | 7 h | 2 |
| Červen | 3 520,00 Kč | 9 h | 2 |
| Červenec | 760,00 Kč | 2 h | 1 |
| Srpen | 2 950,00 Kč | 7 h | 2 |
| Září | 3 140,00 Kč | 8 h | 2 |
| Říjen | 1 350,00 Kč | 3 h | 1 |
| Listopad | 2 740,00 Kč | 7 h | 2 |
| Prosinec | 3 350,00 Kč | 8 h | 2 |
| **Celkem** | **30 885,00 Kč** | **76,5 h** | **21** |

- Leden obsahuje fakturu vystavenou v prosinci 2025 se splatností 5. 1. 2026.
- Říjen neobsahuje stornovanou fakturu.
- Prosinec neobsahuje koncept.
- Faktura se splatností 5. 1. 2027 patří do roku 2027 (1 600,00 Kč, 4 h, 1 faktura).

Uložené kalkulace:

| Měsíc | Fakturováno | Povinné odvody | Osobní výdaje | Zůstatek |
| --- | ---: | ---: | ---: | ---: |
| Únor | 2 950,00 Kč | 3 000,00 Kč | 2 000,00 Kč | −2 050,00 Kč |
| Březen | 3 415,00 Kč | 6 000,00 Kč | 7 000,00 Kč | −9 585,00 Kč |
| Září | 3 140,00 Kč | 1 500,00 Kč | 1 000,00 Kč | +640,00 Kč |
| Listopad | 2 740,00 Kč | 2 800,00 Kč | 0,00 Kč | −60,00 Kč |

### Studenti a zůstatky

| Student | Stav | Nafakturováno | Odučeno | Zbývá | Vystaveno celkem |
| --- | --- | ---: | ---: | ---: | ---: |
| Anna Ukázková | Pravidelný | 32,5 h | 13,5 h | 19 h | 12 875,00 Kč |
| Jakub Novák | Nepravidelný | 16 h | 8,5 h | 7,5 h | 6 400,00 Kč |
| Ema Svobodová | Pravidelný | 15 h | 10 h | 5 h | 6 750,00 Kč |
| Tomáš Dvořák | Pauza | 13 h | 14 h | −1 h (přečerpáno) | 4 940,00 Kč |
| Klára Pokorná | Ukončeno | 4 h | 3 h | 1 h | 1 520,00 Kč |

Vystaveno celkem zahrnuje vystavené a zaplacené faktury, bez konceptů a storna (u Anny tedy i fakturu se splatností v lednu 2027).

## Opakované vygenerování a rozšíření

Seed generuje skript `scripts/generate-seed.mjs` (bez závislostí, čistý Node.js). Stejný rok vytvoří stejný soubor.

```powershell
npm run seed                         # aktuální rok → seeds/synthetic-faktury-RRRR.json
npm run seed -- --year 2027          # jiný rok
npm run seed -- --year 2027 --out seeds/vlastni.json
```

Pro rozšíření dat upravte příslušnou část ve `scripts/generate-seed.mjs` (odběratele, studenty, faktury, lekce nebo kalkulace) a seed znovu vygenerujte. Nová pole a vazby je potřeba doplnit tak, aby výsledek prošel validací zálohy; na to dohlíží test `src/domain/seed.test.ts`, který všechny soubory ve složce `seeds/` ověří pomocí `parseBackupFile`.
