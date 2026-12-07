import React, { useMemo, useState } from 'react';
import {
  DndContext,
  DragEndEvent,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  Archive,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Edit3,
  FolderInput,
  GripVertical,
  Lock,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Star,
  Trash2,
} from 'lucide-react';
import type { PageTreeNode, Workspace, WorkspacePage } from '../../types/workspace';
import { buildPageTree, canMovePage } from '../../utils/workspaceLogic';
import { WorkspaceIcon } from './workspaceAppearance';

interface PageTreeSidebarProps {
  workspaces: Workspace[];
  activeWorkspaceId: string;
  onSelectWorkspace: (wsId: string) => void;
  onCreateWorkspace: (name: string) => Promise<void>;
  onRenameWorkspace: (ws: Workspace, name: string) => Promise<void>;
  pages: WorkspacePage[];
  activePageId: string | null;
  onSelectPage: (pageId: string) => void;
  onCreatePage: (parentId?: string | null, isPrivate?: boolean) => Promise<void>;
  onDuplicatePage: (page: WorkspacePage) => Promise<void>;
  onToggleFavorite: (page: WorkspacePage) => Promise<void>;
  onToggleArchive: (page: WorkspacePage) => Promise<void>;
  onMovePage: (pageId: string, targetParentId: string | null, targetOrder: number) => Promise<void>;
  onSoftDeletePage: (page: WorkspacePage) => Promise<void>;
  onRestorePage: (page: WorkspacePage) => Promise<void>;
  onPermanentDeletePage: (page: WorkspacePage) => Promise<void>;
}

interface DraggableRowProps {
  node: PageTreeNode;
  activePageId: string | null;
  expandedIds: Set<string>;
  toggleExpand: (id: string) => void;
  onSelectPage: (id: string) => void;
  onCreateSubpage: (parentId: string) => void;
  onOpenMenu: (page: WorkspacePage) => void;
}

function DraggablePageRow({
  node,
  activePageId,
  expandedIds,
  toggleExpand,
  onSelectPage,
  onCreateSubpage,
  onOpenMenu,
}: DraggableRowProps) {
  const { page, children, depth } = node;
  const isExpanded = expandedIds.has(page.id);
  const isActive = activePageId === page.id;

  const { attributes, listeners, setNodeRef: setDragRef, transform, isDragging } = useDraggable({
    id: `drag_${page.id}`,
    data: { pageId: page.id },
  });

  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `drop_${page.id}`,
    data: { parentId: page.id, order: page.order },
  });

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`, opacity: 0.65 }
    : undefined;

  return (
    <div>
      <div
        ref={(el) => {
          setDragRef(el);
          setDropRef(el);
        }}
        style={{ paddingLeft: `${8 + Math.min(depth, 5) * 14}px`, ...style }}
        className={`group flex items-center gap-1 pr-1.5 py-1 rounded-xl text-xs transition-colors min-h-[32px] ${
          isActive
            ? 'bg-[#F4A900] text-[#181615] font-bold border-2 border-[#181615]'
            : isOver
              ? 'bg-[#EEF2FF] dark:bg-[#1E293B] border-2 border-[#2446F5]'
              : 'text-[#3D3934] dark:text-[#D7CFC3] hover:bg-[#FAF5EA] dark:hover:bg-[#26221E] border-2 border-transparent'
        } ${isDragging ? 'z-30 relative' : ''}`}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleExpand(page.id);
          }}
          aria-label={isExpanded ? `Collapse ${page.title}` : `Expand ${page.title}`}
          className={`p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 shrink-0 ${
            children.length === 0 ? 'opacity-30' : ''
          }`}
        >
          {isExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
        </button>

        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Reorder or nest ${page.title}`}
          className="p-0.5 text-[#5E574E] dark:text-[#A9A094] opacity-0 group-hover:opacity-100 focus:opacity-100 cursor-grab active:cursor-grabbing shrink-0"
        >
          <GripVertical className="w-3 h-3" />
        </button>

        <button
          type="button"
          onClick={() => onSelectPage(page.id)}
          className="flex-1 flex items-center gap-1.5 min-w-0 text-left py-0.5"
        >
          <WorkspaceIcon name={page.icon} className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{page.title || 'Untitled'}</span>
          {page.isPrivate && <Lock className="w-3 h-3 opacity-60 shrink-0" />}
        </button>

        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCreateSubpage(page.id);
            }}
            aria-label={`Add subpage to ${page.title}`}
            title="Add subpage"
            className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10"
          >
            <Plus className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenMenu(page);
            }}
            aria-label={`Page actions for ${page.title}`}
            title="Page actions"
            className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10"
          >
            <MoreHorizontal className="w-3 h-3" />
          </button>
        </div>
      </div>

      {isExpanded && children.length > 0 && (
        <div>
          {children.map((child) => (
            <DraggablePageRow
              key={child.page.id}
              node={child}
              activePageId={activePageId}
              expandedIds={expandedIds}
              toggleExpand={toggleExpand}
              onSelectPage={onSelectPage}
              onCreateSubpage={onCreateSubpage}
              onOpenMenu={onOpenMenu}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function PageTreeSidebar({
  workspaces,
  activeWorkspaceId,
  onSelectWorkspace,
  onCreateWorkspace,
  onRenameWorkspace,
  pages,
  activePageId,
  onSelectPage,
  onCreatePage,
  onDuplicatePage,
  onToggleFavorite,
  onToggleArchive,
  onMovePage,
  onSoftDeletePage,
  onRestorePage,
  onPermanentDeletePage,
}: PageTreeSidebarProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [creatingWs, setCreatingWs] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [renamingWs, setRenamingWs] = useState(false);
  const [wsRenameInput, setWsRenameInput] = useState('');
  const [sectionOpen, setSectionOpen] = useState<{
    favorites: boolean;
    recent: boolean;
    private: boolean;
    archived: boolean;
    trash: boolean;
  }>({
    favorites: true,
    recent: false,
    private: false,
    archived: false,
    trash: false,
  });
  const [actionPage, setActionPage] = useState<WorkspacePage | null>(null);
  const [moveTargetId, setMoveTargetId] = useState<string>('');

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const activeWs = workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0];

  const workspacePages = useMemo(
    () => pages.filter((p) => p.workspaceId === activeWorkspaceId),
    [pages, activeWorkspaceId]
  );

  const activeTreePages = useMemo(
    () => workspacePages.filter((p) => !p.isDeleted && !p.isArchived && !p.isPrivate),
    [workspacePages]
  );
  const privatePages = useMemo(
    () => workspacePages.filter((p) => !p.isDeleted && !p.isArchived && p.isPrivate),
    [workspacePages]
  );
  const favoritePages = useMemo(
    () => workspacePages.filter((p) => !p.isDeleted && !p.isArchived && p.isFavorite),
    [workspacePages]
  );
  const recentPages = useMemo(
    () =>
      [...workspacePages]
        .filter((p) => !p.isDeleted && !p.isArchived && p.lastVisitedAtIso)
        .sort((a, b) => (b.lastVisitedAtIso || '').localeCompare(a.lastVisitedAtIso || ''))
        .slice(0, 5),
    [workspacePages]
  );
  const archivedPages = useMemo(
    () => workspacePages.filter((p) => !p.isDeleted && p.isArchived),
    [workspacePages]
  );
  const trashedPages = useMemo(
    () => workspacePages.filter((p) => p.isDeleted),
    [workspacePages]
  );

  const treeNodes = useMemo(() => buildPageTree(activeTreePages), [activeTreePages]);
  const privateTreeNodes = useMemo(() => buildPageTree(privatePages), [privatePages]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const { setNodeRef: setRootDropRef, isOver: isOverRoot } = useDroppable({
    id: 'drop_root',
    data: { parentId: null },
  });

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over) return;
    const draggedPageId = (active.data.current as { pageId?: string })?.pageId;
    if (!draggedPageId) return;

    if (over.id === 'drop_root') {
      await onMovePage(draggedPageId, null, activeTreePages.length);
      return;
    }

    const targetParentId = (over.data.current as { parentId?: string })?.parentId;
    if (!targetParentId || targetParentId === draggedPageId) return;
    if (!canMovePage(workspacePages, draggedPageId, targetParentId)) return;

    setExpandedIds((prev) => new Set(prev).add(targetParentId));
    await onMovePage(draggedPageId, targetParentId, 0);
  };

  return (
    <div className="flex flex-col h-full bg-[#FFFDF8] dark:bg-[#191614] border-2 border-[#181615] dark:border-[#49423A] rounded-2xl overflow-hidden">
      {/* Workspace Switcher */}
      <div className="p-3 border-b-2 border-[#181615] dark:border-[#49423A] bg-[#FFF4D6] dark:bg-[#221D15] space-y-2">
        <div className="flex items-center gap-1.5">
          <select
            aria-label="Active workspace"
            value={activeWorkspaceId}
            onChange={(e) => onSelectWorkspace(e.target.value)}
            className="flex-1 min-w-0 rounded-lg border-2 border-[#181615] dark:border-[#49423A] bg-[#FFFDF8] dark:bg-[#141210] px-2 py-1.5 text-xs font-bold text-[#181615] dark:text-white"
          >
            {workspaces.map((ws) => (
              <option key={ws.id} value={ws.id}>
                {ws.name}
              </option>
            ))}
          </select>
          {activeWs && (
            <button
              type="button"
              onClick={() => {
                setWsRenameInput(activeWs.name);
                setRenamingWs((v) => !v);
              }}
              aria-label="Rename active workspace"
              title="Rename workspace"
              className="p-1.5 rounded-lg border-2 border-[#181615] dark:border-[#49423A] bg-[#FFFDF8] dark:bg-[#141210] hover:bg-[#FAF5EA]"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setCreatingWs((v) => !v)}
            aria-label="Create new workspace"
            title="New workspace"
            className="p-1.5 rounded-lg border-2 border-[#181615] dark:border-[#49423A] bg-[#F4A900] text-[#181615]"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {renamingWs && activeWs && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!wsRenameInput.trim()) return;
              await onRenameWorkspace(activeWs, wsRenameInput.trim());
              setRenamingWs(false);
            }}
            className="flex gap-1.5"
          >
            <input
              type="text"
              value={wsRenameInput}
              onChange={(e) => setWsRenameInput(e.target.value)}
              placeholder="Workspace name"
              className="flex-1 min-w-0 rounded-lg border-2 border-[#181615] dark:border-[#49423A] bg-white dark:bg-[#141210] px-2 py-1 text-xs"
            />
            <button
              type="submit"
              className="px-2.5 py-1 rounded-lg bg-[#2446F5] text-white text-xs font-bold border-2 border-[#181615]"
            >
              Save
            </button>
          </form>
        )}

        {creatingWs && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newWsName.trim()) return;
              await onCreateWorkspace(newWsName.trim());
              setNewWsName('');
              setCreatingWs(false);
            }}
            className="flex gap-1.5"
          >
            <input
              type="text"
              value={newWsName}
              onChange={(e) => setNewWsName(e.target.value)}
              placeholder="New workspace name..."
              className="flex-1 min-w-0 rounded-lg border-2 border-[#181615] dark:border-[#49423A] bg-white dark:bg-[#141210] px-2 py-1 text-xs"
            />
            <button
              type="submit"
              className="px-2.5 py-1 rounded-lg bg-[#0E8A5E] text-white text-xs font-bold border-2 border-[#181615]"
            >
              Add
            </button>
          </form>
        )}

        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => onCreatePage(null, false)}
            className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#2446F5] text-white text-xs font-bold border-2 border-[#181615] shadow-[2px_2px_0px_#181615] hover:opacity-95"
          >
            <Plus className="w-3.5 h-3.5" />
            New Page
          </button>
          <button
            type="button"
            onClick={() => onCreatePage(null, true)}
            title="New Private Page"
            aria-label="New Private Page"
            className="px-2.5 py-1.5 rounded-xl bg-[#FFFDF8] dark:bg-[#141210] text-[#181615] dark:text-[#F7F2E8] text-xs font-bold border-2 border-[#181615] dark:border-[#49423A] flex items-center gap-1"
          >
            <Lock className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Scrollable Hierarchy */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
        {/* Favorites */}
        {favoritePages.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setSectionOpen((s) => ({ ...s, favorites: !s.favorites }))}
              className="w-full flex items-center justify-between px-1.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#5E574E] dark:text-[#A9A094]"
            >
              <span className="flex items-center gap-1">
                <Star className="w-3 h-3 text-[#F4A900]" />
                Favorites ({favoritePages.length})
              </span>
              {sectionOpen.favorites ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            </button>
            {sectionOpen.favorites && (
              <div className="space-y-0.5 mt-1">
                {favoritePages.map((p) => (
                  <button
                    key={`fav_${p.id}`}
                    type="button"
                    onClick={() => onSelectPage(p.id)}
                    className={`w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs text-left ${
                      activePageId === p.id
                        ? 'bg-[#F4A900] text-[#181615] font-bold border-2 border-[#181615]'
                        : 'hover:bg-[#FAF5EA] dark:hover:bg-[#26221E]'
                    }`}
                  >
                    <WorkspaceIcon name={p.icon} className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{p.title || 'Untitled'}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Recently Visited */}
        {recentPages.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setSectionOpen((s) => ({ ...s, recent: !s.recent }))}
              className="w-full flex items-center justify-between px-1.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#5E574E] dark:text-[#A9A094]"
            >
              <span className="flex items-center gap-1">
                <Clock className="w-3 h-3" />
                Recent
              </span>
              {sectionOpen.recent ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            </button>
            {sectionOpen.recent && (
              <div className="space-y-0.5 mt-1">
                {recentPages.map((p) => (
                  <button
                    key={`rec_${p.id}`}
                    type="button"
                    onClick={() => onSelectPage(p.id)}
                    className="w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs text-left hover:bg-[#FAF5EA] dark:hover:bg-[#26221E]"
                  >
                    <WorkspaceIcon name={p.icon} className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{p.title || 'Untitled'}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Main Workspace Tree */}
        <div>
          <div className="flex items-center justify-between px-1.5 py-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#5E574E] dark:text-[#A9A094]">
              Pages ({activeTreePages.length})
            </span>
            <div
              ref={setRootDropRef}
              className={`text-[10px] px-1.5 py-0.5 rounded ${
                isOverRoot ? 'bg-[#2446F5] text-white font-bold' : 'text-[#5E574E] dark:text-[#A9A094]'
              }`}
            >
              Root
            </div>
          </div>

          <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
            <div className="space-y-0.5 mt-1">
              {treeNodes.length === 0 ? (
                <p className="px-2.5 py-3 text-xs text-[#5E574E] dark:text-[#A9A094]">
                  No pages yet. Click New Page to begin.
                </p>
              ) : (
                treeNodes.map((node) => (
                  <DraggablePageRow
                    key={node.page.id}
                    node={node}
                    activePageId={activePageId}
                    expandedIds={expandedIds}
                    toggleExpand={toggleExpand}
                    onSelectPage={onSelectPage}
                    onCreateSubpage={(pid) => {
                      setExpandedIds((prev) => new Set(prev).add(pid));
                      onCreatePage(pid, false);
                    }}
                    onOpenMenu={(p) => {
                      setActionPage(p);
                      setMoveTargetId(p.parentId || '');
                    }}
                  />
                ))
              )}
            </div>
          </DndContext>
        </div>

        {/* Private Pages */}
        {privateTreeNodes.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setSectionOpen((s) => ({ ...s, private: !s.private }))}
              className="w-full flex items-center justify-between px-1.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#5E574E] dark:text-[#A9A094]"
            >
              <span className="flex items-center gap-1">
                <Lock className="w-3 h-3" />
                Private ({privatePages.length})
              </span>
              {sectionOpen.private ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            </button>
            {sectionOpen.private && (
              <div className="space-y-0.5 mt-1">
                {privatePages.map((p) => (
                  <div key={p.id} className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onSelectPage(p.id)}
                      className={`flex-1 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs text-left ${
                        activePageId === p.id
                          ? 'bg-[#F4A900] text-[#181615] font-bold border-2 border-[#181615]'
                          : 'hover:bg-[#FAF5EA] dark:hover:bg-[#26221E]'
                      }`}
                    >
                      <WorkspaceIcon name={p.icon} className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{p.title || 'Untitled'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActionPage(p)}
                      aria-label={`Actions for ${p.title}`}
                      className="p-1 rounded hover:bg-black/10"
                    >
                      <MoreHorizontal className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Archived */}
        {archivedPages.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setSectionOpen((s) => ({ ...s, archived: !s.archived }))}
              className="w-full flex items-center justify-between px-1.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#5E574E] dark:text-[#A9A094]"
            >
              <span className="flex items-center gap-1">
                <Archive className="w-3 h-3" />
                Archived ({archivedPages.length})
              </span>
              {sectionOpen.archived ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            </button>
            {sectionOpen.archived && (
              <div className="space-y-1 mt-1">
                {archivedPages.map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-1 px-2 py-1 rounded-lg bg-[#FAF5EA] dark:bg-[#141210] text-xs">
                    <button type="button" onClick={() => onSelectPage(p.id)} className="truncate text-left flex-1">
                      {p.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleArchive(p)}
                      className="text-[11px] font-bold text-[#2446F5]"
                    >
                      Unarchive
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Trash */}
        <div>
          <button
            type="button"
            onClick={() => setSectionOpen((s) => ({ ...s, trash: !s.trash }))}
            className="w-full flex items-center justify-between px-1.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#5E574E] dark:text-[#A9A094]"
          >
            <span className="flex items-center gap-1">
              <Trash2 className="w-3 h-3" />
              Trash ({trashedPages.length})
            </span>
            {sectionOpen.trash ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
          </button>
          {sectionOpen.trash && (
            <div className="space-y-1 mt-1">
              {trashedPages.length === 0 ? (
                <p className="px-2 py-1 text-[11px] text-[#5E574E] dark:text-[#A9A094]">Trash is empty.</p>
              ) : (
                trashedPages.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-1 px-2 py-1.5 rounded-lg bg-[#FFEBE5]/60 dark:bg-[#2B1713] text-xs"
                  >
                    <span className="truncate flex-1">{p.title}</span>
                    <button
                      type="button"
                      onClick={() => onRestorePage(p)}
                      title="Restore page"
                      aria-label={`Restore ${p.title}`}
                      className="p-1 text-[#0E8A5E] hover:bg-white/60 rounded"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onPermanentDeletePage(p)}
                      title="Delete permanently"
                      aria-label={`Permanently delete ${p.title}`}
                      className="p-1 text-[#EA4C2B] hover:bg-white/60 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* Page Action Popover Modal */}
      {actionPage && (
        <div className="fixed inset-0 z-50 bg-[#181615]/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#FFFDF8] dark:bg-[#1C1917] max-card rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-display font-bold text-sm truncate">{actionPage.title}</h4>
              <button
                type="button"
                onClick={() => setActionPage(null)}
                className="text-xs font-bold px-2 py-1 rounded-lg border border-[#181615]/20"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={async () => {
                  await onToggleFavorite(actionPage);
                  setActionPage(null);
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border-2 border-[#181615] dark:border-[#49423A] font-semibold hover:bg-[#FAF5EA] dark:hover:bg-[#26221E]"
              >
                <Star className="w-3.5 h-3.5 text-[#F4A900]" />
                {actionPage.isFavorite ? 'Unstar' : 'Favorite'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onDuplicatePage(actionPage);
                  setActionPage(null);
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border-2 border-[#181615] dark:border-[#49423A] font-semibold hover:bg-[#FAF5EA] dark:hover:bg-[#26221E]"
              >
                <Copy className="w-3.5 h-3.5" />
                Duplicate
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onToggleArchive(actionPage);
                  setActionPage(null);
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border-2 border-[#181615] dark:border-[#49423A] font-semibold hover:bg-[#FAF5EA] dark:hover:bg-[#26221E]"
              >
                <Archive className="w-3.5 h-3.5" />
                {actionPage.isArchived ? 'Unarchive' : 'Archive'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onSoftDeletePage(actionPage);
                  setActionPage(null);
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border-2 border-[#181615] text-[#EA4C2B] font-semibold hover:bg-[#FFEBE5]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Move to Trash
              </button>
            </div>

            <div className="pt-2 border-t border-[#181615]/15 dark:border-[#49423A] space-y-2">
              <label className="flex items-center gap-1.5 text-xs font-bold">
                <FolderInput className="w-3.5 h-3.5" />
                Move / Nest Under Parent
              </label>
              <div className="flex gap-2">
                <select
                  value={moveTargetId}
                  onChange={(e) => setMoveTargetId(e.target.value)}
                  className="flex-1 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-2.5 py-1.5 text-xs"
                >
                  <option value="">Workspace Root</option>
                  {workspacePages
                    .filter(
                      (candidate) =>
                        !candidate.isDeleted &&
                        candidate.id !== actionPage.id &&
                        canMovePage(workspacePages, actionPage.id, candidate.id)
                    )
                    .map((candidate) => (
                      <option key={candidate.id} value={candidate.id}>
                        {candidate.title}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  onClick={async () => {
                    await onMovePage(actionPage.id, moveTargetId || null, 0);
                    setActionPage(null);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[#2446F5] text-white text-xs font-bold border-2 border-[#181615]"
                >
                  Move
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
