import { BookConfiguration, TextOnCoverConfig } from '../types';
import { t as translate } from '../services/i18n';

export const FONT_FAMILIES = ['Merriweather', 'Inter', 'Times New Roman', 'Arial', 'Courier New', 'Verdana', 'Georgia'];
export const MM_TO_PX = 3.7795275591;
export const GAP_SIZE = 80;

export const DEFAULT_TITLE: TextOnCoverConfig = { x: 10, y: 15, width: 80, rotation: 0, color: '#FFFFFF', fontFamily: 'Merriweather', fontSize: 12, textAlign: 'center', isBold: true, isItalic: false };
export const DEFAULT_AUTHOR: TextOnCoverConfig = { x: 10, y: 75, width: 80, rotation: 0, color: '#FFFFFF', fontFamily: 'Inter', fontSize: 6, textAlign: 'center', isBold: false, isItalic: false };
export const DEFAULT_BLURB: TextOnCoverConfig = { x: 10, y: 50, width: 80, rotation: 0, color: '#000000', fontFamily: 'Inter', fontSize: 5, textAlign: 'justify', isBold: false, isItalic: false };

export const DEFAULT_CONFIG: BookConfiguration = {
    publicationType: 'BOOK',
    format: 'softcover', size: 'a5', paperThicknessGsm: 80, marginsMm: 15, showPageNumbers: true, startPageNumber: 1, spineColor: '#334155', coverAuthor: 'Story Alive',
    frontTitleConfig: DEFAULT_TITLE, frontAuthorConfig: DEFAULT_AUTHOR, backBlurbConfig: DEFAULT_BLURB,
    generateToc: false, tocPosition: 'back', blankFirstPage: true, generateChapterIllustrations: false, smartBreaks: true, headerText: '[CÍM]', footerText: '[OLDALSZÁM]', paperColor: '#ffffff'
};

export const PAPER_COLORS = [{ id: '#ffffff', label: translate('bookbinder.interior.paperColor.snow') }, { id: '#fdfbf7', label: translate('bookbinder.interior.paperColor.offwhite') }, { id: '#f5f5dc', label: translate('bookbinder.interior.paperColor.cream') }, { id: '#fff8e7', label: translate('bookbinder.interior.paperColor.papyrus') }, { id: '#1a1a1a', label: translate('bookbinder.interior.paperColor.night') }];
export const PAPER_TYPES = [
    { gsm: 70, label: translate('bookbinder.interior.paperType.thin'), desc: translate('bookbinder.interior.paperType.thin.desc') },
    { gsm: 80, label: translate('bookbinder.interior.paperType.normal'), desc: translate('bookbinder.interior.paperType.normal.desc') },
    { gsm: 100, label: translate('bookbinder.interior.paperType.premium'), desc: translate('bookbinder.interior.paperType.premium.desc') },
    { gsm: 120, label: translate('bookbinder.interior.paperType.thick'), desc: translate('bookbinder.interior.paperType.thick.desc') }
];
export const SIZES = { 'a4': { w: 210, h: 297, label: 'A4' }, 'a5': { w: 148, h: 210, label: 'A5' }, '5x8': { w: 127, h: 203, label: '5"x8"' }, '6x9': { w: 152, h: 229, label: '6"x9"' }, 'custom': { w: 0, h: 0, label: translate('bookbinder.interior.size.custom') } };
