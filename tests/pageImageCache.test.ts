/**
 * tests/pageImageCache.test.ts
 *
 * 2. kör (2026-12-12): a fotó-előnézet lusta oldalkép-gyorsítótárának
 * regressziós tesztjei. A cél bizonyítani, hogy
 *  - a kurzor körüli képek megmaradnak,
 *  - a távoli képek felszabadulnak (memória-korlát),
 *  - az üres/hiányzó kép helyesen „nincs kész”,
 *  - az előnézet felbontása 1–1.5× között marad.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

const { storePageImage, hasPageImage, previewCaptureScale, PAGE_IMAGE_WINDOW } = await import('../services/pageImageCache');

test('storePageImage: beírja az oldal képét és nem módosítja az eredetit', () => {
    const original: string[] = [];
    const next = storePageImage(original, 3, 'data:image/png;base64,AAA');
    assert.equal(next[3], 'data:image/png;base64,AAA');
    assert.equal(original.length, 0, 'az eredeti tömb maradjon érintetlen');
    assert.notEqual(next, original, 'új tömböt kell visszaadni');
});

test('storePageImage: a kurzortól távoli képeket felszabadítja', () => {
    let images: string[] = [];
    for (let i = 0; i < 40; i++) images = storePageImage(images, i, `img-${i}`, 6);
    // A 39-es oldal körül legfeljebb 6 távolságra lévő képek maradhatnak meg.
    const kept = images.filter(Boolean);
    assert.ok(kept.length <= 2 * 6 + 1, `túl sok kép maradt: ${kept.length}`);
    assert.equal(images[39], 'img-39');
    assert.equal(images[0] || '', '', 'a régóta látott oldal képe felszabadult');
});

test('storePageImage: a kurzor körüli ablak mindkét irányban megmarad', () => {
    let images: string[] = [];
    for (let i = 10; i <= 20; i++) images = storePageImage(images, i, `img-${i}`, 6);
    for (let i = 14; i <= 26; i++) images = storePageImage(images, i, `img-${i}`, 6);
    // A 20-as oldal (az aktuális kurzor előtti) még az ablakon belül van.
    assert.equal(images[20], 'img-20');
});

test('hasPageImage: csak a nem üres képet tekinti késznek', () => {
    const images = ['', 'data:image/png;base64,AAA'];
    assert.equal(hasPageImage(images, 0), false);
    assert.equal(hasPageImage(images, 1), true);
    assert.equal(hasPageImage(images, 99), false);
});

test('previewCaptureScale: 1 és 1.5 közé esik, DPR-től függetlenül', () => {
    for (const dpr of [0, -1, 0.5, 1, 1.25, 2, 3, Number.NaN, undefined]) {
        const s = previewCaptureScale(dpr as number);
        assert.ok(s >= 1 && s <= 1.5, `rossz skála (${dpr}): ${s}`);
    }
    assert.equal(previewCaptureScale(1), 1);
    assert.equal(previewCaptureScale(3), 1.5);
});

test('PAGE_IMAGE_WINDOW: ésszerű, korlátozott memóriaablak', () => {
    assert.ok(PAGE_IMAGE_WINDOW >= 2 && PAGE_IMAGE_WINDOW <= 20);
});
