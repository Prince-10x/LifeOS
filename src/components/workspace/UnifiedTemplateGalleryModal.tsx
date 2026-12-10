import React, { useMemo, useState } from 'react';
import { Database, FileText, Layers, Search, Sparkles, X } from 'lucide-react';
import { useLifeOS } from '../../context/LifeOSContext';
import { DATABASE_STARTER_BLUEPRINTS } from '../../data/databaseTemplates';
import {
  findDatabaseBlueprintById,
  WORKSPACE_STARTER_TEMPLATES,
  type WorkspaceTemplateCategory,
  type WorkspaceTemplateStarter,
} from '../../data/workspaceTemplates';
import {
  createCustomDatabase,
  createDatabaseRecord,
  createWorkspacePage,
  ensureDefaultWorkspace,
  fetchLinkedDatabaseRecords,
  updateRecord,
} from '../../services/workspaceService';
import type { DatabaseCellValue, DatabaseStarterBlueprint } from '../../types/workspace';
import { MAX_JEWEL_WASHES } from '../../utils/themeStyles';
import { WorkspaceIcon } from './workspaceAppearance';

interface UnifiedTemplateGalleryModalProps {
  open: boolean;
  onClose: () => void;
  defaultCategory?: 'All' | WorkspaceTemplateCategory;
  workspaceId?: string;
  existingPageCount?: number;
  onPageCreated?: (pageId: string) => void;
  onDatabaseCreated?: (databaseId: string) => void;
}

export function UnifiedTemplateGalleryModal({
  open,
  onClose,
  defaultCategory = 'All',
  workspaceId,
  existingPageCount = 0,
  onPageCreated,
  onDatabaseCreated,
}: UnifiedTemplateGalleryModalProps) {
  const { user, workspaces, notify, openWorkspacePage, openDatabase } = useLifeOS();
  const [category, setCategory] = useState<'All' | WorkspaceTemplateCategory>(defaultCategory);
  const [searchQuery, setSearchQuery] = useState('');
  const [installingId, setInstallingId] = useState<string | null>(null);

  const filteredWorkspaceTemplates = useMemo(() => {
    if (category === 'Relational Databases') return [];
    const q = searchQuery.trim().toLowerCase();
    return WORKSPACE_STARTER_TEMPLATES.filter((tpl) => {
      if (category !== 'All' && tpl.category !== category) return false;
      if (!q) return true;
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.description.toLowerCase().includes(q) ||
        tpl.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [category, searchQuery]);

  const filteredDatabaseBlueprints = useMemo(() => {
    if (
      category === 'Full Systems' ||
      category === 'Pages & Wikis' ||
      category === 'Articles & Essays'
    ) {
      return [];
    }
    const q = searchQuery.trim().toLowerCase();
    return DATABASE_STARTER_BLUEPRINTS.filter((bp) => {
      if (!q) return true;
      return (
        bp.name.toLowerCase().includes(q) ||
        bp.description.toLowerCase().includes(q) ||
        bp.category.toLowerCase().includes(q)
      );
    });
  }, [category, searchQuery]);

  if (!open || !user) return null;

  const resolveWorkspaceId = async () => {
    if (workspaceId) return workspaceId;
    if (workspaces[0]?.id) return workspaces[0].id;
    return (await ensureDefaultWorkspace(user.uid, workspaces)) || 'ws_default';
  };

  const handleInstallWorkspaceStarter = async (tpl: WorkspaceTemplateStarter) => {
    setInstallingId(tpl.id);
    try {
      const wsId = await resolveWorkspaceId();
      let inlineDbId: string | undefined;

      if (tpl.pairedDatabase) {
        const bp = findDatabaseBlueprintById(tpl.pairedDatabase.blueprintId);
        inlineDbId = await createCustomDatabase(user.uid, {
          workspaceId: wsId,
          name: tpl.pairedDatabase.name,
          blueprint: bp ?? null,
          isInline: true,
        });

        const { properties } = await fetchLinkedDatabaseRecords(user.uid, inlineDbId);
        const sortedProps = [...properties].sort((a, b) => a.order - b.order);
        const titleProp = sortedProps.find((p) => p.type === 'title') ?? sortedProps[0];

        for (let rIdx = 0; rIdx < tpl.pairedDatabase.sampleRows.length; rIdx++) {
          const sample = tpl.pairedDatabase.sampleRows[rIdx];
          const values: Record<string, DatabaseCellValue> = {};
          if (titleProp) values[titleProp.id] = sample.title;
          if (sample.extras) {
            for (const [propName, val] of Object.entries(sample.extras)) {
              const p = sortedProps.find((x) => x.name.toLowerCase() === propName.toLowerCase());
              if (p) values[p.id] = val;
            }
          }
          await createDatabaseRecord(user.uid, inlineDbId, values, rIdx);
        }
      }

      const contentJson = tpl.buildContentJson(inlineDbId);
      const pageId = await createWorkspacePage(user.uid, {
        workspaceId: wsId,
        title: tpl.pageTitle,
        icon: tpl.icon,
        coverUrl: tpl.coverUrl,
        contentJson,
        order: existingPageCount,
        tags: tpl.tags,
      });

      if (inlineDbId) {
        await updateRecord(user.uid, 'workspace_pages', pageId, { linkedDatabaseId: inlineDbId });
        await updateRecord(user.uid, 'databases', inlineDbId, { pageId });
      }

      notify(
        inlineDbId
          ? `Created "${tpl.pageTitle}" with embedded "${tpl.pairedDatabase?.name}".`
          : `Created workspace page "${tpl.pageTitle}".`
      );

      onClose();
      if (onPageCreated) onPageCreated(pageId);
      else openWorkspacePage(pageId);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to apply template.', 'error');
    } finally {
      setInstallingId(null);
    }
  };

  const handleInstallDatabaseBlueprint = async (bp: DatabaseStarterBlueprint) => {
    setInstallingId(bp.id);
    try {
      const wsId = await resolveWorkspaceId();
      const dbId = await createCustomDatabase(user.uid, {
        workspaceId: wsId,
        name: bp.name,
        blueprint: bp,
      });
      notify(`Created custom database "${bp.name}".`);
      onClose();
      if (onDatabaseCreated) onDatabaseCreated(dbId);
      else openDatabase(dbId);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to create database from blueprint.', 'error');
    } finally {
      setInstallingId(null);
    }
  };

  const categories: ('All' | WorkspaceTemplateCategory)[] = [
    'All',
    'Articles & Essays',
    'Full Systems',
    'Pages & Wikis',
    'Relational Databases',
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="max-card-deep rounded-3xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-[var(--neu-hairline)] flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-extrabold text-lg text-[var(--lifeos-ink)] flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#2446F5]" />
              LifeOS Starter Template Gallery
            </h2>
            <p className="text-xs text-[#5C6678] dark:text-[#9AA6B8] mt-0.5">
              Launch editorial articles, coordinated workspace systems, and relational database blueprints in one click.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close template gallery"
            className="max-btn p-2 rounded-xl bg-[var(--neu-surface)] text-[var(--lifeos-ink)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filter & Search Bar */}
        <div className="px-6 py-3 border-b border-[var(--neu-hairline)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl neu-inset">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                  category === cat
                    ? 'bg-[#2446F5] text-white shadow-sm'
                    : 'text-[#5C6678] dark:text-[#9AA6B8] hover:text-[var(--lifeos-ink)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="relative min-w-[200px] flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#5C6678] dark:text-[#9AA6B8]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search templates..."
              className="w-full pl-8 pr-3 py-2 rounded-xl neu-inset text-xs text-[var(--lifeos-ink)]"
            />
          </div>
        </div>

        {/* Cards Grid */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {filteredWorkspaceTemplates.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#5C6678] dark:text-[#9AA6B8] flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[#2446F5]" />
                Articles, Workspace Pages &amp; System Packs ({filteredWorkspaceTemplates.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredWorkspaceTemplates.map((tpl, idx) => {
                  const busy = installingId === tpl.id;
                  return (
                    <div
                      key={tpl.id}
                      className="max-card-flat max-card-interactive rounded-2xl p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-10 h-10 rounded-xl ${MAX_JEWEL_WASHES[idx % MAX_JEWEL_WASHES.length]} max-card-flat flex items-center justify-center shrink-0`}
                            >
                              <WorkspaceIcon
                                name={tpl.icon}
                                className="w-4 h-4 text-[var(--lifeos-ink)]"
                              />
                            </span>
                            <div className="min-w-0">
                              <h4 className="font-display font-bold text-sm text-[var(--lifeos-ink)] truncate">
                                {tpl.name}
                              </h4>
                              <p className="text-[11px] font-semibold text-[#2446F5] dark:text-[#93A8FF]">
                                {tpl.pairedDatabase
                                  ? 'Page + Embedded Database'
                                  : tpl.category === 'Articles & Essays'
                                    ? 'Article & Editorial Starter'
                                    : 'Workspace Page Template'}
                              </p>
                            </div>
                          </div>
                        </div>
                        <p className="text-xs text-[#5C6678] dark:text-[#9AA6B8] leading-relaxed">
                          {tpl.description}
                        </p>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-[var(--neu-hairline)]">
                        <span className="text-[11px] font-mono text-[#5C6678] dark:text-[#9AA6B8]">
                          {tpl.tags.map((t) => `#${t}`).join(' ')}
                        </span>
                        <button
                          type="button"
                          disabled={Boolean(installingId)}
                          onClick={() => handleInstallWorkspaceStarter(tpl)}
                          className="max-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#2446F5] text-white text-xs font-bold disabled:opacity-50"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          {busy ? 'Creating...' : 'Use Template'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {filteredDatabaseBlueprints.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#5C6678] dark:text-[#9AA6B8] flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-[#0E8A5E]" />
                Relational Database Blueprints ({filteredDatabaseBlueprints.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredDatabaseBlueprints.map((bp) => {
                  const busy = installingId === bp.id;
                  return (
                    <div
                      key={bp.id}
                      className="max-card-flat max-card-interactive rounded-2xl p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`w-9 h-9 rounded-xl ${MAX_JEWEL_WASHES[2]} max-card-flat flex items-center justify-center shrink-0`}
                          >
                            <WorkspaceIcon name={bp.icon} className="w-4 h-4 text-[#0E8A5E]" />
                          </span>
                          <div className="min-w-0">
                            <h4 className="font-display font-bold text-xs text-[var(--lifeos-ink)] truncate">
                              {bp.name}
                            </h4>
                            <p className="text-[11px] text-[#5C6678] dark:text-[#9AA6B8]">
                              {bp.category} · {bp.properties.length} properties
                            </p>
                          </div>
                        </div>
                        <p className="text-xs text-[#5C6678] dark:text-[#9AA6B8] line-clamp-2">
                          {bp.description}
                        </p>
                      </div>

                      <div className="flex justify-end pt-1">
                        <button
                          type="button"
                          disabled={Boolean(installingId)}
                          onClick={() => handleInstallDatabaseBlueprint(bp)}
                          className="max-btn inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0E8A5E] text-white text-xs font-bold disabled:opacity-50"
                        >
                          {busy ? 'Creating...' : 'Create Database'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {filteredWorkspaceTemplates.length === 0 && filteredDatabaseBlueprints.length === 0 && (
            <div className="py-12 text-center text-sm text-[#5C6678] dark:text-[#9AA6B8]">
              No templates match &ldquo;{searchQuery}&rdquo;. Try another keyword or switch categories.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
