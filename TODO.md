# TODO – feedback od učitele

Nápady a připomínky k pozdějšímu rozpracování. Hotové položky se přesouvají do sekce **Hotovo** (nebo se škrtnou).

## K implementaci

- [ ] **E-mail studenta** – student má mít atribut `email` (e-mailová adresa, kterou používá pro přístup ke Google Disku učitele).
- [ ] **Datum narození studenta** – student má mít atribut `birthday` (datum narození).
- [ ] **Výchozí obsah řádku faktury u odběratele** – u odběratele lze nastavit výchozí text řádku faktury a výchozí cenu za jednotku (např. za hodinu), které se použijí při vytváření nové faktury pro tohoto odběratele.
- [ ] **Více stavů studenta místo aktivní/archivovaný** – student může být v některém z těchto stavů: *Pravidelný*, *Nepravidelný*, *Pauza*, *Ukončeno*.
  - Z pohledu funkcionality se aktuální archivovaný stav mapuje na *Ukončeno*.
  - Všechny ostatní stavy (*Pravidelný*, *Nepravidelný*, *Pauza*) se považují za aktivní.
- [ ] **Bez data uskutečnění plnění** – datum uskutečnění plnění se nebude na faktuře uvádět.
- [ ] **Text v patičce faktury** – místo stávajícího textu („Dodavatel není plátcem DPH.“) bude v patičce uvedeno: „Fyzická osoba zapsaná v živnostenském rejstříku. Neplátce DPH.“
- [ ] **Pravá strana patičky faktury** – místo čísel stran bude obsahovat „Vystavil: {Plné jméno dodavatele}“.
- [ ] **Bez jednotky na faktuře** – na faktuře se nebude uvádět jednotka (u položek).
- [ ] **Stav faktury „Zaplaceno“** – faktury mají mít další stav *Zaplaceno*; do tohoto stavu se přepíná ručně.
- [ ] **Hromadné akce v přehledu faktur** – možnost označit jednu nebo více faktur najednou a provést s nimi:
  - *Označit jako uhrazeno*,
  - *Stáhnout* (ideálně jako více souborů najednou, nebo jako archiv ZIP).

## Hotovo

_(zatím nic)_
