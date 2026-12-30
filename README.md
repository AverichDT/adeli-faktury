# Faktury – Adéla

Lokální česká aplikace pro vystavování faktur za výuku anglického jazyka a evidenci odučených lekcí. Běží ve vašem počítači a v prohlížeči – nemá vlastní backend ani databázi. Všechna data (nastavení dodavatele, odběratelé, studenti, lekce, koncepty, vystavené i stornované faktury) jsou uložená v IndexedDB přímo v profilu vašeho prohlížeče. Jediné, co aplikace může odeslat mimo prohlížeč, jsou e-maily, které sami odešlete přes Gmail – proto se u mailování vždy počítá s připojením k internetu.

Aplikace je určená pro **neplátce DPH**: na fakturách je vždy uvedeno „Dodavatel není plátcem DPH.“, nepočítá se DPH a nikde se nepoužívá označení „Daňový doklad“.

---

## Co aplikace umí

- **Nastavení dodavatele** – jméno, adresa, nepovinné IČO/DIČ, e-mail, telefon, číslo účtu a IBAN, výchozí splatnost, výchozí jednotka, číslování faktur a volitelné logo.
- **Odběratelé** – kdo faktury hradí (rodiče, firmy i studenti, kteří platí sami). Seznam s vyhledáváním, přidání, úprava, archivace a obnovení, historie faktur a přehled studentů, které odběratel hradí. Archivovaný odběratel se nenabízí u nové faktury ani u nového studenta, jeho údaje a historie zůstávají zachované.
- **Studenti** – komu probíhá výuka. U každého studenta lze vybrat výchozího odběratele, nebo ho rovnou vytvořit (student hradí sám – jméno se převezme ze studenta, nebo hradí jiná osoba). Seznam s hledáním, archivace a obnovení. Archivovaný student se nezobrazuje v přehledu Výuka ani v nabídce u nových faktur; jeho zůstatek, lekce a historie zůstávají.
- **Výuka (evidence hodin)** – přehled aktivních studentů a jejich zbývajících hodin. Zbývající hodiny = součet množství všech položek na **vystavených** fakturách studenta mínus součet odučených lekcí. Koncepty ani stornované faktury se nepočítají. Záporný zůstatek je povolený a zobrazí se červeně jako „přečerpáno“. Studenti, které hradí stejný odběratel, mají každý vlastní zůstatek.
- **Lekce** – v kartě studenta lze zapsat odučenou lekci (výchozí 1 h, krokování po 0,5 h, volitelný vstup, max. 8 h na lekci) a omylem zapsanou lekci odebrat (s potvrzením). V přehledu Výuka je rychlé tlačítko „+1 h“.
- **Faktury** – koncept (lze upravit nebo smazat) → vystavená faktura (neměnná, s jedinečným pořadovým číslem a uloženým snímkem údajů) → stornovaná faktura (číslo zůstává, PDF má vodoznak STORNOVÁNO a nemá QR platbu).
  - U faktury se vybírá **student** (komu se učilo) a **odběratel** (kdo hradí). Při výběru studenta se předvyplní jeho výchozí odběratel, u konkrétní faktury ho lze změnit.
  - Student se na fakturu vytiskne jako „Za studenta: …“ jen tehdy, když se jeho jméno liší od jména odběratele (student hradí sám → řádek se nevytiskne).
  - Oba údaje se ukládají jako snímek při vystavení, pozdější změny v kartách je nemění.
- **„Vytvořit podobnou fakturu“** – z vystavené nebo stornované faktury vytvoří nový koncept s novými daty vystavení a splatnosti.
- **PDF na A4** – česká diakritika (vestavěný font Source Sans 3), vybíratelný text, číslo faktury, data, údaje dodavatele a odběratele, případně řádek „Za studenta“, tabulka položek, celková částka, platební údaje, QR Platba u převodu na účet, volitelné logo, více stránek s opakovanou hlavičkou a čísly stránek.
- **Náhled před vystavením** – vodoznak KONCEPT, bez konečného čísla a bez QR platby.
- **QR Platba (SPD)** – generuje se jen u převodu na účet a jen z českého IBAN. Variabilní symbol se předvyplní z čísla faktury (lze zadat ručně).
- **E-mailová šablona a odesílání přes Gmail** – tlačítko E-mail otevře okno s příjemcem (e-mail odběratele), předmětem a textem. Po propojení s Gmailem (Nastavení → Odesílání e-mailů přes Gmail) lze e-mail i s PDF přílohou odeslat přímo z aplikace přes Gmail API. Odesílá se z přihlášeného Gmail účtu, PDF faktury se přiloží automaticky a odeslání vyžaduje připojení k internetu. Záložní možností zůstává otevření e-mailového klienta přes `mailto:` (PDF se přikládá ručně), kopírování textu a stažení PDF.
- **Tisk** – „Otevřít pro tisk“ otevře PDF v novém panelu prohlížeče.
- **Záloha a obnova** – export všech dat do souboru JSON (verze 2: nastavení, odběratelé, studenti, lekce, faktury) a import, který po potvrzení nahradí všechna data v aktuálním prohlížeči.
- **Internet pro mailování** – aplikace nemá vlastní server; připojení k internetu je potřeba pro odesílání e-mailů přes Gmail (a při úplně prvním spuštění pro stažení závislostí a sestavení aplikace).

---

## Požadavky

- Windows 10 nebo novější.
- [Node.js 22](https://nodejs.org) nebo novější (stačí nainstalovat standardně, bez dalšího nastavení).
- Moderní prohlížeč (Chrome, Edge, Firefox).
- Připojení k internetu pro odesílání e-mailů přes Gmail; při úplně prvním spuštění také pro stažení závislostí a sestavení aplikace.

---

## První spuštění

1. Dvakrát klikněte na **`start.cmd`** ve složce projektu.
2. Při úplně prvním spuštění se nainstalují závislosti (`npm install`) a aplikace se sestaví (`npm run build`). Může to trvat několik desítek sekund až minut. Skript sám otevře prohlížeč na adrese **<http://127.0.0.1:47821>**.
3. Aplikace vás přivítá průvodcem **„Začněme nastavením dodavatele“**. Vyplňte jméno, adresu a číslo účtu (IBAN se dopočítá sám) a uložte nastavení. Tím se dostanete na přehled faktur.
4. Pokud už máte zálohu z dřívějška, klikněte v úvodním okně na **„Mám zálohu – obnovit data“** a vyberte soubor JSON. Data se obnoví a aplikace přejde na přehled faktur.

Okno s běžícím serverem nechte otevřené. Aplikaci ukončíte klávesami `Ctrl+C` v tomto okně nebo zavřením okna. Data v prohlížeči tím nezmizí.

### Co dělá `start.cmd`

- Zkontroluje, zda je nainstalovaný Node.js (jinak zobrazí českou chybu).
- Pokud chybí složka `node_modules`, spustí `npm install`.
- Spustí `node scripts/serve.mjs --ensure-build`, který v případě potřeby sám přebuduje aplikaci (např. po aktualizaci zdrojových souborů) a spustí lokální statický server.
- Když aplikace už běží (na stejném portu odpovídá aplikace Faktury), **nejsou spuštěné dvě instance** – jen se znovu otevře prohlížeč s již běžící aplikací.
- Když port 47821 používá jiný program, skript zobrazí českou chybu a skončí. Data v prohlížeči zůstávají nedotčená.

> **Důležité:** Data jsou vázaná na přesnou adresu `http://127.0.0.1:47821`. Kdybyste aplikaci otevřeli na jiném portu (např. přes `npm run dev`), uvidíte prázdnou databázi – nejde o ztrátu dat, jen o jiný původ (origin) v prohlížeči.

---

## Online verze (Netlify)

Aplikace je zdarma dostupná na adrese **<https://adeli-faktury.netlify.app/>** – zdrojový repozitář je <https://github.com/AverichDT/adeli-faktury>.

- Online verze je stejná statická aplikace bez backendu. Data se ukládají jen do IndexedDB v prohlížeči, ve kterém aplikaci otevřete – každý návštěvník má vlastní data a nic se neukládá na server. Přes internet se odesílají pouze e-maily, které sami odešlete přes Gmail.
- Online adresa je jiný původ (origin) než lokální `http://127.0.0.1:47821`, takže data z lokálního `start.cmd` a z online verze se automaticky nesdílejí. Přeneste je pomocí **Nastavení → Stáhnout zálohu** a **Obnovit ze zálohy**.
- Repozitář je veřejný (zdarma); fakturační data ani zálohy se do repozitáře neukládají.
- Netlify je propojené s repozitářem přes GitHub: každý push do větve `main` automaticky spustí build (`npm run build`) a publikuje `dist/`; pull requesty dostávají náhledová nasazení. Konfigurace je v `netlify.toml` (Node 22, build, SPA přesměrování `/*` → `/index.html`).
- Volitelná alternativa: **`npm run deploy:pages`** (`scripts/deploy-pages.mjs`) sestaví aplikaci s `VITE_BASE=/adeli-faktury/`, přidá `404.html` jako SPA fallback a odešle výsledek do větve `gh-pages` pro GitHub Pages (v nastavení repozitáře pak stačí zapnout Pages → „Deploy from a branch“ → `gh-pages` / `(root)`). Tato cesta potřebuje funkční GitHub Actions – v prosinci 2026 GitHub běžce pro tento repozitář nepřiděloval, proto je hlavní hosting Netlify.
- Lokální spuštění přes `start.cmd` se nemění – build bez `VITE_BASE` používá kořen `/` (proto na Netlify funguje výchozí konfigurace bez dalšího nastavení). Aplikace obsahuje výchozí Google OAuth Client ID pro Gmail; volitelně ho lze přepsat při buildu proměnnou prostředí `VITE_GOOGLE_CLIENT_ID` (viz `.env.example`) nebo přímo v aplikaci.

---

## Odesílání e-mailů přes Gmail (volitelné nastavení)

Aplikace umí odeslat fakturu přímo z detailu vystavené faktury tlačítkem **Odeslat přes Gmail** – e-mail se odešle z přihlášeného Gmail účtu a PDF faktury se přiloží automaticky. Odesílání jde přímo z prohlížeče přes Gmail API (Google Identity Services, token model), takže **žádný vlastní backend není potřeba**. Připojení k internetu je pro odeslání e-mailu nutné.

### Co je potřeba nastavit

Aplikace už obsahuje výchozí veřejný Google OAuth Client ID
(`877651899677-rih9r9fpplnipdkvaosporkq085r9cb1.apps.googleusercontent.com`), takže v ní obvykle nemusíte nic
vyplňovat – stačí v Google Cloud projektu, ke kterému Client ID patří, nastavit níže uvedené a kliknout na
**Připojit Gmail**. Vlastní Client ID z jiného projektu lze volitelně vložit v **Nastavení → Odesílání e-mailů
přes Gmail** (do `localStorage` daného prohlížeče) nebo dodat při buildu proměnnou `VITE_GOOGLE_CLIENT_ID`
(např. v Netlify Environment variables nebo v lokálním `.env.local`).

1. V **Google Cloud Console** (`console.cloud.google.com`) vyberte projekt, ke kterému Client ID patří, a v **APIs & Services → Library** zapněte **Gmail API**.
2. V **Google Auth Platform → Audience** (dříve OAuth consent screen) zvolte typ **External**, aplikaci ponechte v režimu **Testing** a v **Test users** přidejte Gmail účty, ze kterých se mají faktury odesílat. Pro osobní používání to stačí – Google při přihlášení zobrazí standardní upozornění, že aplikace není ověřená (pokračujte přes „Advanced → Continue“). Pro veřejné zpřístupnění dalším uživatelům by bylo potřeba ověření citlivého rozsahu `gmail.send` u Googlu.
3. V **Google Auth Platform → Clients** otevřete příslušný OAuth klient typu **Web application** (nebo vytvořte nový) a do **Authorized JavaScript origins** přidejte přesnou adresu, na které aplikaci používáte (bez cesty za doménou):
   - lokálně `http://127.0.0.1:47821`,
   - online `https://adeli-faktury.netlify.app`,
   - případně adresu vývojového serveru (`npm run dev`).
4. Pokud používáte výchozí Client ID, pole v Nastavení neměňte. Pro vlastní projekt zkopírujte vzniklé **Client ID** (končí na `.apps.googleusercontent.com`), přepište jím výchozí hodnotu v **Nastavení → Odesílání e-mailů přes Gmail** a klikněte na **Uložit Client ID**. Client ID je veřejný identifikátor, není to tajný klíč.
5. Klikněte na **Připojit Gmail** a přihlaste se účtem Google, ze kterého se mají faktury odesílat. Stejné přihlášení se nabídne i při prvním odesílání faktury.

### Jak to funguje a na co si dát pozor

- Odesílatelem je vždy **přihlášený Gmail účet**; jako `Reply-To` se nastaví e-mail dodavatele z Nastavení, pokud se liší. Adresa v podpisu e-mailu zůstává e-mail dodavatele.
- Aplikace žádá jen rozsahy `openid email` (zjistění adresy přihlášeného účtu) a `https://www.googleapis.com/auth/gmail.send` (odeslání e-mailu). Ke schránce nečte nic dalšího.
- Access token platí přibližně hodinu a je uložený jen v paměti stránky – po obnovení stránky se při dalším odeslání znovu přihlásíte (bez opakovaného souhlasu). Client ID zůstává uložené.
- Odesílání podléhá limitům Gmailu (denní počet zpráv, max. 25 MB na zprávu); faktura je řádově mnohem menší.
- Když Gmail není nastavený nebo se odeslání nepodaří, okno e-mailu zobrazí srozumitelnou chybu a dál funguje ruční varianta přes `mailto:`.

---

## Denní použití

1. Spusťte `start.cmd` (nebo nechte okno se serverem otevřené a aplikaci jen otevřete v prohlížeči).
2. **Odběratelé → Nový odběratel** – zadejte, kdo faktury hradí (jméno, adresa, nepovinně IČO/DIČ, e-mail, telefon).
3. **Studenti → Nový student** – zadejte jméno studenta a zvolte výchozího odběratele:
   - existující odběratel ze seznamu,
   - „Student hradí sám – vytvořit odběratele“ (jméno odběratele se převezme ze studenta, dokud ho ručně nezměníte),
   - „Hradí jiná osoba – vytvořit odběratele“,
   - nebo „Zatím neurčeno“ (odběratele lze doplnit později v kartě studenta tlačítkem „Vytvořit odběratele ze studenta“).
4. **Faktury → Nová faktura**:
   - vyberte studenta (nebo ho přidejte tlačítkem „Nový student“ přímo v editoru) – výchozí odběratel studenta se předvyplní,
   - v případě potřeby vyberte jiného odběratele (nebo ho přidejte tlačítkem „Nový odběratel“; při vybraném studentovi nabídne tlačítko „Student hradí sám – převzít jméno“),
   - vyplňte datum vystavení (splatnost se dopočítá jako vystavení + výchozí počet dní; ruční změna splatnosti zůstane zachovaná, tlačítko „Vrátit výchozí“ vrátí automatický výpočet; zkratka „Konec měsíce“ nastaví poslední den měsíce),
   - vyberte způsob platby (převod na účet / hotově – u hotovosti se nevypisují platební údaje ani QR),
   - přidejte položky (popis, množství, jednotka, cena za jednotku); částky se počítají v haléřích, bez zaokrouhlovacích chyb,
   - případně upravte variabilní symbol (číslice, max. 10) a poznámku.
5. **Náhled PDF** zobrazí koncept s vodoznakem KONCEPT. **Uložit koncept** ho uloží do archivu jako rozpracovaný. **Vystavit fakturu** po potvrzení přidělí jedinečné číslo a fakturu už nelze měnit.
6. Na detailu vystavené faktury můžete:
   - **Stáhnout PDF** (soubor `Faktura-<číslo>.pdf`),
   - **Otevřít pro tisk**,
   - **E-mail** – po nastavení Gmailu odeslat fakturu i s PDF přílohou přímo přes Gmail, případně zkopírovat text a otevřít e-mailového klienta (PDF přiložte ručně),
   - **Vytvořit podobnou fakturu** – nový koncept s dalším číslem,
   - **Stornovat fakturu** – volitelně s interní poznámkou (do PDF se nedostane). Číslo zůstává, PDF dostane vodoznak STORNOVÁNO a přijde o QR platbu. Stornovaná faktura se také odečte ze zůstatku hodin studenta.
7. **Výuka** – přehled aktivních studentů: zbývající hodiny, nafakturováno, odučeno, poslední lekce a rychlé „+1 h“. V kartě studenta (Studenti → student) najdete kartu „Výuka a zbývající hodiny“ s podrobným zápisem lekcí (1 h, krok 0,5 h, max. 8 h) a odebíráním omylem zapsaných lekcí.
8. Před opuštěním rozpracované faktury se aplikace zeptá, zda ji opravdu chcete opustit (u zavření karty prohlížeče upozorní standardní hláška prohlížeče).

### Výpočet zbývajících hodin

- **Nafakturováno** = součet množství **všech** položek (řádků) na vystavených fakturách daného studenta. Nerozhoduje jednotka ani popis položky.
- **Odučeno** = součet hodin všech zapsaných lekcí studenta.
- **Zbývá** = nafakturováno − odučeno. Může být záporné → zobrazí se červeně s označením „přečerpáno“.
- Koncepty a stornované faktury přispívají 0. Stornování faktury tedy hodiny odebere, odebrání lekce je naopak vrátí.
- Zůstatek je vždy dopočítaný z dat, nikde se neukládá. Odběratel do výpočtu nevstupuje – sourozenci se stejným odběratelem mají oddělené zůstatky.
- Archivovaný student se v přehledu Výuka nezobrazuje a jeho zůstatek se do celkových součtů nezapočítává; v jeho kartě zůstává vidět a lekce lze dál odebírat.

### Číslování faktur

- Výchozí formát `{ROK}{PORADI}` s třímístným pořadím a každoročním resetem → první faktura v roce 2026 má číslo `2026001`, další `2026002` atd.
- Formát, počet číslic i další pořadové číslo lze změnit v **Nastavení**. Použitá čísla se nikdy nepřidělí dvakrát – pokud by další číslo kolidovalo s existující fakturou, aplikace ho přeskočí.
- Čísla vystavených a stornovaných faktur se znovu nepoužívají. Stornováním se číslo neuvolní.
- Koncept číslo ještě nemá; číslo se přidělí až při vystavení (náhled čísla je vidět v editoru).

### Peníze a DPH

- Jediná měna je **CZK**, částky se zobrazují česky (`1 234,50 Kč`).
- Aplikace je pro **neplátce DPH** – žádné výpočty DPH neprovádí a daňové doklady nevystavuje.

---

## Data, záloha a obnova

- Data jsou uložená **jen v tomto prohlížeči** (IndexedDB) na tomto počítači. Nesynchronizují se mezi prohlížeči ani počítači.
- **Zálohu dělejte pravidelně** (a vždy před vymazáním dat prohlížeče, změnou prohlížeče nebo reinstalací Windows): **Nastavení → Stáhnout zálohu** uloží soubor `faktury-zaloha-RRRR-MM-DD.json` obsahující nastavení, odběratele, studenty, lekce, faktury i datum poslední zálohy.
- **Obnova:** **Nastavení → Obnovit ze zálohy** (nebo na úvodní stránce prvního spuštění „Mám zálohu – obnovit data“). Po výběru souboru se zobrazí potvrzení s počty odběratelů, studentů, lekcí a faktur; obnova **nahradí všechna stávající data** v tomto prohlížeči. Obnovit lze jen platný soubor zálohy této aplikace (verze 2).
- Data zůstávají zachovaná i po zavření prohlížeče, restartu počítače nebo znovuspuštění `start.cmd`. Prohlížeč ale může data smazat při vymazání „dat stránek“ / „cookies a další data webů“ – proto zálohujte.
- Při použití jiného prohlížeče nebo jiného uživatelského profilu budou data prázdná; přeneste je pomocí zálohy a obnovy.

---

## Řešení potíží

| Problém | Co s tím |
| --- | --- |
| Po dvojkliku na `start.cmd` se objeví „Node.js není nainstalovaný“ | Nainstalujte Node.js 22+ z <https://nodejs.org> a spusťte `start.cmd` znovu. |
| „Port 47821 už používá jiný program“ | Ukončete program, který port blokuje (často jiný vývojový server), nebo restartujte počítač. Data faktur tím nejsou dotčena. |
| Aplikace se otevře, ale je prázdná | Zkontrolujte adresu v prohlížeči – musí to být přesně `http://127.0.0.1:47821`. Jiný port = jiný původ = prázdná databáze. Zkontrolujte také, zda používáte stejný prohlížeč a profil. |
| Chybí PDF nebo se nezobrazí náhled | Zavřete a znovu otevřete fakturu, případně obnovte stránku. PDF lze vždy stáhnout tlačítkem „Stáhnout PDF“. |
| Chci aplikaci aktualizovat | Nahraďte soubory ve složce projektu (mimo `node_modules` a `dist`) a spusťte `start.cmd` – aplikace se sama přebuduje. Data v prohlížeči zůstávají. |
| Chci začít s čistým prohlížečem | V prohlížeči vymažte data webu `127.0.0.1:47821` (nejdřív si stáhněte zálohu!). |

---

## Vývoj a testy

```powershell
npm install            # instalace závislostí
npm run dev            # vývojový server Vite (jiný port/origin než start.cmd!)
npm run build          # typová kontrola + produkční build do dist/
npm run start          # spuštění lokálního serveru (stejné jako start.cmd bez kontroly Node)
npm run typecheck      # tsc --noEmit
npm run lint           # ESLint
npm run test           # unit testy (Vitest)
npm run test:e2e       # E2E testy (Playwright, Chromium)
npm run verify         # typecheck + lint + unit testy + build
npm run deploy:pages   # volitelně: build pro GitHub Pages a publikace do větve gh-pages
```

Před prvním spuštěním E2E testů je potřeba jednou nainstalovat prohlížeč Chromium pro Playwright:

```powershell
npx playwright install chromium
```

E2E testy spustí vlastní server na portu 47822 (`node scripts/serve.mjs --ensure-build --no-open --port 47822`), takže nekolidují s běžící aplikací na portu 47821. Testy pokrývají kompletní scénáře:

- první spuštění a nastavení dodavatele,
- založení odběratele a studenta (včetně vazeb student → odběratel, rychlého přidání z editoru, archivace, obnovení a historie),
- koncept, validace, ruční splatnost, náhled PDF s vodoznakem KONCEPT,
- vystavení faktury a přidělení jedinečného čísla,
- stažení PDF a kontrolu textu (česká diakritika, částky, data, „Dodavatel není plátcem DPH.“, QR platba, řádek „Za studenta“ jen při rozdílném jméně),
- e-mailovou šablonu (`mailto:`) a odeslání přes Gmail API s PDF přílohou (v E2E testu jsou Google OAuth i Gmail API simulované přes `page.route`),
- storno (číslo zůstává, vodoznak STORNOVÁNO, PDF bez QR),
- „Vytvořit podobnou fakturu“ a další jedinečné číslo,
- hotovostní fakturu bez QR a bez platebních údajů,
- výuku: hodiny ze všech řádků vystavených faktur, rychlé „+1 h“, krokování lekcí, přečerpání (záporný zůstatek), odebírání lekcí, vliv storna a konceptů, archivaci studenta,
- zálohu (verze 2) a obnovu v čistém profilu prohlížeče,
- zachování dat po zavření a znovuotevření prohlížeče (restart prohlížeče se stejným profilem).

### Struktura projektu

```
start.cmd                    jedno kliknutí: příprava, build, server, prohlížeč
scripts/serve.mjs            lokální statický server, health endpoint, kontrola portu, --ensure-build
src/
  app/                       router, layout, chybové stránky
  assets/fonts/              Source Sans 3 (TTF) + licence OFL
  components/                Modal, Toast, sdílené UI prvky
  data/                      Dexie databáze, repozitáře, hooks
  domain/                    čistá logika: peníze, data, číslování, validace, výuka/hodiny, banka/IBAN, SPD/QR, e-mail, záloha
  features/                  stránky: faktury, výuka, studenti, odběratelé, nastavení
  lib/                       stahování souborů, navigační pomocníci, base64, Gmail API klient (OAuth + odeslání)
  pdf/                       generování PDF (@react-pdf/renderer), stránkování, vodoznaky
  styles.css                 celý vzhled aplikace
tests/
  helpers/pdf.ts             extrakce textu z PDF (pdfjs-dist) pro testy
  e2e/                       Playwright scénáře
```

### Technologie

React 19, TypeScript (strict), Vite 7, React Router 7, Dexie 4 (IndexedDB), react-hook-form, zod, decimal.js, date-fns, @react-pdf/renderer, qrcode, Gmail API (Google Identity Services). Testy: Vitest + Testing Library + fake-indexeddb, Playwright + pdfjs-dist.

---

## Upozornění

Aplikace je nástroj pro vystavování faktur neplátce DPH a neposkytuje právní ani daňové poradenství. Podobu faktur, číslování, lhůty splatnosti, údaje o osobě a náležitosti dokladů si před ostrým použitím zkontrolujte (ideálně s účetním) podle aktuální právní úpravy. Data jsou uložená pouze lokálně v prohlížeči (kromě e-mailů, které sami odešlete přes Gmail) – za jejich zálohování odpovídá uživatel.
