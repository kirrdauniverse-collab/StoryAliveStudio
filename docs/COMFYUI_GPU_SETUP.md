# ComfyUI GPU-kapcsolat — StoryAlive

## Mi került előkészítésre?

A StoryAlive szerveroldali ComfyUI-kapcsolatot biztosít az alábbi útvonalakon:

- `GET /api/comfyui/status` — kapcsolat és ComfyUI rendszer-/sorállapot.
- `POST /api/comfyui/prompt` — ComfyUI API-formátumú workflow beküldése.
- `GET /api/comfyui/history/:promptId` — feladat eredményének lekérése.
- `DELETE /api/comfyui/queue/:promptId` — várakozó/futó feladat törlésének kérése.
- `GET /api/comfyui/view?filename=...&subfolder=...&type=output` — elkészült kép/videó letöltése a szerveren keresztül.

A böngészőoldali kliens: `services/comfyUiClient.ts`.

## Szerver beállítása

A StoryAlive szervert futtató gépen/környezetben állítsd be:

- `COMFYUI_BASE_URL` — a ComfyUI API címe, például `http://127.0.0.1:8188`, vagy egy biztonságos HTTPS tunnel címe.
- `COMFYUI_API_KEY` — opcionális Bearer token, ha a ComfyUI elé hitelesítést kezelő gateway/proxy került.

A címet és a kulcsot kizárólag szerveroldali környezeti változóként szabad tárolni; ne tedd a kliensbe, localStorage-be vagy GitHubra. A ComfyUI alapkiépítésben nem feltétlenül biztosít hitelesítést, ezért nyilvános hálózatra ne tedd ki közvetlenül: használj privát hálózatot vagy hitelesített HTTPS proxyt.

## Ingyenes GPU-szolgáltatók

A Colab/Kaggle notebook önmagában nem állandó ComfyUI API-szerver. Kísérleti célra elindítható rajtuk ComfyUI és ideiglenes, védett tunnel, de a munkamenet megszakadhat, a GPU-keret elfogyhat, és a cím megváltozhat. Ezért a StoryAlive nem próbál automatikusan Colab/Kaggle fiókot létrehozni, GPU-t bérelni vagy fizetős szolgáltatást elindítani.

## StoryAlive-beállítás és feladatok

1. Indítsd el a ComfyUI-t, majd a szervert futtató környezetben add meg a `COMFYUI_BASE_URL` értékét (helyi telepítésnél például `http://127.0.0.1:8188`). Ha a ComfyUI előtt hitelesített gateway van, az opcionális `COMFYUI_API_KEY` is szerveroldali környezeti változó legyen.
2. Nyisd meg a StoryAlive **Beállítások** oldalát, majd a **Helyi AI-média (ComfyUI)** kártyát.
3. A ComfyUI-ban exportáld a workflow-t **Save (API Format)** formátumban. Az API workflow prompt mezőjébe illeszd be a `{{prompt}}` jelölőt, majd importáld a megfelelő Kép, Videó vagy Hangoskönyv / hang mezőbe.
4. Kapcsold be a **Helyi használat** kapcsolót az adott feladattípushoz. A **Kapcsolat ellenőrzése** gomb a StoryAlive szerver ComfyUI-proxyját kérdezi le.

A workflow JSON a böngésző helyi tárhelyén marad. A hozzá tartozó ComfyUI címet és kulcsot soha ne tedd localStorage-be, a klienskódba vagy GitHubra.

## Mit irányít helyi ComfyUI-ra?

- **Kép:** az alkalmazás közös képgenerálási szolgáltatását használó funkciók, például a képregény illusztrációi és a filmjelenetek kulcsképei.
- **Videó:** bekapcsolt videó-workflow esetén a MovieMaker a jelenet képével együtt videóklipet is kér. A videó-workflow-nak ComfyUI `videos` vagy `gifs` kimenetet kell létrehoznia.
- **Hangoskönyv / hang:** a lejátszóban a helyi TTS-workflow szolgáltatja a letölthető hangfájlt. A workflow-nak ComfyUI `audio` kimenetet kell létrehoznia.
- **Kódolás:** ez nem ComfyUI-feladat. A **Kódolás (Játékgenerátor)** modellválasztóban válassz `local:` kezdetű modellt, miután a Helyi LLM résznél engedélyezted és csatlakoztattad a helyi szolgáltatót.

A StoryAlive a ComfyUI-feladatokat sorban ellenőrzi, és 15 perc után hibát jelez. A ComfyUI node-ok és modellek választása a felhasználó által importált workflow-tól függ; a repó nem tartalmaz univerzálisan működő, előre telepített modellsablonokat. A helyi gépen kell ellenőrizni, hogy a workflow a megfelelő `images`, `videos`/`gifs` vagy `audio` fájltípust adja vissza.

## Költségvédelem

A StoryAlive nem indít felhő-GPU-bérlést. Csak a már beállított ComfyUI végpontot hívja. Ha külső GPU-szolgáltató később fizetős infrastruktúrát biztosít, annak elindítása és költségvállalása külön, kifejezett felhasználói művelet marad.
