import { test } from 'node:test';
import assert from 'node:assert/strict';
import { protectImages, restoreImages } from '../services/ai/aiUtils';

test('data URL image placeholders never expose base64 payloads to the model', () => {
    const payload = 'A'.repeat(4096);
    const original = `<p><img src="data:image/png;base64,${payload}" alt="Borító" /></p>`;
    const { protectedHtml, imageMap } = protectImages(original);

    assert.equal(imageMap.size, 1);
    assert.match(protectedHtml, /\[IMAGE:0: embedded-image-0 \| TYPE:image\/png \| SIZE:unspecified \| ALT:Borító\]/);
    assert.equal(protectedHtml.includes(payload), false);
    assert.equal(restoreImages(protectedHtml, imageMap), original);
});

test('ordinary image URLs keep only a bounded safe filename in the placeholder', () => {
    const original = '<img src="https://example.test/assets/cover.png?token=secret" alt="Borító" />';
    const { protectedHtml } = protectImages(original);

    assert.match(protectedHtml, /\[IMAGE:0: cover\.png \| TYPE:image\/png \| SIZE:unspecified \| ALT:Borító\]/);
    assert.equal(protectedHtml.includes('token=secret'), false);
});
test('image placeholders preserve dimensions and MIME type without exposing image bytes', () => {
    const payload = 'B'.repeat(8192);
    const original = `<img src="data:image/webp;base64,${payload}" width="640" height="480" alt="Vár a dombtetőn" />`;
    const { protectedHtml, imageMap } = protectImages(original);

    assert.match(protectedHtml, /TYPE:image\/webp/);
    assert.match(protectedHtml, /SIZE:640x480/);
    assert.match(protectedHtml, /ALT:Vár a dombtetőn/);
    assert.equal(protectedHtml.includes(payload), false);
    assert.equal(restoreImages(protectedHtml, imageMap), original);
});

test('inline CSS image payloads are redacted and reversibly restored', () => {
    const payload = 'C'.repeat(8192);
    const original = `<p style="background-image:url(data:image/png;base64,${payload}); width:320px; height:180px">Szöveg</p>`;
    const { protectedHtml, imageMap } = protectImages(original);

    assert.equal(protectedHtml.includes(payload), false);
    assert.match(protectedHtml, /EMBEDDED_MEDIA:\d+: TYPE:image\/png/);
    assert.equal(restoreImages(protectedHtml, imageMap), original);
});

test('SVG and video markup are opaque placeholders with dimensions and restore intact', () => {
    const original = '<svg width="200" height="100" viewBox="0 0 200 100"><path d="M0 0 L200 100" /></svg><video width="640" height="360"><source src="https://cdn.example.test/movie.mp4"></video>';
    const { protectedHtml, imageMap } = protectImages(original);

    assert.match(protectedHtml, /\[SVG:\d+ \| SIZE:200x100 \| VIEWBOX:0 0 200 100\]/);
    assert.match(protectedHtml, /\[VIDEO:\d+ \| SIZE:640x360\]/);
    assert.equal(protectedHtml.includes('movie.mp4'), false);
    assert.equal(protectedHtml.includes('<path'), false);
    assert.equal(restoreImages(protectedHtml, imageMap), original);
});

test('picture srcset and external CSS image URLs are replaced by media-source tokens', () => {
    const original = '<picture><source srcset="https://cdn.example.test/cover.webp 1x, https://cdn.example.test/cover@2x.webp 2x"></picture><p style="background-image:url(https://cdn.example.test/bg.jpg)">Szöveg</p>';
    const { protectedHtml, imageMap } = protectImages(original);

    assert.equal(protectedHtml.includes('cdn.example.test'), false);
    assert.match(protectedHtml, /MEDIA_SOURCE:\d+: ATTR:srcset/);
    assert.match(protectedHtml, /MEDIA_SOURCE:\d+: ATTR:css-url/);
    assert.equal(restoreImages(protectedHtml, imageMap), original);
});
