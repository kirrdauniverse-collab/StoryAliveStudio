import { NextResponse } from 'next/server';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

// Ne futtassa statikusan — minden kérésnél fusson (hogy elindítsa a szervert, ha nem fut).
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// A Story Alive projekt könyvtára.
const SA_DIR = '/home/z/my-project/storyalive';
const SA_PORT = '3001';
const PID_FILE = '/tmp/sa-server.pid';
const LOG_FILE = '/home/z/my-project/storyalive/sa-server.log';

// Globális tároló — a Next.js dev server újrafordításakor is megőrzi az értéket,
// amíg a Node.js folyamat (next-server) él.
declare global {
  // eslint-disable-next-line no-var
  var __saServerProc: any | undefined;
}

/** Ellenőrzi, hogy egy adott PID folyamat fut-e. */
function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0); // 0 signal = csak ellenőrzés
    return true;
  } catch {
    return false;
  }
}

/** Visszaadja a futó Story Alive szerver PID-jét, vagy null-t, ha nem fut. */
function getRunningSAPid(): number | null {
  // 1) Globális változó ellenőrzése
  if (globalThis.__saServerProc && globalThis.__saServerProc.pid) {
    if (isProcessAlive(globalThis.__saServerProc.pid)) {
      return globalThis.__saServerProc.pid;
    }
  }
  // 2) PID fájl ellenőrzése (ha a globális változó elveszett, pl. újrafordítás után)
  try {
    if (fs.existsSync(PID_FILE)) {
      const pidStr = fs.readFileSync(PID_FILE, 'utf-8').trim();
      const pid = parseInt(pidStr, 10);
      if (pid && isProcessAlive(pid)) {
        return pid;
      }
      // Stale PID fájl — töröljük
      fs.unlinkSync(PID_FILE);
    }
  } catch {
    /* ignore */
  }
  return null;
}

/** Elindítja a Story Alive szervert a Next.js szerver gyermekfolyamataként. */
function startSAServer(): number {
  const logStream = fs.createWriteStream(LOG_FILE, { flags: 'a' });
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: SA_PORT,
  };
  const proc = spawn('bun', ['server.ts'], {
    cwd: SA_DIR,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    // NEM detached — így a folyamat a next-server (PID 1172) gyermekfolyamata lesz.
    // A next-server a konténer init process-e (PID 1) által indítva van, tehát
    // a Story Alive szerver is túléli a bash munkamenet befejeződését (a konténer
    // runtime csak a bash munkamenet gyermekfolyamatait öli meg, nem a konténer
    // init process-e által indított folyamatokat).
  });

  proc.stdout?.pipe(logStream);
  proc.stderr?.pipe(logStream);

  proc.on('exit', (code, signal) => {
    try {
      const msg = `[sa-spawn] Story Alive server exited (code=${code}, signal=${signal}) at ${new Date().toISOString()}\n`;
      fs.appendFileSync(LOG_FILE, msg);
    } catch { /* ignore */ }
    globalThis.__saServerProc = undefined;
    try { if (fs.existsSync(PID_FILE)) fs.unlinkSync(PID_FILE); } catch { /* ignore */ }
  });

  globalThis.__saServerProc = proc;
  try {
    fs.writeFileSync(PID_FILE, String(proc.pid));
  } catch { /* ignore */ }
  return proc.pid;
}

/** Ellenőrzi, hogy a 3001-es porton már figyel-e valaki (port-alapú ellenőrzés).
 *  Ez a végső fallback, ha a PID fájl hiányzik és a globális változó is elveszett
 *  (pl. konténer újraindulás után a /tmp fájl törlődött). */
function isPortListening(port: number): boolean {
  try {
    const net = require('net');
    const socket = new net.Socket();
    socket.setTimeout(500);
    let connected = false;
    // Szinkron ellenőrzés: próbálunk csatlakozni a porthoz
    const { execSync } = require('child_process');
    try {
      execSync(`bash -c "echo > /dev/tcp/127.0.0.1/${port}"`, { timeout: 1000, stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  } catch {
    return false;
  }
}

export async function GET() {
  try {
    let pid = getRunningSAPid();
    let started = false;
    // JAVÍTÁS (végső fallback): ha a PID fájl hiányzik és a globális változó
    // is elveszett (pl. konténer újraindulás után), ellenőrizzük a PORTOT is.
    // Ha a 3001-es porton már figyel valaki, NE indítsunk új szervert — a
    // daemonizált szerver (start-servers.py) már fut, csak nem regisztrálta
    // a PID-jét. Ez megakadályozza, hogy a /api/sa minden kérésnél új
    // szervert indítson (ami zavarja a betöltést).
    if (!pid && isPortListening(parseInt(SA_PORT))) {
      // A port foglalt — a szerver már fut, csak nem tudjuk a PID-jét.
      // Visszatérünk started:false értékkel, jelezve, hogy nincs új szerver.
      return NextResponse.json({
        ok: true,
        pid: 0, // 0 = ismeretlen, de a szerver fut
        started: false,
        port: SA_PORT,
        note: 'Port-based detection: server is running but PID unknown',
      });
    }
    if (!pid) {
      pid = startSAServer();
      started = true;
      // Várjunk egy kicsit, hogy a szerver elinduljon
      await new Promise((r) => setTimeout(r, 1500));
    }
    return NextResponse.json({
      ok: true,
      pid,
      started,
      port: SA_PORT,
    });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || String(e) }, { status: 500 });
  }
}
