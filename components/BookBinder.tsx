import React, { useState, useEffect, useRef } from 'react';
import { syncCoverField } from '../services/editorFixes';
import { t as translate } from '../services/i18n';
import { Project, BookConfiguration } from '../types';
import { BookOpen, AlignLeft, ImagePlus } from './Icons';
import { stripHtml } from '../services/geminiService';
import { DEFAULT_CONFIG } from './BookBinderConstants';
import { CoverTextSidebarStyler } from './CoverTextSidebarStyler';
import { BookBinderCover } from './BookBinderCover';
import { BookBinderInterior } from './BookBinderInterior';
import { BookBinderPreview } from './BookBinderPreview';
import { TOOLTIPS } from './tooltips';

const BookBinder: React.FC<{ project: Project; updateProject: any; showToast: any; providerSettings: any; setProviderSettings: any; }> = ({ project, updateProject, showToast, providerSettings, setProviderSettings }) => {
    const [activeTab, setActiveTab] = useState<'cover' | 'interior' | 'preview'>('cover');
    
    // Initialize config, defaulting to project settings or default constant
    const [config, setConfig] = useState<BookConfiguration>(() => ({
        ...DEFAULT_CONFIG,
        ...(project.bookSettings || {}),
        coverTitle: project.bookSettings?.coverTitle || project.title || '',
        coverAuthor: project.bookSettings?.coverAuthor || project.author || 'Story Alive',
        coverBlurb: project.bookSettings?.coverBlurb || project.blurb || '',
        headerText: (project.bookSettings as any)?.headerText || '[CÍM]',
        footerText: (project.bookSettings as any)?.footerText || '[OLDALSZÁM]'
    }));

    const [selectedText, setSelectedText] = useState<string | null>(null);
    const [paginatedImages, setPaginatedImages] = useState<string[]>([]);
    const [previewDirty, setPreviewDirty] = useState(true);

    // Sync state with project data when project ID or Content changes (Load/Import)
    // JAVÍTÁS: A project.lastModified figyelése biztosítja, hogy a betöltött fájl beállításai felülírják a helyi state-et.
    useEffect(() => {
        setConfig({
            ...DEFAULT_CONFIG,
            ...(project.bookSettings || {}),
            // Biztosítjuk, hogy ha nincs a bookSettingsben cím, akkor a projekt címét vegye
            coverTitle: project.bookSettings?.coverTitle || project.title || '',
            coverAuthor: project.bookSettings?.coverAuthor || project.author || 'Story Alive',
            coverBlurb: project.bookSettings?.coverBlurb || project.blurb || ''
        });
        setPaginatedImages([]);
        setPreviewDirty(true);
    }, [project.id]);

    // Cover title/author follow editor Lap-beállítások (project.title/author)
    // unless the user customised them away from the previous project values.
    const prevProjectMeta = useRef({ title: project.title, author: project.author });
    useEffect(() => {
        const prev = prevProjectMeta.current;
        if (prev.title !== project.title || prev.author !== project.author) {
            setConfig(p => ({ ...p,
                coverTitle: syncCoverField(p.coverTitle, prev.title, project.title),
                coverAuthor: syncCoverField(p.coverAuthor, prev.author, project.author, 'Story Alive'),
            }));
            prevProjectMeta.current = { title: project.title, author: project.author };
        }
    }, [project.title, project.author]);

    // Sync local config back to global project state
    useEffect(() => {
        updateProject((p: any) => ({ ...p, bookSettings: config }));
        setPreviewDirty(true);
    }, [config]);

    // Mark preview dirty if content changes
    useEffect(() => {
        setPreviewDirty(true);
    }, [project.content]);

    return (
        <div className="flex flex-col h-full bg-white dark:bg-slate-900">
            <div className="flex flex-col md:flex-row flex-1 overflow-hidden">
                {/* Sidebar Navigation / Styler - JAVÍTÁS (HIBA 3): Szélesség FELENÉRE csökkentve (w-32), 
                    hogy a kiterített borító teljesen látszódjon minden képernyőn */}
                <div className="w-full md:w-32 h-auto md:h-full bg-white dark:bg-slate-800 border-b md:border-b-0 md:border-r dark:border-slate-700 p-2 flex flex-row md:flex-col gap-2 overflow-x-auto md:overflow-y-auto shrink-0 no-scrollbar items-center">
                    {selectedText && activeTab === 'cover' ? (
                        <div className="w-full h-full min-w-[200px] md:min-w-0">
                            <CoverTextSidebarStyler
                                config={
                                    selectedText === 'title' ? config.frontTitleConfig : 
                                    selectedText === 'author' ? config.frontAuthorConfig : 
                                    selectedText === 'spine' ? config.spineStyle : 
                                    config.backBlurbConfig
                                }
                                onConfigChange={(nx: any) => setConfig(p => {
                                    const field = selectedText === 'title' ? 'frontTitleConfig' : 
                                                 selectedText === 'author' ? 'frontAuthorConfig' : 
                                                 selectedText === 'spine' ? 'spineStyle' : 
                                                 'backBlurbConfig';
                                    return {
                                        ...p,
                                        [field]: { ...(p as any)[field], ...nx }
                                    };
                                })}
                                isSpine={selectedText === 'spine'}
                                onClose={() => setSelectedText(null)}
                            />
                        </div>
                    ) : (
                        <>
                            <button onClick={() => setActiveTab('cover')} title={TOOLTIPS.bookbinder.tabCover} className={`flex-shrink-0 w-auto md:w-full flex flex-row md:flex-col items-center justify-center gap-2 px-3 py-2 md:py-4 rounded-lg transition-all ${activeTab === 'cover' ? 'bg-indigo-600 text-white shadow-lg' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'}`}>
                                <ImagePlus className="w-5 h-5" /> 
                                <span className="font-bold text-xs md:text-[10px] uppercase tracking-wide">{translate('bookbinder.tab.cover')}</span>
                            </button>
                            <button onClick={() => setActiveTab('interior')} title={TOOLTIPS.bookbinder.tabInterior} className={`flex-shrink-0 w-auto md:w-full flex flex-row md:flex-col items-center justify-center gap-2 px-3 py-2 md:py-4 rounded-lg transition-all ${activeTab === 'interior' ? 'bg-indigo-600 text-white shadow-lg' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'}`}>
                                <AlignLeft className="w-5 h-5" /> 
                                <span className="font-bold text-xs md:text-[10px] uppercase tracking-wide">{translate('bookbinder.tab.interior')}</span>
                            </button>
                            <button onClick={() => setActiveTab('preview')} title={TOOLTIPS.bookbinder.tabPreview} className={`flex-shrink-0 w-auto md:w-full flex flex-row md:flex-col items-center justify-center gap-2 px-3 py-2 md:py-4 rounded-lg transition-all ${activeTab === 'preview' ? 'bg-indigo-600 text-white shadow-lg' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'}`}>
                                <BookOpen className="w-5 h-5" /> 
                                <span className="font-bold text-xs md:text-[10px] uppercase tracking-wide">{translate('bookbinder.tab.preview')}</span>
                            </button>
                        </>
                    )}
                </div>
                
                {/* Main Content Area */}
                <div className="flex-1 flex flex-col overflow-hidden">
                    <div className="flex-1 overflow-y-auto p-2 md:p-6 custom-scrollbar">
                        {activeTab === 'cover' && (
                            <BookBinderCover
                                project={project}
                                config={config}
                                setConfig={setConfig}
                                showToast={showToast}
                                selectedText={selectedText}
                                setSelectedText={setSelectedText}
                                providerSettings={providerSettings}
                                setProviderSettings={setProviderSettings}
                            />
                        )}
                        {activeTab === 'interior' && (
                            <BookBinderInterior config={config} setConfig={setConfig} project={project} updateProject={updateProject} showToast={showToast} providerSettings={providerSettings} setProviderSettings={setProviderSettings} />
                        )}
                        {activeTab === 'preview' && (
                            <BookBinderPreview
                                project={project}
                                config={config}
                                setConfig={setConfig}
                                previewDirty={previewDirty}
                                setPreviewDirty={setPreviewDirty}
                                paginatedImages={paginatedImages}
                                setPaginatedImages={setPaginatedImages}
                                activeTab={activeTab}
                                updateProject={updateProject}
                            />
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default BookBinder;
