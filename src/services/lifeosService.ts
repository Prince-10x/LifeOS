import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { DashboardLayout, DashboardWidgetConfig, ModuleId, UserPreferences, UserProfile } from '../types/lifeos';
import { stripUndefined } from '../utils/lifeosLogic';

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export const ALL_MODULES: ModuleId[] = [
  'dashboard',
  'workspace',
  'databases',
  'knowledge',
  'forms',
  'automations',
  'my-day',
  'habits',
  'discover-habits',
  'goals',
  'discover-goals',
  'tasks',
  'projects',
  'calendar',
  'routines',
  'focus',
  'fitness',
  'learning',
  'finance',
  'notes',
  'journal',
  'ai-assistant',
  'daily-briefing',
  'analytics',
  'notifications',
  'settings',
];

export const DEFAULT_WIDGETS: DashboardWidgetConfig[] = [
  { id: 'w_daily', type: 'daily-overview', title: 'Daily Overview', visible: true, size: 'large', order: 0 },
  { id: 'w_priorities', type: 'top-priorities', title: 'Top 3 Priorities', visible: true, size: 'medium', order: 1 },
  { id: 'w_habits', type: 'habit-overview', title: 'Habit Consistency', visible: true, size: 'medium', order: 2 },
  { id: 'w_briefing', type: 'ai-briefing', title: 'AI Daily Briefing', visible: true, size: 'medium', order: 3 },
  { id: 'w_goals', type: 'goals-projects', title: 'Goals & Projects', visible: true, size: 'medium', order: 4 },
  { id: 'w_focus', type: 'focus-productivity', title: 'Focus & Productivity', visible: true, size: 'small', order: 5 },
  { id: 'w_schedule', type: 'today-schedule', title: "Today's Schedule", visible: true, size: 'small', order: 6 },
  { id: 'w_finance', type: 'finance-summary', title: 'Finance Summary', visible: true, size: 'small', order: 7 },
  { id: 'w_notes', type: 'recent-notes', title: 'Recent Notes', visible: true, size: 'small', order: 8 },
];

export function createDefaultPreferences(uid: string): UserPreferences {
  return {
    ownerId: uid,
    theme: 'light',
    accentColor: '#2446F5',
    density: 'comfortable',
    fontSize: 'medium',
    cardStyle: 'bordered',
    enabledModules: ALL_MODULES,
    customCategories: ['Work', 'Personal', 'Study', 'Fitness', 'Health', 'Finance'],
    customTags: ['priority', 'deep-work', 'errand', 'review'],
    assistantName: 'LifeOS Assistant',
    assistantPersonality: 'Calm, structured, practical, and encouraging.',
    aiModel: 'gemini-4-hydrogen',
    aiConfirmActions: true,
    newsTopics: ['AI', 'Technology', 'Productivity', 'Programming'],
    defaultView: 'dashboard',
  };
}

export async function initializeUserWorkspace(
  uid: string,
  email: string,
  displayName: string
): Promise<void> {
  const userRef = doc(db, 'users', uid);
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) return;

    const batch = writeBatch(db);
    batch.set(userRef, {
      uid,
      email: email || '',
      displayName: (displayName || email || 'LifeOS Owner').slice(0, 120),
      bio: '',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const prefRef = doc(db, 'users', uid, 'preferences', 'default');
    batch.set(prefRef, {
      ...createDefaultPreferences(uid),
      updatedAt: serverTimestamp(),
    });

    const layoutRef = doc(db, 'users', uid, 'dashboard_layouts', 'default');
    batch.set(layoutRef, {
      ownerId: uid,
      name: 'Default Command Center',
      isDefault: true,
      widgets: DEFAULT_WIDGETS,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      onData(snap.exists() ? (snap.data() as UserProfile) : null);
    },
    (err) => handleFirestoreError(err, OperationType.GET, path)
  );
}

export function subscribeUserCollection<T extends { id: string }>(
  uid: string,
  collectionName: string,
  maxDocs: number,
  onData: (items: T[]) => void
): Unsubscribe {
  const path = `users/${uid}/${collectionName}`;
  const q = query(
    collection(db, 'users', uid, collectionName),
    where('ownerId', '==', uid),
    limit(maxDocs)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) }) as T);
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function updateUserProfileRecord(
  uid: string,
  updates: Partial<Pick<UserProfile, 'displayName' | 'email' | 'bio' | 'timezone'>>
) {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...stripUndefined(updates),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function saveUserPreferences(uid: string, prefs: Partial<UserPreferences>) {
  const path = `users/${uid}/preferences/default`;
  try {
    await updateDoc(doc(db, 'users', uid, 'preferences', 'default'), {
      ...stripUndefined(prefs as Record<string, unknown>),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    // If preferences/default was deleted, recreate safely
    try {
      await setDoc(doc(db, 'users', uid, 'preferences', 'default'), {
        ...createDefaultPreferences(uid),
        ...stripUndefined(prefs as Record<string, unknown>),
        ownerId: uid,
        updatedAt: serverTimestamp(),
      });
    } catch (innerErr) {
      handleFirestoreError(innerErr ?? err, OperationType.WRITE, path);
    }
  }
}

export async function createRecord<T extends Record<string, unknown>>(
  uid: string,
  collectionName: string,
  id: string,
  data: T,
  options: { hasUpdatedAt?: boolean } = { hasUpdatedAt: true }
): Promise<string> {
  const cleanId = id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const path = `users/${uid}/${collectionName}/${cleanId}`;
  try {
    const payload: Record<string, unknown> = {
      ...stripUndefined(data),
      ownerId: uid,
      createdAt: serverTimestamp(),
    };
    if (options.hasUpdatedAt !== false) {
      payload.updatedAt = serverTimestamp();
    }
    await setDoc(doc(db, 'users', uid, collectionName, cleanId), payload);
    return cleanId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateRecord<T extends Record<string, unknown>>(
  uid: string,
  collectionName: string,
  id: string,
  updates: T,
  options: { includeUpdatedAt?: boolean } = { includeUpdatedAt: true }
): Promise<void> {
  const path = `users/${uid}/${collectionName}/${id}`;
  try {
    const payload: Record<string, unknown> = {
      ...stripUndefined(updates),
    };
    if (options.includeUpdatedAt !== false) {
      payload.updatedAt = serverTimestamp();
    }
    await updateDoc(doc(db, 'users', uid, collectionName, id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteRecord(uid: string, collectionName: string, id: string): Promise<void> {
  const path = `users/${uid}/${collectionName}/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, collectionName, id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export const EXPORTABLE_COLLECTIONS = [
  'preferences',
  'dashboard_layouts',
  'habits',
  'habit_logs',
  'favourite_habits',
  'goals',
  'tasks',
  'projects',
  'calendar_events',
  'routines',
  'routine_logs',
  'focus_sessions',
  'fitness_workouts',
  'learning_subjects',
  'learning_sessions',
  'transactions',
  'budgets',
  'notes',
  'journal_entries',
  'notifications',
  'daily_briefings',
  'ai_conversations',
  'ai_messages',
  'ai_action_logs',
  'workspaces',
  'workspace_pages',
  'page_versions',
  'page_comments',
  'databases',
  'database_properties',
  'database_views',
  'database_records',
  'database_templates',
  'custom_forms',
  'form_submissions',
  'automations',
  'automation_logs',
] as const;

export async function exportAllUserData(uid: string): Promise<Record<string, unknown>> {
  const result: Record<string, unknown> = { exportedAt: new Date().toISOString(), uid };
  const userSnap = await getDoc(doc(db, 'users', uid));
  result.profile = userSnap.exists() ? userSnap.data() : null;

  for (const colName of EXPORTABLE_COLLECTIONS) {
    const q = query(collection(db, 'users', uid, colName), where('ownerId', '==', uid), limit(500));
    const snap = await getDocs(q);
    result[colName] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }
  return result;
}

export async function deleteCollectionRecords(uid: string, collectionName: string): Promise<number> {
  const q = query(collection(db, 'users', uid, collectionName), where('ownerId', '==', uid), limit(500));
  const snap = await getDocs(q);
  let count = 0;
  for (const d of snap.docs) {
    await deleteDoc(d.ref);
    count += 1;
  }
  return count;
}

export async function saveDashboardLayout(uid: string, layout: Omit<DashboardLayout, 'ownerId'>): Promise<void> {
  const existing = await getDoc(doc(db, 'users', uid, 'dashboard_layouts', layout.id));
  if (existing.exists()) {
    await updateRecord(uid, 'dashboard_layouts', layout.id, {
      name: layout.name,
      isDefault: layout.isDefault,
      widgets: layout.widgets,
    });
  } else {
    await createRecord(uid, 'dashboard_layouts', layout.id, {
      name: layout.name,
      isDefault: layout.isDefault,
      widgets: layout.widgets,
    });
  }
}
