export interface EditUserPromptOptions {
    strategyContext?: string;
    customInstruction?: string;
    continuityContext?: string;
    outlineContext?: string;
    schema: unknown;
    inputText: string;
}

/**
 * Builds the user message for a manuscript-editing request.
 *
 * The mandatory language policy, task definition and strict editing rules
 * belong in the SYSTEM message only. Repeating them in the USER message
 * previously doubled a long prompt and could confuse smaller local models.
 * User custom instructions are included explicitly as a separate section.
 */
export function buildEditUserPrompt(options: EditUserPromptOptions): string {
    const sections: string[] = [];

    if (options.strategyContext?.trim()) {
        sections.push('EDITORIAL CONTEXT:\n' + options.strategyContext.trim());
    }

    if (options.customInstruction?.trim()) {
        sections.push(
            "USER'S ADDITIONAL INSTRUCTIONS (apply where consistent with the mandatory system rules):\n" +
            options.customInstruction.trim()
        );
    }

    if (options.continuityContext?.trim()) {
        sections.push(options.continuityContext.trim());
    }

    if (options.outlineContext?.trim()) {
        sections.push(options.outlineContext.trim());
    }

    sections.push('SCHEMA: ' + JSON.stringify(options.schema));
    sections.push('INPUT TEXT:\n"""' + options.inputText + '"""');

    return sections.join('\n\n');
}
