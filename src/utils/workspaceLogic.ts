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

// ============================================================
// PHASE 7: KNOWLEDGE MANAGEMENT, BACKLINKS & RELATIONSHIP GRAPH
// ============================================================

import type {
  AutomationCondition,
  CustomDatabase,
  FormFieldSchema,
  FormSubmission,
} from '../types/workspace';
import type { Project, Task } from '../types/lifeos';

/**
 * Extract unique `[[Page Title]]` wiki mentions from plain text.
 */
export function extractWikiMentions(plainText: string): string[] {
  if (!plainText) return [];
  const matches = plainText.matchAll(/\[\[([^[\]]{1,160})\]\]/g);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of matches) {
    const clean = m[1].trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 50) break;
  }
  return out;
}

/**
 * Compute backlinks map: pageId -> array of pages that reference it via `linkedPageIds` or `[[Title]]`.
 */
export function computeKnowledgeBacklinks(
  pages: WorkspacePage[]
): Map<string, WorkspacePage[]> {
  const activePages = pages.filter((p) => !p.isDeleted);
  const titleMap = new Map<string, WorkspacePage>();
  for (const p of activePages) {
    const k = p.title.trim().toLowerCase();
    if (k && !titleMap.has(k)) titleMap.set(k, p);
  }

  const backlinks = new Map<string, WorkspacePage[]>();
  for (const p of activePages) backlinks.set(p.id, []);

  for (const source of activePages) {
    const targetIds = new Set<string>();
    for (const lid of source.linkedPageIds ?? []) {
      if (lid && lid !== source.id && backlinks.has(lid)) {
        targetIds.add(lid);
      }
    }
    const mentions = extractWikiMentions(source.plainText || '');
    for (const title of mentions) {
      const matched = titleMap.get(title.toLowerCase());
      if (matched && matched.id !== source.id) {
        targetIds.add(matched.id);
      }
    }
    for (const tid of targetIds) {
      const list = backlinks.get(tid);
      if (list) list.push(source);
    }
  }
  return backlinks;
}

export interface KnowledgeGraphNode {
  id: string;
  rawId: string;
  kind: 'page' | 'project' | 'database';
  title: string;
  tags: string[];
  degree: number;
}

export interface KnowledgeGraphEdge {
  source: string;
  target: string;
  relation: 'mention' | 'link' | 'parent' | 'project' | 'database';
}

export function buildKnowledgeGraph(
  pages: WorkspacePage[],
  projects: Project[],
  databases: CustomDatabase[]
): { nodes: KnowledgeGraphNode[]; edges: KnowledgeGraphEdge[] } {
  const activePages = pages.filter((p) => !p.isDeleted && !p.isArchived);
  const activeProjects = projects.filter((p) => !p.archived);
  const activeDbs = databases.filter((d) => !d.isDeleted && !d.isArchived);

  const nodesMap = new Map<string, KnowledgeGraphNode>();
  const pageTitleMap = new Map<string, string>();

  for (const p of activePages) {
    const nid = `page:${p.id}`;
    nodesMap.set(nid, {
      id: nid,
      rawId: p.id,
      kind: 'page',
      title: p.title,
      tags: p.tags ?? [],
      degree: 0,
    });
    const k = p.title.trim().toLowerCase();
    if (k && !pageTitleMap.has(k)) pageTitleMap.set(k, nid);
  }

  for (const pr of activeProjects) {
    const nid = `project:${pr.id}`;
    nodesMap.set(nid, {
      id: nid,
      rawId: pr.id,
      kind: 'project',
      title: pr.name,
      tags: pr.tags ?? [],
      degree: 0,
    });
  }

  for (const db of activeDbs) {
    const nid = `database:${db.id}`;
    nodesMap.set(nid, {
      id: nid,
      rawId: db.id,
      kind: 'database',
      title: db.name,
      tags: [],
      degree: 0,
    });
  }

  const edges: KnowledgeGraphEdge[] = [];
  const edgeKeys = new Set<string>();
  const addEdge = (source: string, target: string, relation: KnowledgeGraphEdge['relation']) => {
    if (source === target || !nodesMap.has(source) || !nodesMap.has(target)) return;
    const key = [source, target].sort().join('<>') + ':' + relation;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ source, target, relation });
    nodesMap.get(source)!.degree += 1;
    nodesMap.get(target)!.degree += 1;
  };

  for (const p of activePages) {
    const src = `page:${p.id}`;
    if (p.parentId) addEdge(src, `page:${p.parentId}`, 'parent');
    if (p.linkedDatabaseId) addEdge(src, `database:${p.linkedDatabaseId}`, 'database');
    for (const lid of p.linkedPageIds ?? []) addEdge(src, `page:${lid}`, 'link');
    for (const m of extractWikiMentions(p.plainText || '')) {
      const targetNid = pageTitleMap.get(m.toLowerCase());
      if (targetNid) addEdge(src, targetNid, 'mention');
    }
  }

  for (const pr of activeProjects) {
    if (pr.workspacePageId) {
      addEdge(`project:${pr.id}`, `page:${pr.workspacePageId}`, 'project');
    }
  }

  return { nodes: Array.from(nodesMap.values()), edges };
}

// ============================================================
// PHASE 8: ADVANCED PROJECT MANAGEMENT (DEPENDENCIES & EFFORT)
// ============================================================

export function isTaskBlocked(
  task: Task,
  allTasks: Task[]
): { blocked: boolean; blockers: Task[] } {
  const depIds = task.dependsOnIds ?? [];
  if (depIds.length === 0) return { blocked: false, blockers: [] };
  const byId = new Map<string, Task>();
  for (const t of allTasks) byId.set(t.id, t);

  const blockers: Task[] = [];
  for (const id of depIds) {
    if (id === task.id) continue;
    const dep = byId.get(id);
    if (dep && !dep.archived && dep.status !== 'Completed') {
      blockers.push(dep);
    }
  }
  return { blocked: blockers.length > 0, blockers };
}

export function computeProjectEffortSummary(
  project: Project,
  projectTasks: Task[]
): {
  totalTasks: number;
  completedTasks: number;
  blockedTasks: number;
  progressPct: number;
  estimatedHours: number;
  actualHours: number;
} {
  const active = projectTasks.filter((t) => !t.archived);
  const completedTasks = active.filter((t) => t.status === 'Completed').length;
  const blockedTasks = active.filter((t) => isTaskBlocked(t, active).blocked).length;

  const milestones = project.milestones ?? [];
  const totalMilestones = milestones.length;
  const doneMilestones = milestones.filter((m) => m.completed).length;

  const totalUnits = active.length + totalMilestones;
  const doneUnits = completedTasks + doneMilestones;
  const progressPct =
    project.status === 'Completed'
      ? 100
      : totalUnits > 0
        ? Math.round((doneUnits / totalUnits) * 100)
        : 0;

  const taskEstHours = active.reduce((s, t) => s + (t.estimatedMinutes || 0), 0) / 60;
  const taskActHours = active.reduce((s, t) => s + (t.actualMinutes || 0), 0) / 60;

  return {
    totalTasks: active.length,
    completedTasks,
    blockedTasks,
    progressPct,
    estimatedHours: Number(((project.estimatedHours ?? 0) > 0 ? (project.estimatedHours ?? 0) : taskEstHours).toFixed(1)),
    actualHours: Number(((project.actualHours ?? 0) > 0 ? (project.actualHours ?? 0) : taskActHours).toFixed(1)),
  };
}

// ============================================================
// PHASE 9: FORMS VALIDATION, DATABASE MAPPING & CSV EXPORT
// ============================================================

export function validateFormSubmission(
  fields: FormFieldSchema[],
  values: Record<string, unknown>
): { valid: boolean; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  for (const field of fields) {
    const val = values[field.id];
    const isEmpty =
      val === undefined ||
      val === null ||
      val === '' ||
      (Array.isArray(val) && val.length === 0) ||
      (field.type === 'checkbox' && field.required && val !== true);

    if (field.required && isEmpty) {
      errors[field.id] = `${field.label} is required.`;
      continue;
    }
    if (!isEmpty && field.type === 'email') {
      const str = String(val).trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str)) {
        errors[field.id] = 'Enter a valid email address.';
      }
    }
    if (!isEmpty && field.type === 'number') {
      const n = Number(val);
      if (!Number.isFinite(n)) {
        errors[field.id] = 'Enter a valid number.';
      }
    }
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export function mapFormSubmissionToDatabaseValues(
  fields: FormFieldSchema[],
  values: Record<string, unknown>,
  dbProperties: DatabaseProperty[]
): Record<string, DatabaseCellValue> {
  const mapped: Record<string, DatabaseCellValue> = {};
  const propById = new Map<string, DatabaseProperty>();
  for (const p of dbProperties) propById.set(p.id, p);

  for (const field of fields) {
    if (!field.targetPropertyId) continue;
    const prop = propById.get(field.targetPropertyId);
    if (!prop) continue;
    const raw = values[field.id];
    if (raw === undefined || raw === null) continue;

    if (field.type === 'file') {
      const fileLabel =
        typeof raw === 'object' && raw !== null && 'name' in raw
          ? String((raw as { name: string }).name)
          : String(raw);
      mapped[prop.id] = fileLabel ? [fileLabel] : [];
    } else if (prop.type === 'multi_select' || prop.type === 'files') {
      mapped[prop.id] = Array.isArray(raw) ? raw.map(String) : [String(raw)].filter(Boolean);
    } else {
      mapped[prop.id] = coerceCellValue(prop.type, raw);
    }
  }
  return mapped;
}

function escapeCsvCell(raw: unknown): string {
  let str = '';
  if (raw === null || raw === undefined) str = '';
  else if (Array.isArray(raw)) str = raw.join('; ');
  else if (typeof raw === 'object' && 'name' in (raw as Record<string, unknown>)) {
    str = String((raw as { name: unknown }).name ?? '');
  } else if (typeof raw === 'object') {
    str = JSON.stringify(raw);
  } else {
    str = String(raw);
  }
  // Neutralize formula injection in spreadsheet tools
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportSubmissionsToCsv(
  fields: FormFieldSchema[],
  submissions: FormSubmission[]
): string {
  const headers = ['Submission ID', 'Submitted At', ...fields.map((f) => f.label)];
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const sub of submissions) {
    const row = [
      sub.id,
      sub.submittedAtIso,
      ...fields.map((f) => sub.values[f.id]),
    ];
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return lines.join('\n');
}

// ============================================================
// PHASE 10: AUTOMATION CONDITIONS & INFINITE LOOP GUARD
// ============================================================

export function matchesAutomationConditions(
  conditions: AutomationCondition[],
  payload: Record<string, unknown>
): boolean {
  if (!conditions || conditions.length === 0) return true;
  for (const cond of conditions) {
    const raw = payload[cond.field];
    const strVal = raw === null || raw === undefined ? '' : String(raw).trim();
    const target = (cond.value ?? '').trim();

    switch (cond.operator) {
      case 'is_empty':
        if (strVal !== '') return false;
        break;
      case 'is_not_empty':
        if (strVal === '') return false;
        break;
      case 'equals':
        if (strVal.toLowerCase() !== target.toLowerCase()) return false;
        break;
      case 'not_equals':
        if (strVal.toLowerCase() === target.toLowerCase()) return false;
        break;
      case 'contains':
        if (!strVal.toLowerCase().includes(target.toLowerCase())) return false;
        break;
      case 'gt': {
        const a = Number(raw);
        const b = Number(target);
        if (!Number.isFinite(a) || !Number.isFinite(b) || !(a > b)) return false;
        break;
      }
      case 'lt': {
        const a = Number(raw);
        const b = Number(target);
        if (!Number.isFinite(a) || !Number.isFinite(b) || !(a < b)) return false;
        break;
      }
      default:
        break;
    }
  }
  return true;
}

export function shouldSkipAutomationForLoop(
  ruleId: string,
  sourceEventId: string,
  visitedKeys: Set<string>,
  depth: number
): boolean {
  if (depth > 0) return true;
  if (!sourceEventId) return false;
  const key = `${ruleId}::${sourceEventId}`;
  if (visitedKeys.has(key)) return true;
  visitedKeys.add(key);
  if (visitedKeys.size > 500) {
    const first = visitedKeys.values().next().value;
    if (first) visitedKeys.delete(first);
  }
  return false;
}

// ============================================================
// PHASE 11: MARKDOWN / DRAFT TO TIPTAP JSON HELPERS
// ============================================================

export function markdownToTipTapNodes(markdownText: string): TipTapJsonNode[] {
  const lines = markdownText.replace(/\r\n/g, '\n').split('\n');
  const nodes: TipTapJsonNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trimEnd();
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      nodes.push({ type: 'horizontalRule' });
      i++;
      continue;
    }

    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      nodes.push({
        type: 'heading',
        attrs: { level: headingMatch[1].length },
        content: [{ type: 'text', text: headingMatch[2].trim().slice(0, 1000) }],
      });
      i++;
      continue;
    }

    if (trimmed.startsWith('> ')) {
      nodes.push({
        type: 'blockquote',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: trimmed.slice(2).trim().slice(0, 4000) }],
          },
        ],
      });
      i++;
      continue;
    }

    if (/^[-*]\s+\[( |x|X)\]\s+/.test(trimmed)) {
      const taskItems: TipTapJsonNode[] = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        const tm = /^[-*]\s+\[( |x|X)\]\s+(.+)$/.exec(cur);
        if (!tm) break;
        taskItems.push({
          type: 'taskItem',
          attrs: { checked: tm[1].toLowerCase() === 'x' },
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: tm[2].trim().slice(0, 1500) }],
            },
          ],
        });
        i++;
      }
      if (taskItems.length > 0) {
        nodes.push({ type: 'taskList', content: taskItems });
        continue;
      }
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const listItems: TipTapJsonNode[] = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        const lm = /^[-*]\s+(.+)$/.exec(cur);
        if (!lm || /^[-*]\s+\[( |x|X)\]\s+/.test(cur)) break;
        listItems.push({
          type: 'listItem',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: lm[1].trim().slice(0, 1500) }],
            },
          ],
        });
        i++;
      }
      if (listItems.length > 0) {
        nodes.push({ type: 'bulletList', content: listItems });
        continue;
      }
    }

    nodes.push({
      type: 'paragraph',
      content: [{ type: 'text', text: trimmed.slice(0, 4000) }],
    });
    i++;
  }

  return nodes.length > 0 ? nodes : [{ type: 'paragraph' }];
}

export function buildTipTapDocFromMarkdown(markdownText: string): string {
  return JSON.stringify({
    type: 'doc',
    content: markdownToTipTapNodes(markdownText),
  });
}

export function mergeTipTapDocContent(
  existingContentJson: string,
  draftMarkdown: string,
  mode: 'append' | 'replace'
): string {
  const newNodes = markdownToTipTapNodes(draftMarkdown);
  if (mode === 'replace') {
    return JSON.stringify({ type: 'doc', content: newNodes });
  }
  const existingDoc = safeParseTipTapDoc(existingContentJson);
  const baseNodes = Array.isArray(existingDoc.content) ? [...existingDoc.content] : [];
  const hasVisibleContent = baseNodes.some((n) => extractNodeText(n).trim().length > 0);
  const merged = hasVisibleContent
    ? [...baseNodes, { type: 'horizontalRule' }, ...newNodes]
    : newNodes;
  return JSON.stringify({ type: 'doc', content: merged });
}

// ============================================================
// PHASE 12: NOTES PROMOTION & JOURNAL SYNTHESIS HELPERS
// ============================================================

import type { JournalEntry } from '../types/lifeos';

export function buildNoteMarkdownForWorkspace(note: {
  title: string;
  folder?: string;
  tags?: string[];
  content: string;
}): string {
  const parts: string[] = [];
  const metaParts: string[] = [];
  if (note.folder?.trim()) metaParts.push(`Folder: ${note.folder.trim()}`);
  if (note.tags && note.tags.length > 0) {
    metaParts.push(`Tags: ${note.tags.map((t) => `#${t.trim()}`).filter((t) => t.length > 1).join(' ')}`);
  }
  if (metaParts.length > 0) {
    parts.push(`> ${metaParts.join(' · ')}`);
  }
  const body = (note.content || '').trim();
  if (body) {
    parts.push(body);
  }
  return parts.join('\n\n') || note.title.trim() || 'Untitled Page';
}

export function buildJournalSynthesisInput(
  entries: JournalEntry[],
  maxEntries = 10
): {
  pageTitle: string;
  pageContent: string;
  entryCount: number;
  moodCounts: Record<JournalEntry['mood'], number>;
} {
  const moodCounts: Record<JournalEntry['mood'], number> = {
    great: 0,
    good: 0,
    neutral: 0,
    low: 0,
    stressed: 0,
  };

  const recent = [...entries]
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
    .slice(0, Math.max(1, maxEntries));

  for (const e of recent) {
    if (e.mood in moodCounts) {
      moodCounts[e.mood] += 1;
    }
  }

  const lines = recent.map((e) => {
    const header = `## ${e.dateKey} (${e.mood})${e.title ? ` — ${e.title}` : ''}`;
    const chunks = [header, `- Highlight: ${e.highlight}`];
    if (e.challenge) chunks.push(`- Challenge: ${e.challenge}`);
    if (e.lesson) chunks.push(`- Lesson: ${e.lesson}`);
    if (e.freeform) chunks.push(`- Notes: ${e.freeform.slice(0, 400)}`);
    return chunks.join('\n');
  });

  const dateSpan =
    recent.length > 1
      ? `${recent[recent.length - 1].dateKey} to ${recent[0].dateKey}`
      : recent[0]?.dateKey || 'Recent';

  return {
    pageTitle: `Journal Reflection Synthesis (${dateSpan})`,
    pageContent: lines.join('\n\n'),
    entryCount: recent.length,
    moodCounts,
  };
}
