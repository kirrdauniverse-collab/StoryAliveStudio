# AI szerkesztési minőségjavítás — 2026-11-28

## Implementált változások
- A korrektúra és javítás feladatutasításai angol vezérlőnyelvre váltottak; a javított szöveg a forrás nyelvén marad, az indoklás és a kategória megnevezése pedig a felület nyelvén jelenik meg.
- A korrektúra szigorúan objektív hibákra korlátozódik; nem kér stíluspolírozást, szinonimacserét vagy átírást.
- A javítás feladat csak indokolt helyesírási, nyelvtani, központozási, ismétlési vagy világossági javítást kér; a szerzői hang és jelentés megőrzése hangsúlyos.
- Determinisztikus validator szűri a változatlan, hiányzó magyarázatú, meta-jellegű, illetve a bemeneti szövegben nem pontosan megtalálható idézetre hivatkozó javaslatokat.
- A korrektúra/javítás mód üres JSON tömbje érvényes eredmény (nincs igazolt hiba), nem kényszerít automatikus újrapróbálkozásra.
- A validatorhoz 4 alapteszt került: valódi javaslat, változatlan/inventált idézet elutasítása, üres lista, más módok érintetlensége.

- A forrásnyelv és a felület nyelve különválik: például német szöveg magyar felületen német javítást és magyar nyelvű magyarázatot eredményez.\n\n## Megjegyzés
Ez a commit a prompt és javaslat-szűrés első finomhangolási köre. A teljes alkalmazás buildjét és Bun tesztcsomagját a GitHub távoli szerkesztő eszközével nem futtattuk; az új teszteket a helyi futtatás során ellenőrizni kell.