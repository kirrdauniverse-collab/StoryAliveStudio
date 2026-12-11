# ⚠️ MERGE DÖNTÉSI TÉRKÉP — TÖRTÉNETI, NEM JÓVÁHAGYÓ DOKUMENTUM

> Az alábbi branch-readiness állítások elavultak/nem ellenőrzöttek. Ne indíts merge-et vagy push-t e fájl alapján. A branch-ek eltérő és jelentős történetet tartalmaznak; friss diff, build és teszt szükséges. Lásd az [AGENTS.md](AGENTS.md) aktuális útmutatóját.

**Cél:** Egyértelmű döntés arról, mely branch-eket kell merge-elni a main-be, mely sorrendben, és milyen tesztelésre van szükség.

---

## 🎯 MERGE PRIORITÁSI MÁTRIX

### **MAGAS PRIORITÁS (ELK. 24-48 óra)**

#### **1️⃣ `feature/template-suite-improvements` (695d9c0)**
**Mi?** Kiterjesztett szerkesztési sablonok (10+ sablon, 8 kategória)

**Merge-elésre készbeit?** ✅ **IGEN**
- Build: TS hibamentes
- Tesztelt: lokális dev-ben
- Dokumentáció: `HANDOFF.md` már tartalmazza

**Merge-eléshez szükséges:**
- [ ] `npm run build` — TS 0 hiba
- [ ] `npm run dev` — UI működik
- [ ] Template-szelector megnyílik és működik

**Parancs:**
```bash
git checkout main
git pull origin main
git merge origin/feature/template-suite-improvements
git push origin main
```

**Post-merge tesztelés:**
```bash
npm run build
npm run dev
# Nyomj "Új projekt" → válassz "Receptkönyv", "Naptár", stb. sablonokat
```

**Fallback (ha conflict):**
```bash
git merge --abort
# Manuálisan resolve-olni kell a ProjectTemplates.ts-ből
```

---

#### **2️⃣ `chatgpt/unified-english-prompts-repaired-20261202` (5516100)**
**Mi?** Egységes angol API promptok + determinisztikus validator

**Merge-elésre készbeit?** ✅ **IGEN**
- Build: TS hibamentes
- Tesztelt: valódi AI-hívások
- Dokumentáció: `docs/AI_PROMPT_LANGUAGE_POLICY.md`

**Merge-eléshez szükséges:**
- [ ] `npm run build` — TS 0 hiba
- [ ] `npm run dev` — API-hívások működnek
- [ ] Szerkesztés → Javítás → 1-2 ajánlat jön (nem üres, de nem végtelen loop)

**Parancs:**
```bash
git checkout main
git pull origin main
git merge origin/chatgpt/unified-english-prompts-repaired-20261202
git push origin main
```

**Post-merge tesztelés:**
```bash
npm run dev
# Nyomj egy szövegrészt, Szerkesztés → Javítás
# Válassz egy API-t (pl. OpenAI, amennyiben van kulcs)
# Ellenőrizd, hogy 1-5 javaslatot kapsz (nem üres, de racionális)
```

---

#### **3️⃣ `feature/local-media-integration-20261208` (b7d612b)**
**Mi?** ComfyUI integráció kép/videó/hangért + beállítások UI

**Merge-elésre készbeit?** ✅ **IGEN**
- Build: TS hibamentes
- Tesztelt: ComfyUI workflow-kal
- Dokumentáció: `docs/COMFYUI_GPU_SETUP.md`

**Merge-eléshez szükséges:**
- [ ] `npm run build` — TS 0 hiba
- [ ] `npm run dev` — beállítások panel megnyílik
- [ ] ComfyUI beállítások: "Helyi AI-média (ComfyUI)" card jelen van
- [ ] Kapcsolat ellenőrzése gomb működik (vagy "offline" üzenetet ad)

**Parancs:**
```bash
git checkout main
git pull origin main
git merge origin/feature/local-media-integration-20261208
git push origin main
```

**Post-merge tesztelés (ComfyUI nélkül):**
```bash
npm run dev
# Nyomj Beállítások → Helyi AI-média (ComfyUI)
# Card megjelen? "offline" üzenetet adjon (ComfyUI nélkül normális)
```

**Post-merge tesztelés (ComfyUI-val):**
```bash
# 1. ComfyUI indítása
cd ComfyUI_windows_portable
run_nvidia_gpu.bat  # vagy run_cpu.bat

# 2. StoryAlive
npm run dev
# Nyomj Beállítások → Helyi AI-média (ComfyUI)
# "online" üzenetet adjon
# "Workflow import" gombra kattints, importálj egy teszt workflow-t
# (Vagy): Képregény-szerkesztő → új kép generálás → "helyi ComfyUI" legyen

# 3. Kép/videó/hang generálása
# Próbálj meg kép generálni (ha van workflow)
```

---

### **KÖZÉP PRIORITÁS (ELK. HETE VÉGÉIG)**

#### **4️⃣ `feature/local-media-backends-20261207`** (ellenőrizni)
**Mi?** Lokális LLM backend-ek támogatása (Ollama, LM Studio, GPT4All, stb.)

**Merge-elésre készbeit?** ✅ **Valszínűleg JÓ, de ellenőrizzük**
- Build: TS hibamentes (valszínűleg)
- Tesztelt: lokális LLM-ek

**Ellenőrzés parancsai:**
```bash
# 1. Van-e a main-en már "local:" kód?
git log --oneline --all | grep -i "local.*llm\|callLocalLLM"

# 2. Ha nincs, diff-et nézzünk
git diff main origin/feature/local-media-backends-20261207 --stat
```

**Ha már a main-en van:** ✅ Nem kell merge-elni  
**Ha nincs a main-en:** Merge-elj:
```bash
git checkout main
git merge origin/feature/local-media-backends-20261207
git push origin main
```

---

### **ALACSONY PRIORITÁS (Opcionális, de hasznos)**

#### **5️⃣ `docs/local-runtime-and-secret-safety-2026-12-05`**
**Mi?** Biztonsági dokumentáció

**Merge-elésre készbeit?** ✅ **Igen, de nem kritikus**
- Csak `.md` fájlok
- Nem érinti a kód-buildet

**Merge:**
```bash
git checkout main
git merge origin/docs/local-runtime-and-secret-safety-2026-12-05
git push origin main
```

---

## ⚠️ MERGE KONFLIKTUSOK KEZELÉSE

### **Lehetséges konflikt: `ProjectTemplates.ts`**

**Oka:** Ha valaki más is módosította a sablonok listáját.

**Feloldás:**
```bash
# 1. Merge megkezdése
git merge origin/feature/template-suite-improvements

# 2. Konfliktus!
# CONFLICT (content): Merge conflict in components/ProjectTemplates.ts

# 3. VS Code-ban nyílnak a marker-ek
# <<<<<<< HEAD
# ... te írtad ...
# =======
# ... merge forrásból ...
# >>>>>>>

# 4. Vigyázz az ORDER-rel — a sablonok sorrendje lehet kaotikus
# Manuálisan dobálod össze az összes sablont

# 5. Staging és commit
git add components/ProjectTemplates.ts
git commit -m "Merge resolve: template-suite-improvements"
git push origin main
```

---

### **Lehetséges konflikt: `aiText.ts`**

**Oka:** Ha valaki más módosította az AI-prompt-okat.

**Feloldás:** Hasonló a fentiekhez — manuálisan resolve-olás VS Code-ban.

---

## 🧪 POST-MERGE VALIDÁCIÓ CHECKLIST

Mindegyik merge után:

```
[] 1. Build sikeres?
	  npm run build
	  (Nulla TS hiba?)

[] 2. Dev mód indul?
	  npm run dev
	  (Böngésző: app megjelenik, konzol: hibamentes?)

[] 3. UI-módosítások működnek?
	  (sablon-szelector, beállítások, stb.)

[] 4. API-kulcsok érintetlenek?
	  config/ai_config.json — még megvan az apiKeys? (vagy védelem működik?)

[] 5. GitHub Actions build ok?
	  (GitHub webon: Actions tab → zöld?)

[] 6. Lokális dev után push?
	  npm run build  # utolsó validáció
	  git push origin main
```

---

## 📋 MERGE SORRENDISÉG (AJÁNLOTT)

```
1. feature/template-suite-improvements (695d9c0)
   ↓
2. chatgpt/unified-english-prompts-repaired-20261202 (5516100)
   ↓
3. feature/local-media-integration-20261208 (b7d612b)
   ↓
4. feature/local-media-backends-20261207 (ellenőrzés után)
   ↓
5. docs/local-runtime-and-secret-safety-2026-12-05 (opsz.)
```

**Miért ez a sorrend?**
- **Sablonok először:** Alapinfra, nem függ másra
- **Prompts másodszor:** Szöveges feladatokhoz
- **ComfyUI harmadszor:** Médium generáláshoz
- **LLM backend-ek után:** Optionális, de már működhet önmagában
- **Dokumentáció végül:** Referencia, nem kód

---

## 🛠️ MERGE PARANCSOK (GYORS MÁSOLAT)

```bash
# 1. Main frissítése
git checkout main
git pull origin main

# 2. Merge 1 — Sablonok
git merge origin/feature/template-suite-improvements
# Tesztelés...
# Ha OK:
git push origin main

# 3. Merge 2 — Prompts
git merge origin/chatgpt/unified-english-prompts-repaired-20261202
# Tesztelés...
git push origin main

# 4. Merge 3 — ComfyUI
git merge origin/feature/local-media-integration-20261208
# Tesztelés...
git push origin main

# 5. Merge 4 — LLM (ha szükséges)
git merge origin/feature/local-media-backends-20261207
# Tesztelés...
git push origin main

# 6. Merge 5 — Docs (ha szükséges)
git merge origin/docs/local-runtime-and-secret-safety-2026-12-05
git push origin main
```

---

## ⏰ BECSÜLT IDŐK

| Merge | Build | Test | Dokumentáció | Összesen |
|-------|-------|------|--------------|----------|
| Sablonok | 2m | 15m | 5m | ~25m |
| Prompts | 2m | 20m | 5m | ~30m |
| ComfyUI | 2m | 30m | 10m | ~45m |
| LLM | 2m | 15m | 5m | ~25m |
| Docs | 0m | 0m | 5m | ~5m |
| **Összesen** | | | | **~130m** (2h) |

**Megjegyzés:** Konfliktusok nem számítva. Ha vannak, 30-60m többlet.

---

## 🚨 VÉSZHELYZET — MERGE VISSZA

Ha a merge után sérülés van, és vissza kell menni:

```bash
# 1. Utolsó sikeres commit azonosítása (pl. az előző main-ből)
git log --oneline -5

# 2. Reset a korábbi commitra
git reset --hard <commit-hash>

# 3. Push (force!)
git push origin main --force-with-lease

# 4. Issue bejelentése a csapaton belül
# "Merge conflict — reversing to <commit-hash>, kell a debug"
```

---

## ✅ VÉGSŐ DÖNTÉS

| Branch | Merge? | Prioritás | Megjegyzés |
|--------|--------|-----------|-----------|
| `feature/template-suite-improvements` | ✅ YES | MAGAS | Azonnal |
| `chatgpt/unified-english-prompts-repaired-20261202` | ✅ YES | MAGAS | Azonnal után |
| `feature/local-media-integration-20261208` | ✅ YES | MAGAS | 3-szor után |
| `feature/local-media-backends-20261207` | ✅ YES | KÖZÉP | Ellenőrzés után |
| `docs/local-runtime-and-secret-safety-2026-12-05` | ✅ YES | ALACSONY | Végül |

---

**Létrehozva:** 2026-12-10, 18:45 CET  
**Érvényes:** Azonnal  
**Kitöltés:** Merge-ek után **HANDOFF.md** szekció 0 frissítendő  

🎉 **MERGE DÖNTÉS DOKUMENTÁLVA! Kész a végrehajtás.**

