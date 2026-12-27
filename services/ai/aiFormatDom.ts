/**
 * Marks accepted AI book-formatting blocks so the editor paginator can preserve
 * their typography instead of reapplying manual layout defaults.
 */
const AI_FORMAT_BLOCK = 'data-ai-format-block';
const IMPORTANT_PRESENTATION_PROPERTIES = [
  'font-size', 'font-family', 'font-style', 'font-weight', 'font-variant',
  'text-decoration', 'text-decoration-line', 'color', 'background-color',
  'text-align', 'text-indent', 'line-height', 'letter-spacing',
  'margin-top', 'margin-bottom', 'margin-left', 'margin-right',
  'padding-top', 'padding-bottom', 'padding-left', 'padding-right',
  'border', 'border-bottom', 'border-top'
] as const;

export const isAiFormattedBlock = (element: Element): boolean =>
  element.getAttribute(AI_FORMAT_BLOCK) === 'true';

/**
 * Called only after the user accepts a complete formatting suggestion.
 * Inline styles are promoted to !important because the editor's book CSS
 * deliberately contains important defaults for H1/H2/H3.
 */
export const preserveAcceptedAiFormatting = (editorRoot: HTMLElement): number => {
  const blocks = Array.from(editorRoot.children).filter(
    (node): node is HTMLElement => node.nodeType === 1
  );
  for (const block of blocks) {
    block.setAttribute(AI_FORMAT_BLOCK, 'true');
    const paragraphs = [
      ...(block.tagName === 'P' ? [block] : []),
      ...Array.from(block.querySelectorAll<HTMLElement>('p'))
    ];
    for (const paragraph of paragraphs) {
      if (paragraph.style.getPropertyValue('text-indent')) continue;
      const role = (paragraph.getAttribute('data-ai-role') || '').toLowerCase();
      const isNarration = role === 'narration';
      // AI narration gets its own book indent; dialogue, bylines and all other
      // paragraph roles explicitly opt out of the editor's global p indent.
      paragraph.style.setProperty('text-indent', isNarration ? '1.5em' : '0', 'important');
    }
    const styledElements = [block, ...Array.from(block.querySelectorAll<HTMLElement>('[style]'))];
    for (const element of styledElements) {
      for (const property of IMPORTANT_PRESENTATION_PROPERTIES) {
        const value = element.style.getPropertyValue(property);
        if (value) element.style.setProperty(property, value, 'important');
      }
    }
  }
  editorRoot.classList.add('ai-formatted');
  return blocks.length;
};
