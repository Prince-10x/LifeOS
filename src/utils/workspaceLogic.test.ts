import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDatabaseFilters,
  applyDatabaseSorts,
  buildDatabaseChartData,
  buildPageTree,
  canMovePage,
  coerceCellValue,
  collectDescendantIds,
  computeRollupValue,
  countWordsFromText,
  evaluateFormula,
  extractDateSpan,
  extractHeadingsForToc,
  formatCellDisplay,
  getPageBreadcrumbs,
  groupDatabaseRecords,
  jsonToMarkdown,
  jsonToPlainText,
} from './workspaceLogic.ts';
import type { DatabaseProperty, DatabaseRecord, WorkspacePage } from '../types/workspace.ts';

function makePage(overrides: Partial<WorkspacePage> & { id: string; title: string }): WorkspacePage {
  return {
    ownerId: 'u1',
    workspaceId: 'ws_1',
    parentId: null,
    icon: 'file',
    contentJson: JSON.stringify({ type: 'doc', content: [{ type: 'paragraph' }] }),
    order: 0,
    isFavorite: false,
    isPrivate: false,
    isArchived: false,
    isDeleted: false,
    fullWidth: false,
    ...overrides,
  };
}

describe('Workspace Page Hierarchy & Tree Logic', () => {
  const pages: WorkspacePage[] = [
    makePage({ id: 'p1', title: 'Home', order: 1 }),
    makePage({ id: 'p2', title: 'Projects', order: 0 }),
    makePage({ id: 'p3', title: 'Alpha', parentId: 'p2', order: 0 }),
    makePage({ id: 'p4', title: 'Specs', parentId: 'p3', order: 0 }),
    makePage({ id: 'p5', title: 'Orphan', parentId: 'missing', order: 2 }),
  ];

  it('builds sorted tree and promotes orphans to root', () => {
    const tree = buildPageTree(pages);
    assert.deepEqual(
      tree.map((n) => n.page.id),
      ['p2', 'p1', 'p5']
    );
    assert.equal(tree[0].children[0].page.id, 'p3');
    assert.equal(tree[0].children[0].children[0].page.id, 'p4');
    assert.equal(tree[0].children[0].children[0].depth, 2);
  });

  it('prevents cycles and self-nesting when moving pages', () => {
    assert.equal(canMovePage(pages, 'p2', 'p2'), false);
    assert.equal(canMovePage(pages, 'p2', 'p4'), false);
    assert.equal(canMovePage(pages, 'p1', 'p4'), true);
    assert.equal(canMovePage(pages, 'p4', null), true);
  });

  it('computes breadcrumbs and descendants accurately', () => {
    const trail = getPageBreadcrumbs(pages, 'p4');
    assert.deepEqual(
      trail.map((p) => p.title),
      ['Projects', 'Alpha', 'Specs']
    );
    const descendants = collectDescendantIds(pages, 'p2');
    assert.deepEqual(descendants, ['p2', 'p3', 'p4']);
  });
});

describe('Block Document Analysis & Export', () => {
  const sampleDoc = JSON.stringify({
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'System Architecture' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'LifeOS unifies tasks and knowledge.' }] },
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Execution Plan' }] },
      {
        type: 'taskList',
        content: [
          { type: 'taskItem', attrs: { checked: true }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Ship rules' }] }] },
        ],
      },
    ],
  });

  it('extracts ToC headings, plain text, word count, and markdown', () => {
    const toc = extractHeadingsForToc(sampleDoc);
    assert.equal(toc.length, 2);
    assert.deepEqual(toc[0], { id: 'toc_0', level: 1, text: 'System Architecture' });
    assert.deepEqual(toc[1], { id: 'toc_1', level: 2, text: 'Execution Plan' });

    const plain = jsonToPlainText(sampleDoc);
    assert.equal(plain.includes('System Architecture'), true);
    assert.equal(countWordsFromText(plain), 11);

    const md = jsonToMarkdown(sampleDoc, 'Roadmap');
    assert.equal(md.includes('# Roadmap'), true);
    assert.equal(md.includes('- [x] Ship rules'), true);
  });
});

describe('Custom Database Formula, Rollup & Cell Logic', () => {
  const props: DatabaseProperty[] = [
    { id: 'pr_title', ownerId: 'u1', databaseId: 'db1', name: 'Name', type: 'title', order: 0, width: 220, visible: true },
    { id: 'pr_hours', ownerId: 'u1', databaseId: 'db1', name: 'Hours', type: 'number', order: 1, width: 120, visible: true },
    { id: 'pr_rate', ownerId: 'u1', databaseId: 'db1', name: 'Rate', type: 'number', order: 2, width: 120, visible: true, config: { numberFormat: 'currency_inr' } },
    { id: 'pr_done', ownerId: 'u1', databaseId: 'db1', name: 'Done', type: 'checkbox', order: 3, width: 90, visible: true },
    { id: 'pr_rel', ownerId: 'u1', databaseId: 'db1', name: 'Tasks', type: 'relation', order: 4, width: 160, visible: true },
  ];

  const rec: DatabaseRecord = {
    id: 'r1',
    ownerId: 'u1',
    databaseId: 'db1',
    order: 0,
    isArchived: false,
    values: {
      pr_title: 'Build Editor',
      pr_hours: 12.5,
      pr_rate: 1000,
      pr_done: true,
      pr_rel: ['t1', 't2', 't3'],
    },
  };

  it('evaluates arithmetic, conditionals, and string formulas safely', () => {
    assert.equal(evaluateFormula('prop("Hours") * prop("Rate")', rec, props), 12500);
    assert.equal(
      evaluateFormula('if(prop("Done"), concat("Finished: ", prop("Name")), "Pending")', rec, props),
      'Finished: Build Editor'
    );
    assert.equal(evaluateFormula('round(prop("Hours") / 3, 2)', rec, props), 4.17);
  });

  it('computes rollups across related records', () => {
    const taskProps: DatabaseProperty[] = [
      { id: 'tp_pts', ownerId: 'u1', databaseId: 'db2', name: 'Points', type: 'number', order: 0, width: 100, visible: true },
      { id: 'tp_done', ownerId: 'u1', databaseId: 'db2', name: 'Done', type: 'checkbox', order: 1, width: 100, visible: true },
    ];
    const tasks: DatabaseRecord[] = [
      { id: 't1', ownerId: 'u1', databaseId: 'db2', order: 0, isArchived: false, values: { tp_pts: 5, tp_done: true } },
      { id: 't2', ownerId: 'u1', databaseId: 'db2', order: 1, isArchived: false, values: { tp_pts: 3, tp_done: false } },
      { id: 't3', ownerId: 'u1', databaseId: 'db2', order: 2, isArchived: true, values: { tp_pts: 99, tp_done: true } },
    ];

    const sumProp: DatabaseProperty = {
      id: 'pr_roll',
      ownerId: 'u1',
      databaseId: 'db1',
      name: 'Total Points',
      type: 'rollup',
      order: 5,
      width: 120,
      visible: true,
      config: {
        rollupRelationPropertyId: 'pr_rel',
        rollupTargetPropertyId: 'tp_pts',
        rollupAggregation: 'sum',
      },
    };
    assert.equal(computeRollupValue(sumProp, rec, tasks, taskProps), 8);

    const pctProp: DatabaseProperty = {
      ...sumProp,
      config: {
        rollupRelationPropertyId: 'pr_rel',
        rollupTargetPropertyId: 'tp_done',
        rollupAggregation: 'percent_complete',
      },
    };
    assert.equal(computeRollupValue(pctProp, rec, tasks, taskProps), '50%');
  });

  it('coerces and formats database cells accurately', () => {
    assert.equal(coerceCellValue('number', '42.5'), 42.5);
    assert.equal(coerceCellValue('number', ''), null);
    assert.equal(formatCellDisplay(props[2], 2500), '₹2,500');
  });

  it('filters, multi-sorts, groups, aggregates charts, and extracts date spans', () => {
    const viewProps: DatabaseProperty[] = [
      { id: 'vp_title', ownerId: 'u1', databaseId: 'dbx', name: 'Task', type: 'title', order: 0, width: 200, visible: true },
      {
        id: 'vp_status',
        ownerId: 'u1',
        databaseId: 'dbx',
        name: 'Status',
        type: 'status',
        order: 1,
        width: 120,
        visible: true,
        config: {
          options: [
            { id: 's1', label: 'To Do', color: 'slate' },
            { id: 's2', label: 'Done', color: 'emerald' },
          ],
        },
      },
      { id: 'vp_pts', ownerId: 'u1', databaseId: 'dbx', name: 'Points', type: 'number', order: 2, width: 100, visible: true },
      { id: 'vp_due', ownerId: 'u1', databaseId: 'dbx', name: 'Range', type: 'date_range', order: 3, width: 180, visible: true },
    ];

    const rows: DatabaseRecord[] = [
      { id: 'a', ownerId: 'u1', databaseId: 'dbx', order: 0, isArchived: false, values: { vp_title: 'Alpha', vp_status: 'To Do', vp_pts: 5, vp_due: { start: '2026-12-01', end: '2026-12-04' } } },
      { id: 'b', ownerId: 'u1', databaseId: 'dbx', order: 1, isArchived: false, values: { vp_title: 'Beta', vp_status: 'Done', vp_pts: 12, vp_due: '2026-12-02' } },
      { id: 'c', ownerId: 'u1', databaseId: 'dbx', order: 2, isArchived: false, values: { vp_title: 'Gamma', vp_status: 'To Do', vp_pts: 9 } },
    ];

    const filtered = applyDatabaseFilters(rows, viewProps, [
      { id: 'f1', propertyId: 'vp_status', operator: 'equals', value: 'To Do' },
      { id: 'f2', propertyId: 'vp_pts', operator: 'gt', value: '6' },
    ]);
    assert.deepEqual(filtered.map((r) => r.id), ['c']);

    const sorted = applyDatabaseSorts(rows, viewProps, [
      { propertyId: 'vp_status', direction: 'desc' },
      { propertyId: 'vp_pts', direction: 'desc' },
    ]);
    assert.deepEqual(sorted.map((r) => r.id), ['c', 'a', 'b']);

    const grouped = groupDatabaseRecords(rows, viewProps, 'vp_status');
    assert.equal(grouped.find((g) => g.label === 'To Do')?.records.length, 2);

    const chart = buildDatabaseChartData(rows, viewProps, 'vp_status', 'vp_pts', 'sum');
    assert.equal(chart.find((pt) => pt.name === 'To Do')?.value, 14);
    assert.equal(chart.find((pt) => pt.name === 'Done')?.value, 12);

    assert.deepEqual(extractDateSpan(rows[0], 'vp_due'), { start: '2026-12-01', end: '2026-12-04' });
    assert.deepEqual(extractDateSpan(rows[1], 'vp_due'), { start: '2026-12-02', end: '2026-12-02' });
    assert.equal(extractDateSpan(rows[2], 'vp_due'), null);
  });
});

import {
  buildKnowledgeGraph,
  computeKnowledgeBacklinks,
  computeProjectEffortSummary,
  exportSubmissionsToCsv,
  extractWikiMentions,
  isTaskBlocked,
  buildTipTapDocFromMarkdown,
  mapFormSubmissionToDatabaseValues,
  markdownToTipTapNodes,
  matchesAutomationConditions,
  mergeTipTapDocContent,
  shouldSkipAutomationForLoop,
  validateFormSubmission,
} from './workspaceLogic.ts';
import type { FormFieldSchema, FormSubmission } from '../types/workspace.ts';
import type { Project, Task } from '../types/lifeos.ts';

describe('Phase 7 Knowledge Mentions, Backlinks & Relationship Graph', () => {
  it('extracts unique [[wiki]] mentions and builds bi-directional backlinks + graph', () => {
    const pages: WorkspacePage[] = [
      makePage({
        id: 'pg_py',
        title: 'Python Learning',
        tags: ['programming', 'ai'],
        plainText: 'Notes on decorators and [[AI Projects]]. Also see [[python learning]] and [[Missing]].',
      }),
      makePage({
        id: 'pg_ai',
        title: 'AI Projects',
        tags: ['ai'],
        linkedPageIds: ['pg_py'],
        plainText: 'Connecting [[Python Learning]] with RAG pipelines.',
      }),
    ];

    const mentions = extractWikiMentions(pages[0].plainText || '');
    assert.deepEqual(mentions, ['AI Projects', 'python learning', 'Missing']);

    const backlinks = computeKnowledgeBacklinks(pages);
    assert.deepEqual((backlinks.get('pg_ai') || []).map((p) => p.id), ['pg_py']);
    assert.deepEqual((backlinks.get('pg_py') || []).map((p) => p.id), ['pg_ai']);

    const projects: Project[] = [
      {
        id: 'pr1',
        ownerId: 'u1',
        name: 'Personal RAG',
        priority: 'High',
        status: 'Active',
        archived: false,
        workspacePageId: 'pg_ai',
      },
    ];
    const graph = buildKnowledgeGraph(pages, projects, []);
    assert.equal(graph.nodes.length, 3);
    assert.ok(graph.edges.some((e) => e.source === 'project:pr1' && e.target === 'page:pg_ai'));
    assert.ok(graph.edges.some((e) => e.relation === 'mention'));
  });
});

describe('Phase 8 Project Dependencies & Effort Summary', () => {
  it('detects blocked tasks and computes progress and hours accurately', () => {
    const t1: Task = {
      id: 't1',
      ownerId: 'u1',
      title: 'Design API',
      priority: 'High',
      status: 'In Progress',
      recurrence: 'none',
      archived: false,
      estimatedMinutes: 90,
      actualMinutes: 30,
    };
    const t2: Task = {
      id: 't2',
      ownerId: 'u1',
      title: 'Implement Client',
      priority: 'Medium',
      status: 'Not Started',
      dependsOnIds: ['t1'],
      recurrence: 'none',
      archived: false,
      estimatedMinutes: 120,
      actualMinutes: 0,
    };
    const t3: Task = {
      id: 't3',
      ownerId: 'u1',
      title: 'Setup Repo',
      priority: 'Low',
      status: 'Completed',
      recurrence: 'none',
      archived: false,
      estimatedMinutes: 30,
      actualMinutes: 30,
    };

    assert.equal(isTaskBlocked(t2, [t1, t2, t3]).blocked, true);
    assert.equal(isTaskBlocked(t1, [t1, t2, t3]).blocked, false);

    const project: Project = {
      id: 'p1',
      ownerId: 'u1',
      name: 'LifeOS',
      priority: 'High',
      status: 'Active',
      archived: false,
      milestones: [
        { id: 'm1', title: 'Alpha', completed: true },
        { id: 'm2', title: 'Beta', completed: false },
      ],
    };
    const summary = computeProjectEffortSummary(project, [t1, t2, t3]);
    assert.equal(summary.totalTasks, 3);
    assert.equal(summary.completedTasks, 1);
    assert.equal(summary.blockedTasks, 1);
    assert.equal(summary.progressPct, 40);
    assert.equal(summary.estimatedHours, 4);
    assert.equal(summary.actualHours, 1);
  });
});

describe('Phase 9 Forms Validation, DB Mapping & CSV Export', () => {
  const fields: FormFieldSchema[] = [
    { id: 'f_name', label: 'Full Name', type: 'short_text', required: true, targetPropertyId: 'p_name' },
    { id: 'f_email', label: 'Email', type: 'email', required: true, targetPropertyId: 'p_email' },
    { id: 'f_score', label: 'Score', type: 'number', required: false, targetPropertyId: 'p_score' },
    { id: 'f_file', label: 'Resume', type: 'file', required: false, targetPropertyId: 'p_files' },
  ];

  it('validates required and typed fields and maps values cleanly to DatabaseRecord', () => {
    const bad = validateFormSubmission(fields, { f_name: '', f_email: 'invalid-email' });
    assert.equal(bad.valid, false);
    assert.ok(bad.errors.f_name);
    assert.ok(bad.errors.f_email);

    const good = validateFormSubmission(fields, {
      f_name: 'Asha',
      f_email: 'asha@example.com',
      f_score: '95',
      f_file: { name: 'cv.pdf', size: 1200 },
    });
    assert.equal(good.valid, true);

    const dbProps: DatabaseProperty[] = [
      { id: 'p_name', ownerId: 'u1', databaseId: 'db1', name: 'Name', type: 'title', order: 0, width: 200, visible: true },
      { id: 'p_email', ownerId: 'u1', databaseId: 'db1', name: 'Email', type: 'email', order: 1, width: 200, visible: true },
      { id: 'p_score', ownerId: 'u1', databaseId: 'db1', name: 'Score', type: 'number', order: 2, width: 120, visible: true },
      { id: 'p_files', ownerId: 'u1', databaseId: 'db1', name: 'Files', type: 'files', order: 3, width: 160, visible: true },
    ];
    const mapped = mapFormSubmissionToDatabaseValues(
      fields,
      { f_name: 'Asha', f_email: 'asha@example.com', f_score: '95', f_file: { name: 'cv.pdf' } },
      dbProps
    );
    assert.equal(mapped.p_name, 'Asha');
    assert.equal(mapped.p_score, 95);
    assert.deepEqual(mapped.p_files, ['cv.pdf']);
  });

  it('exports CSV safely escaping formula prefixes and commas', () => {
    const subs: FormSubmission[] = [
      {
        id: 'sub_1',
        ownerId: 'u1',
        formId: 'fm_1',
        formTitle: 'Intake',
        values: { f_name: '=CMD()', f_email: 'a,b@x.com' },
        submittedAtIso: '2026-12-07T10:00:00.000Z',
      },
    ];
    const csv = exportSubmissionsToCsv(fields.slice(0, 2), subs);
    assert.equal(csv.includes("'=CMD()"), true);
    assert.equal(csv.includes('"a,b@x.com"'), true);
  });
});

describe('Phase 10 Automation Conditions & Loop Prevention', () => {
  it('evaluates conditions and prevents recursive or duplicate event loops', () => {
    assert.equal(
      matchesAutomationConditions(
        [
          { field: 'status', operator: 'equals', value: 'Completed' },
          { field: 'priority', operator: 'not_equals', value: 'Low' },
        ],
        { status: 'completed', priority: 'High' }
      ),
      true
    );
    assert.equal(
      matchesAutomationConditions([{ field: 'count', operator: 'gt', value: '10' }], { count: 5 }),
      false
    );

    const visited = new Set<string>();
    assert.equal(shouldSkipAutomationForLoop('r1', 'evt1', visited, 1), true);
    assert.equal(shouldSkipAutomationForLoop('r1', 'evt1', visited, 0), false);
    assert.equal(shouldSkipAutomationForLoop('r1', 'evt1', visited, 0), true);
  });
});

describe('Phase 11 Markdown to TipTap Nodes & Document Merge', () => {
  it('converts headings, task items, bullets, blockquotes, rules, and paragraphs into valid TipTap JSON', () => {
    const md = [
      '# Weekly Review',
      '> Stay focused on deep work.',
      '- [x] Ship Phase 11',
      '- [ ] Verify build',
      '- Review metrics',
      '---',
      'Summary paragraph.',
    ].join('\n');

    const nodes = markdownToTipTapNodes(md);
    assert.equal(nodes[0]?.type, 'heading');
    assert.equal(nodes[0]?.attrs?.level, 1);
    assert.equal(nodes[1]?.type, 'blockquote');
    assert.equal(nodes[2]?.type, 'taskList');
    assert.equal(nodes[3]?.type, 'bulletList');
    assert.equal(nodes[4]?.type, 'horizontalRule');
    assert.equal(nodes[5]?.type, 'paragraph');

    const docJson = buildTipTapDocFromMarkdown(md);
    const parsed = JSON.parse(docJson) as { type: string; content: unknown[] };
    assert.equal(parsed.type, 'doc');
    assert.equal(parsed.content.length, 6);
  });

  it('merges drafts into blank vs populated pages and replaces cleanly', () => {
    const blankDoc = JSON.stringify({ type: 'doc', content: [{ type: 'paragraph' }] });
    const appendedBlank = JSON.parse(mergeTipTapDocContent(blankDoc, '## Intro\nHello world', 'append')) as {
      content: { type: string }[];
    };
    assert.equal(appendedBlank.content[0]?.type, 'heading');
    assert.equal(appendedBlank.content.some((n) => n.type === 'horizontalRule'), false);

    const existingDoc = JSON.stringify({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Existing notes' }] }],
    });
    const appendedExisting = JSON.parse(
      mergeTipTapDocContent(existingDoc, '- Next step', 'append')
    ) as { content: { type: string }[] };
    assert.equal(appendedExisting.content[0]?.type, 'paragraph');
    assert.equal(appendedExisting.content[1]?.type, 'horizontalRule');
    assert.equal(appendedExisting.content[2]?.type, 'bulletList');

    const replaced = JSON.parse(mergeTipTapDocContent(existingDoc, 'Fresh draft', 'replace')) as {
      content: { type: string }[];
    };
    assert.equal(replaced.content.length, 1);
    assert.equal(replaced.content[0]?.type, 'paragraph');
  });
});

import { WORKSPACE_STARTER_TEMPLATES } from '../data/workspaceTemplates.ts';

describe('Articles & Essays Workspace Starter Templates', () => {
  it('provides 3 article templates producing valid TipTap docs with readable plain text', () => {
    const articles = WORKSPACE_STARTER_TEMPLATES.filter((t) => t.category === 'Articles & Essays');
    assert.equal(articles.length, 3);

    for (const tpl of articles) {
      const jsonStr = tpl.buildContentJson();
      const parsed = JSON.parse(jsonStr) as { type: string; content: unknown[] };
      assert.equal(parsed.type, 'doc');
      assert.ok(Array.isArray(parsed.content) && parsed.content.length >= 4);
      const plain = jsonToPlainText(jsonStr);
      assert.ok(countWordsFromText(plain) >= 20, `Expected rich starter copy for ${tpl.id}`);
    }
  });
});

import { buildJournalSynthesisInput, buildNoteMarkdownForWorkspace } from './workspaceLogic.ts';
import type { JournalEntry } from '../types/lifeos.ts';

describe('Phase 12 Notes Promotion & Journal Synthesis Helpers', () => {
  it('formats note metadata and body into Workspace Markdown', () => {
    const md = buildNoteMarkdownForWorkspace({
      title: 'System Design Ideas',
      folder: 'Work',
      tags: ['architecture', 'q4'],
      content: '## Goals\n- Reduce latency\n- Simplify UI',
    });
    assert.equal(md.includes('> Folder: Work · Tags: #architecture #q4'), true);
    assert.equal(md.includes('## Goals'), true);
    const doc = JSON.parse(buildTipTapDocFromMarkdown(md)) as { content: { type: string }[] };
    assert.equal(doc.content[0]?.type, 'blockquote');
    assert.equal(doc.content[1]?.type, 'heading');
  });

  it('summarizes recent journal entries and mood distribution in chronological reverse', () => {
    const entries: JournalEntry[] = [
      { id: 'j1', ownerId: 'u1', dateKey: '2026-12-01', mood: 'neutral', highlight: 'Started sprint' },
      { id: 'j2', ownerId: 'u1', dateKey: '2026-12-03', mood: 'great', highlight: 'Shipped feature', lesson: 'Test early' },
      { id: 'j3', ownerId: 'u1', dateKey: '2026-12-02', mood: 'good', highlight: 'Deep focus block', challenge: 'Too many pings' },
    ];
    const synth = buildJournalSynthesisInput(entries, 2);
    assert.equal(synth.entryCount, 2);
    assert.equal(synth.pageTitle.includes('2026-12-02 to 2026-12-03'), true);
    assert.equal(synth.moodCounts.great, 1);
    assert.equal(synth.moodCounts.good, 1);
    assert.equal(synth.moodCounts.neutral, 0);
    assert.ok(synth.pageContent.indexOf('2026-12-03') < synth.pageContent.indexOf('2026-12-02'));
  });
});
