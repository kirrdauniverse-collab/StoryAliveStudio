# 🏗️ StoryAlive — FŐ MUNKAFOLYAMAT & FEJLESZTÉSI SZABVÁNYOK

> **Elsőként az [AGENTS.md](AGENTS.md) aktuális handoffját olvasd el.** Ez a fájl korábbi munkamenetből származik; branch merge/push parancsait friss diff- és tesztellenőrzés nélkül ne használd.

**Cél:** Stabil, szinkronban tartott fejlesztés — minden csapattag (vagy modell) ugyanaz a workflow-t követi.

---

## 1️⃣ PRE-MUNKA ELLENŐRZÉS

### Minden munkamenet elején:
```bash
cd C:\StoryAlive_Github
git status                      # lokális módosítások?
git fetch origin                # frissítés GitHub-ról
git log --oneline -5 HEAD       # utolsó 5 commitom
git log --oneline -5 origin/main  # utolsó 5 commit a GitHub-on
```

**Szinkronizálás szükséges?**
- Ha `origin/main` előrébb: `git merge origin/main` (vagy `git rebase origin/main`)
- Ha konfliktus: **MEGÁLLJ, oldd meg kézzel**, majd push-olj

---

## 2️⃣ GIT BRANCH-ELÉS SZABÁLYAI

### **Branch nevek (konvenció):**

| Típus | Minta | Példa |
|-------|-------|-------|
| Új funkció | `feature/<funkció>-<dátum>` | `feature/local-media-integration-20261208` |
| Bugjavítás | `fix/<hiba>-<dátum>` | `fix/comfyui-timeout-20261209` |
| Hotfix | `hotfix/<hiba>` | `hotfix/api-key-leak` |
| Dokumentáció | `docs/<téma>-<dátum>` | `docs/ai-prompt-policy-20261202` |
| Backup | `backup/<sablon>-v<verzió>` | `backup/before-m25-v0.35` |
| Chatbot ágak | `chatgpt/<ügynök>-<dátum>` | `chatgpt/safi-local-ai-test-20261204` |

### **Branch létrehozása:**
```bash
# 1. Main-ről indulunk
git checkout main
git pull origin main            # frissítés

# 2. Új branch
git checkout -b feature/my-feature-20261210
# vagy
git switch -c feature/my-feature-20261210

# 3. Push az első commit-nál (hogy a GitHub is lássa)
git push --set-upstream origin feature/my-feature-20261210
```

---

## 3️⃣ FEJLESZTÉS & COMMIT-ÜHL

### **A. Munkálkodás közben — gyakori commit-ek**

```bash
# 1. Módosítás (pl. egy funkció megírása)
# ... szerkesztés, mentés, teszt ...

# 2. Stádiumozás (staging)
git add components/MyComponent.tsx  # konkrét fájl
# vagy
git add .                           # összes módosítás (vigyázz!)

# 3. Commit — érthető üzenettel
git commit -m "Add local LLM model selector UI"
# vagy hosszabb magyarázattal:
git commit -m "Add local LLM model selector UI

- Dropdown for ollama/lmstudio/gpt4all/etc.
- Automatic port detection
- Settings persistence to localStorage
- Tooltip for each backend type"
```

### **B. Commit-üzenet szabályok**

**Subject (1. sor):**
- 🎯 Cselekvésforma: "Add", "Fix", "Refactor", "Remove", "Update", "Document"
- 📝 Rövid: max 50 karakter
- 🚫 Nem zárul ponttal
- 🌍 **Angolul írva** (a kódban angol, a commit-ben is)

**Body (3. sor után, opcionális):**
- Miért csináltad? (kontextus)
- Milyen hatása van?
- Kapcsolódó issue/ticket?

**Jó commit-ek:**
```
Add local LLM model selector to Beállítások panel
Fix timeout handling in callLocalLLM for slow models
Refactor ComfyUI workflow storage to use IndexedDB
Remove unused COMFYUI_PORTABLE_PATH detection
Document API_PROMPT_LANGUAGE_POLICY in docs/
```

**Rossz commit-ek:**
```
wip           (túl rövid, érthetetlenül)
Fixed stuff   (mely stuff?)
hehe          (nem profi)
apk fix       (nem angol, nem érthető)
```

---

## 4️⃣ TESZTELÉS & VALIDÁCIÓ (PUSH ELŐTT)

### **A. TypeScript build-elés (kötelező)**
```bash
npm run build
# vagy
npx tsc --noEmit
```

**Hiba?** Nem push-olunk, míg nem tiszta!

### **B. Futás lokálisan (dev mód)**
```bash
npm run dev
# vagy
npm start
```

- **Van-e JS konzolos hiba?** (Dev Tools → Console)
- **UI működik?** (funkciók képes-képesek?)
- **API-hívások?** (Network → 200-as státusz?)

### **C. Speciális tesztek**

**Helyi LLM:**
```bash
# 1. Ollama indítása (ha telepítve)
ollama serve

# 2. StoryAlive Beállítások → Helyi AI → kapcsolat ellenőrzés
# Kellet, hogy "online" legyen

# 3. Próbálj egy szerkesztési feladatot egy local: modellel
```

**ComfyUI:**
```bash
# 1. ComfyUI indítása (Windows Portable)
cd ComfyUI_windows_portable
run_nvidia_gpu.bat  # vagy run_amd_gpu.bat, run_cpu.bat

# 2. StoryAlive Beállítások → Helyi AI-média → workflow import
# Importálj egy teszt workflow-t (pl. kép generálás)

# 3. Próbálj kép generálást a képregénygenerátorban
```

**Végső checklist:**
- [ ] TS build: 0 hiba
- [ ] Dev mód: app indul
- [ ] Lokális LLM: online (ha teszteled)
- [ ] ComfyUI: workflow készenlétben (ha teszteled)
- [ ] GitHub Actions build: sikeres (ha push-oltál)

---

## 5️⃣ PUSH & PULL REQUEST (vagy MERGE)

### **A. Push az upstream branch-be**
```bash
git push origin feature/my-feature-20261210
```

**Első push?** A Git-nek szüksége lehet az `--set-upstream` flagra:
```bash
git push --set-upstream origin feature/my-feature-20261210
```

**Hiba: "rejected ...non-fast-forward..."?**
```bash
# Valaki más is commit-olt az upstream-be
git pull --rebase origin feature/my-feature-20261210
# Majd ismét:
git push origin feature/my-feature-20261210
```

### **B. GitHub Pull Request (PR) vagy Direct Merge?**

**PR-t ajánlott, ha:**
- Nagyobb feature (100+ sor kód)
- Más komponenst érint
- Vitatható design döntés
- Egy másik fejlesztőt szeretnél bevonni

**PR-t NEM szükséges, ha:**
- Saját branch, saját feature, 50-
- Jól tesztelt, garantáltan működik
- Nem érinti az API-t (vagy már tesztelt API módosítás)

**PR workflow (GitHub webon vagy CLI):**
```bash
# GitHub webon:
# 1. Push után automatikusan felajánlja a PR-t
# 2. Title: "feature/my-feature-20261210" → "Add local LLM model selector"
# 3. Description: miért, milyen tesztelés, screenshot ha UI
# 4. "Create Pull Request"
# 5. Várj a GitHub Actions build-re (zöld vagy piros?)
# 6. Ha zöld: "Merge pull request" vagy "Squash and merge"

# CLI-ből (ha van gh CLI):
gh pr create --title "Add local LLM model selector" --body "..."
gh pr merge --merge  # merge commit-tal
# vagy
gh pr merge --squash  # squash: 1 commit
```

**Direct merge (ha PR nélkül):**
```bash
# 1. Visszamegyünk a main-re
git checkout main
git pull origin main

# 2. Merge az ágból
git merge --ff-only feature/my-feature-20261210  # gyorsmenet (ha nincs conflict)
# vagy
git merge --no-ff feature/my-feature-20261210    # merge commit (látható a branch)

# 3. Push a main-be
git push origin main

# 4. Az ág (opsz.) törlhető
git branch -d feature/my-feature-20261210
git push origin --delete feature/my-feature-20261210
```

---

## 6️⃣ DOKUMENTÁCIÓ SZABVÁNYAI

### **A. Modulok — fájl tetejére**
```typescript
/**
 * [MODUL NÉV]
 *
 * Rövid leírás — 2-3 mondat, magyar.
 * Mi? Mit csinál ez a modul?
 * Mikor? Ki hívja meg?
 * Függőségek? (pl. localStorage, server API)
 *
 * @author [Készítő neve] (commit: [sha])
 * @modified 2026-12-10 — [módosítás típusa]
 */
```

**Példa:**
```typescript
/**
 * Local LLM integráció
 *
 * Meghatározza a helyi modell backend-ek (Ollama, LM Studio, etc.)
 * támogatását. A `callLocalLLM()` függvény közvetlenül kommunikál
 * a localhost-on futó szerverre, timeout-tal és error-kezeléssel.
 *
 * @author Safi (commit: a1b2c3d)
 * @modified 2026-12-05 — Timeout 300mp-re, aFastForward flaga
 */
```

### **B. Függvények — JSDoc komment**
```typescript
/**
 * Generál egy AI szöveg-javítási javaslatot.
 * 
 * @param text A szerkesztendő szöveg (nem üres)
 * @param mode 'proofread' | 'fix' | 'simplify'
 * @param signal Optional AbortSignal (stop gomb)
 * @returns Promise<AIFixSuggestion[]> — javaslatok tömbje
 * @throws {Error} Ha a modell timeout-ol vagy parse fail-el
 * 
 * @example
 *   const suggestions = await getAIEditSuggestions(text, 'proofread');
 *   suggestions.forEach(s => console.log(s.explanation));
 */
export async function getAIEditSuggestions(
	text: string,
	mode: 'proofread' | 'fix' | 'simplify',
	signal?: AbortSignal
): Promise<AIFixSuggestion[]> {
	// ...
}
```

### **C. Ismert korlátozások — inline komment**
```typescript
// CONHECIDO: A ComfyUI polling 15 percig fut max. Ha a task még
// ezután fut, 504 hibát adunk vissza. (commit: 3c2d1e0)
// TODO (M25): IndexedDB-re váltás a localStorage helyett

// FIXME: A Firefox 118-ban a contentEditable backspace bug miatt
// az Undo/Redo nem működik jól. Chrome, Safari ok. (issue: #42)
```

---

## 7️⃣ BACKUP & GIT HISTORY KEZELÉS

### **A. Munka közben — gyakori backup**

Soha ne dolgozz korlátlan ideig commit nélkül!

```bash
# Gyors checkpoint commit (még nem push-olva)
git add .
git commit -m "WIP: Local LLM UI 50%"

# Később, nagyobb commit-be összedarálhatod (rebase)
git log --oneline -5
# a1b2c3d WIP: Local LLM UI 50%
# 9f8e7d6 WIP: Local LLM backend
# 2c1b0a9 Add callLocalLLM function
#
# Rebase -i az utolsó 3 commit-ot:
git rebase -i HEAD~3
# Editor: 'squash' vagy 'fixup' az első szerkesztéshez
```

### **B. Végzetes hiba?**

```bash
# 1. Utolsó n commit megtartása (vissza az előző állapotba)
git reset --hard HEAD~3    # 3 commit-tal visszamegyünk

# 2. De... már push-oltam! Revert-elés:
git revert HEAD~2..HEAD    # az utolsó 2 commit ellentéte
git push origin main
```

### **C. Backup branch automatikus**

```bash
# Nagyobb feature munka előtt:
git branch backup/feature-draft-20261210
git push origin backup/feature-draft-20261210

# ... dolgozol ...
# Ha OK, az eredeti feature-t push-olod.
# Ha nem OK, a backup-ból visszatérhetsz.
```

---

## 8️⃣ SPECIÁLIS ESETEK

### **A. Merge conflict (szándékos)**
```bash
# Szituáció: feature-ágad és a main is módosította ugyanazt a fájlt
# 1. Git merge vagy rebase alatt "conflict"
# 2. VS Code-ban nyílnak a conflict marker-ek
#    <<<<<<< HEAD
#    ... te írtad ...
#    =======
#    ... main-ből ...
#    >>>>>>>

# 3. Manuálisan kiválasztod, melyik legyen
# (VS Code: "Accept Current Change" / "Accept Incoming" / "Accept Both")

# 4. Fájl mentése + staging
git add <conflict-file>

# 5. Merge/rebase befejezése
git rebase --continue   # vagy
git commit -m "Merge resolve: local LLM + template sablon"
```

### **B. Véletlenül push-oltam a main-be (hotfix)**
```bash
# 1. Utolsó commit visszavonása (New commit-al)
git revert HEAD
git push origin main

# 2. Vagy a commit előtti állapotba (csak akkor, ha még NEM húzott le senki)
git reset --soft HEAD~1
git commit -m "Proper fix..."
git push origin main --force-with-lease  # VIGYÁZZ!
```

### **C. GitHub Actions CI/CD hiba**
Ha a GitHub Actions build sikertelen:
1. **Build hiba:** TS compile error — fix lokálisan, push
2. **Test hiba:** Unit test fail — fix lokálisan, push
3. **Deploy hiba:** szerveri probléma — szerveren logot nézz, vagy fordulj az ops-hez

---

## 9️⃣ CHECKLIST — PUSH ELŐTT MINDIG

```
[] 1. Lokális módosítások?
	  git status

[] 2. Szinkronban a main-nel?
	  git fetch origin
	  git log --oneline -1 HEAD origin/main

[] 3. TypeScript hiba?
	  npm run build

[] 4. Dev mód működik?
	  npm run dev
	  (Dev Tools → Console: hibamentes?)

[] 5. Teszt teljesült?
	  (lokális LLM: online? ComfyUI: workflow? stb.)

[] 6. Commit-üzenet érthető?
	  git log -1 --pretty=format:"%B"

[] 7. Push-olok?
	  git push origin <branch>
	  (vagy PR-t nyitok GitHub-on)

[] 8. GitHub Actions zöld?
	  (GitHub webon: Actions tab → check)
```

---

## 🔟 KIEGÉSZÍTÉS — FEJLESZTŐI ESZKÖZÖK

### **A. VS Code extensions**
- **GitLens** — git history inline
- **GitHub Pull Requests** — PR kezelés VS Code-ból
- **ESLint** — JavaScript linting
- **Prettier** — kód formázás
- **TypeScript Vue Plugin** — Vue/TSX támogatás

### **B. Git alias-ok (gyorsítás)**
```bash
# ~/.gitconfig vagy git config --global user.name ...
[alias]
	s = status
	a = add .
	c = commit -m
	p = push origin
	pl = pull origin
	l = log --oneline -10
	b = branch -a
	co = checkout
	rb = rebase -i
```

**Használat:**
```bash
git s                  # = git status
git c "My message"     # = git commit -m "My message"
git p                  # = git push origin <current-branch>
```

### **C. GitHub CLI (gh) — PR-k parancssorból**
```bash
# Telepítés: https://cli.github.com/

# Új PR
gh pr create --title "My feature" --body "..."

# PR-k listázása
gh pr list --state open

# PR checkout (vagyis az ág letöltése)
gh pr checkout 42

# PR merge
gh pr merge --squash
```

---

## 📌 VÉGSŐ GONDOLATOK

**Miért ezek a szabályok?**
1. **Repó szinkron:** Közös munka, nem szétszakadás
2. **Git history tiszta:** 1 év múlva is érthető, mi történt
3. **Tesztelés:** Nincsenek szörnyű überraised szar
4. **Merge-elés zökkenőmentes:** Konfliktusok elkerülése
5. **Dokumentáció:** Új csapattag könnyebben onboard-olható

**Különleges eset: AI fejlesztő (Copilot/Claude)**
- Minden commit után vagy nagyon gyakran leírá az aktuális státuszt
- Ha konfliktus merül fel, **MEGÁLLJ és feltárd** — nem dolog körül!
- Hallucinálás elkerülése: valódi kód, valódi tesztek, valódi build

---

**Utolsó frissítés:** 2026-12-10, 18:40 CET  
**Érvényes:** 2026-12-10 →  
**Készítette:** Copilot  
**Jóváhagyva:** Projekt-tulajdonos  

🎉 **KÉSZ A FEJLESZTÉSI WORKFLOW DOKUMENTÁLÁSA!**

