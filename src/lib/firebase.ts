import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  User,
  getAuth,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Firestore,
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  limit,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  CalculatedResult,
  EntriesMap,
  MachineCatalogMap,
  MachineConfig,
  MaterialTuple,
  PalletType,
  ProductionHistoryRecord,
  ShiftType,
  WORKSPACE_ID,
  hasProducts,
} from './productionData';

const app = initializeApp(firebaseConfig);

function createDb(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    // Fallback if persistent IndexedDB cache is unavailable (e.g. strict private browsing)
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createDb();
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

// --- Pilot Profile (/users/{uid}) ---
export async function savePilotProfileToCloud(
  uid: string,
  pilotName: string
): Promise<void> {
  const cleanName = pilotName.trim().slice(0, 80);
  if (!cleanName) throw new Error('Le nom du pilote est requis.');
  const path = `users/${uid}`;
  try {
    await setDoc(doc(db, 'users', uid), {
      ownerId: uid,
      pilotName: cleanName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribePilotProfile(
  uid: string,
  onData: (pilotName: string | null) => void,
  onError: (err: Error) => void
): () => void {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData(typeof d?.pilotName === 'string' && d.pilotName.trim() ? d.pilotName.trim() : null);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

// --- Firestore-safe serialization for nested material tuples ---
interface SerializedMaterial {
  code: string;
  name: string;
  rate: number;
  unit: string;
}

interface SerializedMachineConfig {
  pallets: Partial<Record<PalletType, number>>;
  types: PalletType[];
  materials: SerializedMaterial[];
  materialRatesByType?: Partial<Record<PalletType, Record<string, number>>>;
}

type SerializedMachineEntry =
  | SerializedMachineConfig
  | { products: Record<string, SerializedMachineConfig> };

function serializeConfig(config: MachineConfig): SerializedMachineConfig {
  const result: SerializedMachineConfig = {
    pallets: { ...config.pallets },
    types: [...config.types],
    materials: config.materials.map(([code, name, rate, unit]) => ({
      code: String(code).slice(0, 60),
      name: String(name).slice(0, 160),
      rate: Number.isFinite(Number(rate)) ? Number(rate) : 0,
      unit: String(unit).slice(0, 20),
    })),
  };
  if (
    config.materialRatesByType &&
    Object.keys(config.materialRatesByType).length > 0
  ) {
    result.materialRatesByType = JSON.parse(
      JSON.stringify(config.materialRatesByType)
    );
  }
  return result;
}

function deserializeConfig(raw: SerializedMachineConfig): MachineConfig {
  const materials: MaterialTuple[] = (raw.materials || []).map((m) => [
    String(m.code),
    String(m.name),
    Number(m.rate) || 0,
    String(m.unit),
  ]);
  const types: PalletType[] = (raw.types || []).filter(
    (t): t is PalletType => t === 'standard' || t === 'euro'
  );
  const config: MachineConfig = {
    pallets: { ...(raw.pallets || {}) },
    types: types.length > 0 ? types : ['standard'],
    materials,
  };
  if (raw.materialRatesByType) {
    config.materialRatesByType = raw.materialRatesByType;
  }
  return config;
}

function serializeCatalog(
  catalog: MachineCatalogMap
): Record<string, SerializedMachineEntry> {
  const out: Record<string, SerializedMachineEntry> = {};
  for (const [name, entry] of Object.entries(catalog)) {
    const cleanName = name.trim().slice(0, 80);
    if (!cleanName) continue;
    if (hasProducts(entry)) {
      const products: Record<string, SerializedMachineConfig> = {};
      for (const [pName, pCfg] of Object.entries(entry.products)) {
        const cleanProd = pName.trim().slice(0, 80);
        if (!cleanProd) continue;
        products[cleanProd] = serializeConfig(pCfg);
      }
      out[cleanName] = { products };
    } else {
      out[cleanName] = serializeConfig(entry);
    }
  }
  return out;
}

function deserializeCatalog(
  raw: Record<string, SerializedMachineEntry>
): MachineCatalogMap {
  const out: MachineCatalogMap = {};
  for (const [name, entry] of Object.entries(raw || {})) {
    if (entry && 'products' in entry) {
      const products: Record<string, MachineConfig> = {};
      for (const [pName, pCfg] of Object.entries(entry.products || {})) {
        products[pName] = deserializeConfig(pCfg);
      }
      out[name] = { products };
    } else if (entry) {
      out[name] = deserializeConfig(entry);
    }
  }
  return out;
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

/**
 * Helper to avoid hanging indefinitely on Firestore writes when the device is offline.
 */
export async function withTimeout<T>(promise: Promise<T>, ms = 4500): Promise<T> {
  let timer: number | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error('offline-timeout')), ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
  }
}

export async function saveProductionToCloud(
  record: ProductionHistoryRecord
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const docId = sanitizeId(record.id);
  const path = `productions/${docId}`;

  const safeEntries: EntriesMap = {};
  const safeTotals: Partial<Record<PalletType, number>> = {};
  const safeLines: CalculatedResult = {};

  for (const type of record.selectedTypes ?? []) {
    if (type !== 'standard' && type !== 'euro') continue;
    if (record.entries[type]) safeEntries[type] = record.entries[type];
    if (typeof record.totals[type] === 'number') {
      safeTotals[type] = record.totals[type];
    }
    if (Array.isArray(record.lines[type])) {
      safeLines[type] = record.lines[type]!.slice(0, 50).map((l) => ({
        code: String(l.code).slice(0, 60),
        name: String(l.name).slice(0, 160),
        unit: String(l.unit).slice(0, 20),
        qty: Number.isFinite(l.qty) ? l.qty : 0,
        decimals: Number.isFinite(l.decimals) ? l.decimals : 0,
      }));
    }
  }

  try {
    await setDoc(doc(db, 'productions', docId), {
      workspaceId: WORKSPACE_ID,
      ownerId: uid,
      machine: record.machine.trim().slice(0, 80) || 'MACHINE',
      product: (record.product || '').trim().slice(0, 80),
      shift: record.shift,
      operator: (record.operator || '—').trim().slice(0, 80) || '—',
      dateIso: record.dateIso,
      dateLabel: record.date.slice(0, 40),
      selectedTypes: (record.selectedTypes ?? ['standard']).slice(0, 2),
      entries: safeEntries,
      totals: safeTotals,
      lines: safeLines,
      createdAtMs: record.createdAtMs,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteProductionFromCloud(id: string): Promise<void> {
  const docId = sanitizeId(id);
  const path = `productions/${docId}`;
  try {
    await deleteDoc(doc(db, 'productions', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Strictly subscribes ONLY to the signed-in user's own production records
 * (matches Firestore rule: existing().ownerId == request.auth.uid).
 */
export function subscribeProductions(
  uid: string,
  onData: (records: ProductionHistoryRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'productions';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(150)
  );
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const records: ProductionHistoryRecord[] = snapshot.docs.map((snap) => {
        const d = snap.data();
        return {
          id: snap.id,
          date: String(d.dateLabel ?? ''),
          dateIso: String(d.dateIso ?? ''),
          createdAtMs: Number(d.createdAtMs ?? 0),
          machine: String(d.machine ?? ''),
          product: String(d.product ?? ''),
          shift: (d.shift as ShiftType) ?? 'Matin',
          operator: String(d.operator ?? '—'),
          selectedTypes: Array.isArray(d.selectedTypes)
            ? (d.selectedTypes as PalletType[])
            : undefined,
          entries: (d.entries as EntriesMap) ?? {},
          totals: (d.totals as Partial<Record<PalletType, number>>) ?? {},
          lines: (d.lines as CalculatedResult) ?? {},
          ownerId: typeof d.ownerId === 'string' ? d.ownerId : undefined,
          source: 'cloud',
          syncStatus: snap.metadata.hasPendingWrites ? 'pending' : 'synced',
        };
      });
      records.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(records);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveMachineCatalogToCloud(
  catalog: MachineCatalogMap,
  editorLabel: string
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  const path = 'settings/machineCatalog';
  try {
    await setDoc(doc(db, 'settings', 'machineCatalog'), {
      machines: serializeCatalog(catalog),
      updatedByUid: uid,
      updatedByLabel: (editorLabel || 'Pilote').trim().slice(0, 80),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeMachineCatalog(
  onData: (catalog: MachineCatalogMap | null) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'settings/machineCatalog';
  return onSnapshot(
    doc(db, 'settings', 'machineCatalog'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      if (d && typeof d.machines === 'object' && d.machines !== null) {
        const parsed = deserializeCatalog(
          d.machines as Record<string, SerializedMachineEntry>
        );
        if (Object.keys(parsed).length > 0) {
          onData(parsed);
          return;
        }
      }
      onData(null);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}
