import { BookConfiguration } from '../types';

export const MM_TO_PX = 3.7795275591;
export const GAP_SIZE = 80;

export const DEFAULT_BOOK_SETTINGS: BookConfiguration = {
    publicationType: 'BOOK',
    format: 'softcover',
    size: 'a5',
    paperThicknessGsm: 80,
    marginsMm: 20,                    // 20mm margók minden oldalon
    marginTopMm: 20,                  // 20mm felső margó
    marginBottomMm: 20,                // 20mm alsó margó
    marginLeftMm: 20,                 // 20mm bal margó
    marginRightMm: 20,                 // 20mm jobb margó
    gutterMm: 8,                       // 8mm kötési margó ( tükörmargózás aktív )
    bleedMm: 3,                        // 3mm kifutó
    coverBleedMm: 3,                   // 3mm borító-kifutó (külön állítható)
    lineSpacing: 1.15,                // 1.15-ös sorköz
    mirrorMargins: true,              // Tükörmargózás aktív
    showGuides: true,                 // Segédvonalak megjelenítése
    showPageNumbers: true,
    startPageNumber: 1,
    headerText: '',
    footerText: '',
    blankFirstPage: false,            // Üres első oldal INAKTIVÁLVA (kikapcsolva alapból)
    smartBreaks: true,
    paperColor: '#ffffff',            // Fehér papír
    hyphenation: false,                // Szóelválasztás letiltva
    nightShift: true,                  // Éjjeli műszak AKTIVÁLVA alapból (meleg színek az olvasáshoz)
    cursorStyle: 'neon',
    caretColor: '#4f46e5',
    fontFamily: 'Times New Roman',    // Times New Roman betűtípus
    fontSize: 12,                     // 12-es betűméret
    indentFirstLine: false,            // Első sor behúzása letiltva
    pageNumberStyle: 'arabic',
};

export function formatPageNumber(num: number, style?: string): string {
    if (!style || style === 'arabic') return num.toString();
    switch (style) {
        case 'roman': {
            const val = [
                { r: 'M', a: 1000 }, { r: 'CM', a: 900 }, { r: 'D', a: 500 }, { r: 'CD', a: 400 },
                { r: 'C', a: 100 }, { r: 'XC', a: 90 }, { r: 'L', a: 50 }, { r: 'XL', a: 40 },
                { r: 'X', a: 10 }, { r: 'IX', a: 9 }, { r: 'V', a: 5 }, { r: 'IV', a: 4 }, { r: 'I', a: 1 }
            ];
            let res = '';
            let n = num;
            for (let i = 0; i < val.length; i++) {
                while (n >= val[i].a) {
                    res += val[i].r;
                    n -= val[i].a;
                }
            }
            return res || '0';
        }
        case 'futuristic':
            return `PAGE-[${num.toString().padStart(3, '0')}]`;
        case 'binary':
            return num.toString(2).padStart(4, '0');
        case 'hexadecimal':
            return `0x${num.toString(16).toUpperCase().padStart(2, '0')}`;
        case 'cyberpunk':
            return `//${num.toString().padStart(3, '0')}//`;
        case 'morse': {
            const morseChars: Record<string, string> = {
                '0': '-----', '1': '.----', '2': '..---', '3': '...--', '4': '....-',
                '5': '.....', '6': '-....', '7': '--...', '8': '---..', '9': '----.'
            };
            return num.toString().split('').map(c => morseChars[c] || '').join(' ');
        }
        case 'barcode': {
            const patterns = ['║█║▌', '│█║', '║▌│', '█║▌│'];
            let str = '';
            for (let i = 0; i < num.toString().length + 2; i++) {
                str += patterns[(num + i) % patterns.length];
            }
            return str;
        }
        default:
            return num.toString();
    }
}
