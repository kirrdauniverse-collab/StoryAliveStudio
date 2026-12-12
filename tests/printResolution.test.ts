/**
 * tests/printResolution.test.ts
 *
 * 3. kör (2026-12-12): a nyomdai PDF felbontás-számításának regressziós
 * tesztjei. A korábbi hiba: a "300 DPI" opció 2× rögzítést jelentett, ami a
 * 96 DPI-s tördelő rács miatt csak 192 DPI volt — a nyomda 300-at vár.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

const { printCaptureScale, effectiveDpi, capturedPixelSize, LAYOUT_DPI, MAX_PAGE_PIXELS, resolveBleeds } =
    await import('../services/printResolution');

// A5 vágási méret a tördelő px-rácsában: 148 mm × 3,7795 = 559,4 px
const A5_W = 148 * 3.7795275591;
const A5_H = 210 * 3.7795275591;

test('printCaptureScale: 300 DPI valóban 300 DPI-t ad A5-ön', () => {
    const scale = printCaptureScale(300, A5_W, A5_H);
    assert.ok(Math.abs(scale - 3.125) < 0.001, `scale=${scale}`);
    assert.equal(effectiveDpi(scale), 300);
    // 148 mm-en 1748 px = 300 DPI
    const px = capturedPixelSize(A5_W, A5_H, scale);
    assert.equal(px.width, 1748);
    const dpiFromPixels = px.width / (148 / 25.4);
    assert.ok(Math.abs(dpiFromPixels - 300) < 1, `számított DPI=${dpiFromPixels}`);
});

test('printCaptureScale: 150 és 600 DPI is pontos', () => {
    const s150 = printCaptureScale(150, A5_W, A5_H);
    assert.equal(effectiveDpi(s150), 150);
    const s600 = printCaptureScale(600, A5_W, A5_H);
    assert.equal(effectiveDpi(s600), 600);
    assert.ok(s600 > s150);
});

test('printCaptureScale: érvénytelen DPI-re 300 az alap', () => {
    for (const bad of [0, -5, Number.NaN, undefined]) {
        const s = printCaptureScale(bad as number, A5_W, A5_H);
        assert.equal(effectiveDpi(s), 300);
    }
});

test('printCaptureScale: nagy oldalnál a memória-plafon érvényesül', () => {
    // A2-szerű oldal (420×594 mm) 600 DPI-nál már túllépné a 40 MP-t.
    const w = 420 * 3.7795275591;
    const h = 594 * 3.7795275591;
    const s = printCaptureScale(600, w, h);
    assert.ok(w * s * h * s <= MAX_PAGE_PIXELS * 1.01, 'a pixelszám a plafon alatt marad');
    assert.ok(effectiveDpi(s) < 600, 'a plafon csökkenti a felbontást');
});

test('printCaptureScale: soha nem megy 1× alá', () => {
    const s = printCaptureScale(1, A5_W, A5_H);
    assert.ok(s >= 1);
    assert.equal(LAYOUT_DPI, 96);
});

test('effectiveDpi / capturedPixelSize: konzisztens a mm-alapú mérettel', () => {
    const scale = printCaptureScale(300, A5_W, A5_H);
    const px = capturedPixelSize(A5_W, A5_H, scale);
    const wMm = px.width / (300 / 25.4);
    assert.ok(Math.abs(wMm - 148) < 0.2, `szélesség=${wMm} mm`);
});

test('resolveBleeds: a belív és a borító kifutója külön áll', () => {
    const b = resolveBleeds({ bleedMm: 5, coverBleedMm: 3 }, true);
    assert.equal(b.interiorMm, 5);
    assert.equal(b.coverMm, 3);
});

test('resolveBleeds: hiányzó borító-kifutó a belív értékére esik vissza', () => {
    const b = resolveBleeds({ bleedMm: 4 }, true);
    assert.equal(b.interiorMm, 4);
    assert.equal(b.coverMm, 4);
    const c = resolveBleeds({}, true);
    assert.equal(c.interiorMm, 0);
    assert.equal(c.coverMm, 0);
});

test('resolveBleeds: a 0 valós érték, negatív/érvénytelen 0-ra vágva', () => {
    assert.equal(resolveBleeds({ bleedMm: 5, coverBleedMm: 0 }, true).coverMm, 0);
    assert.equal(resolveBleeds({ bleedMm: -3, coverBleedMm: -1 }, true).interiorMm, 0);
    assert.equal(resolveBleeds({ bleedMm: 5, coverBleedMm: Number.NaN }, true).coverMm, 5);
});

test('resolveBleeds: nem nyomdai úton mindkettő 0', () => {
    const b = resolveBleeds({ bleedMm: 5, coverBleedMm: 3 }, false);
    assert.deepEqual(b, { interiorMm: 0, coverMm: 0 });
});
