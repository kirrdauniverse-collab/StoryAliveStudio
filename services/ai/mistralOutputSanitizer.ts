/**
 * Remove Markdown emphasis markers that a model has added around edited words.
 *
 * The source quote is checked first so author-supplied asterisk markup is not
 * stripped. This is intentionally narrow: ordinary asterisks (for example
 * "2*2") and existing source emphasis remain untouched.
 */
export function stripIntroducedMarkdownEmphasis(suggested: string, original = ''): string {
    const source = String(original ?? '');
    let output = String(suggested ?? '');

    const unwrapIfIntroduced = (match: string, content: string): string =>
        source.includes(match) ? match : content;

    // Triple emphasis must be handled before the shorter bold/italic forms.
    output = output.replace(/\*{3}([^*\n]+)\*{3}/g, (match, content) =>
        unwrapIfIntroduced(match, content)
    );
    output = output.replace(/\*{2}([^*\n]+)\*{2}/g, (match, content) =>
        unwrapIfIntroduced(match, content)
    );
    output = output.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, (match, content) =>
        unwrapIfIntroduced(match, content)
    );

    return output;
}
