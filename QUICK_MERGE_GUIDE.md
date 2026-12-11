# ⚡ GYORS MERGE ÚTMUTATÓ — TÖRTÉNETI DOKUMENTUM

> **NE futtasd az alábbi merge/push parancsokat ellenőrzés nélkül.** A branchenkénti readiness-állítások nem igazoltak, a branch-ek jelentősen divergálnak. Előbb olvasd el az [AGENTS.md](AGENTS.md) aktuális szabályait, hasonlítsd össze a teljes branch-diffet, és tesztelj. Ez a fájl nem jóváhagyás merge-re vagy push-ra.

**Célja:** A 5 branch 2-3 óra alatt a main-be integrálása. Ez az útmutató a konkrét parancsokat tartalmazza.

---

## ⏱️ IDŐBECSLÉS

| Lépés | Idő | Megjegyzés |
|-------|-----|-----------|
| 1. Előkészítés + build | 10m | npm install, build check |
| 2-6. Merge + test (5 branch) | 90m | Mindegyik branch: merge + build + push (kb 20m/db) |
| 7. Post-merge tesztelés | 20m | npm run dev, UI-teszt |
| 8. HANDOFF.md frissítés | 10m | Dokumentáció update |
| **Összesen** | **~130m** | **2-2.5 óra** |

---

## 🚀 LÉPÉSENKÉNTI ÚTMUTATÓ

### **ELŐKÉSZÍTÉS (10 perc)**

```bash
cd C:\StoryAlive_Github

# 1. Status ellenőrzés
git status
# Output: "Your branch is 2 commits ahead of 'origin/main'"
# (commit fe070ef, 74867f3 — az új dokumentációk)

# 2. Main frissítése (ha volt konflikt vagy más push)
git fetch origin
git log --oneline -1 HEAD
git log --oneline -1 origin/main

# 3. Build ellenőrzés (ha még nem csináltad)
npm run build
# Ha hiba: NE MERGE-ELJ, amíg nem tiszta!
```

---

## **MERGE 1 — SABLONOK (15-20 perc)**

### **1.1 Branch ág ellenőrzése**
```bash
git log --oneline -1 origin/feature/template-suite-improvements
# Output: 695d9c0 Use uploaded lead image in classic newspaper layout
```

### **1.2 Merge-elés**
```bash
git merge origin/feature/template-suite-improvements
# Output: "Merge made by the 'ort' strategy."
# Ha conflict: oldd meg kézzel VS Code-ban
```

### **1.3 Build validáció**
```bash
npm run build
# 0 error? Jó!
# Error? Oldd meg, commit a fix-et
```

### **1.4 Push**
```bash
git push origin main
# Output: "2 objects, 1 reference..."
# Zöld GitHub Actions build után OK
```

---

## **MERGE 2 — ANGOL PROMPTS (15-20 perc)**

### **2.1 Merge**
```bash
git merge origin/chatgpt/unified-english-prompts-repaired-20261202
```

### **2.2 Build + Test**
```bash
npm run build
# OK?

npm run dev
# Dev tools → Console — hibamentes?
```

### **2.3 Push**
```bash
git push origin main
```

---

## **MERGE 3 — COMFYUI (20-30 perc)**

### **3.1 Merge**
```bash
git merge origin/feature/local-media-integration-20261208
```

### **3.2 Build + Test**
```bash
npm run build

npm run dev
# App megnyílt?
# Beállítások → "Helyi AI-média (ComfyUI)" — card jelen van?
```

### **3.3 Push**
```bash
git push origin main
```

---

## **MERGE 4 — LLM BACKEND-EK (15-20 perc)**

### **4.1 Ellenőrzés — már a main-en van-e?**
```bash
git log --oneline main | grep -i "local.*llm\|callLocalLLM"
# Ha már vannak: SKIP! (3-szor után feltehetően már jó)
```

### **4.2 Merge (ha szükséges)**
```bash
git merge origin/feature/local-media-backends-20261207

npm run build
npm run dev
# Beállítások → "Helyi AI" → LLM status jelen van?

git push origin main
```

---

## **MERGE 5 — DOKUMENTÁCIÓ (5 perc)**

### **5.1 Merge**
```bash
git merge origin/docs/local-runtime-and-secret-safety-2026-12-05

# Nincs kód, csak dokumentáció → nem kell build
npm run build  # de azért
git push origin main
```

---

## **POST-MERGE TESZTELÉS (20 perc)**

### **6.1 Clean build**
```bash
npm run build
# Zéró TS error?
```

### **6.2 Dev mód**
```bash
npm run dev
# App megnyílt?
# Console — hibamentes?
```

### **6.3 UI Teszt**
```
1. Új projekt → Sablonok kiválasztása
   ✓ Klasszikus könyv
   ✓ Verseskötet
   ✓ Naptár
   ✓ Képregény

2. Szerkesztés → Javítás (egy API-val, pl. OpenAI)
   ✓ Javaslatot kapsz?

3. Beállítások → Helyi AI-média (ComfyUI)
   ✓ Card megjelenik?
   ✓ "Offline" üzenetet ad?

4. Beállítások → Helói AI
   ✓ LLM backend választó megjelenik?
   ✓ "Offline" vagy "unknown" status?
```

---

## **DOKUMENTÁCIÓ FRISSÍTÉS (10 perc)**

### **7.1 HANDOFF.md frissítés**

Nyisd meg: `HANDOFF.md`

Keress: `# 0. Pillanatnyi állapot EGY BEKEZDÉSBEN (TL;DR)`

Módosítsd az **utolsó frissítés dátumát**:
```markdown
> **Utolsó frissítés:** 2026-12-10, a M25-szint merge után: 5 branch 
> (sablonok, prompts, ComfyUI, LLM, docs) egyesült, teljes integrációs 
> teszt sikeres, GitHub Actions zöld. Fő munkafolyamat dokumentálva
> (DEVELOPMENT_WORKFLOW.md, MERGE_DECISION_MAP.md, stb.).
```

Commit:
```bash
git add HANDOFF.md
git commit -m "Update HANDOFF after full branch integration (2026-12-10)"
git push origin main
```

---

## **VÉSZHELYZET — MERGE VISSZA (HA SZÜKSÉGES)**

### **Ha a merge elrontotta valamit:**

```bash
# 1. Utolsó sikeres main commit azonosítása
git log --oneline -5

# 2. Reset (pl. az merge előtti állapotra)
git reset --hard <commit-hash>
# VIGYÁZZ: Ez minden módosítást elvet!

# 3. Push (force!)
git push origin main --force-with-lease

# 4. Issue / Help kérés
# "Merge #3 (feature/local-media-integration) caused TS error XYZ"
```

---

## **GITHUB PAT HIBA — 403 ERROR**

Ha ez történik:
```
fatal: unable to access 'https://github.com/...': 
The requested URL returned error: 403
```

**Megoldás:**
```bash
# 1. Új PAT beszerzése a felhasználótól (GitHub Settings → Tokens)

# 2. URL frissítése
git remote set-url origin "https://x-access-token:<NEW_PAT>@github.com/kirrdauniverse-collab/StoryAliveStudio.git"

# 3. Push próba
git push origin main
```

---

## **MERGE PARANCSOK GYORS MÁSOLAT**

```bash
cd C:\StoryAlive_Github
git checkout main && git fetch origin

# 1. Sablonok
git merge origin/feature/template-suite-improvements && npm run build && git push origin main

# 2. Prompts
git merge origin/chatgpt/unified-english-prompts-repaired-20261202 && npm run build && git push origin main

# 3. ComfyUI
git merge origin/feature/local-media-integration-20261208 && npm run build && git push origin main

# 4. LLM (ha szükséges)
git merge origin/feature/local-media-backends-20261207 && npm run build && git push origin main

# 5. Docs
git merge origin/docs/local-runtime-and-secret-safety-2026-12-05 && git push origin main

# 6. Build
npm run build

# 7. HANDOFF.md frissítés + push
# (kézzel szerkesztés + git add/commit/push)
```

---

## **CHECKLIST**

```
[] Pre-munka: git status, fetch, build
[] Merge 1 (sablonok) + build + push
[] Merge 2 (prompts) + build + push
[] Merge 3 (ComfyUI) + build + push
[] Merge 4 (LLM) + build + push (ha szükséges)
[] Merge 5 (docs) + push
[] Post-merge build + dev test
[] GitHub Actions build — zöld?
[] HANDOFF.md frissítés + push
[] Felhasználó értesítése ✓
```

---

## **GITHUB ACTIONS WAIT**

Mindig nézz oda a GitHub Actions build-re:
1. GitHub webon: https://github.com/kirrdauniverse-collab/StoryAliveStudio/actions
2. Utolsó commit build
3. Zöld = OK
4. Piros = TS hiba vagy test fail (vissza a main-be, debug!)

---

## **VÉGSŐ PROMPT A FELHASZNÁLÓNAK**

Amikor kész:
```
✅ 5 branch sikeresen merge-elve a main-be (2026-12-10)
✅ Build: TS hibamentes, GitHub Actions zöld
✅ UI teszt: sablonok, prompts, beállítások működnek
✅ Dokumentáció: HANDOFF.md frissítve, 4 új workflow doc

🚀 ÉLES VERZIÓ KÉSZ!
Merge-elési lépések: MERGE_DECISION_MAP.md
Fejlesztési szabványok: DEVELOPMENT_WORKFLOW.md
Projekt status: HANDOFF.md
```

---

**Készült:** 2026-12-10, 19:00 CET  
**Érvényes:** 2 órán belül  
**Kitöltés után:** Felhasználó értesítése + deployment  

🎉 **MERGE ÚTMUTATÓ KÉSZ!**

