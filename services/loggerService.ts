import * as FileSaver from 'file-saver';
import { redactSecrets } from './secretRedaction';

export type LogLevel = 'info' | 'warn' | 'error' | 'debug' | 'system';

export interface LogEntry {
  id: string;
  timestamp: number;
  message: string;
  level: LogLevel;
  source?: string;
}

type LogListener = (logs: LogEntry[]) => void;

// Belső mentési segédfüggvény (natív DOM)
const saveAs = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }, 100);
};

// Biztonságos objektum string konverzió (circular reference védelemmel)
const safeStringify = (obj: any): string => {
    const seen = new WeakSet();
    try {
        return redactSecrets(JSON.stringify(obj, (key, value) => {
            if (typeof value === "object" && value !== null) {
                if (seen.has(value)) {
                    return "[Circular]";
                }
                seen.add(value);
            }
            return value;
        }));
    } catch (e) {
        return String(obj);
    }
};

class LoggerService {
  private logs: LogEntry[] = [];
  private listeners: LogListener[] = [];
  private maxLogs: number = 2000;
  private storageKey = 'story_alive_logs';
  private enabledKey = 'story_alive_logging_enabled';
  private saveInterval: any;
  private hasUnsavedChanges = false;

  // NAPLÓZÁS ALAPBÓL INAKTÍV (2026-11-09): a felhasználói kérés szerint a
  // naplózás alapból KI van kapcsolva, a Beállítások → Rendszernapló fülön
  // kapcsolóval kapcsolható BE. Kikapcsolva csak a HIBÁK rögzülnek (error
  // szint — UNCAUGHT/UNHANDLED is), hogy egy váratlan összeomlás mindig
  // diagnosztizálható legyen; az info/warn/debug/system zaj eldobjuk.
  private enabled: boolean = false;
  
  // Deduplikációhoz: üzenet-aláírás -> utolsó rögzítés időpontja.
  // JAVÍTÁS (2026-12-15, Too many re-renders): korábban csak az UTOLSÓ
  // üzenetet jegyeztük meg 100 ms-ra. Render közbeni naplózásnál (pl. a
  // Beállítások 14 szolgáltató kulcs-hintje) a különböző üzenetek
  // körbe-körbe megkerülték a dedupot, minden naplóbejegyzés értesítette
  // a feliratkozott komponenst (setLogs), az újrarenderelt és újra
  // naplózott — végtelen hurok. Most minden aláírást külön jegyzünk
  // 2 másodpercig, így az interleaving sem indít hurkot.
  private recentLogSignatures = new Map<string, number>();
  
  private originalConsole = {
      log: console.log.bind(console),
      warn: console.warn.bind(console),
      error: console.error.bind(console),
      info: console.info.bind(console),
      debug: console.debug.bind(console)
  };

  private isHooked = false;

  constructor() {
    // A naplózás be/ki állapotát a localStorage-ból töltjük (alapból: KI).
    try {
      if (typeof localStorage !== 'undefined') {
        this.enabled = localStorage.getItem(this.enabledKey) === 'true';
      }
    } catch (e) { /* sandbox-tilalom esetén marad az alapértelmezett KI */ }
    this.loadFromStorage();
    this.hookConsole(); 
    
    this.saveInterval = setInterval(() => {
        if (this.hasUnsavedChanges) {
            this.saveToStorage();
            this.hasUnsavedChanges = false;
        }
    }, 5000);

    if (typeof window !== 'undefined') {
        window.addEventListener('error', (event) => {
            this.internalAdd(`UNCAUGHT: ${event.message} at ${event.filename}:${event.lineno}`, 'error', 'Window');
        });
        window.addEventListener('beforeunload', () => { this.saveToStorage(); });
        window.addEventListener('unhandledrejection', (event) => {
            this.internalAdd(`UNHANDLED PROMISE: ${safeStringify(event.reason)}`, 'error', 'Window');
        });
    }
    
    this.system("Logger Service Initialized & Console Hooked", "System");
  }

  private hookConsole() {
      if (this.isHooked) return;
      this.isHooked = true;

      const formatArgs = (args: any[]) => {
          return args.map(arg => {
              if (typeof arg === 'string') return arg;
              if (arg instanceof Error) return `${arg.name}: ${arg.message}\n${arg.stack}`;
              return safeStringify(arg);
          }).join(' ');
      };

      console.log = (...args) => {
          this.originalConsole.log(...args.map(a => typeof a === 'string' ? redactSecrets(a) : a)); 
          if (args.length > 0 && typeof args[0] === 'string' && args[0].startsWith('%c[')) return; 
          this.internalAdd(formatArgs(args), 'debug', 'Console');
      };

      console.warn = (...args) => {
          this.originalConsole.warn(...args.map(a => typeof a === 'string' ? redactSecrets(a) : a));
          if (args.length > 0 && typeof args[0] === 'string' && args[0].startsWith('%c[')) return;
          this.internalAdd(formatArgs(args), 'warn', 'Console');
      };

      console.error = (...args) => {
          this.originalConsole.error(...args.map(a => typeof a === 'string' ? redactSecrets(a) : a));
          if (args.length > 0 && typeof args[0] === 'string' && args[0].startsWith('%c[')) return;
          this.internalAdd(formatArgs(args), 'error', 'Console');
      };
      
      console.info = (...args) => {
          this.originalConsole.info(...args.map(a => typeof a === 'string' ? redactSecrets(a) : a));
          if (args.length > 0 && typeof args[0] === 'string' && args[0].startsWith('%c[')) return;
          this.internalAdd(formatArgs(args), 'info', 'Console');
      };
  }

  private loadFromStorage() {
      try {
          const saved = localStorage.getItem(this.storageKey);
          if (saved) {
              const loaded = JSON.parse(saved);
              this.logs = Array.isArray(loaded)
                  ? loaded.slice(0, 200).map((l: any) => ({ ...l, message: redactSecrets(String(l?.message || '')) }))
                  : [];
          }
      } catch (e) {
          this.originalConsole.warn("Failed to load logs", e);
      }
  }

  private saveToStorage() {
      try {
          const toSave = this.logs.slice(0, 200);
          localStorage.setItem(this.storageKey, JSON.stringify(toSave));
      } catch (e) { }
  }

  private notify() {
    const logsCopy = [...this.logs];
    this.listeners.forEach(l => l(logsCopy));
  }

  private truncateMessage(msg: string): string {
      if (!msg) return "";
      
      // Base64 képek kiszűrése
      let processedMsg = msg.replace(/data:image\/[^;]+;base64,[a-zA-Z0-9+/=]+/g, '[KÉP ADAT REJTVE]');
      
      const words = processedMsg.split(/\s+/);
      if (words.length > 50) {
          return words.slice(0, 50).join(' ') + ` [... csonkítva, eredeti hossz: ${words.length} szó]`;
      }
      return processedMsg;
  }

  private internalAdd(message: string, level: LogLevel, source: string = 'App') {
    // Alapból inaktív naplózás: KI állásban csak a hibák rögzülnek.
    if (!this.enabled && level !== 'error') return;

    // DEDUPLIKÁCIÓ: ugyanaz az üzenet 2 másodpercen belül csak egyszer
    // rögzül — aláírásonként külön, hogy a váltakozó üzenetek se
    // kerülhessék meg (render-hurok védelem, lásd fent).
    const now = Date.now();
    const signature = `${level}:${source}:${message}`;

    const lastSeen = this.recentLogSignatures.get(signature);
    if (lastSeen !== undefined && (now - lastSeen) < 2000) {
        return; // Skip duplicate
    }

    this.recentLogSignatures.set(signature, now);
    // A térkép ne nőjön korlátlanul: ritkán takarítjuk a lejártakat.
    if (this.recentLogSignatures.size > 500) {
        for (const [sig, t] of this.recentLogSignatures) {
            if (now - t >= 2000) this.recentLogSignatures.delete(sig);
        }
    }

    const truncatedMessage = this.truncateMessage(redactSecrets(message));

    const entry: LogEntry = {
      id: Math.random().toString(36).substr(2, 9),
      timestamp: now,
      message: truncatedMessage,
      level,
      source
    };
    
    this.logs = [entry, ...this.logs].slice(0, this.maxLogs);
    this.hasUnsavedChanges = true;
    this.notify();
  }

  public log(message: string, source?: string) { this.addWithStyle(message, 'info', source); }
  public info(message: string, source?: string) { this.addWithStyle(message, 'info', source); }
  public warn(message: string, source?: string) { this.addWithStyle(message, 'warn', source); }
  public error(message: string, source?: string) { this.addWithStyle(message, 'error', source); }
  public debug(message: string, source?: string) { this.addWithStyle(message, 'debug', source); }
  public system(message: string, source?: string) { this.addWithStyle(message, 'system', source); }

  // Új metódus nagy adatblokkok (Prompt/Response) olvasható logolására
  public logLargeData(title: string, content: string, source: string = 'AI-Data', metadata?: any) {
      const words = content.split(/\s+/);
      const preview = words.length > 50 ? words.slice(0, 50).join(' ') + "... [TÖBB ADAT]" : content;
      
      let logMsg = `📦 ${title}:\n${preview}`;
      if (metadata) {
          logMsg += `\nMetadata: ${safeStringify(metadata)}`;
      }
      
      this.internalAdd(logMsg, 'debug', source);
      // A konzolra azért kiírjuk a teljeset, hogy a fejlesztői eszközökben látható legyen
      this.originalConsole.debug(`%c[${source}] ${title} (FULL):`, 'color: #8b5cf6', redactSecrets(content), metadata ? redactSecrets(safeStringify(metadata)) : '');
  }

  // Új metódus kritikus állapotok naplózására (újraindulások diagnosztizálásához)
  public logState(title: string, state: any, source: string = 'App-State') {
      const stateString = safeStringify(state);
      this.internalAdd(`⚙️ ${title}: ${stateString}`, 'debug', source);
      this.originalConsole.debug(`%c[${source}] ${title}:`, 'color: #10b981', redactSecrets(stateString));
  }

  private addWithStyle(message: string, level: LogLevel, source?: string) {
      this.internalAdd(message, level, source);

      const src = source || 'App';
      let style = 'color: gray';
      if (level === 'error') style = 'color: red; font-weight: bold';
      else if (level === 'warn') style = 'color: orange; font-weight: bold';
      else if (level === 'system') style = 'color: #06b6d4; font-weight: bold; background: #222; padding: 2px 4px; border-radius: 2px;';
      else if (level === 'info') style = 'color: #3b82f6';

      this.originalConsole.log(`%c[${src}] ${redactSecrets(message)}`, style);
  }

  getLogs() { return this.logs; }

  // Naplózás be/ki (Beállítások → Rendszernapló kapcsoló). Az állapot
  // localStorage-ban perzisztens — újratöltés után is megmarad.
  public isEnabled(): boolean { return this.enabled; }

  public setEnabled(v: boolean) {
    this.enabled = v;
    try { localStorage.setItem(this.enabledKey, v ? 'true' : 'false'); } catch (e) { }
    if (v) {
      this.internalAdd('Naplózás bekapcsolva — minden esemény rögzítésre kerül.', 'system', 'Logger');
    } else {
      // Kikapcsoláskor egy utolsó rendszer-bejegyzés helyett konzol-üzenet
      // (az internalAdd KI állásban erroron kívül elejtené).
      this.originalConsole.info('%c[Logger] Naplózás kikapcsolva — csak a hibák rögzülnek tovább.', 'color: #06b6d4; font-weight: bold;');
    }
  }

  clear() {
    this.logs = [];
    this.hasUnsavedChanges = true;
    this.saveToStorage();
    this.notify();
  }

  subscribe(listener: LogListener) {
    this.listeners.push(listener);
    listener([...this.logs]);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }
  
  downloadLogs() {
      try {
        const text = this.logs.map(l => {
            const date = new Date(l.timestamp).toLocaleTimeString();
            return `[${date}] [${l.level.toUpperCase()}] [${l.source || 'App'}]: ${l.message}`;
        }).join('\n');

        const blob = new Blob(["\ufeff"+text], { type: 'text/plain;charset=utf-8' });
        saveAs(blob, `story_alive_debug_${Date.now()}.txt`);
      } catch (e) {
          this.originalConsole.error("Log download failed", e);
      }
  }

  /**
   * M19 (2026-11-14): a NAPLÓ VÁGOLAPRA MÁSOLÁSA — a felhasználó kérése:
   * „eltünt belőle a vágolapra másolás, azt se ártana visszatenni".
   * A megadott (vagy az összes) bejegyzést másolja, a downloadLogs
   * formátumában. navigator.clipboard secure kontextusban; HTTP-preview
   * esetén textarea+execCommand tartalék.
   * @returns true, ha a másolás sikerült
   */
  async copyLogs(entries?: LogEntry[]): Promise<boolean> {
      try {
          const list = entries && entries.length ? entries : this.logs;
          const text = list.map(l => {
              const date = new Date(l.timestamp).toLocaleTimeString();
              return `[${date}] [${l.level.toUpperCase()}] [${l.source || 'App'}]: ${l.message}`;
          }).join('\n');
          if (!text) return false;

          if (navigator.clipboard && window.isSecureContext) {
              await navigator.clipboard.writeText(text);
              return true;
          }
          // Tartalék (nem-secure kontextus / régi böngészők):
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.focus();
          ta.select();
          const ok = document.execCommand('copy');
          document.body.removeChild(ta);
          return ok;
      } catch (e) {
          this.originalConsole.error('Log copy failed', e);
          return false;
      }
  }
}

export const logger = new LoggerService();
