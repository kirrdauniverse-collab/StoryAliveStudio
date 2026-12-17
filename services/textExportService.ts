import { redactSecrets } from './secretRedaction';
/**
 * Text-based export service.
 * Exports all source files of the app into a single readable .txt file,
 * stripping all private/sensitive data (API keys, user content, favorites, blacklists).
 * Also includes a dependency tree section.
 */

const PRIVATE_PROVIDER_KEYS = [
  'googleApiKey', 'openaiApiKey', 'deepseekApiKey', 'grokApiKey',
  'mistralApiKey', 'qwenApiKey', 'glmApiKey', 'kimiApiKey', 'ernieApiKey',
  'puterApiKey', 'openRouterApiKey', 'huggingFaceToken',
  'togetherApiKey', 'localLLMApiKey', 'apiKey', 'custom_providers'
];

const PRIVATE_LOCALSTORAGE_KEYS = [
  'api_key_google', 'api_key_openai', 'api_key_deepseek', 'api_key_grok',
  'api_key_mistral', 'api_key_qwen', 'api_key_glm', 'api_key_kimi',
  'api_key_ernie', 'api_key_puter', 'api_key_openrouter', 'api_key_huggingface',
  'api_key_pollinations', 'api_key_together', 'custom_providers', 'user_gemini_key'
];

/** Deeply strip private keys from an object */
function stripPrivateData(obj: any): any {
  if (!obj || typeof obj !== 'object') return obj;
  const result: any = Array.isArray(obj) ? [] : {};
  for (const key of Object.keys(obj)) {
    if (PRIVATE_PROVIDER_KEYS.includes(key) || /(api[_-]?key|token|secret|password)/i.test(key)) {
      result[key] = key.toLowerCase().includes('token') ? '[HF TOKEN STRIPPED]' : '[API KEY STRIPPED]';
      continue;
    }
    // Strip model favorites, blacklists, notes
    if (key === 'favorite' || key === 'blacklisted') continue;
    if (key === 'note' && typeof obj[key] === 'string') {
      result[key] = '[NOTE STRIPPED]';
      continue;
    }
    // Recurse into nested objects/arrays (skip large arrays of primitives)
    if (typeof obj[key] === 'object' && obj[key] !== null) {
      result[key] = stripPrivateData(obj[key]);
    } else {
      result[key] = obj[key];
    }
  }
  return result;
}

/** Sanitize provider_settings from localStorage */
function getSanitizedProviderSettings(): string {
  try {
    const raw = localStorage.getItem('provider_settings');
    if (!raw) return '{}';
    const parsed = JSON.parse(raw);
    const clean = stripPrivateData(parsed);
    return JSON.stringify(clean, null, 2);
  } catch {
    return '{}';
  }
}

/** Format a single file with its path header */
function formatFile(path: string, content: string): string {
  const separator = '='.repeat(80);
  return `\n${separator}\nFILE: ${path}\n${separator}\n${redactSecrets(content)}\n`;
}

/** Read a file from the server or locally (fallback for known paths) */
async function readLocalFile(path: string): Promise<string> {
  try {
    const res = await fetch(path);
    if (res.ok) return await res.text();
  } catch { /* fallback */ }
  return `[UNABLE TO READ: ${path}]`;
}

/** Generate the dependency tree from package.json */
function getDependencyTree(): string {
  try {
    // We can't import package.json at runtime in ESM, so read from known deps
    const knownDeps: Record<string, string[]> = {
      'react': ['react-dom'],
      'vite': ['@vitejs/plugin-react'],
      'express': ['@types/express'],
      'typescript': ['tsx', 'ts-node'],
      'tailwindcss': ['@tailwindcss/vite'],
    };
    const lines: string[] = ['--- Dependency Tree ---'];
    for (const [pkg, subs] of Object.entries(knownDeps)) {
      lines.push(`  ${pkg}`);
      for (const sub of subs) lines.push(`    └── ${sub}`);
    }
    return lines.join('\n');
  } catch {
    return '--- Dependency Tree ---\n  [UNABLE TO READ]';
  }
}

/** Known source file paths (relative to root) that should be included in export */
const SOURCE_PATHS = [
  // Config files
  { path: '/package.json', label: 'package.json (dependencies)' },
  { path: '/tsconfig.json', label: 'TypeScript config' },
  { path: '/vite.config.ts', label: 'Vite config' },
  // Entry points
  { path: '/index.html', label: 'HTML entry point' },
  { path: '/index.tsx', label: 'React entry point' },
  { path: '/index.css', label: 'Global CSS' },
  { path: '/App.tsx', label: 'Root App component' },
  { path: '/server.ts', label: 'Express/Vite server' },
  // Types
  { path: '/types.ts', label: 'TypeScript type definitions' },
  // Core components
  { path: '/components/EditorConstants.ts', label: 'Editor constants (re-export)' },
  { path: '/components/OtherConstants.ts', label: 'Other constants' },
  { path: '/components/FontConstants.ts', label: 'Font constants' },
  { path: '/components/ColorConstants.ts', label: 'Color constants' },
  { path: '/components/PaperSizeConstants.ts', label: 'Paper size constants' },
  { path: '/components/TextTypeConstants.ts', label: 'Text type constants' },
  { path: '/components/ProofreadConstants.ts', label: 'Proofread constants' },
  { path: '/components/ImageConstants.ts', label: 'Image constants' },
  { path: '/components/ProjectTemplates.ts', label: 'Project templates' },
  { path: '/components/ErrorBoundary.tsx', label: 'Error boundary' },
  { path: '/components/Icons.tsx', label: 'Icon components' },
  { path: '/components/InfoTooltip.tsx', label: 'Info tooltip' },
  { path: '/components/SmartInfo.tsx', label: 'Smart info component' },
  { path: '/components/SmartTooltip.tsx', label: 'Smart tooltip component' },
  { path: '/components/StartupModal.tsx', label: 'Startup modal' },
  { path: '/components/StartupWizard.tsx', label: 'Startup wizard' },
  { path: '/components/CounterInput.tsx', label: 'Counter input' },
  { path: '/components/SettingsModule.tsx', label: 'Settings module' },
  { path: '/components/GlobalAIMenu.tsx', label: 'Global AI menu' },
  { path: '/components/ModelManager.tsx', label: 'Model manager' },
  { path: '/components/TextEditor.tsx', label: 'Text editor' },
  { path: '/components/TextEditorToolbar.tsx', label: 'Editor toolbar' },
  { path: '/components/TextEditorSidebar.tsx', label: 'Editor sidebar' },
  { path: '/components/TextEditorSettings.tsx', label: 'Editor settings' },
  { path: '/components/TextEditorSearch.tsx', label: 'Editor search' },
  { path: '/components/TextEditorAIConfig.tsx', label: 'Editor AI config' },
  { path: '/components/TextEditorImageModal.tsx', label: 'Editor image modal' },
  { path: '/components/TextEditorImageTools.tsx', label: 'Editor image tools' },
  { path: '/components/TextEditorInstructionModal.tsx', label: 'Editor instruction modal' },
  { path: '/components/RichTextInput.tsx', label: 'Rich text input' },
  { path: '/components/TextStyleEditor.tsx', label: 'Text style editor' },
  { path: '/components/EditorRuler.tsx', label: 'Editor ruler' },
  { path: '/components/AIGenerator.tsx', label: 'AI generator' },
  { path: '/components/BookBinder.tsx', label: 'Book binder' },
  { path: '/components/BookBinderConstants.ts', label: 'Book binder constants' },
  { path: '/components/BookBinderCover.tsx', label: 'Book binder cover' },
  { path: '/components/BookBinderInterior.tsx', label: 'Book binder interior' },
  { path: '/components/BookBinderPreview.tsx', label: 'Book binder preview' },
  { path: '/components/CalendarBinderSettings.tsx', label: 'Calendar binder' },
  { path: '/components/CoverTextSidebarStyler.tsx', label: 'Cover text sidebar' },
  { path: '/components/DraggableText.tsx', label: 'Draggable text' },
  { path: '/components/ComicCreator.tsx', label: 'Comic creator' },
  { path: '/components/AudiobookCreator.tsx', label: 'Audiobook creator' },
  { path: '/components/AudiobookStepPlayer.tsx', label: 'Audiobook player step' },
  { path: '/components/AudiobookStepReview.tsx', label: 'Audiobook review step' },
  { path: '/components/AudiobookStepSettings.tsx', label: 'Audiobook settings step' },
  { path: '/components/MovieMaker.tsx', label: 'Movie maker' },
  { path: '/components/GameCreator.tsx', label: 'Game creator' },
  // Editor utilities
  { path: '/components/editor/EditorLayoutEngine.ts', label: 'Editor layout engine' },
  { path: '/components/editor/ContentSanitizer.ts', label: 'Content sanitizer' },
  { path: '/components/editor/SearchManager.ts', label: 'Search manager' },
  { path: '/scripts/editor_test/EditorTestHarness.ts', label: 'Editor test harness' },
  { path: '/components/editor/utils/layoutUtils.ts', label: 'Layout utilities' },
  // Services
  { path: '/services/loggerService.ts', label: 'Logger service' },
  { path: '/services/fileService.ts', label: 'File service' },
  { path: '/services/geminiService.ts', label: 'Gemini service' },
  { path: '/services/mediaExport.ts', label: 'Media export' },
  { path: '/services/calendarGenerator.ts', label: 'Calendar generator' },
  { path: '/services/audiobookUtils.ts', label: 'Audiobook utils' },
  { path: '/services/externalAPIs.ts', label: 'External APIs' },
  { path: '/services/googleDiscoveryData.ts', label: 'Google discovery data' },
  { path: '/services/textExportService.ts', label: 'Text export service (this file)' },
  // AI services
  { path: '/services/ai/aiConstants.ts', label: 'AI constants' },
  { path: '/services/ai/aiBase.ts', label: 'AI base' },
  { path: '/services/ai/aiFallback.ts', label: 'AI fallback' },
  { path: '/services/ai/aiText.ts', label: 'AI text' },
  { path: '/services/ai/aiImage.ts', label: 'AI image' },
  { path: '/services/ai/aiMedia.ts', label: 'AI media' },
  { path: '/services/ai/aiCalendar.ts', label: 'AI calendar' },
  { path: '/services/ai/aiSnippets.ts', label: 'AI snippets' },
  { path: '/services/ai/aiUtils.ts', label: 'AI utils' },
  { path: '/services/ai/staticRegistry.ts', label: 'Static model registry' },
  { path: '/services/ai/storyAnalyzer.ts', label: 'Story analyzer' },
  { path: '/services/ai/useTextEditorAI.ts', label: 'Text editor AI hook' },
  // Config & docs — 2026-12-17: a config/ai_config.json SZÁNDÉKOSAN nincs
  // itt: nyílt API-kulcsokat tartalmaz, forrás-exportba soha nem kerülhet.
  { path: '/README.md', label: 'Project README documentation' },
  { path: '/FUNCTIONAL_REGISTRY.md', label: 'Functional registry documentation' },
  { path: '/VERIFICATION_CHECKLIST.md', label: 'Verification checklist' },
];

/** Main export function: creates a single .txt file with all source code */
export async function exportAppToTextFile(): Promise<void> {
  const parts: string[] = [];

  // Header
  parts.push('='.repeat(80));
  parts.push('STORY ALIVE AI STUDIO - TEXT EXPORT');
  parts.push('='.repeat(80));
  parts.push(`\nExport date: ${new Date().toISOString()}`);
  parts.push(`\nNote: All private data (API keys, user content, model favorites/notes) has been stripped.\n`);

  // Dependency tree
  parts.push(getDependencyTree());
  parts.push('\n');

  // File index
  parts.push('='.repeat(80));
  parts.push('FILE INDEX');
  parts.push('='.repeat(80));
  SOURCE_PATHS.forEach((s, i) => {
    parts.push(`  ${String(i + 1).padStart(3)}. ${s.label} (${s.path})`);
  });
  parts.push('\n');

  // Source files
  for (const src of SOURCE_PATHS) {
    const content = await readLocalFile(src.path);
    parts.push(formatFile(src.path, content));
  }

  // Sanitized settings section
  parts.push('\n' + '='.repeat(80));
  parts.push('SANITIZED PROVIDER SETTINGS (API keys stripped)');
  parts.push('='.repeat(80));
  parts.push(getSanitizedProviderSettings());

  // Footer
  parts.push('\n' + '='.repeat(80));
  parts.push('END OF EXPORT');
  parts.push('='.repeat(80));

  const fullText = parts.join('\n');

  // Create download
  const blob = new Blob([fullText], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `StoryAliveAI_Source_Export_${new Date().toISOString().slice(0, 10)}.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
