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
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b-2 border-[#181615] dark:border-[#49423A]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#181615] dark:text-[#FBF8F1]">
            Custom Databases
          </h1>
          <p className="text-sm text-[#575049] dark:text-[#C5BEB2] mt-0.5">
            Build relational systems, trackers, and structured knowledge bases with 20 property types, formulas, and rollups.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTemplateGalleryOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FFF4D6] dark:bg-[#272011] text-xs font-bold"
          >
            <LayoutTemplate className="w-3.5 h-3.5 text-[#EA4C2B]" />
            Template Gallery
          </button>
          <button
            type="button"
            onClick={() => setShowTrash((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FFFDF8] dark:bg-[#191614] text-xs font-bold"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Trash ({trashedDatabases.length})
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2446F5] text-white text-xs font-bold max-btn"
          >
            <Plus className="w-4 h-4" />
            New Database
          </button>
        </div>
      </div>

      {/* Main Split: Database Selector Rail + Active Canvas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <aside className={`${cardSurface} rounded-2xl p-3 lg:col-span-3 space-y-3`}>
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#5E574E] dark:text-[#A9A094]">
              Active ({activeDatabases.length})
            </span>
          </div>

          {activeDatabases.length === 0 ? (
            <p className="text-xs text-[#5E574E] dark:text-[#A9A094] px-2 py-3">
              No custom databases yet. Create a blank database or start from a blueprint.
            </p>
          ) : (
            <div className="space-y-1">
              {activeDatabases.map((dbItem) => {
                const isSelected = activeDb?.id === dbItem.id;
                return (
                  <div
                    key={dbItem.id}
                    className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs transition-colors ${
                      isSelected
                        ? 'bg-[#F4A900] text-[#181615] font-bold border-2 border-[#181615]'
                        : 'hover:bg-[#FAF5EA] dark:hover:bg-[#26221E] border-2 border-transparent'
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
                      className="p-1 opacity-70 hover:opacity-100"
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${dbItem.isFavorite ? 'fill-[#181615] text-[#181615]' : ''}`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {archivedDatabases.length > 0 && (
            <div className="pt-2 border-t border-[#181615]/15 dark:border-[#49423A] space-y-1">
              <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-[#5E574E] dark:text-[#A9A094]">
                Archived ({archivedDatabases.length})
              </p>
              {archivedDatabases.map((dbItem) => (
                <div key={dbItem.id} className="flex items-center justify-between px-2 py-1 text-xs">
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
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FFFDF8] dark:bg-[#191614] text-xs font-bold"
                >
                  <Copy className="w-3.5 h-3.5" /> Duplicate Schema
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateRecord(user.uid, 'databases', activeDb.id, { isArchived: true })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FFFDF8] dark:bg-[#191614] text-xs font-bold"
                >
                  <Archive className="w-3.5 h-3.5" /> Archive
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateRecord(user.uid, 'databases', activeDb.id, { isDeleted: true })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border-2 border-[#181615] bg-[#FFEBE5] text-[#B91C1C] text-xs font-bold"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Move to Trash
                </button>
              </div>
              <DatabaseCanvas database={activeDb} allDatabases={databases} />
            </>
          ) : (
            <div className={`${cardSurface} rounded-2xl p-8 text-center space-y-4`}>
              <Database className="w-10 h-10 mx-auto text-[#2446F5]" />
              <div>
                <h3 className="font-display font-bold text-lg">Create Your First Custom Database</h3>
                <p className="text-xs text-[#5E574E] dark:text-[#A9A094] mt-1 max-w-md mx-auto">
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
        <div className="fixed inset-0 z-50 bg-[#181615]/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#FFFDF8] dark:bg-[#1C1917] max-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Deleted Databases</h3>
              <button type="button" onClick={() => setShowTrash(false)} className="text-xs font-bold">
                Close
              </button>
            </div>
            {trashedDatabases.length === 0 ? (
              <p className="text-xs text-[#5E574E]">No deleted databases.</p>
            ) : (
              <div className="space-y-2">
                {trashedDatabases.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-[#FAF5EA] dark:bg-[#141210] text-xs"
                  >
                    <span className="font-bold truncate">{d.name}</span>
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
                        className="inline-flex items-center gap-1 text-[#EA4C2B] font-bold"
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
        <div className="fixed inset-0 z-50 bg-[#181615]/60 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-[#FFFDF8] dark:bg-[#1C1917] max-card rounded-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 py-3.5 border-b-2 border-[#181615] dark:border-[#49423A] bg-[#FFF4D6] dark:bg-[#221D15] flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Create Custom Database</h3>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-xs font-bold">
                Close
              </button>
            </div>

            <form onSubmit={handleCreateDb} className="p-5 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">
                  Database Name
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={selectedBlueprint?.name || 'e.g. Research Library, Project Hub...'}
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] text-sm"
                />
              </div>

              <div>
                <p className="text-xs font-bold uppercase tracking-wider mb-2">
                  Start From Blueprint (Optional)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSelectedBlueprint(null)}
                    className={`p-3 rounded-xl border-2 text-left ${
                      selectedBlueprint === null
                        ? 'border-[#2446F5] bg-[#EEF2FF] dark:bg-[#1E293B]'
                        : 'border-[#181615]/20 dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]'
                    }`}
                  >
                    <p className="text-xs font-extrabold">Blank Database</p>
                    <p className="text-[11px] text-[#5E574E] dark:text-[#A9A094]">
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
                        className={`p-3 rounded-xl border-2 text-left flex items-start gap-2.5 ${
                          active
                            ? 'border-[#2446F5] bg-[#EEF2FF] dark:bg-[#1E293B]'
                            : 'border-[#181615]/20 dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]'
                        }`}
                      >
                        <WorkspaceIcon name={bp.icon} className="w-4 h-4 mt-0.5 shrink-0 text-[#2446F5]" />
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold truncate">{bp.name}</p>
                          <p className="text-[11px] text-[#5E574E] dark:text-[#A9A094] line-clamp-2">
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
                  className="px-4 py-2 rounded-xl border-2 border-[#181615] dark:border-[#49423A] text-xs font-bold"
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
