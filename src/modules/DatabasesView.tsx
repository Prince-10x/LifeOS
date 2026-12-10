import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Copy,
  Database,
  LayoutTemplate,
  Plus,
  RotateCcw,
  Star,
  Trash2,
} from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { DATABASE_STARTER_BLUEPRINTS } from '../data/databaseTemplates';
import {
  createCustomDatabase,
  deleteDatabaseCascade,
  duplicateCustomDatabase,
  ensureDefaultWorkspace,
  fetchLinkedDatabaseRecords,
  subscribeDatabases,
  subscribeDatabaseViews,
  subscribeWorkspaces,
  updateRecord,
} from '../services/workspaceService';
import type { CustomDatabase, DatabaseStarterBlueprint, DatabaseView, Workspace } from '../types/workspace';
import { getMaxCardSurface } from '../utils/themeStyles';
import { WorkspaceIcon } from '../components/workspace/workspaceAppearance';
import { DatabaseCanvas } from '../components/database/DatabaseCanvas';
import { UnifiedTemplateGalleryModal } from '../components/workspace/UnifiedTemplateGalleryModal';

export function DatabasesView() {
  const { user, preferences, targetDatabaseId, setTargetDatabaseId, notify } = useLifeOS();
  const cardSurface = getMaxCardSurface(preferences.cardStyle);

  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [databases, setDatabases] = useState<CustomDatabase[]>([]);
  const [selectedDbId, setSelectedDbId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [selectedBlueprint, setSelectedBlueprint] = useState<DatabaseStarterBlueprint | null>(null);
  const [showTrash, setShowTrash] = useState(false);
  const [templateGalleryOpen, setTemplateGalleryOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!user) return;
    const u1 = subscribeWorkspaces(user.uid, (ws) => {
      setWorkspaces(ws);
      if (ws.length === 0) {
        ensureDefaultWorkspace(user.uid, ws).catch((e) => console.error(e));
      }
    });
    const u2 = subscribeDatabases(user.uid, setDatabases);
    return () => {
      u1();
      u2();
    };
  }, [user]);

  useEffect(() => {
    if (targetDatabaseId) {
      setSelectedDbId(targetDatabaseId);
      setTargetDatabaseId(null);
    }
  }, [targetDatabaseId, setTargetDatabaseId]);

  const activeDatabases = useMemo(
    () => databases.filter((d) => !d.isDeleted && !d.isArchived),
    [databases]
  );
  const archivedDatabases = useMemo(
    () => databases.filter((d) => !d.isDeleted && d.isArchived),
    [databases]
  );
  const trashedDatabases = useMemo(
    () => databases.filter((d) => d.isDeleted),
    [databases]
  );

  const activeDb = useMemo(() => {
    if (selectedDbId) {
      const found = databases.find((d) => d.id === selectedDbId && !d.isDeleted);
      if (found) return found;
    }
    return activeDatabases[0] ?? null;
  }, [databases, selectedDbId, activeDatabases]);

  if (!user) return null;

  const defaultWsId = workspaces[0]?.id || 'ws_default';

  const handleCreateDb = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const wsId =
        workspaces.length > 0
          ? workspaces[0].id
          : (await ensureDefaultWorkspace(user.uid, workspaces)) || defaultWsId;
      const id = await createCustomDatabase(user.uid, {
        workspaceId: wsId,
        name: newName.trim() || selectedBlueprint?.name || 'Custom Database',
        blueprint: selectedBlueprint,
      });
      setSelectedDbId(id);
      setNewName('');
      setSelectedBlueprint(null);
      setCreateOpen(false);
      notify('Custom database created.');
    } finally {
      setCreating(false);
    }
  };

  const handleDuplicateDb = async (dbItem: CustomDatabase) => {
    const linked = await fetchLinkedDatabaseRecords(user.uid, dbItem.id);
    let views: DatabaseView[] = [];
    await new Promise<void>((resolve) => {
      const unsub = subscribeDatabaseViews(user.uid, dbItem.id, (v) => {
        views = v;
        unsub();
        resolve();
      });
    });
    const newId = await duplicateCustomDatabase(user.uid, dbItem, linked.properties, views);
    setSelectedDbId(newId);
    notify(`Duplicated "${dbItem.name}".`);
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--neu-hairline)]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--lifeos-ink)]">
            Custom Databases
          </h1>
          <p className="text-sm text-[var(--lifeos-muted)] mt-0.5">
            Build relational systems, trackers, and structured knowledge bases with 20 property types, formulas, and rollups.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTemplateGalleryOpen(true)}
            className="max-btn inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F3EDE0] dark:bg-[#2C2822] text-[var(--lifeos-ink)] text-xs font-bold whitespace-nowrap shrink-0"
          >
            <LayoutTemplate className="w-3.5 h-3.5 text-[#E04628]" />
            Template Gallery
          </button>
          <button
            type="button"
            onClick={() => setShowTrash((v) => !v)}
            className="max-btn inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--neu-surface)] text-[var(--lifeos-ink)] text-xs font-bold whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Trash ({trashedDatabases.length})
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2446F5] text-white text-xs font-bold max-btn whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            New Database
          </button>
        </div>
      </div>

      {/* Main Split: Database Selector Rail + Active Canvas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <aside className={`${cardSurface} rounded-3xl p-3.5 lg:col-span-3 space-y-3`}>
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--lifeos-muted)]">
              Active ({activeDatabases.length})
            </span>
          </div>

          {activeDatabases.length === 0 ? (
            <p className="text-xs text-[var(--lifeos-muted)] px-2 py-3">
              No custom databases yet. Create a blank database or start from a blueprint.
            </p>
          ) : (
            <div className="space-y-1.5">
              {activeDatabases.map((dbItem) => {
                const isSelected = activeDb?.id === dbItem.id;
                return (
                  <div
                    key={dbItem.id}
                    className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs transition-all ${
                      isSelected
                        ? 'neu-inset text-[#2446F5] dark:text-[#93B4FF] font-bold'
                        : 'hover:bg-[var(--neu-surface-alt)] text-[var(--lifeos-ink)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedDbId(dbItem.id)}
                      className="flex-1 flex items-center gap-2 min-w-0 text-left"
                    >
                      <WorkspaceIcon name={dbItem.icon} className="w-4 h-4 shrink-0" />
                      <span className="truncate">{dbItem.name}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateRecord(user.uid, 'databases', dbItem.id, {
                          isFavorite: !dbItem.isFavorite,
                        })
                      }
                      aria-label="Toggle favorite"
                      className="p-1 opacity-75 hover:opacity-100"
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${dbItem.isFavorite ? 'fill-[#D99300] text-[#D99300]' : ''}`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {archivedDatabases.length > 0 && (
            <div className="pt-2.5 border-t border-[var(--neu-hairline)] space-y-1">
              <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-[var(--lifeos-muted)]">
                Archived ({archivedDatabases.length})
              </p>
              {archivedDatabases.map((dbItem) => (
                <div key={dbItem.id} className="flex items-center justify-between px-2 py-1 text-xs text-[var(--lifeos-ink)]">
                  <span className="truncate">{dbItem.name}</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateRecord(user.uid, 'databases', dbItem.id, { isArchived: false })
                    }
                    className="text-[#2446F5] font-bold"
                  >
                    Restore
                  </button>
                </div>
              ))}
            </div>
          )}
        </aside>

        <div className="lg:col-span-9 space-y-4 min-w-0">
          {activeDb ? (
            <>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => handleDuplicateDb(activeDb)}
                  className="max-btn inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--neu-surface)] text-[var(--lifeos-ink)] text-xs font-bold"
                >
                  <Copy className="w-3.5 h-3.5" /> Duplicate Schema
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateRecord(user.uid, 'databases', activeDb.id, { isArchived: true })
                  }
                  className="max-btn inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--neu-surface)] text-[var(--lifeos-ink)] text-xs font-bold"
                >
                  <Archive className="w-3.5 h-3.5" /> Archive
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateRecord(user.uid, 'databases', activeDb.id, { isDeleted: true })
                  }
                  className="max-btn inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#F4E6E6] dark:bg-[#312326] text-[#B91C1C] dark:text-[#FCA5A5] text-xs font-bold"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Move to Trash
                </button>
              </div>
              <DatabaseCanvas database={activeDb} allDatabases={databases} />
            </>
          ) : (
            <div className={`${cardSurface} rounded-3xl p-8 text-center space-y-4`}>
              <Database className="w-10 h-10 mx-auto text-[#2446F5]" />
              <div>
                <h3 className="font-display font-bold text-lg text-[var(--lifeos-ink)]">Create Your First Custom Database</h3>
                <p className="text-xs text-[var(--lifeos-muted)] mt-1 max-w-md mx-auto">
                  Start from scratch or launch one of 10 structured templates with pre-built properties, formulas, and views.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="px-4 py-2 rounded-xl bg-[#2446F5] text-white text-xs font-bold max-btn"
              >
                Choose Blueprint or Blank Database
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Trash Modal */}
      {showTrash && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[var(--neu-surface)] max-card rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-[var(--lifeos-ink)]">Deleted Databases</h3>
              <button type="button" onClick={() => setShowTrash(false)} className="text-xs font-bold text-[var(--lifeos-muted)] hover:text-[var(--lifeos-ink)]">
                Close
              </button>
            </div>
            {trashedDatabases.length === 0 ? (
              <p className="text-xs text-[var(--lifeos-muted)]">No deleted databases.</p>
            ) : (
              <div className="space-y-2">
                {trashedDatabases.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between p-2.5 rounded-xl neu-inset text-xs"
                  >
                    <span className="font-bold truncate text-[var(--lifeos-ink)]">{d.name}</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => updateRecord(user.uid, 'databases', d.id, { isDeleted: false })}
                        className="inline-flex items-center gap-1 text-[#0E8A5E] font-bold"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteDatabaseCascade(user.uid, d.id)}
                        className="inline-flex items-center gap-1 text-[#E04628] font-bold"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Purge
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create Database + Blueprint Picker Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-[var(--neu-surface)] max-card rounded-3xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 py-3.5 border-b border-[var(--neu-hairline)] bg-[var(--neu-surface-alt)] flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-[var(--lifeos-ink)]">Create Custom Database</h3>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-xs font-bold text-[var(--lifeos-muted)] hover:text-[var(--lifeos-ink)]">
                Close
              </button>
            </div>

            <form onSubmit={handleCreateDb} className="p-5 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1 text-[var(--lifeos-muted)]">
                  Database Name
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={selectedBlueprint?.name || 'e.g. Research Library, Project Hub...'}
                  className="w-full px-3.5 py-2.5 rounded-xl neu-inset text-[var(--lifeos-ink)] text-sm"
                />
              </div>

              <div>
                <p className="text-xs font-bold uppercase tracking-wider mb-2 text-[var(--lifeos-muted)]">
                  Start From Blueprint (Optional)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSelectedBlueprint(null)}
                    className={`p-3 rounded-2xl text-left transition-all ${
                      selectedBlueprint === null
                        ? 'neu-inset ring-2 ring-[#2446F5]'
                        : 'max-card-flat'
                    }`}
                  >
                    <p className="text-xs font-extrabold text-[var(--lifeos-ink)]">Blank Database</p>
                    <p className="text-[11px] text-[var(--lifeos-muted)]">
                      Starts with Name, Status, and Date properties.
                    </p>
                  </button>
                  {DATABASE_STARTER_BLUEPRINTS.map((bp) => {
                    const active = selectedBlueprint?.id === bp.id;
                    return (
                      <button
                        key={bp.id}
                        type="button"
                        onClick={() => {
                          setSelectedBlueprint(bp);
                          if (!newName.trim()) setNewName(bp.name);
                        }}
                        className={`p-3 rounded-2xl text-left flex items-start gap-2.5 transition-all ${
                          active
                            ? 'neu-inset ring-2 ring-[#2446F5]'
                            : 'max-card-flat'
                        }`}
                      >
                        <WorkspaceIcon name={bp.icon} className="w-4 h-4 mt-0.5 shrink-0 text-[#2446F5]" />
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold truncate text-[var(--lifeos-ink)]">{bp.name}</p>
                          <p className="text-[11px] text-[var(--lifeos-muted)] line-clamp-2">
                            {bp.description}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="max-card-flat px-4 py-2 rounded-xl text-xs font-bold text-[var(--lifeos-ink)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2 rounded-xl bg-[#2446F5] text-white text-xs font-bold max-btn"
                >
                  {creating ? 'Creating...' : 'Create Database'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <UnifiedTemplateGalleryModal
        open={templateGalleryOpen}
        onClose={() => setTemplateGalleryOpen(false)}
        defaultCategory="Relational Databases"
        workspaceId={defaultWsId}
        onDatabaseCreated={(dbId) => setSelectedDbId(dbId)}
      />
    </div>
  );
}
