import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  Focus,
  History,
  Image as ImageIcon,
  LayoutTemplate,
  Link2,
  Lock,
  Maximize2,
  MessageSquare,
  Minimize2,
  PanelLeft,
  RotateCcw,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import {
  addPageComment,
  createCustomDatabase,
  createWorkspace,
  createWorkspacePage,
  deleteRecord,
  duplicateWorkspacePage,
  ensureDefaultWorkspace,
  permanentlyDeletePageTree,
  restorePageTree,
  savePageSnapshot,
  softDeletePageTree,
  subscribeDatabases,
  subscribePageComments,
  subscribePageVersions,
  subscribeWorkspacePages,
  subscribeWorkspaces,
  updateRecord,
} from '../services/workspaceService';
import type {
  CustomDatabase,
  PageComment,
  PageVersion,
  Workspace,
  WorkspacePage,
} from '../types/workspace';
import {
  computeKnowledgeBacklinks,
  countWordsFromText,
  extractWikiMentions,
  getPageBreadcrumbs,
  jsonToMarkdown,
  jsonToPlainText,
  mergeTipTapDocContent,
} from '../utils/workspaceLogic';
import { BlockDocumentEditor } from '../components/editor/BlockDocumentEditor';
import { PageTreeSidebar } from '../components/workspace/PageTreeSidebar';
import {
  WorkspaceCopilotDrawer,
  type CopilotLaunchRequest,
} from '../components/workspace/WorkspaceCopilotDrawer';
import { UnifiedTemplateGalleryModal } from '../components/workspace/UnifiedTemplateGalleryModal';
import {
  COVER_PRESETS,
  getCoverStyle,
  WORKSPACE_ICONS,
  WorkspaceIcon,
} from '../components/workspace/workspaceAppearance';
import { createRecord, makeId } from '../services/lifeosService';

export function WorkspaceView() {
  const {
    user,
    profile,
    preferences,
    updatePrefs,
    executeAiAction,
    targetWorkspacePageId,
    setTargetWorkspacePageId,
    notify,
  } = useLifeOS();

  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [pages, setPages] = useState<WorkspacePage[]>([]);
  const [databases, setDatabases] = useState<CustomDatabase[]>([]);
  const [versions, setVersions] = useState<PageVersion[]>([]);
  const [comments, setComments] = useState<PageComment[]>([]);

  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>('');
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [focusMode, setFocusMode] = useState(false);

  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [coverPickerOpen, setCoverPickerOpen] = useState(false);
  const [customCoverInput, setCustomCoverInput] = useState('');
  const [drawerMode, setDrawerMode] = useState<'none' | 'history' | 'comments' | 'copilot'>('none');
  const [copilotLaunchRequest, setCopilotLaunchRequest] = useState<CopilotLaunchRequest | null>(null);
  const [templateGalleryOpen, setTemplateGalleryOpen] = useState(false);
  const [editorSyncToken, setEditorSyncToken] = useState(0);
  const [newCommentText, setNewCommentText] = useState('');
  const [snapshotNote, setSnapshotNote] = useState('');
  const [titleDraft, setTitleDraft] = useState('');
  const [tagDraft, setTagDraft] = useState('');
  const [linkSelectId, setLinkSelectId] = useState('');

  useEffect(() => {
    if (!user) return;
    const u1 = subscribeWorkspaces(user.uid, (wsList) => {
      setWorkspaces(wsList);
      if (wsList.length === 0) {
        ensureDefaultWorkspace(user.uid, wsList)
          .then((id) => {
            if (id) setActiveWorkspaceId((prev) => prev || id);
          })
          .catch((e) => console.error(e));
      } else {
        setActiveWorkspaceId((prev) =>
          prev && wsList.some((w) => w.id === prev) ? prev : wsList[0].id
        );
      }
    });
    const u2 = subscribeWorkspacePages(user.uid, setPages);
    const u3 = subscribeDatabases(user.uid, setDatabases);
    return () => {
      u1();
      u2();
      u3();
    };
  }, [user]);

  // Honor external navigation (e.g. GlobalSearchModal)
  useEffect(() => {
    if (!targetWorkspacePageId || pages.length === 0) return;
    const target = pages.find((p) => p.id === targetWorkspacePageId);
    if (target) {
      setActiveWorkspaceId(target.workspaceId);
      setActivePageId(target.id);
    }
    setTargetWorkspacePageId(null);
  }, [targetWorkspacePageId, pages, setTargetWorkspacePageId]);

  const workspacePages = useMemo(
    () => pages.filter((p) => p.workspaceId === activeWorkspaceId),
    [pages, activeWorkspaceId]
  );

  // Pick default page automatically when switching workspace
  useEffect(() => {
    if (!activeWorkspaceId || workspacePages.length === 0) return;
    const current = activePageId ? workspacePages.find((p) => p.id === activePageId) : null;
    if (current) return;
    const ws = workspaces.find((w) => w.id === activeWorkspaceId);
    const defaultPage =
      (ws?.defaultPageId &&
        workspacePages.find((p) => p.id === ws.defaultPageId && !p.isDeleted)) ||
      workspacePages.find((p) => !p.isDeleted && !p.isArchived) ||
      workspacePages[0];
    if (defaultPage) {
      setActivePageId(defaultPage.id);
    }
  }, [activeWorkspaceId, workspacePages, activePageId, workspaces]);

  const activePage = useMemo(
    () => pages.find((p) => p.id === activePageId) ?? null,
    [pages, activePageId]
  );

  useEffect(() => {
    setTitleDraft(activePage?.title || '');
  }, [activePage?.id, activePage?.title]);

  // Scoped subscriptions for active page's version snapshots & comments
  useEffect(() => {
    if (!user || !activePage?.id) {
      setVersions([]);
      setComments([]);
      return;
    }
    const u1 = subscribePageVersions(user.uid, activePage.id, setVersions);
    const u2 = subscribePageComments(user.uid, activePage.id, setComments);
    return () => {
      u1();
      u2();
    };
  }, [user, activePage?.id]);

  const breadcrumbs = useMemo(
    () => (activePage ? getPageBreadcrumbs(workspacePages, activePage.id) : []),
    [workspacePages, activePage]
  );

  const backlinksMap = useMemo(() => computeKnowledgeBacklinks(pages), [pages]);
  const incomingBacklinks = useMemo(
    () => (activePage ? backlinksMap.get(activePage.id) ?? [] : []),
    [backlinksMap, activePage]
  );
  const outgoingMentionTitles = useMemo(
    () => (activePage ? extractWikiMentions(activePage.plainText || '') : []),
    [activePage]
  );

  const handleSelectPage = useCallback(
    async (pageId: string) => {
      setActivePageId(pageId);
      if (!user) return;
      await updateRecord(user.uid, 'workspace_pages', pageId, {
        lastVisitedAtIso: new Date().toISOString(),
      });
    },
    [user]
  );

  const handleAutosave = useCallback(
    async (pageId: string, nextJson: string, plainText: string, wordCount: number) => {
      if (!user) return;
      await updateRecord(user.uid, 'workspace_pages', pageId, {
        contentJson: nextJson,
        plainText,
        wordCount,
      });
    },
    [user]
  );

  const handleCreateInlineDatabase = useCallback(async () => {
    if (!user || !activeWorkspaceId) return null;
    const dbId = await createCustomDatabase(user.uid, {
      workspaceId: activeWorkspaceId,
      name: `${activePage?.title || 'Page'} Database`,
      isInline: true,
      pageId: activePage?.id ?? null,
    });
    notify('Inline database created inside page.');
    return dbId;
  }, [user, activeWorkspaceId, activePage?.id, activePage?.title, notify]);

  const handleOpenCopilotFromEditor = useCallback(
    (
      mode?: 'draft_article' | 'proofread' | 'summarize' | 'extract_tasks' | 'custom',
      selectedText?: string
    ) => {
      const hasSelection = Boolean(selectedText && selectedText.trim());
      const instruction = hasSelection
        ? `Focus on this selected passage:\n"${selectedText!.trim().slice(0, 1200)}"\n\nImprove clarity, expand key points, or suggest edits.`
        : undefined;
      setCopilotLaunchRequest({
        nonce: Date.now(),
        mode: mode ?? 'custom',
        instruction,
        autoRun: !hasSelection && (mode === 'draft_article' || mode === 'proofread' || mode === 'extract_tasks' || mode === 'summarize'),
      });
      setDrawerMode('copilot');
    },
    []
  );

  // Workspace keyboard shortcuts: Cmd/Ctrl + J (AI Copilot), Cmd/Ctrl + Shift + L (Template Gallery)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const lower = e.key.toLowerCase();
      if (lower === 'j' && activePageId) {
        e.preventDefault();
        setDrawerMode((m) => (m === 'copilot' ? 'none' : 'copilot'));
      } else if (lower === 'l' && e.shiftKey) {
        e.preventDefault();
        setTemplateGalleryOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePageId]);

  if (!user) return null;

  const coverStyle = getCoverStyle(activePage?.coverUrl);

  const handleExportMarkdown = () => {
    if (!activePage) return;
    const md = jsonToMarkdown(activePage.contentJson, activePage.title);
    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(activePage.title || 'page').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Exported page as Markdown.');
  };

  return (
    <div className="flex flex-col lg:flex-row gap-4 items-start min-h-[calc(100vh-8rem)]">
      {/* Left Workspace Page Tree Sidebar */}
      {sidebarOpen && !focusMode && (
        <div className="w-full lg:w-72 shrink-0 lg:sticky lg:top-20 lg:h-[calc(100vh-6.5rem)]">
          <PageTreeSidebar
            workspaces={workspaces}
            activeWorkspaceId={activeWorkspaceId}
            onSelectWorkspace={(wsId) => {
              setActiveWorkspaceId(wsId);
              setActivePageId(null);
            }}
            onCreateWorkspace={async (name) => {
              const id = await createWorkspace(user.uid, name);
              setActiveWorkspaceId(id);
              setActivePageId(null);
              notify(`Created workspace "${name}".`);
            }}
            onRenameWorkspace={async (ws, name) => {
              await updateRecord(user.uid, 'workspaces', ws.id, { name });
              notify('Workspace renamed.');
            }}
            pages={pages}
            activePageId={activePageId}
            onSelectPage={handleSelectPage}
            onCreatePage={async (parentId = null, isPrivate = false) => {
              if (!activeWorkspaceId) return;
              const id = await createWorkspacePage(user.uid, {
                workspaceId: activeWorkspaceId,
                parentId,
                title: 'Untitled Page',
                order: workspacePages.length,
                isPrivate,
              });
              setActivePageId(id);
            }}
            onDuplicatePage={async (pg) => {
              const id = await duplicateWorkspacePage(user.uid, pg, workspacePages.length);
              setActivePageId(id);
              notify(`Duplicated "${pg.title}".`);
            }}
            onToggleFavorite={async (pg) => {
              await updateRecord(user.uid, 'workspace_pages', pg.id, {
                isFavorite: !pg.isFavorite,
              });
            }}
            onToggleArchive={async (pg) => {
              await updateRecord(user.uid, 'workspace_pages', pg.id, {
                isArchived: !pg.isArchived,
              });
              notify(pg.isArchived ? 'Page unarchived.' : 'Page archived.');
            }}
            onMovePage={async (pageId, targetParentId, targetOrder) => {
              await updateRecord(user.uid, 'workspace_pages', pageId, {
                parentId: targetParentId,
                order: targetOrder,
              });
              notify('Page moved.');
            }}
            onSoftDeletePage={async (pg) => {
              await softDeletePageTree(user.uid, workspacePages, pg.id);
              if (activePageId === pg.id) setActivePageId(null);
              notify('Moved page to Trash.');
            }}
            onRestorePage={async (pg) => {
              await restorePageTree(user.uid, workspacePages, pg.id);
              setActivePageId(pg.id);
              notify('Page restored.');
            }}
            onPermanentDeletePage={async (pg) => {
              await permanentlyDeletePageTree(user.uid, workspacePages, pg.id);
              if (activePageId === pg.id) setActivePageId(null);
              notify('Page permanently deleted.');
            }}
          />
        </div>
      )}

      {/* Main Document Area */}
      <div className="flex-1 min-w-0 w-full space-y-4">
        {!activePage ? (
          <div className="max-card rounded-3xl p-10 text-center space-y-3">
            <p className="font-display font-bold text-lg text-[var(--lifeos-ink)]">No Active Page Selected</p>
            <p className="text-xs text-[#5C6678] dark:text-[#9AA6B8]">
              Select a page from the workspace tree, create a new page, or launch an Article/System template.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={async () => {
                  const wsId =
                    activeWorkspaceId ||
                    (await ensureDefaultWorkspace(user.uid, workspaces)) ||
                    '';
                  if (!wsId) return;
                  const id = await createWorkspacePage(user.uid, {
                    workspaceId: wsId,
                    title: 'Untitled Page',
                    order: workspacePages.length,
                  });
                  setActivePageId(id);
                }}
                className="px-4 py-2 rounded-xl bg-[#2446F5] text-white text-xs font-bold max-btn"
              >
                + Create Page
              </button>
              <button
                type="button"
                onClick={() => setTemplateGalleryOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D99300] text-white text-xs font-bold max-btn"
              >
                <LayoutTemplate className="w-3.5 h-3.5" />
                Explore Templates
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Page Action Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl max-card-flat">
              <div className="flex items-center gap-2 min-w-0">
                {!focusMode && (
                  <button
                    type="button"
                    onClick={() => setSidebarOpen((s) => !s)}
                    aria-label={sidebarOpen ? 'Hide workspace sidebar' : 'Show workspace sidebar'}
                    className="p-1.5 rounded-xl hover:bg-[var(--neu-surface-alt)] text-[var(--lifeos-ink)]"
                  >
                    <PanelLeft className="w-4 h-4" />
                  </button>
                )}

                <nav aria-label="Page breadcrumbs" className="flex items-center gap-1 text-xs min-w-0 overflow-hidden">
                  {breadcrumbs.map((b, i) => (
                    <React.Fragment key={b.id}>
                      {i > 0 && <span className="opacity-40">/</span>}
                      <button
                        type="button"
                        onClick={() => handleSelectPage(b.id)}
                        className="truncate max-w-[140px] font-semibold hover:underline text-[var(--lifeos-ink)]"
                      >
                        {b.title}
                      </button>
                    </React.Fragment>
                  ))}
                </nav>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    updateRecord(user.uid, 'workspace_pages', activePage.id, {
                      isFavorite: !activePage.isFavorite,
                    })
                  }
                  title={activePage.isFavorite ? 'Remove favorite' : 'Favorite page'}
                  aria-label="Toggle favorite"
                  className="p-1.5 rounded-xl hover:bg-[var(--neu-surface-alt)]"
                >
                  <Star
                    className={`w-4 h-4 ${
                      activePage.isFavorite ? 'fill-[#D99300] text-[#D99300]' : 'text-[var(--lifeos-ink)]'
                    }`}
                  />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    updateRecord(user.uid, 'workspace_pages', activePage.id, {
                      isPrivate: !activePage.isPrivate,
                    })
                  }
                  title={activePage.isPrivate ? 'Make workspace-shared' : 'Mark Private'}
                  aria-label="Toggle private page"
                  className="p-1.5 rounded-xl hover:bg-[var(--neu-surface-alt)]"
                >
                  {activePage.isPrivate ? (
                    <Lock className="w-4 h-4 text-[#7C2AE8]" />
                  ) : (
                    <Unlock className="w-4 h-4 opacity-70" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    updateRecord(user.uid, 'workspace_pages', activePage.id, {
                      fullWidth: !activePage.fullWidth,
                    })
                  }
                  title={activePage.fullWidth ? 'Standard width' : 'Full width'}
                  aria-label="Toggle full width"
                  className="p-1.5 rounded-xl hover:bg-[var(--neu-surface-alt)]"
                >
                  {activePage.fullWidth ? (
                    <Minimize2 className="w-4 h-4 text-[#2446F5]" />
                  ) : (
                    <Maximize2 className="w-4 h-4" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setDrawerMode((m) => (m === 'copilot' ? 'none' : 'copilot'))}
                  title="Toggle AI Writing Copilot (⌘J)"
                  className={`max-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${
                    drawerMode === 'copilot'
                      ? 'bg-[#D99300] text-white'
                      : 'bg-[var(--neu-surface)] text-[var(--lifeos-ink)]'
                  }`}
                >
                  <Sparkles className={`w-3.5 h-3.5 ${drawerMode === 'copilot' ? 'text-white' : 'text-[#E04628]'}`} />
                  <span>AI Copilot</span>
                  <kbd className="neu-kbd hidden sm:inline-flex">⌘J</kbd>
                </button>

                <button
                  type="button"
                  onClick={() => setTemplateGalleryOpen(true)}
                  title="Open Starter Template Gallery (⌘⇧L)"
                  className="max-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-[var(--neu-surface)] text-[var(--lifeos-ink)] whitespace-nowrap"
                >
                  <LayoutTemplate className="w-3.5 h-3.5 text-[#2446F5]" />
                  <span>Templates</span>
                </button>

                <button
                  type="button"
                  onClick={() => setFocusMode((f) => !f)}
                  className={`max-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${
                    focusMode
                      ? 'bg-[#2446F5] text-white'
                      : 'bg-[var(--neu-surface)] text-[var(--lifeos-ink)]'
                  }`}
                >
                  <Focus className="w-3.5 h-3.5" />
                  {focusMode ? 'Exit Focus' : 'Focus'}
                </button>

                <button
                  type="button"
                  onClick={() => setDrawerMode((m) => (m === 'history' ? 'none' : 'history'))}
                  className="max-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-[var(--neu-surface)] text-[var(--lifeos-ink)] whitespace-nowrap tabular-nums"
                >
                  <History className="w-3.5 h-3.5" />
                  History ({versions.length})
                </button>

                <button
                  type="button"
                  onClick={() => setDrawerMode((m) => (m === 'comments' ? 'none' : 'comments'))}
                  className="max-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-[var(--neu-surface)] text-[var(--lifeos-ink)] whitespace-nowrap tabular-nums"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Comments ({comments.filter((c) => !c.resolved).length})
                </button>

                <button
                  type="button"
                  onClick={handleExportMarkdown}
                  title="Export as Markdown"
                  className="max-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-[var(--neu-surface)] text-[var(--lifeos-ink)] whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export
                </button>
              </div>
            </div>

            {/* Trashed / Archived Banner */}
            {(activePage.isDeleted || activePage.isArchived) && (
              <div className="px-4 py-2.5 rounded-2xl max-card-flat bg-[#F6E4E1] dark:bg-[#2F1E1E] text-[var(--lifeos-ink)] flex items-center justify-between text-xs font-bold">
                <span>
                  {activePage.isDeleted
                    ? 'This page is in Trash.'
                    : 'This page is Archived.'}
                </span>
                <button
                  type="button"
                  onClick={() => restorePageTree(user.uid, workspacePages, activePage.id)}
                  className="max-btn px-3 py-1 rounded-xl bg-[var(--neu-surface)] text-xs font-bold"
                >
                  Restore Page
                </button>
              </div>
            )}

            {/* Page Cover + Icon + Editable Title */}
            <div
              className={`${
                activePage.fullWidth ? 'w-full' : 'max-w-4xl mx-auto w-full'
              } space-y-3`}
            >
              {coverStyle && !focusMode && (
                <div
                  style={coverStyle}
                  className="h-32 sm:h-40 rounded-3xl max-card-flat relative overflow-hidden"
                />
              )}

              <div className="flex flex-wrap items-center gap-3 px-1 relative">
                <button
                  type="button"
                  onClick={() => {
                    setIconPickerOpen((o) => !o);
                    setCoverPickerOpen(false);
                  }}
                  aria-label="Change page icon"
                  className="w-11 h-11 rounded-2xl max-btn bg-[var(--neu-surface)] flex items-center justify-center shrink-0"
                >
                  <WorkspaceIcon name={activePage.icon} className="w-6 h-6 text-[#2446F5] dark:text-[#93A8FF]" />
                </button>

                <input
                  type="text"
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onBlur={() => {
                    const clean = titleDraft.trim() || 'Untitled';
                    if (clean !== activePage.title) {
                      updateRecord(user.uid, 'workspace_pages', activePage.id, { title: clean });
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      (e.target as HTMLInputElement).blur();
                    }
                  }}
                  aria-label="Page title"
                  placeholder="Untitled Page"
                  className="flex-1 min-w-[200px] bg-transparent font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-[var(--lifeos-ink)] focus:outline-none"
                />

                {!focusMode && (
                  <button
                    type="button"
                    onClick={() => {
                      setCoverPickerOpen((o) => !o);
                      setIconPickerOpen(false);
                      setCustomCoverInput(
                        activePage.coverUrl?.startsWith('http') ? activePage.coverUrl : ''
                      );
                    }}
                    className="max-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--neu-surface)] text-xs font-semibold text-[var(--lifeos-ink)]"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    {activePage.coverUrl ? 'Cover' : 'Add Cover'}
                  </button>
                )}

                {/* Icon Picker Popover */}
                {iconPickerOpen && (
                  <div className="absolute left-0 top-full mt-2 z-40 w-72 max-card-deep rounded-2xl p-3 grid grid-cols-5 gap-1.5">
                    {Object.entries(WORKSPACE_ICONS).map(([key, info]) => {
                      const Icon = info.icon;
                      return (
                        <button
                          key={key}
                          type="button"
                          title={info.label}
                          onClick={async () => {
                            await updateRecord(user.uid, 'workspace_pages', activePage.id, {
                              icon: key,
                            });
                            setIconPickerOpen(false);
                          }}
                          className={`p-2 rounded-xl flex items-center justify-center transition-all ${
                            activePage.icon === key
                              ? 'bg-[#2446F5] text-white'
                              : 'hover:bg-[var(--neu-surface-alt)] text-[var(--lifeos-ink)]'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Cover Picker Popover */}
                {coverPickerOpen && (
                  <div className="absolute right-0 top-full mt-2 z-40 w-80 max-card-deep rounded-2xl p-3.5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-[var(--lifeos-ink)]">Page Cover</span>
                      <button
                        type="button"
                        onClick={() => setCoverPickerOpen(false)}
                        className="text-xs font-bold text-[#5C6678] dark:text-[#9AA6B8]"
                      >
                        Close
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {COVER_PRESETS.map((preset) => (
                        <button
                          key={preset.id || 'none'}
                          type="button"
                          onClick={async () => {
                            await updateRecord(user.uid, 'workspace_pages', activePage.id, {
                              coverUrl: preset.id,
                            });
                            setCoverPickerOpen(false);
                          }}
                          className="h-12 rounded-xl max-btn text-[10px] font-bold flex items-center justify-center overflow-hidden"
                          style={preset.id ? preset.style : undefined}
                        >
                          <span className="bg-white/80 dark:bg-black/60 px-1.5 py-0.5 rounded">
                            {preset.label}
                          </span>
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="url"
                        value={customCoverInput}
                        onChange={(e) => setCustomCoverInput(e.target.value)}
                        placeholder="Custom image https://..."
                        className="flex-1 px-2.5 py-1.5 rounded-xl neu-inset text-xs text-[var(--lifeos-ink)]"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          if (!/^https?:\/\//i.test(customCoverInput.trim())) return;
                          await updateRecord(user.uid, 'workspace_pages', activePage.id, {
                            coverUrl: customCoverInput.trim(),
                          });
                          setCoverPickerOpen(false);
                        }}
                        className="max-btn px-3 py-1.5 rounded-xl bg-[#2446F5] text-white text-xs font-bold"
                      >
                        Apply
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Tiptap Block Document Editor */}
            <BlockDocumentEditor
              pageId={activePage.id}
              contentJson={activePage.contentJson}
              breadcrumbs={breadcrumbs}
              databases={databases}
              focusMode={focusMode}
              fullWidth={activePage.fullWidth}
              externalSyncToken={editorSyncToken}
              onSelectPage={handleSelectPage}
              onCreateInlineDatabase={handleCreateInlineDatabase}
              onAutosave={handleAutosave}
              onOpenCopilot={handleOpenCopilotFromEditor}
            />

            {/* Phase 7: Knowledge Tags, Linked Pages & Backlinks */}
            {!focusMode && (
              <div className="max-w-4xl mx-auto w-full px-4 sm:px-8 pb-10 space-y-4">
                <div className="rounded-3xl max-card-flat p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[var(--lifeos-ink)]">
                      <Tag className="w-3.5 h-3.5 text-[#7C2AE8]" /> Knowledge Tags &amp; Linked References
                    </span>
                    <span className="text-[11px] font-mono text-[#5C6678] dark:text-[#9AA6B8]">
                      Tip: type [[Page Title]] in your document to auto-link pages
                    </span>
                  </div>

                  {/* Tags row */}
                  <div className="flex flex-wrap items-center gap-2">
                    {(activePage.tags ?? []).map((tg) => (
                      <span
                        key={tg}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg neu-inset text-xs font-bold text-[var(--lifeos-ink)]"
                      >
                        #{tg}
                        <button
                          type="button"
                          aria-label={`Remove tag ${tg}`}
                          onClick={async () => {
                            const next = (activePage.tags ?? []).filter((x) => x !== tg);
                            await updateRecord(user.uid, 'workspace_pages', activePage.id, { tags: next });
                          }}
                          className="text-[#E04628] hover:opacity-80"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const clean = tagDraft.trim().replace(/^#/, '').slice(0, 32);
                        if (!clean) return;
                        const existing = activePage.tags ?? [];
                        if (!existing.includes(clean)) {
                          await updateRecord(user.uid, 'workspace_pages', activePage.id, {
                            tags: [...existing, clean].slice(0, 25),
                          });
                        }
                        setTagDraft('');
                      }}
                      className="inline-flex items-center gap-1"
                    >
                      <input
                        value={tagDraft}
                        onChange={(e) => setTagDraft(e.target.value)}
                        placeholder="+ Add tag"
                        className="w-28 px-2.5 py-1 rounded-xl neu-inset text-xs text-[var(--lifeos-ink)]"
                      />
                    </form>
                  </div>

                  {/* Outgoing & Incoming Backlinks */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[var(--neu-hairline)]">
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#5C6678] dark:text-[#9AA6B8]">
                        Linked Pages ({(activePage.linkedPageIds ?? []).length + outgoingMentionTitles.length})
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(activePage.linkedPageIds ?? []).map((lid) => {
                          const target = pages.find((p) => p.id === lid);
                          if (!target) return null;
                          return (
                            <span
                              key={lid}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-xl max-card-flat bg-[#DCE5FC] dark:bg-[#222B42] text-xs font-semibold text-[var(--lifeos-ink)]"
                            >
                              <button type="button" onClick={() => handleSelectPage(target.id)} className="hover:underline">
                                <Link2 className="w-3 h-3 inline mr-1" />
                                {target.title}
                              </button>
                              <button
                                type="button"
                                aria-label="Unlink page"
                                onClick={async () => {
                                  const next = (activePage.linkedPageIds ?? []).filter((x) => x !== lid);
                                  await updateRecord(user.uid, 'workspace_pages', activePage.id, { linkedPageIds: next });
                                }}
                                className="text-[#E04628]"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          );
                        })}
                        {outgoingMentionTitles.map((mt) => {
                          const match = pages.find(
                            (p) => !p.isDeleted && p.title.trim().toLowerCase() === mt.toLowerCase()
                          );
                          return match ? (
                            <button
                              key={`m_${mt}`}
                              type="button"
                              onClick={() => handleSelectPage(match.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-xl max-card-flat text-xs font-semibold hover:underline text-[var(--lifeos-ink)]"
                            >
                              [[{match.title}]]
                            </button>
                          ) : (
                            <span
                              key={`m_${mt}`}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-xl neu-inset text-xs opacity-70"
                            >
                              [[{mt}]] (unlinked)
                            </span>
                          );
                        })}
                      </div>
                      <div className="flex items-center gap-1.5 pt-1">
                        <select
                          value={linkSelectId}
                          onChange={(e) => setLinkSelectId(e.target.value)}
                          className="flex-1 px-2.5 py-1.5 rounded-xl neu-inset text-xs text-[var(--lifeos-ink)]"
                        >
                          <option value="">Link another workspace page...</option>
                          {pages
                            .filter((p) => !p.isDeleted && p.id !== activePage.id && !(activePage.linkedPageIds ?? []).includes(p.id))
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.title}
                              </option>
                            ))}
                        </select>
                        <button
                          type="button"
                          disabled={!linkSelectId}
                          onClick={async () => {
                            if (!linkSelectId) return;
                            const next = [...(activePage.linkedPageIds ?? []), linkSelectId].slice(0, 50);
                            await updateRecord(user.uid, 'workspace_pages', activePage.id, { linkedPageIds: next });
                            setLinkSelectId('');
                          }}
                          className="max-btn px-3 py-1.5 rounded-xl bg-[#2446F5] text-white text-xs font-bold disabled:opacity-40"
                        >
                          Link
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#5C6678] dark:text-[#9AA6B8]">
                        Backlinks / Referenced By ({incomingBacklinks.length})
                      </div>
                      {incomingBacklinks.length === 0 ? (
                        <p className="text-xs text-[#5C6678] dark:text-[#9AA6B8]">
                          No other pages reference this page yet.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {incomingBacklinks.map((src) => (
                            <button
                              key={src.id}
                              type="button"
                              onClick={() => handleSelectPage(src.id)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl max-card-flat bg-[#DFF2EA] dark:bg-[#1C2F28] text-xs font-bold hover:underline text-[var(--lifeos-ink)]"
                            >
                              <Link2 className="w-3 h-3 text-[#0E8A5E]" />
                              {src.title}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Right Side Drawer: Version History OR Page Comments */}
      {(drawerMode === 'history' || drawerMode === 'comments') && activePage && (
        <div className="fixed inset-0 z-50 bg-black/35 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-md max-card-deep rounded-none sm:rounded-l-3xl h-full flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--neu-hairline)] flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-[var(--lifeos-ink)]">
                {drawerMode === 'history' ? 'Page Version History' : 'Page Comments'}
              </h3>
              <button
                type="button"
                onClick={() => setDrawerMode('none')}
                aria-label="Close drawer"
                className="max-btn p-2 rounded-xl bg-[var(--neu-surface)] text-[var(--lifeos-ink)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {drawerMode === 'history' ? (
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await savePageSnapshot(
                      user.uid,
                      activePage,
                      snapshotNote.trim() || 'Manual checkpoint'
                    );
                    setSnapshotNote('');
                    notify('Version snapshot saved.');
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={snapshotNote}
                    onChange={(e) => setSnapshotNote(e.target.value)}
                    placeholder="Checkpoint label..."
                    className="flex-1 px-3 py-2 rounded-xl neu-inset text-xs text-[var(--lifeos-ink)]"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-xl bg-[#2446F5] text-white text-xs font-bold max-btn"
                  >
                    Save Version
                  </button>
                </form>

                {versions.length === 0 ? (
                  <p className="text-xs text-[#5C6678] dark:text-[#9AA6B8]">
                    No version snapshots yet. Save a checkpoint before major edits.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {versions.map((v) => (
                      <div
                        key={v.id}
                        className="p-3 rounded-2xl max-card-flat space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold truncate text-[var(--lifeos-ink)]">{v.summary || v.title}</p>
                          <span className="text-[11px] font-mono tabular-nums text-[#5C6678] dark:text-[#9AA6B8]">
                            {v.wordCount} words
                          </span>
                        </div>
                        <p className="text-[11px] text-[#5C6678] dark:text-[#9AA6B8]">
                          {v.createdAtIso ? new Date(v.createdAtIso).toLocaleString() : 'Saved snapshot'}
                        </p>
                        <div className="flex justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={async () => {
                              await updateRecord(user.uid, 'workspace_pages', activePage.id, {
                                title: v.title,
                                contentJson: v.contentJson,
                                wordCount: v.wordCount,
                              });
                              setEditorSyncToken((t) => t + 1);
                              notify('Restored page snapshot.');
                            }}
                            className="max-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#0E8A5E] text-white text-[11px] font-bold"
                          >
                            <RotateCcw className="w-3 h-3" /> Restore
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newCommentText.trim()) return;
                    await addPageComment(
                      user.uid,
                      activePage.id,
                      newCommentText,
                      profile?.displayName || user.displayName || 'Owner'
                    );
                    setNewCommentText('');
                  }}
                  className="space-y-2"
                >
                  <textarea
                    rows={3}
                    value={newCommentText}
                    onChange={(e) => setNewCommentText(e.target.value)}
                    placeholder="Add a note or comment on this page..."
                    className="w-full p-3 rounded-xl neu-inset text-xs text-[var(--lifeos-ink)]"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="px-4 py-1.5 rounded-xl bg-[#2446F5] text-white text-xs font-bold max-btn"
                    >
                      Post Comment
                    </button>
                  </div>
                </form>

                {comments.length === 0 ? (
                  <p className="text-xs text-[#5C6678] dark:text-[#9AA6B8]">
                    No comments on this page yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {comments.map((c) => (
                      <div
                        key={c.id}
                        className={`p-3 rounded-2xl space-y-1.5 ${
                          c.resolved ? 'opacity-60 neu-inset' : 'max-card-flat'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-bold text-[var(--lifeos-ink)]">{c.authorName}</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                updateRecord(user.uid, 'page_comments', c.id, {
                                  resolved: !c.resolved,
                                })
                              }
                              className="inline-flex items-center gap-0.5 text-[#0E8A5E] font-bold"
                            >
                              <Check className="w-3 h-3" />
                              {c.resolved ? 'Reopen' : 'Resolve'}
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteRecord(user.uid, 'page_comments', c.id)}
                              aria-label="Delete comment"
                              className="text-[#E04628] p-0.5"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                        <p className="text-xs whitespace-pre-wrap text-[var(--lifeos-ink)]">{c.content}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Workspace AI Writing Copilot Drawer */}
      {activePage && (
        <WorkspaceCopilotDrawer
          open={drawerMode === 'copilot'}
          onClose={() => setDrawerMode('none')}
          pageTitle={activePage.title}
          pagePlainText={activePage.plainText || jsonToPlainText(activePage.contentJson)}
          existingTags={activePage.tags ?? []}
          selectedModel={preferences.aiModel}
          launchRequest={copilotLaunchRequest}
          onSwitchToFlashLite={() => updatePrefs({ aiModel: 'gemini-3.5-flash-lite' })}
          onInsertIntoPage={async (draftText, mode) => {
            const nextJson = mergeTipTapDocContent(activePage.contentJson, draftText, mode);
            const nextPlain = jsonToPlainText(nextJson);
            const nextWords = countWordsFromText(nextPlain);
            await updateRecord(user.uid, 'workspace_pages', activePage.id, {
              contentJson: nextJson,
              plainText: nextPlain,
              wordCount: nextWords,
            });
            setEditorSyncToken((t) => t + 1);
            notify(
              mode === 'replace'
                ? 'Replaced page body with Copilot draft.'
                : 'Appended Copilot draft to page.'
            );
          }}
          onCreateTasks={async (extracted) => {
            let added = 0;
            for (const item of extracted) {
              const res = await executeAiAction({
                id: makeId('cop'),
                name: 'create_task',
                args: {
                  title: item.title,
                  priority: item.priority,
                  estimatedMinutes: item.estimatedMinutes,
                  category: 'Workspace',
                  description: `Extracted from workspace page "${activePage.title}"`,
                },
              });
              if (res.ok) added++;
            }
            if (added > 0) {
              notify(`Created ${added} task${added === 1 ? '' : 's'} from "${activePage.title}".`);
            }
          }}
          onApplyTags={async (newTags) => {
            const merged = Array.from(new Set([...(activePage.tags ?? []), ...newTags])).slice(0, 25);
            await updateRecord(user.uid, 'workspace_pages', activePage.id, { tags: merged });
            notify(`Added ${newTags.length} knowledge tag${newTags.length === 1 ? '' : 's'}.`);
          }}
          onFeedback={async (helpful, copilotMode, modelUsed) => {
            await createRecord(
              user.uid,
              'ai_action_logs',
              makeId('ail'),
              {
                actionType: 'ai_feedback',
                summary: `${helpful ? 'Helpful' : 'Needs revision'} copilot (${copilotMode} · ${modelUsed}) on "${activePage.title}"`.slice(0, 295),
                status: helpful ? 'executed' : 'rejected',
              },
              { hasUpdatedAt: false }
            );
            notify(helpful ? 'Copilot feedback saved.' : 'Feedback logged.');
          }}
        />
      )}

      {/* Unified Phase 11 Template Gallery Modal */}
      <UnifiedTemplateGalleryModal
        open={templateGalleryOpen}
        onClose={() => setTemplateGalleryOpen(false)}
        workspaceId={activeWorkspaceId}
        existingPageCount={workspacePages.length}
        onPageCreated={(pageId) => {
          setActivePageId(pageId);
        }}
      />
    </div>
  );
}
