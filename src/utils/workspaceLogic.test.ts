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
