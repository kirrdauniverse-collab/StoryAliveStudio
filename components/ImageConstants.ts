export const IMAGE_STYLES = [
    { id: 'simple pencil sketch, black and white', label: 'Egyszerű ceruzarajz' },
    { id: 'detailed pencil drawing, chiaroscuro', label: 'Részletes ceruzarajz' },
    { id: 'colored pencil art, vibrant', label: 'Színes ceruza' },
    { id: 'anime manga style', label: 'Anime / Manga' },
    { id: 'realistic photography, 8k, highly detailed', label: 'Realisztikus fotó' },
    { id: 'oil painting on canvas, thick brushstrokes', label: 'Olajfestmény' },
    { id: 'watercolor painting, soft edges, paper texture', label: 'Akvarell (Vízfesték)' },
    { id: 'crayon drawing, child-like texture', label: 'Zsírkréta / Kréta' },
    { id: '8-bit pixel art, retro gaming style', label: '8-bit Pixel Art' },
    { id: '2-bit black and white pixel art, Macintosh style', label: '2-bit Retro' },
    { id: 'cyberpunk aesthetic, neon lights, rainy city', label: 'Cyberpunk' },
    { id: 'steampunk, brass, gears, victorian tech', label: 'Steampunk' },
    { id: 'fantasy concept art, epic scale, magical', label: 'Fantasy / Mágikus' },
    { id: '3d render, unreal engine 5, octane render', label: '3D Render' },
    { id: 'claymation, clay texture, stop motion look', label: 'Gyurma (Claymation)' },
    { id: 'paper cutout art, layered paper, shadows', label: 'Papírkivágás' },
    { id: 'graffiti street art, spray paint, urban', label: 'Graffiti' },
    { id: 'pop art, andy warhol style, dots', label: 'Pop Art' },
    { id: 'gothic dark art, macabre, moody', label: 'Gótikus / Sötét' },
    { id: 'minimalist art, clean lines, simple', label: 'Minimalista' },
    { id: 'abstract expressionism, splatters', label: 'Absztrakt' },
    { id: 'blueprint technical drawing, blue paper', label: 'Műszaki rajz / Blueprint' },
    { id: 'thermal camera vision, heat map', label: 'Hőkamera' },
    { id: 'night vision, green tint, grain', label: 'Éjjellátó' },
    { id: 'vhs tape glitch, retro 80s video', label: 'VHS / Glitch' },
    { id: 'old sepia photo, 19th century style', label: 'Régi fotó (Sepia)' },
    { id: 'isometric 3d art, low poly', label: 'Izometrikus' },
    { id: 'flat design illustration, vector art', label: 'Flat Design' },
    { id: 'double exposure photography', label: 'Dupla expozíció' }
];

// ─── KERETEK (A2, 2026-11-08 — Kiro-változat gazdag prompt-kifejezései) ─────
// A `prompt` mező a ténylegesen a képgenerátorba kerülő angol kifejezés.
// A Kiro-minta szerint a buildFinalPrompt a kerethez fűzi a bezáró instrukciót:
// „the entire image is enclosed within this frame, frame is clearly visible”
// — ez mérhetően javítja, hogy a keret tényleg megjelenjen a képen.
export const IMAGE_FRAMES = [
    { id: 'none', label: 'Nincs keret', prompt: '' },
    // ─ Eredeti kereteink (gazdagított prompt-kifejezésekkel) ─
    { id: 'circular', label: '⭕ Kör keret', prompt: 'circular tondo composition, round ornate frame, medallion style border' },
    { id: 'heart', label: '❤️ Szív keret', prompt: 'heart-shaped frame, romantic rose border, love heart composition, pink floral wreath' },
    { id: 'star', label: '⭐ Csillag keret', prompt: 'star-shaped frame, golden star border, radiating star points, glowing starburst' },
    { id: 'diamond', label: '💎 Gyémánt keret', prompt: 'diamond-shaped frame, rhombus border, elegant geometric diamond' },
    { id: 'hexagon', label: '⬡ Hatszög keret', prompt: 'hexagonal frame, honeycomb border, geometric hexagon' },
    { id: 'cloud', label: '☁️ Felhő keret', prompt: 'cloud shaped border, fluffy cumulus frame, dreamy soft edges' },
    { id: 'speech', label: '💬 Szövegbuborék', prompt: 'speech bubble frame, comic book dialogue border, tail pointing down-left' },
    { id: 'thought', label: '💭 Gondolatbuborék', prompt: 'thought bubble frame, cloud outline with small trailing circles, comic style' },
    { id: 'classic_gold', label: '🖼️ Klasszikus aranykeret', prompt: 'ornate golden baroque frame, museum quality framed artwork, gold leaf border' },
    { id: 'polaroid', label: '📸 Polaroid keret', prompt: 'white polaroid border, instant photo style, handwritten caption area at bottom' },
    { id: 'film', label: '🎞️ Filmszalag keret', prompt: 'film strip sprocket holes border, 35mm cinema frame, celluloid' },
    { id: 'wood', label: '🪵 Rusztikus fa keret', prompt: 'rustic wooden frame, natural wood border, aged timber, knots visible' },
    { id: 'holographic', label: '🌈 Holografikus keret', prompt: 'futuristic holographic border, iridescent light frame, prismatic edges' },
    { id: 'torn', label: '📜 Tépett papír', prompt: 'torn paper edges, ripped parchment border, distressed deckled edges' },
    // ─ ÚJ keretek a Kiro-változatból (11 db) ─
    { id: 'black_minimal', label: '⬛ Egyszerű fekete keret', prompt: 'simple thin black frame, modern minimalist border' },
    { id: 'vignette', label: '🔲 Vignetta effekt', prompt: 'dark vignette edges, soft shadow border, cinematic vignetting effect' },
    { id: 'neon', label: '💡 Neon keret', prompt: 'neon glowing border, electric neon tube frame, cyberpunk neon outline, bright glow' },
    { id: 'shattered', label: '🪞 Törött tükör keret', prompt: 'shattered mirror frame, broken glass border, cracked mirror shards surrounding' },
    { id: 'wreath', label: '🌸 Virágkoszorú keret', prompt: 'floral wreath frame, flowers and leaves border, botanical illustration style' },
    { id: 'celtic', label: '🍀 Kelta keret', prompt: 'Celtic knot border, intricate interlaced pattern, medieval illuminated manuscript' },
    { id: 'comic', label: '💥 Képregény panel keret', prompt: 'comic book panel border, bold black lines, halftone dots in corners' },
    { id: 'watercolor', label: '💧 Akvarell keret', prompt: 'watercolor splash border, paint splatter frame, artistic edges' },
    { id: 'rope', label: '🪢 Kötél keret', prompt: 'rope border, nautical rope frame, twisted cord surrounding the image' },
    { id: 'snowflake', label: '❄️ Hópehely keret', prompt: 'snowflake border, winter ice crystal frame, frozen edges' },
    { id: 'lightning', label: '⚡ Villám keret', prompt: 'lightning bolt border, electric frame, jagged energy lines surrounding' }
];

/** A keret-promptokhoz fűzendő bezáró instrukció (Kiro-minta). */
export const FRAME_CLOSING_INSTRUCTION = 'the entire image is enclosed within this frame, frame is clearly visible';

/** Minőségi jelzők, amiket a végleges képprompt mindig tartalmaz (Kiro-minta). */
export const IMAGE_QUALITY_BOOSTERS = 'highly detailed, masterpiece, best quality, sharp focus';

export const IMAGE_RESOLUTIONS = [
    { id: '512x512', label: 'Alacsony (512x512)' },
    { id: '768x768', label: 'Közepes (768x768)' },
    { id: '1024x1024', label: 'Magas (1024x1024)' },
    { id: '2048x2048', label: 'Ultra (2048x2048)' }
];

export const IMAGE_ORIENTATIONS = [
    { id: '1:1', label: 'Négyzet (1:1)' },
    { id: '16:9', label: 'Fekvő (16:9)' },
    { id: '9:16', label: 'Álló (9:16)' },
    { id: '4:3', label: 'Klasszikus (4:3)' },
    { id: '3:2', label: 'Fotó (3:2)' }
];
