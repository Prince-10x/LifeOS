import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  Unsubscribe,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { createRecord, deleteRecord, makeId, updateRecord } from './lifeosService';
import type {
  CustomDatabase,
  DatabaseCellValue,
  DatabaseProperty,
  DatabaseRecord,
  DatabaseStarterBlueprint,
  DatabaseTemplate,
  DatabaseView,
  PageComment,
  PageVersion,
  Workspace,
  WorkspacePage,
} from '../types/workspace';
import {
  collectDescendantIds,
  countWordsFromText,
  EMPTY_TIPTAP_DOC_JSON,
  jsonToPlainText,
} from '../utils/workspaceLogic';

function subscribeByField<T extends { id: string }>(
  uid: string,
  collectionName: string,
  filterField: string | null,
  filterValue: string | null,
  maxDocs: number,
  onData: (items: T[]) => void
): Unsubscribe {
  const path = `users/${uid}/${collectionName}`;
  const colRef = collection(db, 'users', uid, collectionName);
  const constraints = [where('ownerId', '==', uid)];
  if (filterField && filterValue) {
    constraints.push(where(filterField, '==', filterValue));
  }
  const q = query(colRef, ...constraints, limit(maxDocs));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) }) as T);
      onData(rows);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

// ============================================================
// WORKSPACES & PAGES
// ============================================================

export function subscribeWorkspaces(uid: string, onData: (items: Workspace[]) => void): Unsubscribe {
  return subscribeByField<Workspace>(uid, 'workspaces', null, null, 30, onData);
}

export function subscribeWorkspacePages(uid: string, onData: (items: WorkspacePage[]) => void): Unsubscribe {
  return subscribeByField<WorkspacePage>(uid, 'workspace_pages', null, null, 350, onData);
}

export function subscribePageVersions(
  uid: string,
  pageId: string,
  onData: (items: PageVersion[]) => void
): Unsubscribe {
  return subscribeByField<PageVersion>(uid, 'page_versions', 'pageId', pageId, 40, onData);
}

export function subscribePageComments(
  uid: string,
  pageId: string,
  onData: (items: PageComment[]) => void
): Unsubscribe {
  return subscribeByField<PageComment>(uid, 'page_comments', 'pageId', pageId, 100, onData);
}

/**
 * Ensures the owner has at least one Workspace and an initial Home Page when opening Workspace for the first time.
 */
export async function ensureDefaultWorkspace(
  uid: string,
  existingWorkspaces: Workspace[]
): Promise<string | null> {
  if (existingWorkspaces.length > 0) return existingWorkspaces[0].id;

  const checkSnap = await getDocs(
    query(collection(db, 'users', uid, 'workspaces'), where('ownerId', '==', uid), limit(1))
  );
  if (!checkSnap.empty) {
    return checkSnap.docs[0].id;
  }

  const wsId = makeId('ws');
  const pageId = makeId('pg');
  const initialDoc = JSON.stringify({
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 1 },
        content: [{ type: 'text', text: 'Personal Workspace Home' }],
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Welcome to your customizable workspace. Type / to insert headings, checklists, toggles, columns, callouts, math equations, code blocks, media embeds, or inline custom databases.',
          },
        ],
      },
    ],
  });

  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid, 'workspaces', wsId), {
    ownerId: uid,
    name: 'Personal OS',
    icon: 'layers',
    description: 'Primary personal knowledge base, notes, and custom systems.',
    defaultPageId: pageId,
    isDefault: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', uid, 'workspace_pages', pageId), {
    ownerId: uid,
    workspaceId: wsId,
    parentId: null,
    title: 'Home',
    icon: 'home',
    coverUrl: 'gradient:marigold',
    contentJson: initialDoc,
    plainText: jsonToPlainText(initialDoc),
    wordCount: countWordsFromText(jsonToPlainText(initialDoc)),
    order: 0,
    isFavorite: true,
    isPrivate: false,
    isArchived: false,
    isDeleted: false,
    fullWidth: false,
    focusModeDefault: false,
    lastVisitedAtIso: new Date().toISOString(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
  return wsId;
}

export async function createWorkspace(
  uid: string,
  name: string,
  icon = 'layers',
  description = ''
): Promise<string> {
  const wsId = makeId('ws');
  const firstPageId = makeId('pg');
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid, 'workspaces', wsId), {
    ownerId: uid,
    name: name.trim().slice(0, 120) || 'Untitled Workspace',
    icon,
    description: description.slice(0, 500),
    defaultPageId: firstPageId,
    isDefault: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', uid, 'workspace_pages', firstPageId), {
    ownerId: uid,
    workspaceId: wsId,
    parentId: null,
    title: 'Workspace Overview',
    icon: 'file',
    coverUrl: '',
    contentJson: EMPTY_TIPTAP_DOC_JSON,
    plainText: '',
    wordCount: 0,
    order: 0,
    isFavorite: false,
    isPrivate: false,
    isArchived: false,
    isDeleted: false,
    fullWidth: false,
    lastVisitedAtIso: new Date().toISOString(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
  return wsId;
}

export async function createWorkspacePage(
  uid: string,
  params: {
    workspaceId: string;
    parentId?: string | null;
    title?: string;
    icon?: string;
    coverUrl?: string;
    contentJson?: string;
    order?: number;
    isPrivate?: boolean;
    fullWidth?: boolean;
    tags?: string[];
  }
): Promise<string> {
  const pageId = makeId('pg');
  const contentJson = params.contentJson || EMPTY_TIPTAP_DOC_JSON;
  const plainText = jsonToPlainText(contentJson);
  const cleanTags = Array.isArray(params.tags)
    ? params.tags.map((t) => String(t).trim().slice(0, 50)).filter(Boolean).slice(0, 25)
    : undefined;
  await createRecord(uid, 'workspace_pages', pageId, {
    workspaceId: params.workspaceId,
    parentId: params.parentId ?? null,
    title: (params.title || 'Untitled').slice(0, 240),
    icon: params.icon || 'file',
    coverUrl: params.coverUrl || '',
    contentJson,
    plainText,
    wordCount: countWordsFromText(plainText),
    order: params.order ?? 0,
    isFavorite: false,
    isPrivate: Boolean(params.isPrivate),
    isArchived: false,
    isDeleted: false,
    fullWidth: Boolean(params.fullWidth),
    focusModeDefault: false,
    lastVisitedAtIso: new Date().toISOString(),
    ...(cleanTags && cleanTags.length > 0 ? { tags: cleanTags } : {}),
  });
  return pageId;
}

export async function duplicateWorkspacePage(
  uid: string,
  source: WorkspacePage,
  nextOrder: number
): Promise<string> {
  return createWorkspacePage(uid, {
    workspaceId: source.workspaceId,
    parentId: source.parentId ?? null,
    title: `${source.title} (Copy)`,
    icon: source.icon,
    coverUrl: source.coverUrl,
    contentJson: source.contentJson,
    order: nextOrder,
    isPrivate: source.isPrivate,
    fullWidth: source.fullWidth,
  });
}

export async function softDeletePageTree(
  uid: string,
  allPages: WorkspacePage[],
  rootPageId: string
): Promise<void> {
  const ids = collectDescendantIds(allPages, rootPageId);
  const batch = writeBatch(db);
  const nowIso = new Date().toISOString();
  for (const id of ids) {
    batch.update(doc(db, 'users', uid, 'workspace_pages', id), {
      isDeleted: true,
      deletedAtIso: nowIso,
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
}

export async function restorePageTree(
  uid: string,
  allPages: WorkspacePage[],
  rootPageId: string
): Promise<void> {
  const ids = collectDescendantIds(allPages, rootPageId);
  const batch = writeBatch(db);
  for (const id of ids) {
    batch.update(doc(db, 'users', uid, 'workspace_pages', id), {
      isDeleted: false,
      isArchived: false,
      deletedAtIso: null,
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
}

export async function permanentlyDeletePageTree(
  uid: string,
  allPages: WorkspacePage[],
  rootPageId: string
): Promise<void> {
  const ids = collectDescendantIds(allPages, rootPageId);
  const batch = writeBatch(db);
  for (const id of ids) {
    batch.delete(doc(db, 'users', uid, 'workspace_pages', id));
  }
  await batch.commit();
}

export async function savePageSnapshot(
  uid: string,
  page: WorkspacePage,
  summary = 'Manual snapshot'
): Promise<string> {
  const verId = makeId('ver');
  await createRecord(
    uid,
    'page_versions',
    verId,
    {
      pageId: page.id,
      title: page.title,
      contentJson: page.contentJson,
      wordCount: page.wordCount ?? countWordsFromText(jsonToPlainText(page.contentJson)),
      summary: summary.slice(0, 240),
      createdAtIso: new Date().toISOString(),
    },
    { hasUpdatedAt: false }
  );
  return verId;
}

export async function addPageComment(
  uid: string,
  pageId: string,
  content: string,
  authorName: string,
  blockId?: string
): Promise<string> {
  const commentId = makeId('cmt');
  await createRecord(uid, 'page_comments', commentId, {
    pageId,
    blockId: blockId || '',
    content: content.trim().slice(0, 4000),
    authorName: authorName.trim().slice(0, 120) || 'Owner',
    resolved: false,
  });
  return commentId;
}

// ============================================================
// CUSTOM DATABASES (ALL 20 PROPERTY TYPES)
// ============================================================

export function subscribeDatabases(uid: string, onData: (items: CustomDatabase[]) => void): Unsubscribe {
  return subscribeByField<CustomDatabase>(uid, 'databases', null, null, 150, onData);
}

export function subscribeDatabaseProperties(
  uid: string,
  databaseId: string,
  onData: (items: DatabaseProperty[]) => void
): Unsubscribe {
  return subscribeByField<DatabaseProperty>(uid, 'database_properties', 'databaseId', databaseId, 100, onData);
}

export function subscribeDatabaseViews(
  uid: string,
  databaseId: string,
  onData: (items: DatabaseView[]) => void
): Unsubscribe {
  return subscribeByField<DatabaseView>(uid, 'database_views', 'databaseId', databaseId, 40, onData);
}

export function subscribeDatabaseRecords(
  uid: string,
  databaseId: string,
  onData: (items: DatabaseRecord[]) => void
): Unsubscribe {
  return subscribeByField<DatabaseRecord>(uid, 'database_records', 'databaseId', databaseId, 400, onData);
}

export function subscribeDatabaseTemplates(
  uid: string,
  databaseId: string,
  onData: (items: DatabaseTemplate[]) => void
): Unsubscribe {
  return subscribeByField<DatabaseTemplate>(uid, 'database_templates', 'databaseId', databaseId, 40, onData);
}

export async function createCustomDatabase(
  uid: string,
  params: {
    workspaceId: string;
    name: string;
    icon?: string;
    description?: string;
    isInline?: boolean;
    pageId?: string | null;
    blueprint?: DatabaseStarterBlueprint | null;
  }
): Promise<string> {
  const dbId = makeId('cdb');
  const viewId = makeId('dbv');
  const batch = writeBatch(db);

  batch.set(doc(db, 'users', uid, 'databases', dbId), {
    ownerId: uid,
    workspaceId: params.workspaceId,
    pageId: params.pageId ?? null,
    name: (params.name || 'Untitled Database').trim().slice(0, 160),
    icon: params.icon || params.blueprint?.icon || 'database',
    description: (params.description || params.blueprint?.description || '').slice(0, 800),
    isInline: Boolean(params.isInline),
    isFavorite: false,
    isArchived: false,
    isDeleted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const propDefs = params.blueprint?.properties ?? [
    { name: 'Name', type: 'title' as const, order: 0, width: 240, visible: true },
    {
      name: 'Status',
      type: 'status' as const,
      order: 1,
      width: 140,
      visible: true,
      config: {
        options: [
          { id: 'opt_todo', label: 'To Do', color: 'slate' as const },
          { id: 'opt_doing', label: 'In Progress', color: 'blue' as const },
          { id: 'opt_done', label: 'Done', color: 'emerald' as const },
        ],
      },
    },
    { name: 'Date', type: 'date' as const, order: 2, width: 140, visible: true },
  ];

  let groupById: string | null = null;
  let datePropId: string | null = null;

  for (const p of propDefs) {
    const propId = makeId('prop');
    if (!groupById && (p.type === 'status' || p.type === 'select')) groupById = propId;
    if (!datePropId && (p.type === 'date' || p.type === 'date_range')) datePropId = propId;
    batch.set(doc(db, 'users', uid, 'database_properties', propId), {
      ownerId: uid,
      databaseId: dbId,
      name: p.name,
      type: p.type,
      order: p.order,
      width: p.width,
      visible: p.visible,
      ...(p.config ? { config: p.config } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'users', uid, 'database_views', viewId), {
    ownerId: uid,
    databaseId: dbId,
    name: 'All Records',
    layout: params.blueprint?.defaultViewLayout || 'table',
    order: 0,
    rowHeight: 'normal',
    groupByPropertyId: groupById,
    datePropertyId: datePropId,
    hiddenPropertyIds: [],
    filters: [],
    sorts: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
  return dbId;
}

export async function createDatabaseRecord(
  uid: string,
  databaseId: string,
  values: Record<string, DatabaseCellValue>,
  order: number,
  notesJson?: string
): Promise<string> {
  const recId = makeId('rec');
  const nowIso = new Date().toISOString();
  await createRecord(uid, 'database_records', recId, {
    databaseId,
    order,
    values,
    notesJson: notesJson || EMPTY_TIPTAP_DOC_JSON,
    isArchived: false,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  });
  return recId;
}

export async function updateDatabaseRecordCell(
  uid: string,
  record: DatabaseRecord,
  propertyId: string,
  value: DatabaseCellValue
): Promise<void> {
  const nextValues = { ...record.values, [propertyId]: value };
  await updateRecord(uid, 'database_records', record.id, {
    values: nextValues,
    updatedAtIso: new Date().toISOString(),
  });
}

export async function duplicateDatabaseRecord(
  uid: string,
  record: DatabaseRecord,
  titlePropId: string | undefined,
  nextOrder: number
): Promise<string> {
  const cloned = { ...record.values };
  if (titlePropId && typeof cloned[titlePropId] === 'string') {
    cloned[titlePropId] = `${cloned[titlePropId]} (Copy)`;
  }
  return createDatabaseRecord(uid, record.databaseId, cloned, nextOrder, record.notesJson);
}

export async function deleteDatabaseCascade(uid: string, databaseId: string): Promise<void> {
  const subCols = [
    'database_properties',
    'database_views',
    'database_records',
    'database_templates',
  ];
  const batch = writeBatch(db);
  for (const col of subCols) {
    const snap = await getDocs(
      query(
        collection(db, 'users', uid, col),
        where('ownerId', '==', uid),
        where('databaseId', '==', databaseId),
        limit(400)
      )
    );
    for (const d of snap.docs) {
      batch.delete(d.ref);
    }
  }
  batch.delete(doc(db, 'users', uid, 'databases', databaseId));
  await batch.commit();
}

export async function duplicateCustomDatabase(
  uid: string,
  source: CustomDatabase,
  properties: DatabaseProperty[],
  views: DatabaseView[]
): Promise<string> {
  const newDbId = makeId('cdb');
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid, 'databases', newDbId), {
    ownerId: uid,
    workspaceId: source.workspaceId,
    pageId: null,
    name: `${source.name} (Copy)`,
    icon: source.icon,
    description: source.description || '',
    isInline: false,
    isFavorite: false,
    isArchived: false,
    isDeleted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const propIdMap = new Map<string, string>();
  for (const p of properties) {
    const nextPropId = makeId('prop');
    propIdMap.set(p.id, nextPropId);
    batch.set(doc(db, 'users', uid, 'database_properties', nextPropId), {
      ownerId: uid,
      databaseId: newDbId,
      name: p.name,
      type: p.type,
      order: p.order,
      width: p.width,
      visible: p.visible,
      ...(p.config ? { config: p.config } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const v of views) {
    const nextViewId = makeId('dbv');
    batch.set(doc(db, 'users', uid, 'database_views', nextViewId), {
      ownerId: uid,
      databaseId: newDbId,
      name: v.name,
      layout: v.layout,
      order: v.order,
      rowHeight: v.rowHeight,
      groupByPropertyId: v.groupByPropertyId ? propIdMap.get(v.groupByPropertyId) ?? null : null,
      datePropertyId: v.datePropertyId ? propIdMap.get(v.datePropertyId) ?? null : null,
      hiddenPropertyIds: [],
      filters: [],
      sorts: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
  return newDbId;
}

export async function fetchLinkedDatabaseRecords(
  uid: string,
  databaseId: string
): Promise<{ properties: DatabaseProperty[]; records: DatabaseRecord[] }> {
  const [propSnap, recSnap] = await Promise.all([
    getDocs(
      query(
        collection(db, 'users', uid, 'database_properties'),
        where('ownerId', '==', uid),
        where('databaseId', '==', databaseId),
        limit(100)
      )
    ),
    getDocs(
      query(
        collection(db, 'users', uid, 'database_records'),
        where('ownerId', '==', uid),
        where('databaseId', '==', databaseId),
        limit(250)
      )
    ),
  ]);
  return {
    properties: propSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DatabaseProperty, 'id'>) })),
    records: recSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DatabaseRecord, 'id'>) })),
  };
}

export { deleteRecord, makeId, updateRecord };
