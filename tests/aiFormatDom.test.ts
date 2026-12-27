import { describe, expect, test } from 'bun:test';
import { JSDOM } from 'jsdom';
import { isAiFormattedBlock, preserveAcceptedAiFormatting } from '../services/ai/aiFormatDom';

describe('accepted AI formatting preservation', () => {
  test('marks document blocks and promotes requested inline typography', () => {
    const dom = new JSDOM('<div id="editor"><h1 style="font-size:32px;color:green">Title</h1><div><p data-ai-role="narration">Body</p><p class="dialogue">– Hello</p></div></div>');
    const root = dom.window.document.getElementById('editor') as HTMLElement;
    const count = preserveAcceptedAiFormatting(root);
    expect(count).toBe(2);
    expect(isAiFormattedBlock(root.children[0])).toBe(true);
    expect(isAiFormattedBlock(root.children[1])).toBe(true);
    expect((root.children[0] as HTMLElement).style.getPropertyValue('font-size')).toBe('32px');
    expect((root.children[0] as HTMLElement).style.getPropertyPriority('font-size')).toBe('important');
    expect((root.children[0] as HTMLElement).style.getPropertyPriority('color')).toBe('important');
    const paragraphs = root.querySelectorAll('p');
    expect((paragraphs[0] as HTMLElement).style.getPropertyValue('text-indent')).toBe('1.5em');
    expect((paragraphs[0] as HTMLElement).style.getPropertyPriority('text-indent')).toBe('important');
    expect((paragraphs[1] as HTMLElement).style.getPropertyValue('text-indent')).toBe('0px');
    expect((paragraphs[1] as HTMLElement).style.getPropertyPriority('text-indent')).toBe('important');
    expect(root.classList.contains('ai-formatted')).toBe(true);
  });

  test('keeps content and does not create blocks for an empty document', () => {
    const dom = new JSDOM('<div id="editor"></div>');
    const root = dom.window.document.getElementById('editor') as HTMLElement;
    expect(preserveAcceptedAiFormatting(root)).toBe(0);
    expect(root.innerHTML).toBe('');
  });
});
