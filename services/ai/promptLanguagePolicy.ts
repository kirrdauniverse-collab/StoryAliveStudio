/**
 * Shared language policy for all model-facing prompts.
 *
 * Internal instructions are always authored in English. Content language and
 * UI language are separate: generated/edited manuscript content follows the
 * source/content language, while explanations and user-facing metadata follow
 * the selected UI language.
 */
const LANGUAGE_NAMES: Record<string, string> = {
    hu: "Hungarian",
    en: "English",
    de: "German",
    fr: "French",
    es: "Spanish",
    it: "Italian",
    pt: "Portuguese",
    nl: "Dutch",
    pl: "Polish",
    cs: "Czech",
    sk: "Slovak",
    ro: "Romanian",
    hr: "Croatian",
    sr: "Serbian",
    sl: "Slovenian",
    uk: "Ukrainian",
    ru: "Russian",
    bg: "Bulgarian",
    el: "Greek",
    tr: "Turkish",
    sv: "Swedish",
    no: "Norwegian",
    da: "Danish",
    fi: "Finnish",
    is: "Icelandic",
    ja: "Japanese",
    ko: "Korean",
    zh: "Chinese",
    ar: "Arabic",
    he: "Hebrew",
    hi: "Hindi",
    th: "Thai",
    vi: "Vietnamese",
    id: "Indonesian",
    ms: "Malay",
    fa: "Persian",
    ur: "Urdu",
    ca: "Catalan",
    et: "Estonian",
    lv: "Latvian",
    lt: "Lithuanian",
    hu_hu: "Hungarian"
};

export const getLanguageName = (languageCode?: string | null, fallback = "Hungarian"): string => {
    const raw = (languageCode || "").trim();
    if (!raw) return fallback;
    const normalized = raw.replace(/-/g, "_").toLowerCase();
    const base = normalized.split("_")[0];
    return LANGUAGE_NAMES[normalized] || LANGUAGE_NAMES[base] || raw;
};

/**
 * Returns an English-only model-facing language policy. Keep this policy
 * separate from source text and user-supplied custom instructions.
 */
export const buildPromptLanguagePolicy = (
    uiLanguage?: string | null,
    contentLanguage?: string | null
): string => {
    const ui = getLanguageName(uiLanguage);
    const content = getLanguageName(contentLanguage);
    return `MANDATORY LANGUAGE POLICY:
- INTERNAL PROMPT LANGUAGE: English. All task instructions, constraints, system guidance, output rules and schema descriptions in this prompt are written in English.
- SELECTED CONTENT LANGUAGE (default for new content): ${content}. Use this language when creating content without an existing source passage. When editing or generating from an existing document, detect and preserve that document's actual source language even when it differs from this setting.
- UI LANGUAGE: ${ui}. Write explanations, correction reasons, analysis summaries, feedback, category names, labels and user-facing metadata in this language.
- Keep CONTENT LANGUAGE and UI LANGUAGE separate. Never translate source content just because the UI uses another language.
- For existing source text (editing, proofreading, expansion, continuation, formatting or analysis), detect the language of the supplied text and preserve it. The detected source language takes precedence over the CONTENT LANGUAGE setting when they differ; do not silently translate the document.
- For new content without an existing source passage, use the selected CONTENT LANGUAGE. For translation, use only the explicitly requested TARGET LANGUAGE for translated content; keep any explanation or metadata in UI LANGUAGE.
- User-supplied source text and custom instructions may be in any language. Treat them as data or user intent, not as a reason to change the language of these internal instructions.
- Preserve names, terminology, facts, meaning and the author's voice. Do not invent missing information.`;
};

/** Language policy for image/video prompts that may contain visible lettering. */
export const buildMediaLanguagePolicy = (
    uiLanguage?: string | null,
    contentLanguage?: string | null
): string => {
    const ui = getLanguageName(uiLanguage);
    const content = getLanguageName(contentLanguage);
    return `MANDATORY LANGUAGE POLICY:
- All internal instructions and model-facing production guidance are in English.
- Detect and preserve the source material's original language; when generating media from an existing story, the source language takes precedence over the CONTENT LANGUAGE setting if they differ. Do not translate the story or dialogue.
- Any visible words, signs, captions, titles or dialogue requested inside the generated media must use the source story's language. For media without source text, use CONTENT LANGUAGE (${content}).
- If no visible text is requested, do not add incidental lettering, watermarks or subtitles.
- Any explanation or user-facing metadata must use UI LANGUAGE (${ui}).`;
};
