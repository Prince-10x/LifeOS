import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Database,
  FileText,
  FolderKanban,
  Link2,
  Network,
  Plus,
  Search,
  Sparkles,
  Star,
  Tag,
} from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { updateRecord } from '../services/lifeosService';
import { createWorkspacePage, ensureDefaultWorkspace } from '../services/workspaceService';
import {
  buildKnowledgeGraph,
  computeKnowledgeBacklinks,
  extractWikiMentions,
} from '../utils/workspaceLogic';
import { getMaxCardSurface, MAX_JEWEL_WASHES } from '../utils/themeStyles';

export function KnowledgeView() {
  const {
    user,
    preferences,
    workspaces,
    workspacePages,
    projects,
    customDatabases,
    openWorkspacePage,
    openDatabase,
    setActiveModule,
    notify,
  } = useLifeOS();

  const [viewMode, setViewMode] = useState<'library' | 'graph'>('library');
  const [search, setSearch] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('All');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newTag, setNewTag] = useState('');

  const cardSurface = getMaxCardSurface(preferences.cardStyle);

  const activePages = useMemo(
    () => workspacePages.filter((p) => !p.isDeleted && !p.isArchived),
    [workspacePages]
  );

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of activePages) {
      for (const t of p.tags ?? []) {
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [activePages]);

  const backlinksMap = useMemo(() => computeKnowledgeBacklinks(workspacePages), [workspacePages]);

  const filteredPages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activePages.filter((p) => {
      if (onlyFavorites && !p.isFavorite) return false;
      if (selectedTag !== 'All' && !(p.tags ?? []).includes(selectedTag)) return false;
      if (q) {
        const hay = `${p.title} ${p.plainText || ''} ${(p.tags ?? []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activePages, search, selectedTag, onlyFavorites]);

  const graph = useMemo(
    () => buildKnowledgeGraph(workspacePages, projects, customDatabases),
    [workspacePages, projects, customDatabases]
  );

  // Deterministic circular-cluster layout for SVG Relationship Graph
  const graphLayout = useMemo(() => {
    const width = 900;
    const height = 480;
    const cx = width / 2;
    const cy = height / 2;
    const positioned = new Map<string, { x: number; y: number }>();

    const total = Math.max(1, graph.nodes.length);
    graph.nodes.forEach((node, idx) => {
      const angle = (idx / total) * Math.PI * 2 - Math.PI / 2;
      const ringRadius =
        node.kind === 'page'
          ? node.degree >= 2
            ? 120
            : 185
          : node.kind === 'project'
            ? 200
            : 155;
      positioned.set(node.id, {
        x: cx + Math.cos(angle) * (ringRadius * 1.35),
        y: cy + Math.sin(angle) * (ringRadius * 0.9),
      });
    });
    return { width, height, positioned };
  }, [graph.nodes]);

  const selectedNode = useMemo(
    () => graph.nodes.find((n) => n.id === selectedNodeId) || null,
    [graph.nodes, selectedNodeId]
  );

  const selectedNodeEdges = useMemo(() => {
    if (!selectedNode) return [];
    return graph.edges.filter((e) => e.source === selectedNode.id || e.target === selectedNode.id);
  }, [graph.edges, selectedNode]);

  const handleQuickCreateWikiPage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newTitle.trim()) return;
    const wsId =
      workspaces[0]?.id || (await ensureDefaultWorkspace(user.uid, workspaces)) || '';
    if (!wsId) return;
    const title = newTitle.trim().slice(0, 240);
    const pageId = await createWorkspacePage(user.uid, {
      workspaceId: wsId,
      title,
      icon: 'book',
      contentJson: JSON.stringify({
        type: 'doc',
        content: [
          { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: title }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Topic notes and connected references. Mention other pages with [[Page Title]].',
              },
            ],
          },
        ],
      }),
      order: activePages.length,
    });
    if (newTag.trim()) {
      await updateRecord(user.uid, 'workspace_pages', pageId, {
        tags: [newTag.trim().replace(/^#/, '').slice(0, 32)],
      });
    }
    setNewTitle('');
    setNewTag('');
    notify(`Created knowledge page "${title}".`);
    openWorkspacePage(pageId);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b-2 border-[#181615] dark:border-[#49423A]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#181615] dark:text-[#FBF8F1]">
            Knowledge Hub &amp; Graph
          </h1>
          <p className="text-sm text-[#575049] dark:text-[#C5BEB2] mt-1">
            Personal wiki, linked references, tags, backlinks, and interactive relationship graph across your workspace.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] p-1">
          <button
            type="button"
            onClick={() => setViewMode('library')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
              viewMode === 'library'
                ? 'bg-[#F4A900] text-[#181615] border-2 border-[#181615] shadow-[2px_2px_0px_#181615]'
                : 'text-[#575049] dark:text-[#C5BEB2] border-2 border-transparent'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Wiki Library ({activePages.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('graph')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
              viewMode === 'graph'
                ? 'bg-[#F4A900] text-[#181615] border-2 border-[#181615] shadow-[2px_2px_0px_#181615]'
                : 'text-[#575049] dark:text-[#C5BEB2] border-2 border-transparent'
            }`}
          >
            <Network className="w-3.5 h-3.5" />
            Relationship Graph ({graph.edges.length} links)
          </button>
        </div>
      </div>

      {/* Quick Topic Creator + Summary KPIs */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <form
          onSubmit={handleQuickCreateWikiPage}
          className={`${cardSurface} rounded-2xl p-4 lg:col-span-2 flex flex-wrap items-center gap-2.5`}
        >
          <input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="New knowledge page title (e.g., Python Decorators, AI Architecture)..."
            className="flex-1 min-w-[200px] rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3.5 py-2 text-xs font-semibold"
          />
          <input
            value={newTag}
            onChange={(e) => setNewTag(e.target.value)}
            placeholder="Tag (optional)"
            className="w-32 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-xs font-semibold"
          />
          <button
            type="submit"
            disabled={!newTitle.trim()}
            className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[#2446F5] px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" /> Create Wiki Page
          </button>
        </form>

        <div className={`${cardSurface} rounded-2xl p-4 grid grid-cols-3 gap-2 text-center`}>
          <div>
            <div className="text-[11px] font-bold uppercase text-[#575049] dark:text-[#C5BEB2]">Pages</div>
            <div className="text-xl font-display font-extrabold tabular-nums">{activePages.length}</div>
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase text-[#575049] dark:text-[#C5BEB2]">Topics</div>
            <div className="text-xl font-display font-extrabold tabular-nums">{allTags.length}</div>
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase text-[#575049] dark:text-[#C5BEB2]">Connections</div>
            <div className="text-xl font-display font-extrabold tabular-nums">{graph.edges.length}</div>
          </div>
        </div>
      </div>

      {viewMode === 'library' ? (
        <div className="space-y-4">
          {/* Search & Tag Filters */}
          <div className={`${cardSurface} rounded-2xl p-4 space-y-3`}>
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#575049]" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search knowledge pages, content, [[mentions]], or tags..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] text-xs font-semibold"
                />
              </div>
              <button
                type="button"
                onClick={() => setOnlyFavorites((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border-2 border-[#181615] dark:border-[#49423A] px-3 py-2 text-xs font-bold ${
                  onlyFavorites ? 'bg-[#F4A900] text-[#181615]' : 'bg-[#FAF5EA] dark:bg-[#141210]'
                }`}
              >
                <Star className="w-3.5 h-3.5" /> Favorites
              </button>
            </div>

            {allTags.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedTag('All')}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-bold ${
                    selectedTag === 'All'
                      ? 'bg-[#181615] text-white border-[#181615]'
                      : 'border-[#181615]/30 bg-[#FAF5EA] dark:bg-[#141210]'
                  }`}
                >
                  All Topics
                </button>
                {allTags.map(([tag, count]) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setSelectedTag(tag)}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-bold ${
                      selectedTag === tag
                        ? 'bg-[#7C2AE8] text-white border-[#181615]'
                        : 'border-[#181615]/30 bg-[#FAF5EA] dark:bg-[#141210]'
                    }`}
                  >
                    #{tag} ({count})
                  </button>
                ))}
              </div>
            )}
          </div>

          {filteredPages.length === 0 ? (
            <div className={`${cardSurface} rounded-2xl p-10 text-center space-y-2`}>
              <Sparkles className="w-7 h-7 mx-auto text-[#7C2AE8]" />
              <div className="font-display font-bold text-base">No matching knowledge pages</div>
              <p className="text-xs text-[#575049] dark:text-[#C5BEB2]">
                Create a topic page above or adjust your tag filter.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredPages.map((page, idx) => {
                const incoming = backlinksMap.get(page.id) ?? [];
                const mentions = extractWikiMentions(page.plainText || '');
                const wash = MAX_JEWEL_WASHES[idx % MAX_JEWEL_WASHES.length];
                return (
                  <div
                    key={page.id}
                    className={`${cardSurface} rounded-2xl overflow-hidden flex flex-col justify-between`}
                  >
                    <div className={`${wash} px-4 py-3 border-b-2 border-[#181615] dark:border-[#49423A] flex items-center justify-between gap-2`}>
                      <button
                        type="button"
                        onClick={() => openWorkspacePage(page.id)}
                        className="font-display font-extrabold text-sm text-left truncate hover:underline"
                      >
                        {page.title}
                      </button>
                      {page.isFavorite && <Star className="w-3.5 h-3.5 text-[#F4A900] fill-[#F4A900] shrink-0" />}
                    </div>

                    <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                      <p className="text-xs text-[#575049] dark:text-[#C5BEB2] line-clamp-3">
                        {page.plainText?.trim() || 'Empty page — open in Workspace to start writing.'}
                      </p>

                      <div className="space-y-2">
                        {(page.tags ?? []).length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {(page.tags ?? []).map((t) => (
                              <span
                                key={t}
                                className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md border border-[#181615]/30 bg-[#FAF5EA] dark:bg-[#141210] text-[11px] font-bold"
                              >
                                <Tag className="w-2.5 h-2.5" /> {t}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="flex items-center justify-between pt-2 border-t border-[#181615]/10 dark:border-[#49423A] text-[11px] font-mono">
                          <span className="inline-flex items-center gap-1 text-[#0E8A5E] font-bold">
                            <Link2 className="w-3 h-3" /> {incoming.length} backlinks · {mentions.length} mentions
                          </span>
                          <button
                            type="button"
                            onClick={() => openWorkspacePage(page.id)}
                            className="font-sans font-bold text-[#2446F5] dark:text-[#93C5FD] hover:underline"
                          >
                            Open →
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Interactive SVG Relationship Graph */
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          <div className={`${cardSurface} rounded-2xl p-4 lg:col-span-3 space-y-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold uppercase tracking-wider text-[#575049] dark:text-[#C5BEB2]">
                Interactive Knowledge Network (Click any node to inspect)
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-3 rounded-full bg-[#2446F5] border border-[#181615]" /> Workspace Page
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-3 rounded-full bg-[#0E8A5E] border border-[#181615]" /> Project
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-3 rounded-full bg-[#F4A900] border border-[#181615]" /> Database
                </span>
              </div>
            </div>

            {graph.nodes.length === 0 ? (
              <div className="py-16 text-center text-xs text-[#575049] dark:text-[#C5BEB2]">
                Create workspace pages, projects, or custom databases to populate your knowledge graph.
              </div>
            ) : (
              <div className="rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] overflow-hidden">
                <svg
                  viewBox={`0 0 ${graphLayout.width} ${graphLayout.height}`}
                  className="w-full h-[420px]"
                  role="img"
                  aria-label="Knowledge relationship graph"
                >
                  {graph.edges.map((edge, idx) => {
                    const p1 = graphLayout.positioned.get(edge.source);
                    const p2 = graphLayout.positioned.get(edge.target);
                    if (!p1 || !p2) return null;
                    const highlighted =
                      selectedNodeId === edge.source || selectedNodeId === edge.target;
                    return (
                      <line
                        key={`${edge.source}_${edge.target}_${idx}`}
                        x1={p1.x}
                        y1={p1.y}
                        x2={p2.x}
                        y2={p2.y}
                        stroke={highlighted ? '#2446F5' : '#8A8175'}
                        strokeWidth={highlighted ? 2.8 : 1.4}
                        strokeDasharray={edge.relation === 'mention' ? '5 3' : undefined}
                        opacity={selectedNodeId && !highlighted ? 0.25 : 0.85}
                      />
                    );
                  })}

                  {graph.nodes.map((node) => {
                    const pos = graphLayout.positioned.get(node.id);
                    if (!pos) return null;
                    const isSelected = selectedNodeId === node.id;
                    const fill =
                      node.kind === 'page'
                        ? '#2446F5'
                        : node.kind === 'project'
                          ? '#0E8A5E'
                          : '#F4A900';
                    const radius = Math.min(26, 13 + node.degree * 2);

                    return (
                      <g
                        key={node.id}
                        transform={`translate(${pos.x}, ${pos.y})`}
                        onClick={() => setSelectedNodeId(node.id)}
                        className="cursor-pointer"
                      >
                        <circle
                          r={isSelected ? radius + 4 : radius}
                          fill={fill}
                          stroke="#181615"
                          strokeWidth={isSelected ? 3.5 : 2}
                        />
                        <text
                          y={radius + 14}
                          textAnchor="middle"
                          className="fill-[#181615] dark:fill-[#FBF8F1] text-[11px] font-bold"
                        >
                          {node.title.length > 20 ? `${node.title.slice(0, 19)}…` : node.title}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}
          </div>

          {/* Node Inspector Sidebar */}
          <div className={`${cardSurface} rounded-2xl p-4 space-y-4`}>
            <div className="text-xs font-extrabold uppercase tracking-wider border-b border-[#181615]/15 dark:border-[#49423A] pb-2">
              Node Inspector
            </div>
            {!selectedNode ? (
              <p className="text-xs text-[#575049] dark:text-[#C5BEB2]">
                Select any node in the graph to view its type, tags, and connected records.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  {selectedNode.kind === 'page' && <FileText className="w-4 h-4 text-[#2446F5]" />}
                  {selectedNode.kind === 'project' && <FolderKanban className="w-4 h-4 text-[#0E8A5E]" />}
                  {selectedNode.kind === 'database' && <Database className="w-4 h-4 text-[#F4A900]" />}
                  <span className="font-display font-bold text-sm">{selectedNode.title}</span>
                </div>
                <div className="text-[11px] font-mono uppercase text-[#575049] dark:text-[#C5BEB2]">
                  Type: {selectedNode.kind} · Links: {selectedNodeEdges.length}
                </div>

                {selectedNode.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {selectedNode.tags.map((t) => (
                      <span
                        key={t}
                        className="px-2 py-0.5 rounded bg-[#FAF5EA] dark:bg-[#141210] border border-[#181615]/25 text-[11px] font-bold"
                      >
                        #{t}
                      </span>
                    ))}
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase text-[#575049] dark:text-[#C5BEB2]">
                    Connected Items
                  </div>
                  {selectedNodeEdges.length === 0 ? (
                    <p className="text-xs text-[#575049] dark:text-[#C5BEB2]">No edges connected yet.</p>
                  ) : (
                    <div className="space-y-1">
                      {selectedNodeEdges.map((edge, i) => {
                        const otherId = edge.source === selectedNode.id ? edge.target : edge.source;
                        const other = graph.nodes.find((n) => n.id === otherId);
                        if (!other) return null;
                        return (
                          <button
                            key={i}
                            type="button"
                            onClick={() => setSelectedNodeId(other.id)}
                            className="w-full text-left px-2.5 py-1.5 rounded-lg border border-[#181615]/20 bg-[#FAF5EA] dark:bg-[#141210] text-xs font-semibold flex items-center justify-between"
                          >
                            <span className="truncate">{other.title}</span>
                            <span className="text-[10px] font-mono uppercase opacity-70">{edge.relation}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (selectedNode.kind === 'page') openWorkspacePage(selectedNode.rawId);
                    else if (selectedNode.kind === 'database') openDatabase(selectedNode.rawId);
                    else setActiveModule('projects');
                  }}
                  className="max-btn w-full rounded-xl bg-[#2446F5] px-3 py-2 text-xs font-bold text-white"
                >
                  Open {selectedNode.kind} →
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
