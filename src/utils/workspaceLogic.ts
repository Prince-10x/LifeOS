import type {
  DatabaseCellValue,
  DatabaseFilterCondition,
  DatabaseProperty,
  DatabaseRecord,
  DatabaseSortRule,
  PageTreeNode,
  TocHeading,
  WorkspacePage,
} from '../types/workspace';

export const EMPTY_TIPTAP_DOC_JSON = JSON.stringify({
  type: 'doc',
  content: [{ type: 'paragraph' }],
});

/**
 * Build a hierarchical page tree from flat WorkspacePage records.
 * Orphans (whose parent is missing/trashed/in different section) are promoted cleanly to root.
 */
export function buildPageTree(pages: WorkspacePage[]): PageTreeNode[] {
  const sorted = [...pages].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const byId = new Map<string, WorkspacePage>();
  for (const p of sorted) {
    byId.set(p.id, p);
  }

  const childrenMap = new Map<string | null, WorkspacePage[]>();
  for (const p of sorted) {
    const parentKey = p.parentId && byId.has(p.parentId) && p.parentId !== p.id ? p.parentId : null;
    const arr = childrenMap.get(parentKey) ?? [];
    arr.push(p);
    childrenMap.set(parentKey, arr);
  }

  const visited = new Set<string>();
  const buildNodes = (parentId: string | null, depth: number): PageTreeNode[] => {
    const list = childrenMap.get(parentId) ?? [];
    const nodes: PageTreeNode[] = [];
    for (const p of list) {
      if (visited.has(p.id)) continue;
      visited.add(p.id);
      nodes.push({
        page: p,
        depth,
        children: buildNodes(p.id, depth + 1),
      });
    }
    return nodes;
  };

  return buildNodes(null, 0);
}

/**
 * Check if moving `pageId` under `targetParentId` is valid (prevents cycles and self-nesting).
 */
export function canMovePage(
  pages: WorkspacePage[],
  pageId: string,
  targetParentId: string | null
): boolean {
  if (!targetParentId) return true;
  if (pageId === targetParentId) return false;

  const parentById = new Map<string, string | null>();
  for (const p of pages) {
    parentById.set(p.id, p.parentId ?? null);
  }

  let cursor: string | null = targetParentId;
  const seen = new Set<string>();
  while (cursor) {
    if (cursor === pageId) return false;
    if (seen.has(cursor)) break;
    seen.add(cursor);
    cursor = parentById.get(cursor) ?? null;
  }
  return true;
}

/**
 * Collect ordered breadcrumb trail from workspace root down to `pageId`.
 */
export function getPageBreadcrumbs(pages: WorkspacePage[], pageId: string): WorkspacePage[] {
  const byId = new Map<string, WorkspacePage>();
  for (const p of pages) byId.set(p.id, p);

  const trail: WorkspacePage[] = [];
  const seen = new Set<string>();
  let cursor = byId.get(pageId);
  while (cursor && !seen.has(cursor.id)) {
    seen.add(cursor.id);
    trail.unshift(cursor);
    cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined;
  }
  return trail;
}

/**
 * Collect a page and all its descendants (for recursive trash/archive/duplication).
 */
export function collectDescendantIds(pages: WorkspacePage[], rootId: string): string[] {
  const childrenByParent = new Map<string, string[]>();
  for (const p of pages) {
    if (p.parentId) {
      const arr = childrenByParent.get(p.parentId) ?? [];
      arr.push(p.id);
      childrenByParent.set(p.parentId, arr);
    }
  }
  const result: string[] = [];
  const queue = [rootId];
  const seen = new Set<string>();
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(id);
    const kids = childrenByParent.get(id) ?? [];
    for (const kid of kids) queue.push(kid);
  }
  return result;
}

/**
 * Count words cleanly from plain text.
 */
export function countWordsFromText(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

interface TipTapJsonNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: TipTapJsonNode[];
}

export function safeParseTipTapDoc(contentJson: string): TipTapJsonNode {
  try {
    const parsed = JSON.parse(contentJson);
    if (parsed && typeof parsed === 'object' && parsed.type === 'doc') {
      return parsed as TipTapJsonNode;
    }
  } catch {
    // fallback below
  }
  return { type: 'doc', content: [{ type: 'paragraph' }] };
}

function extractNodeText(node: TipTapJsonNode): string {
  if (typeof node.text === 'string') return node.text;
  if (!Array.isArray(node.content)) return '';
  return node.content.map(extractNodeText).join('');
}

export function extractHeadingsForToc(contentJson: string): TocHeading[] {
  const doc = safeParseTipTapDoc(contentJson);
  const headings: TocHeading[] = [];
  let idx = 0;

  const walk = (node: TipTapJsonNode) => {
    if (node.type === 'heading' || node.type === 'toggleHeading') {
      const rawLevel = Number(node.attrs?.level ?? 1);
      const level = (rawLevel === 2 ? 2 : rawLevel === 3 ? 3 : 1) as 1 | 2 | 3;
      const text = extractNodeText(node).trim();
      if (text) {
        headings.push({ id: `toc_${idx++}`, level, text });
      }
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) walk(child);
    }
  };
  walk(doc);
  return headings;
}

export function jsonToPlainText(contentJson: string): string {
  const doc = safeParseTipTapDoc(contentJson);
  const lines: string[] = [];
  const walk = (node: TipTapJsonNode) => {
    if (
      node.type === 'paragraph' ||
      node.type === 'heading' ||
      node.type === 'toggleHeading' ||
      node.type === 'codeBlock' ||
      node.type === 'blockquote'
    ) {
      const txt = extractNodeText(node).trim();
      if (txt) lines.push(txt);
      return;
    }
    if (Array.isArray(node.content)) {
      for (const c of node.content) walk(c);
    }
  };
  walk(doc);
  return lines.join('\n');
}

export function jsonToMarkdown(contentJson: string, title?: string): string {
  const doc = safeParseTipTapDoc(contentJson);
  const parts: string[] = [];
  if (title?.trim()) {
    parts.push(`# ${title.trim()}\n`);
  }

  const renderNode = (node: TipTapJsonNode): string => {
    switch (node.type) {
      case 'heading': {
        const lvl = Number(node.attrs?.level ?? 1);
        return `${'#'.repeat(Math.min(Math.max(lvl, 1), 3))} ${extractNodeText(node).trim()}\n`;
      }
      case 'toggleHeading': {
        const lvl = Number(node.attrs?.level ?? 2);
        const body = (node.content ?? []).map(renderNode).join('\n');
        return `${'#'.repeat(Math.min(Math.max(lvl, 1), 3))} ${String(node.attrs?.summary ?? 'Toggle')}\n${body}\n`;
      }
      case 'paragraph':
        return `${extractNodeText(node)}\n`;
      case 'blockquote':
        return `> ${extractNodeText(node)}\n`;
      case 'horizontalRule':
        return `---\n`;
      case 'codeBlock': {
        const lang = String(node.attrs?.language ?? '');
        return `\`\`\`${lang}\n${extractNodeText(node)}\n\`\`\`\n`;
      }
      case 'bulletList':
        return (node.content ?? [])
          .map((item) => `- ${extractNodeText(item).trim()}`)
          .join('\n') + '\n';
      case 'orderedList':
        return (node.content ?? [])
          .map((item, i) => `${i + 1}. ${extractNodeText(item).trim()}`)
          .join('\n') + '\n';
      case 'taskList':
        return (node.content ?? [])
          .map((item) => {
            const checked = Boolean(item.attrs?.checked);
            return `- [${checked ? 'x' : ' '}] ${extractNodeText(item).trim()}`;
          })
          .join('\n') + '\n';
      case 'callout':
        return `> **${String(node.attrs?.icon ?? 'Note')}**: ${(node.content ?? []).map(renderNode).join(' ').trim()}\n`;
      case 'mathBlock':
        return `$$\n${String(node.attrs?.latex ?? '')}\n$$\n`;
      case 'image':
        return `![${String(node.attrs?.alt ?? '')}](${String(node.attrs?.src ?? '')})\n`;
      default:
        return (node.content ?? []).map(renderNode).join('\n');
    }
  };

  for (const child of doc.content ?? []) {
    const rendered = renderNode(child).trimEnd();
    if (rendered) parts.push(rendered);
  }
  return parts.join('\n\n');
}

// ============================================================
// SAFE DETERMINISTIC DATABASE FORMULA & ROLLUP EVALUATOR
// Zero eval / zero new Function
// ============================================================

type Token =
  | { type: 'number'; value: number }
  | { type: 'string'; value: string }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'paren'; value: '(' | ')' }
  | { type: 'comma' };

function tokenizeFormula(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    // Two-char operators
    const two = expr.slice(i, i + 2);
    if (['==', '!=', '>=', '<=', '&&', '||'].includes(two)) {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }
    if ('+-*/%><!'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      let str = '';
      while (i < expr.length && expr[i] !== quote) {
        if (expr[i] === '\\' && i + 1 < expr.length) {
          i++;
        }
        str += expr[i];
        i++;
      }
      i++; // closing quote
      tokens.push({ type: 'string', value: str });
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        numStr += expr[i];
        i++;
      }
      const val = Number(numStr);
      tokens.push({ type: 'number', value: Number.isFinite(val) ? val : 0 });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i])) {
        ident += expr[i];
        i++;
      }
      tokens.push({ type: 'ident', value: ident });
      continue;
    }
    i++;
  }
  return tokens;
}

export type FormulaScalar = string | number | boolean | null;

export function evaluateFormula(
  expression: string,
  record: DatabaseRecord,
  properties: DatabaseProperty[]
): FormulaScalar {
  const trimmed = (expression || '').trim();
  if (!trimmed) return '';

  const propByName = new Map<string, DatabaseProperty>();
  for (const p of properties) {
    propByName.set(p.name.toLowerCase(), p);
  }

  const getPropScalar = (name: string): FormulaScalar => {
    const prop = propByName.get(name.toLowerCase());
    if (!prop) return null;
    const val = record.values[prop.id];
    if (val === undefined || val === null) {
      if (prop.type === 'created_time') return record.createdAtIso ?? '';
      if (prop.type === 'last_edited_time') return record.updatedAtIso ?? '';
      return null;
    }
    if (Array.isArray(val)) return val.join(', ');
    if (typeof val === 'object' && 'start' in val) return val.start;
    return val;
  };

  const tokens = tokenizeFormula(trimmed);
  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const toNum = (v: FormulaScalar): number => {
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'string') {
      const n = Number(v.trim());
      return Number.isFinite(n) ? n : 0;
    }
    return 0;
  };

  const toBool = (v: FormulaScalar): boolean => {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return v !== 0;
    if (typeof v === 'string') return v.length > 0 && v !== 'false';
    return false;
  };

  function parseOr(): FormulaScalar {
    let left = parseAnd();
    while (peek()?.type === 'op' && (peek() as { value: string }).value === '||') {
      consume();
      const right = parseAnd();
      left = toBool(left) || toBool(right);
    }
    return left;
  }

  function parseAnd(): FormulaScalar {
    let left = parseEquality();
    while (peek()?.type === 'op' && (peek() as { value: string }).value === '&&') {
      consume();
      const right = parseEquality();
      left = toBool(left) && toBool(right);
    }
    return left;
  }

  function parseEquality(): FormulaScalar {
    let left = parseComparison();
    while (
      peek()?.type === 'op' &&
      ['==', '!='].includes((peek() as { value: string }).value)
    ) {
      const op = (consume() as { value: string }).value;
      const right = parseComparison();
      left = op === '==' ? String(left ?? '') === String(right ?? '') : String(left ?? '') !== String(right ?? '');
    }
    return left;
  }

  function parseComparison(): FormulaScalar {
    let left = parseAdditive();
    while (
      peek()?.type === 'op' &&
      ['>', '<', '>=', '<='].includes((peek() as { value: string }).value)
    ) {
      const op = (consume() as { value: string }).value;
      const right = parseAdditive();
      const l = toNum(left);
      const r = toNum(right);
      if (op === '>') left = l > r;
      else if (op === '<') left = l < r;
      else if (op === '>=') left = l >= r;
      else left = l <= r;
    }
    return left;
  }

  function parseAdditive(): FormulaScalar {
    let left = parseMultiplicative();
    while (
      peek()?.type === 'op' &&
      ['+', '-'].includes((peek() as { value: string }).value)
    ) {
      const op = (consume() as { value: string }).value;
      const right = parseMultiplicative();
      if (op === '+') {
        if (typeof left === 'string' || typeof right === 'string') {
          left = `${left ?? ''}${right ?? ''}`;
        } else {
          left = toNum(left) + toNum(right);
        }
      } else {
        left = toNum(left) - toNum(right);
      }
    }
    return left;
  }

  function parseMultiplicative(): FormulaScalar {
    let left = parseUnary();
    while (
      peek()?.type === 'op' &&
      ['*', '/', '%'].includes((peek() as { value: string }).value)
    ) {
      const op = (consume() as { value: string }).value;
      const right = parseUnary();
      const l = toNum(left);
      const r = toNum(right);
      if (op === '*') left = l * r;
      else if (op === '/') left = r === 0 ? 0 : l / r;
      else left = r === 0 ? 0 : l % r;
    }
    return left;
  }

  function parseUnary(): FormulaScalar {
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '!') {
      consume();
      return !toBool(parseUnary());
    }
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '-') {
      consume();
      return -toNum(parseUnary());
    }
    return parsePrimary();
  }

  function parsePrimary(): FormulaScalar {
    const tok = peek();
    if (!tok) return null;

    if (tok.type === 'number') {
      consume();
      return tok.value;
    }
    if (tok.type === 'string') {
      consume();
      return tok.value;
    }
    if (tok.type === 'paren' && tok.value === '(') {
      consume();
      const val = parseOr();
      if (peek()?.type === 'paren' && (peek() as { value: string }).value === ')') {
        consume();
      }
      return val;
    }
    if (tok.type === 'ident') {
      consume();
      const name = tok.value;
      if (name === 'true') return true;
      if (name === 'false') return false;
      if (name === 'null') return null;

      if (peek()?.type === 'paren' && (peek() as { value: string }).value === '(') {
        consume();
        const args: FormulaScalar[] = [];
        while (peek() && !(peek()?.type === 'paren' && (peek() as { value: string }).value === ')')) {
          args.push(parseOr());
          if (peek()?.type === 'comma') consume();
          else break;
        }
        if (peek()?.type === 'paren' && (peek() as { value: string }).value === ')') {
          consume();
        }

        const fn = name.toLowerCase();
        switch (fn) {
          case 'prop':
            return getPropScalar(String(args[0] ?? ''));
          case 'if':
            return toBool(args[0] ?? false) ? (args[1] ?? null) : (args[2] ?? null);
          case 'concat':
            return args.map((a) => String(a ?? '')).join('');
          case 'len':
          case 'length':
            return String(args[0] ?? '').length;
          case 'round': {
            const val = toNum(args[0] ?? 0);
            const digits = Math.min(Math.max(Math.floor(toNum(args[1] ?? 0)), 0), 6);
            const factor = 10 ** digits;
            return Math.round(val * factor) / factor;
          }
          case 'abs':
            return Math.abs(toNum(args[0] ?? 0));
          case 'min':
            return args.length ? Math.min(...args.map(toNum)) : 0;
          case 'max':
            return args.length ? Math.max(...args.map(toNum)) : 0;
          case 'empty':
            return args[0] === null || args[0] === '' || args[0] === false;
          case 'now':
            return new Date().toISOString().slice(0, 10);
          case 'daysbetween': {
            const d1 = Date.parse(String(args[0] ?? ''));
            const d2 = Date.parse(String(args[1] ?? ''));
            if (!Number.isFinite(d1) || !Number.isFinite(d2)) return 0;
            return Math.round((d1 - d2) / (1000 * 60 * 60 * 24));
          }
          default:
            return null;
        }
      }
      return getPropScalar(name);
    }

    consume();
    return null;
  }

  try {
    const result = parseOr();
    if (typeof result === 'number' && !Number.isFinite(result)) return 0;
    return result;
  } catch {
    return 'ERR';
  }
}

/**
 * Compute live Rollup aggregation across related records from another database.
 */
export function computeRollupValue(
  rollupProp: DatabaseProperty,
  record: DatabaseRecord,
  targetRecords: DatabaseRecord[],
  targetProperties: DatabaseProperty[]
): string | number {
  const relPropId = rollupProp.config?.rollupRelationPropertyId;
  const targetPropId = rollupProp.config?.rollupTargetPropertyId;
  const agg = rollupProp.config?.rollupAggregation ?? 'count';
  if (!relPropId) return 0;

  const rawIds = record.values[relPropId];
  const linkedIds = Array.isArray(rawIds)
    ? rawIds
    : typeof rawIds === 'string' && rawIds
      ? [rawIds]
      : [];

  if (linkedIds.length === 0) return agg === 'percent_complete' ? '0%' : 0;

  const linkedRecords = targetRecords.filter((r) => linkedIds.includes(r.id) && !r.isArchived);
  if (agg === 'count') return linkedRecords.length;

  const targetProp = targetProperties.find((p) => p.id === targetPropId);
  const values = linkedRecords.map((r) => (targetPropId ? r.values[targetPropId] : null));

  if (agg === 'count_values') {
    return values.filter((v) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0)).length;
  }

  if (agg === 'percent_complete') {
    const doneCount = values.filter((v) => {
      if (typeof v === 'boolean') return v;
      if (typeof v === 'string') {
        const low = v.toLowerCase();
        return low === 'done' || low === 'completed';
      }
      return false;
    }).length;
    return `${Math.round((doneCount / linkedRecords.length) * 100)}%`;
  }

  const nums = values
    .map((v) => (typeof v === 'number' ? v : Number(v)))
    .filter((n) => Number.isFinite(n));

  if (nums.length === 0) return 0;
  if (agg === 'sum') return Math.round(nums.reduce((a, b) => a + b, 0) * 100) / 100;
  if (agg === 'avg') return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100;
  if (agg === 'min') return Math.min(...nums);
  if (agg === 'max') return Math.max(...nums);
  return targetProp ? linkedRecords.length : 0;
}

export function coerceCellValue(
  type: DatabasePropertyType,
  raw: unknown
): DatabaseCellValue {
  if (raw === null || raw === undefined) return null;
  switch (type) {
    case 'checkbox':
      return Boolean(raw);
    case 'number': {
      if (raw === '') return null;
      const num = Number(raw);
      return Number.isFinite(num) ? num : null;
    }
    case 'multi_select':
    case 'relation':
    case 'files':
      return Array.isArray(raw) ? raw.map(String).filter(Boolean) : [];
    case 'date_range':
      if (typeof raw === 'object' && raw !== null && 'start' in raw) {
        const obj = raw as { start?: string; end?: string };
        return { start: String(obj.start ?? ''), end: String(obj.end ?? '') };
      }
      return { start: String(raw), end: '' };
    default:
      return String(raw);
  }
}

export function formatCellDisplay(
  prop: DatabaseProperty,
  val: DatabaseCellValue
): string {
  if (val === null || val === undefined || val === '') return '';
  if (prop.type === 'number' && typeof val === 'number') {
    const fmt = prop.config?.numberFormat ?? 'number';
    if (fmt === 'currency_inr') return `₹${val.toLocaleString('en-IN')}`;
    if (fmt === 'currency_usd') return `$${val.toLocaleString('en-US')}`;
    if (fmt === 'percent') return `${val}%`;
    return val.toLocaleString();
  }
  if (prop.type === 'checkbox') return val ? 'Yes' : 'No';
  if (Array.isArray(val)) return val.join(', ');
  if (typeof val === 'object' && 'start' in val) {
    return val.end ? `${val.start} → ${val.end}` : val.start;
  }
  return String(val);
}

type DatabasePropertyType = DatabaseProperty['type'];

// ============================================================
// PHASE 6: FILTERING, MULTI-SORT, GROUPING, TIMELINE & CHART
// ============================================================

export function resolveEffectiveValue(
  prop: DatabaseProperty,
  record: DatabaseRecord,
  allProperties: DatabaseProperty[]
): DatabaseCellValue {
  if (prop.type === 'formula') {
    const val = evaluateFormula(prop.config?.formulaExpression || '', record, allProperties);
    return val === undefined ? null : val;
  }
  if (prop.type === 'created_time') {
    return record.createdAtIso ?? null;
  }
  if (prop.type === 'last_edited_time') {
    return record.updatedAtIso ?? null;
  }
  return record.values[prop.id] ?? null;
}

function isEmptyCellValue(val: DatabaseCellValue): boolean {
  if (val === null || val === undefined || val === '') return true;
  if (Array.isArray(val)) return val.length === 0;
  if (typeof val === 'object' && 'start' in val) {
    return !val.start && !val.end;
  }
  return false;
}

function toComparableNumber(val: DatabaseCellValue): number | null {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val.trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function toSearchableString(prop: DatabaseProperty, val: DatabaseCellValue): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (Array.isArray(val)) return val.join(', ');
  if (typeof val === 'object' && 'start' in val) {
    return val.end ? `${val.start} ${val.end}` : val.start;
  }
  if (prop.type === 'number') return String(val);
  return String(val);
}

export function matchesDatabaseFilter(
  record: DatabaseRecord,
  condition: DatabaseFilterCondition,
  properties: DatabaseProperty[]
): boolean {
  const prop = properties.find((p) => p.id === condition.propertyId);
  if (!prop) return true;
  const val = resolveEffectiveValue(prop, record, properties);
  const target = (condition.value ?? '').trim();

  switch (condition.operator) {
    case 'is_empty':
      return isEmptyCellValue(val);
    case 'is_not_empty':
      return !isEmptyCellValue(val);
    case 'contains': {
      if (!target) return true;
      return toSearchableString(prop, val).toLowerCase().includes(target.toLowerCase());
    }
    case 'equals': {
      if (prop.type === 'checkbox') {
        const expected = target.toLowerCase() === 'true' || target.toLowerCase() === 'yes' || target === '1';
        return Boolean(val) === expected;
      }
      if (Array.isArray(val)) {
        return val.some((v) => v.toLowerCase() === target.toLowerCase());
      }
      return toSearchableString(prop, val).trim().toLowerCase() === target.toLowerCase();
    }
    case 'not_equals': {
      if (prop.type === 'checkbox') {
        const expected = target.toLowerCase() === 'true' || target.toLowerCase() === 'yes' || target === '1';
        return Boolean(val) !== expected;
      }
      if (Array.isArray(val)) {
        return !val.some((v) => v.toLowerCase() === target.toLowerCase());
      }
      return toSearchableString(prop, val).trim().toLowerCase() !== target.toLowerCase();
    }
    case 'gt':
    case 'lt': {
      const targetNum = Number(target);
      const cellNum = toComparableNumber(val);
      if (Number.isFinite(targetNum) && cellNum !== null) {
        return condition.operator === 'gt' ? cellNum > targetNum : cellNum < targetNum;
      }
      // Fallback lexical/date comparison (works cleanly for ISO YYYY-MM-DD dates)
      const str = toSearchableString(prop, val).trim();
      if (!str || !target) return false;
      return condition.operator === 'gt' ? str > target : str < target;
    }
    default:
      return true;
  }
}

export function applyDatabaseFilters(
  records: DatabaseRecord[],
  properties: DatabaseProperty[],
  filters: DatabaseFilterCondition[] = [],
  searchQuery = ''
): DatabaseRecord[] {
  const q = searchQuery.trim().toLowerCase();
  return records.filter((rec) => {
    if (q) {
      const hit = properties.some((p) => {
        const eff = resolveEffectiveValue(p, rec, properties);
        return (
          formatCellDisplay(p, eff).toLowerCase().includes(q) ||
          toSearchableString(p, eff).toLowerCase().includes(q)
        );
      });
      if (!hit) return false;
    }
    for (const cond of filters) {
      if (!matchesDatabaseFilter(rec, cond, properties)) return false;
    }
    return true;
  });
}

export function applyDatabaseSorts(
  records: DatabaseRecord[],
  properties: DatabaseProperty[],
  sorts: DatabaseSortRule[] = []
): DatabaseRecord[] {
  const copy = [...records];
  if (sorts.length === 0) {
    return copy.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }

  return copy.sort((a, b) => {
    for (const rule of sorts) {
      const prop = properties.find((p) => p.id === rule.propertyId);
      if (!prop) continue;
      const va = resolveEffectiveValue(prop, a, properties);
      const vb = resolveEffectiveValue(prop, b, properties);

      const emptyA = isEmptyCellValue(va);
      const emptyB = isEmptyCellValue(vb);
      if (emptyA && emptyB) continue;
      if (emptyA) return 1;
      if (emptyB) return -1;

      let cmp = 0;
      const na = toComparableNumber(va);
      const nb = toComparableNumber(vb);
      if (prop.type === 'checkbox') {
        cmp = (va ? 1 : 0) - (vb ? 1 : 0);
      } else if ((prop.type === 'number' || prop.type === 'formula') && na !== null && nb !== null) {
        cmp = na - nb;
      } else {
        const sa = toSearchableString(prop, va);
        const sb = toSearchableString(prop, vb);
        cmp = sa.localeCompare(sb, undefined, { numeric: true, sensitivity: 'base' });
      }

      if (cmp !== 0) {
        return rule.direction === 'desc' ? -cmp : cmp;
      }
    }
    return (a.order ?? 0) - (b.order ?? 0);
  });
}

export interface GroupedDatabaseBucket {
  key: string;
  label: string;
  records: DatabaseRecord[];
}

export function groupDatabaseRecords(
  records: DatabaseRecord[],
  properties: DatabaseProperty[],
  groupByPropertyId?: string | null
): GroupedDatabaseBucket[] {
  if (!groupByPropertyId) {
    return [{ key: 'all', label: 'All Records', records }];
  }
  const prop = properties.find((p) => p.id === groupByPropertyId);
  if (!prop) {
    return [{ key: 'all', label: 'All Records', records }];
  }

  const orderedLabels: string[] = [];
  if (prop.type === 'checkbox') {
    orderedLabels.push('Checked', 'Unchecked');
  } else if (prop.config?.options?.length) {
    for (const opt of prop.config.options) {
      orderedLabels.push(opt.label);
    }
  }

  const map = new Map<string, DatabaseRecord[]>();
  for (const label of orderedLabels) map.set(label, []);

  for (const rec of records) {
    const val = resolveEffectiveValue(prop, rec, properties);
    if (prop.type === 'checkbox') {
      const bucket = val ? 'Checked' : 'Unchecked';
      const arr = map.get(bucket) ?? [];
      arr.push(rec);
      map.set(bucket, arr);
    } else if (Array.isArray(val)) {
      if (val.length === 0) {
        const arr = map.get('Uncategorized') ?? [];
        arr.push(rec);
        map.set('Uncategorized', arr);
      } else {
        for (const tag of val) {
          const arr = map.get(tag) ?? [];
          arr.push(rec);
          map.set(tag, arr);
        }
      }
    } else {
      const label = val !== null && val !== undefined && String(val).trim() ? String(val).trim() : 'Uncategorized';
      const arr = map.get(label) ?? [];
      arr.push(rec);
      map.set(label, arr);
    }
  }

  const buckets: GroupedDatabaseBucket[] = [];
  for (const [label, recs] of map.entries()) {
    if (label === 'Uncategorized' && recs.length === 0) continue;
    buckets.push({ key: label, label, records: recs });
  }
  return buckets;
}

export interface DatabaseChartPoint {
  name: string;
  count: number;
  value: number;
}

export function buildDatabaseChartData(
  records: DatabaseRecord[],
  properties: DatabaseProperty[],
  groupPropId?: string | null,
  metricPropId?: string | null,
  metricAgg: 'count' | 'sum' | 'avg' = 'count'
): DatabaseChartPoint[] {
  const buckets = groupDatabaseRecords(records, properties, groupPropId);
  const metricProp = metricPropId ? properties.find((p) => p.id === metricPropId) : undefined;

  return buckets.map((bucket) => {
    const count = bucket.records.length;
    if (!metricProp || metricAgg === 'count') {
      return { name: bucket.label, count, value: count };
    }
    const nums = bucket.records
      .map((r) => toComparableNumber(resolveEffectiveValue(metricProp, r, properties)))
      .filter((n): n is number => n !== null);
    if (nums.length === 0) return { name: bucket.label, count, value: 0 };
    const sum = nums.reduce((a, b) => a + b, 0);
    const val = metricAgg === 'avg' ? sum / nums.length : sum;
    return {
      name: bucket.label,
      count,
      value: Math.round(val * 100) / 100,
    };
  });
}

export function extractDateSpan(
  record: DatabaseRecord,
  datePropId?: string | null
): { start: string; end: string } | null {
  if (!datePropId) return null;
  const val = record.values[datePropId];
  if (!val) return null;
  if (typeof val === 'string') {
    const clean = val.slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(clean) ? { start: clean, end: clean } : null;
  }
  if (typeof val === 'object' && !Array.isArray(val) && 'start' in val) {
    const s = (val.start || '').slice(0, 10);
    const e = (val.end || val.start || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    return { start: s, end: /^\d{4}-\d{2}-\d{2}$/.test(e) && e >= s ? e : s };
  }
  return null;
}

