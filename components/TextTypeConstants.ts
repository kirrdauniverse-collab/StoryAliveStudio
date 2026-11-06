export const TEXT_TYPES = [
    { label: 'Normál', tag: 'p', attr: 'normal' },
    { label: 'Főcím', tag: 'h1', attr: 'title' },
    { label: 'Alcím', tag: 'h2', attr: 'subtitle' },
    { label: 'Szerző', tag: 'p', attr: 'author' },
    { label: 'Fejezet', tag: 'h3', attr: 'chapter' },
    { label: 'Megjegyzés', tag: 'p', attr: 'note' },
    { label: 'Idézet', tag: 'blockquote', attr: 'quote' },
    { label: '✨ AI', tag: 'span', attr: 'instruction_trigger' }
];

export const SCREENPLAY_TEXT_TYPES = [
    { label: 'Jelenet (Slugline)', tag: 'p', attr: 'slugline' },
    { label: 'Szereplő', tag: 'p', attr: 'character' },
    { label: 'Párbeszéd', tag: 'p', attr: 'dialogue' },
    { label: 'Zárójeles (Parenthetical)', tag: 'p', attr: 'parenthetical' },
    { label: 'Áttűnés (Transition)', tag: 'p', attr: 'transition' },
    { label: 'Leírás (Action)', tag: 'p', attr: 'normal' }
];
