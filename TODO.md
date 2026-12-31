# TODO – feedback od učitele

Nápady a připomínky k pozdějšímu rozpracování. Hotové položky se přesouvají do sekce **Hotovo** (nebo se škrtnou).

## K implementaci

_(žádné otevřené položky)_

## Hotovo

### Připravovaná verze

- [x] **Úvodní landing page** – úvodní stránka s velkými kartami fungujícími jako odkazy na jednotlivé moduly aplikace (Faktury, Finance, Výuka, Studenti, Odběratelé, Nastavení), se souhrnnými údaji na kartách a sekcí „K vyřízení“ (faktury po splatnosti, přečerpané hodiny, záloha, koncepty).

### Verze 2.3.0

- [x] **Změna stavu studenta místo tlačítka „Ukončit“** – v seznamu studentů je místo tlačítka pro ukončení výběr stavu (*Pravidelný*, *Nepravidelný*, *Pauza*, *Ukončeno*); ukončení se potvrzuje.
- [x] **Nový předmět a text e-mailu k faktuře** – předmět `Lekce angličtiny - Faktura č. ****`, text začíná „Krásný den,“, obsahuje částku a datum splatnosti a je bez uvedení e-mailu.
- [x] **Datum odeslání faktury** – u faktur se ukládá první úspěšné odeslání přes Gmail a datum poslední upomínky.
- [x] **Indikace odeslání u faktur** – odeslané faktury mají odznak „Odesláno“ a v detailu datum odeslání.
- [x] **Tlačítko „Poslat upomínku“** – vystavenou nezaplacenou fakturu lze znovu odeslat s PDF jako upomínku s předmětem `Upomínka - Lekce angličtiny - Faktura č. ****` a vlastním textem.
- [x] **Logo místo jména v záhlaví faktury** – pokud je uloženo logo, je v levé horní části faktury jen logo a jméno vyučujícího se tam neopakuje (v bloku Dodavatele a patičce zůstává).

### Verze 2.2.0

- [x] **Finanční dashboard** – měsíční přehled fakturovaných částek a hodin podle data splatnosti, kumulativní roční přehled a měsíční kalkulačka s ukládáním povinných odvodů a osobních výdajů.
- [x] **Poznámka k lekci** – krátká nepovinná poznámka při podrobném zadání lekce v kartě studenta (ne u rychlého „+1 h“ v přehledu Výuka).
- [x] **Celková částka u studenta** – kumulativní finanční hodnota všech vystavených a zaplacených faktur studenta bez konceptů a stornovaných.

### Verze 2.1.0

Všechny níže uvedené položky jsou hotové ve verzi aplikace **2.1.0**.

- [x] **E-mail studenta** – student má atribut `email` (e-mailová adresa, kterou používá pro přístup ke Google Disku učitele). Zobrazuje se v kartě studenta a hledání.
- [x] **Datum narození studenta** – student má atribut `birthday` (datum narození). Zobrazuje se v kartě studenta.
- [x] **Výchozí obsah řádku faktury u odběratele** – u odběratele lze nastavit výchozí text řádku faktury a výchozí cenu za jednotku (např. za hodinu), které se předvyplní při vytváření nové faktury pro tohoto odběratele. Ručně upravený řádek se nepřepisuje.
- [x] **Více stavů studenta místo aktivní/archivovaný** – student může být ve stavu *Pravidelný*, *Nepravidelný*, *Pauza* nebo *Ukončeno*.
  - Původní archivovaný stav se mapuje na *Ukončeno* (včetně migrace stávajících dat).
  - Všechny ostatní stavy (*Pravidelný*, *Nepravidelný*, *Pauza*) se považují za aktivní.
  - Přehled studentů má záložky Aktivní / Ukončené, odznaky stavu a hledání filtruje i podle názvu stavu.
- [x] **Bez data uskutečnění plnění** – datum uskutečnění plnění bylo kompletně odstraněno z aplikace, dat, záloh i PDF.
- [x] **Text v patičce faktury** – v patičce je uvedeno: „Fyzická osoba zapsaná v živnostenském rejstříku. Neplátce DPH.“
- [x] **Pravá strana patičky faktury** – místo čísel stran obsahuje „Vystavil: {Plné jméno dodavatele}“.
- [x] **Bez jednotky na faktuře** – jednotka se u položek na faktuře (v PDF) neuvádí; v editoru a datech zůstává.
- [x] **Levandulová primární barva** – primární barva webu a faktury je levandulová místo zelenkavé (zlatý akcent zůstává, sémantická zelená pro úspěch/kladný zůstatek je oddělená).
- [x] **Stav faktury „Zaplaceno“** – faktury mají další stav *Zaplaceno*, do kterého se přepíná ručně. Zaplacenou fakturu lze vrátit zpět i stornovat; PDF zaplacené faktury má odznak ZAPLACENO a nemá QR platbu. Stav se počítá do zůstatku hodin.
- [x] **Hromadné akce v přehledu faktur** – možnost označit jednu nebo více faktur najednou a provést s nimi:
  - *Označit jako zaplaceno*,
  - *Stáhnout* (vícenásobné stažení jednotlivých PDF souborů).
- [x] **Layout detailu studenta** – vlevo jsou údaje studenta a pod nimi historie faktur, vpravo pouze informace o výuce a zbývajících hodinách.
