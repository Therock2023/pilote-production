/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { User, onAuthStateChanged } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Cloud,
  Download,
  FileText,
  Filter,
  HardDrive,
  LogIn,
  LogOut,
  Minus,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  Share2,
  Trash2,
  User as UserIcon,
  WifiOff,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MachineEditor } from './components/MachineEditor';
import { PWAInstallButton } from './components/PWAInstallButton';
import { PilotNameModal } from './components/PilotNameModal';
import {
  auth,
  deleteProductionFromCloud,
  saveMachineCatalogToCloud,
  savePilotProfileToCloud,
  saveProductionToCloud,
  signInWithGoogle,
  signOutUser,
  subscribeMachineCatalog,
  subscribePilotProfile,
  subscribeProductions,
  testConnection,
  withTimeout,
} from './lib/firebase';
import { buildTicketPdfFile, downloadTicketPdf } from './lib/pdfTicket';
import {
  EntriesMap,
  MachineCatalogMap,
  PRODUCTION_DATA,
  PalletEntry,
  PalletType,
  ProductionHistoryRecord,
  SHIFTS,
  ShiftType,
  buildResultCsv,
  buildThermalTicketHtml,
  calculateMaterials,
  calculateTypeTotal,
  cloneCatalog,
  createEmptyEntry,
  ensureEntries,
  fmt,
  getLocalDateIso,
  getMachineConfig,
  getProductNames,
  hasProducts,
  isCatalogPendingSync,
  loadLastOperator,
  loadLocalCatalog,
  loadLocalHistory,
  loadPendingSyncQueue,
  loadPilotName,
  saveLastOperator,
  saveLocalCatalog,
  saveLocalHistory,
  savePendingSyncQueue,
  savePilotName,
  setCatalogPendingSync,
  suggestCurrentShift,
} from './lib/productionData';

const STEP_LABELS = ['Machine', 'Format', 'Quantités', 'Résultat'] as const;

type AppView = 'wizard' | 'settings';
type SaveMode = 'cloud' | 'offline-queued' | 'local';

export default function App() {
  const [view, setView] = useState<AppView>('wizard');

  // Online / offline connectivity
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  // Firebase Auth & Sync State
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const isCloudSynced = Boolean(authReady && user && user.emailVerified);

  // Pilot Name (first-time profile setup & displayed across the app)
  const [pilotName, setPilotName] = useState<string>(() => loadPilotName(null));
  const [pilotModalOpen, setPilotModalOpen] = useState(false);
  const [pilotRequired, setPilotRequired] = useState(false);
  const [pilotProfileChecked, setPilotProfileChecked] = useState(false);
  const [savingPilot, setSavingPilot] = useState(false);

  // Machine catalog (local default -> overridden by cloud when signed in & synced)
  const [catalog, setCatalog] = useState<MachineCatalogMap>(() =>
    loadLocalCatalog()
  );
  const [catalogSaving, setCatalogSaving] = useState(false);

  // Wizard state
  const [step, setStep] = useState<number>(0);
  const [machine, setMachine] = useState<string>('');
  const [product, setProduct] = useState<string>('');
  const [selectedTypes, setSelectedTypes] = useState<PalletType[]>([]);
  const [shift, setShift] = useState<ShiftType>(() => suggestCurrentShift());
  const [operator, setOperator] = useState<string>(
    () => loadPilotName(null) || loadLastOperator()
  );
  const [entries, setEntries] = useState<EntriesMap>({});

  // History (private per-user cloud records + local history + offline sync queue)
  const [localHistory, setLocalHistory] = useState<ProductionHistoryRecord[]>(
    () => loadLocalHistory()
  );
  const [cloudHistory, setCloudHistory] = useState<ProductionHistoryRecord[]>(
    []
  );
  const [pendingQueue, setPendingQueue] = useState<ProductionHistoryRecord[]>(
    () => loadPendingSyncQueue()
  );
  const [syncingQueue, setSyncingQueue] = useState(false);
  const syncInFlightRef = useRef(false);

  const [savingRecord, setSavingRecord] = useState(false);
  const [lastSavedMode, setLastSavedMode] = useState<SaveMode>('local');

  // History filters
  const [filterMachine, setFilterMachine] = useState<string>('');
  const [filterShift, setFilterShift] = useState<string>('');
  const [filterDate, setFilterDate] = useState<string>('');
  const [showAllHistory, setShowAllHistory] = useState(false);

  // Modals & UI state
  const [savedModalOpen, setSavedModalOpen] = useState(false);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const [printStatus, setPrintStatus] = useState<string | null>(null);
  const [resultTimestamp, setResultTimestamp] = useState<string>(() =>
    new Date().toLocaleString('fr-FR')
  );
  const [resultDateIso, setResultDateIso] = useState<string>(() =>
    getLocalDateIso()
  );
  const [logoFailed, setLogoFailed] = useState(false);
  const previewFrameRef = useRef<HTMLIFrameElement | null>(null);

  // Listen to browser online / offline events
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        const cached = loadPilotName(nextUser.uid);
        if (cached) {
          setPilotName(cached);
          setOperator((prev) => prev || cached);
        }
        if (navigator.onLine) {
          void testConnection();
        }
      } else {
        const localPilot = loadPilotName(null);
        setPilotName(localPilot);
        setPilotProfileChecked(true);
      }
    });
    return unsubscribe;
  }, []);

  // First-time pilot name prompt when signed out (only after auth state settles)
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      const localPilot = loadPilotName(null);
      if (!localPilot) {
        setPilotRequired(true);
        setPilotModalOpen(true);
      }
    }
  }, [authReady, user]);

  // Cloud Firestore subscriptions (strictly scoped to signed-in user's UID)
  useEffect(() => {
    if (!isCloudSynced || !user) {
      setCloudHistory([]);
      return;
    }

    setSyncError(null);
    setPilotProfileChecked(false);

    const unsubProductions = subscribeProductions(
      user.uid,
      (records) => {
        setCloudHistory(records);
      },
      (err) => {
        const msg = err.message.includes('resource-exhausted')
          ? 'Quota cloud temporairement atteint. Vos saisies restent sauvegardées localement.'
          : 'Impossible de synchroniser vos productions pour le moment.';
        setSyncError(msg);
      }
    );

    const unsubProfile = subscribePilotProfile(
      user.uid,
      (remotePilot) => {
        setPilotProfileChecked(true);
        if (remotePilot) {
          setPilotName(remotePilot);
          savePilotName(remotePilot, user.uid);
          setOperator((prev) => prev || remotePilot);
          setPilotRequired(false);
        } else {
          const cached = loadPilotName(user.uid);
          if (cached) {
            setPilotName(cached);
            setOperator((prev) => prev || cached);
            // Upload cached pilot name when back online
            if (navigator.onLine) {
              void savePilotProfileToCloud(user.uid, cached).catch(() => {
                // Retry next sync
              });
            }
          } else {
            // Truly first-time user -> ask for pilot name
            setPilotRequired(true);
            setPilotModalOpen(true);
          }
        }
      },
      () => {
        setPilotProfileChecked(true);
      }
    );

    const unsubCatalog = subscribeMachineCatalog(
      (remoteCatalog) => {
        if (remoteCatalog && !isCatalogPendingSync()) {
          setCatalog(remoteCatalog);
          saveLocalCatalog(remoteCatalog);
        }
      },
      () => {
        // Keep local catalog silently if offline
      }
    );

    return () => {
      unsubProductions();
      unsubProfile();
      unsubCatalog();
    };
  }, [isCloudSynced, user]);

  // Flush offline queue + pending catalog edits when online & signed in
  const flushPendingSync = useCallback(async () => {
    if (!isCloudSynced || !user || !navigator.onLine) return;
    if (syncInFlightRef.current) return;

    const currentQueue = loadPendingSyncQueue();
    const catalogDirty = isCatalogPendingSync();
    if (currentQueue.length === 0 && !catalogDirty) return;

    syncInFlightRef.current = true;
    setSyncingQueue(true);
    setSyncError(null);

    let syncedCount = 0;
    const remaining: ProductionHistoryRecord[] = [];

    try {
      for (const item of currentQueue) {
        try {
          await withTimeout(
            saveProductionToCloud({ ...item, ownerId: user.uid }),
            5000
          );
          syncedCount += 1;
        } catch {
          remaining.push(item);
        }
      }

      savePendingSyncQueue(remaining);
      setPendingQueue(remaining);

      if (syncedCount > 0) {
        // Remove synced items from local-only history so there are no duplicates
        const syncedIds = new Set(
          currentQueue
            .filter((q) => !remaining.some((r) => r.id === q.id))
            .map((q) => q.id)
        );
        const nextLocal = loadLocalHistory().filter((r) => !syncedIds.has(r.id));
        setLocalHistory(nextLocal);
        saveLocalHistory(nextLocal);
      }

      let catalogSynced = false;
      if (catalogDirty) {
        try {
          const localCat = loadLocalCatalog();
          await withTimeout(
            saveMachineCatalogToCloud(
              localCat,
              pilotName || user.displayName || 'Pilote'
            ),
            5000
          );
          setCatalogPendingSync(false);
          catalogSynced = true;
        } catch {
          // Keep dirty flag to retry later
        }
      }

      if (syncedCount > 0 || catalogSynced) {
        const parts: string[] = [];
        if (syncedCount > 0) {
          parts.push(
            `${syncedCount} ${syncedCount > 1 ? 'productions envoyées' : 'production envoyée'}`
          );
        }
        if (catalogSynced) {
          parts.push('catalogue synchronisé');
        }
        setSyncNotice(`Synchronisation réussie : ${parts.join(', ')}.`);
        window.setTimeout(() => setSyncNotice(null), 5000);
      }
    } finally {
      syncInFlightRef.current = false;
      setSyncingQueue(false);
    }
  }, [isCloudSynced, user, pilotName]);

  // Trigger automatic sync when coming back online or signing in
  useEffect(() => {
    if (isOnline && isCloudSynced) {
      void flushPendingSync();
    }
  }, [isOnline, isCloudSynced, flushPendingSync]);

  // Combine private cloud history + any unsynced pending queue items (no duplicates)
  const activeHistory = useMemo<ProductionHistoryRecord[]>(() => {
    if (isCloudSynced) {
      const cloudIds = new Set(cloudHistory.map((r) => r.id));
      const pendingOnly = pendingQueue.filter((p) => !cloudIds.has(p.id));
      const merged = [...pendingOnly, ...cloudHistory];
      merged.sort((a, b) => b.createdAtMs - a.createdAtMs);
      return merged;
    }
    const pendingIds = new Set(pendingQueue.map((p) => p.id));
    const localMarked = localHistory.map((r) => ({
      ...r,
      syncStatus: pendingIds.has(r.id) ? ('pending' as const) : ('local' as const),
    }));
    const localIds = new Set(localMarked.map((r) => r.id));
    const extraPending = pendingQueue.filter((p) => !localIds.has(p.id));
    const merged = [...extraPending, ...localMarked];
    merged.sort((a, b) => b.createdAtMs - a.createdAtMs);
    return merged;
  }, [isCloudSynced, cloudHistory, localHistory, pendingQueue]);

  const machineNames = useMemo(() => Object.keys(catalog), [catalog]);

  // Guard against currently selected machine disappearing after catalog edits
  useEffect(() => {
    if (machine && !catalog[machine]) {
      setMachine('');
      setProduct('');
      setSelectedTypes([]);
      setEntries({});
      setStep(0);
    }
  }, [catalog, machine]);

  const products = useMemo(
    () => (machine ? getProductNames(catalog, machine) : []),
    [catalog, machine]
  );

  const config = useMemo(
    () => (machine ? getMachineConfig(catalog, machine, product) : null),
    [catalog, machine, product]
  );

  const activeTypes = useMemo<PalletType[]>(() => {
    if (!config) return [];
    if (config.types.length === 1) return [...config.types];
    return config.types.filter((t) => selectedTypes.includes(t));
  }, [config, selectedTypes]);

  const safeEntries = useMemo(
    () => (config ? ensureEntries(config, entries, activeTypes) : entries),
    [config, entries, activeTypes]
  );

  const calculated = useMemo(
    () => (config ? calculateMaterials(config, safeEntries, activeTypes) : {}),
    [config, safeEntries, activeTypes]
  );

  useEffect(() => {
    if (step === 3) {
      const now = new Date();
      setResultTimestamp(now.toLocaleString('fr-FR'));
      setResultDateIso(getLocalDateIso(now));
    }
  }, [step]);

  // Filter options & filtered history
  const filterMachineOptions = useMemo(() => {
    const set = new Set<string>(machineNames);
    for (const r of activeHistory) {
      if (r.machine) set.add(r.machine);
    }
    return Array.from(set).sort();
  }, [machineNames, activeHistory]);

  const filteredHistory = useMemo(() => {
    return activeHistory.filter((record) => {
      if (filterMachine && record.machine !== filterMachine) return false;
      if (filterShift && record.shift !== filterShift) return false;
      if (filterDate && record.dateIso !== filterDate) return false;
      return true;
    });
  }, [activeHistory, filterMachine, filterShift, filterDate]);

  const hasActiveFilters = Boolean(filterMachine || filterShift || filterDate);

  const displayedHistory = showAllHistory
    ? filteredHistory
    : filteredHistory.slice(0, 10);

  // Pilot Name Save handler
  const handleSavePilotName = async (newName: string) => {
    setSavingPilot(true);
    try {
      const clean = newName.trim().slice(0, 80);
      setPilotName(clean);
      savePilotName(clean, user?.uid);
      saveLastOperator(clean);
      setOperator(clean);
      setPilotRequired(false);
      setPilotModalOpen(false);

      if (isCloudSynced && user && navigator.onLine) {
        try {
          await withTimeout(savePilotProfileToCloud(user.uid, clean), 4500);
        } catch {
          // Saved locally; will sync automatically on next online profile check
        }
      }
    } finally {
      setSavingPilot(false);
    }
  };

  // Auth actions
  const handleSignIn = async () => {
    if (!navigator.onLine) {
      setSyncError('Connexion Internet requise pour se connecter avec Google. Continuez hors ligne.');
      return;
    }
    setAuthBusy(true);
    setSyncError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code !== 'auth/popup-closed-by-user') {
        setSyncError('Connexion Google impossible. Réessayez.');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    try {
      await signOutUser();
      setSyncError(null);
      setSyncNotice(null);
    } finally {
      setAuthBusy(false);
    }
  };

  // Catalog Editor actions
  const handleSaveCatalog = async (nextCatalog: MachineCatalogMap) => {
    setCatalogSaving(true);
    try {
      const cloned = cloneCatalog(nextCatalog);
      saveLocalCatalog(cloned);
      setCatalog(cloned);
      if (isCloudSynced && navigator.onLine) {
        try {
          await withTimeout(
            saveMachineCatalogToCloud(
              cloned,
              pilotName || operator.trim() || user?.displayName || 'Pilote'
            ),
            4500
          );
          setCatalogPendingSync(false);
        } catch {
          setCatalogPendingSync(true);
          setSyncNotice(
            'Catalogue enregistré hors ligne. Il sera synchronisé au retour d’Internet.'
          );
        }
      } else {
        setCatalogPendingSync(true);
      }
    } finally {
      setCatalogSaving(false);
    }
  };

  const handleResetCatalogDefaults = async () => {
    await handleSaveCatalog(cloneCatalog(PRODUCTION_DATA));
  };

  // Wizard handlers
  const handlePickMachine = (name: string) => {
    setMachine(name);
    setProduct('');
    setEntries({});
    const directConfig = getMachineConfig(catalog, name, '');
    if (directConfig && directConfig.types.length === 1) {
      setSelectedTypes([...directConfig.types]);
    } else {
      setSelectedTypes([]);
    }
  };

  const handlePickProduct = (name: string) => {
    setProduct(name);
    setEntries({});
    const prodConfig = getMachineConfig(catalog, machine, name);
    if (prodConfig && prodConfig.types.length === 1) {
      setSelectedTypes([...prodConfig.types]);
    } else {
      setSelectedTypes((prev) =>
        prodConfig ? prev.filter((t) => prodConfig.types.includes(t)) : []
      );
    }
  };

  const handleSelectPalletMode = (types: PalletType[]) => {
    setSelectedTypes(types);
  };

  const handleOperatorChange = (value: string) => {
    setOperator(value);
    saveLastOperator(value);
  };

  const handleValueChange = (
    type: PalletType,
    field: keyof PalletEntry,
    value: string
  ) => {
    setEntries((prev) => {
      const base = prev[type] ?? createEmptyEntry();
      return {
        ...prev,
        [type]: {
          ...base,
          [field]: value,
        },
      };
    });
  };

  const handleStepValue = (
    type: PalletType,
    field: keyof PalletEntry,
    delta: number
  ) => {
    setEntries((prev) => {
      const base = prev[type] ?? createEmptyEntry();
      const current = Number(base[field]) || 0;
      const next = Math.max(0, Math.round((current + delta) * 1000) / 1000);
      return {
        ...prev,
        [type]: {
          ...base,
          [field]: String(next),
        },
      };
    });
  };

  const canAdvanceFromStep1 =
    Boolean(config) &&
    (products.length === 0 || Boolean(product)) &&
    activeTypes.length > 0;

  const handleNext = () => {
    if (step === 0 && !machine) return;
    if (step === 1) {
      if (!canAdvanceFromStep1 || !config) return;
      if (products.length === 0) setProduct('');
      setEntries((prev) => ensureEntries(config, prev, activeTypes));
    }
    if (step < 3) {
      setStep((s) => s + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleBack = () => {
    if (step > 0) {
      setStep((s) => s - 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleReset = () => {
    setView('wizard');
    setStep(0);
    setMachine('');
    setProduct('');
    setSelectedTypes([]);
    setShift(suggestCurrentShift());
    setOperator(pilotName || loadLastOperator());
    setEntries({});
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStepJump = (target: number) => {
    if (target <= step) {
      setStep(target);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const queueRecordOffline = (record: ProductionHistoryRecord) => {
    const queued: ProductionHistoryRecord = {
      ...record,
      source: 'local',
      syncStatus: 'pending',
    };
    const nextQueue = [
      queued,
      ...pendingQueue.filter((p) => p.id !== queued.id),
    ];
    setPendingQueue(nextQueue);
    savePendingSyncQueue(nextQueue);

    const nextLocal = [
      queued,
      ...localHistory.filter((l) => l.id !== queued.id),
    ];
    setLocalHistory(nextLocal);
    saveLocalHistory(nextLocal);
  };

  const handleSave = async () => {
    if (!config || activeTypes.length === 0) return;
    setSavingRecord(true);
    setSyncError(null);
    const now = new Date();
    const cleanOperator = operator.trim() || pilotName || '—';
    saveLastOperator(cleanOperator);

    const totals: Partial<Record<PalletType, number>> = {};
    const filteredEntries: EntriesMap = {};
    for (const type of activeTypes) {
      filteredEntries[type] = safeEntries[type] ?? createEmptyEntry();
      totals[type] = calculateTypeTotal(config, type, filteredEntries[type]);
    }

    const record: ProductionHistoryRecord = {
      id: `${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
      date: now.toLocaleString('fr-FR'),
      dateIso: getLocalDateIso(now),
      createdAtMs: now.getTime(),
      machine,
      product,
      shift,
      operator: cleanOperator,
      selectedTypes: [...activeTypes],
      entries: JSON.parse(JSON.stringify(filteredEntries)) as EntriesMap,
      lines: calculated,
      totals,
      ownerId: user?.uid,
      source: isCloudSynced ? 'cloud' : 'local',
      syncStatus: isCloudSynced && navigator.onLine ? 'synced' : 'pending',
    };

    try {
      if (isCloudSynced && navigator.onLine) {
        try {
          await withTimeout(saveProductionToCloud(record), 4500);
          setLastSavedMode('cloud');
        } catch {
          queueRecordOffline(record);
          setLastSavedMode('offline-queued');
        }
      } else {
        queueRecordOffline(record);
        setLastSavedMode(user ? 'offline-queued' : 'local');
      }
      setSavedModalOpen(true);
    } finally {
      setSavingRecord(false);
    }
  };

  const handleLoadRecord = (record: ProductionHistoryRecord) => {
    const recConfig = getMachineConfig(catalog, record.machine, record.product);
    if (!recConfig) {
      setSyncError(
        `La machine « ${record.machine} » n’est plus présente dans le catalogue actif.`
      );
      return;
    }
    const inferredTypes = (
      record.selectedTypes?.length
        ? record.selectedTypes
        : (Object.keys(record.totals || {}) as PalletType[])
    ).filter((t) => recConfig.types.includes(t));
    const typesToUse =
      inferredTypes.length > 0 ? inferredTypes : [...recConfig.types];

    setView('wizard');
    setMachine(record.machine);
    setProduct(record.product || '');
    setShift(record.shift || 'Matin');
    setOperator(record.operator === '—' ? pilotName : record.operator || pilotName);
    setSelectedTypes(typesToUse);
    setEntries(ensureEntries(recConfig, record.entries, typesToUse));
    setResultTimestamp(record.date);
    setResultDateIso(record.dateIso || getLocalDateIso(new Date(record.createdAtMs)));
    setStep(3);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteRecord = async (record: ProductionHistoryRecord) => {
    if (record.source === 'cloud' && isCloudSynced) {
      try {
        await deleteProductionFromCloud(record.id);
      } catch {
        setSyncError('Impossible de supprimer cet enregistrement du cloud.');
      }
      return;
    }
    const nextQueue = pendingQueue.filter((p) => p.id !== record.id);
    setPendingQueue(nextQueue);
    savePendingSyncQueue(nextQueue);

    const nextHistory = localHistory.filter((r) => r.id !== record.id);
    setLocalHistory(nextHistory);
    saveLocalHistory(nextHistory);
  };

  const handleClearLocalHistory = () => {
    setLocalHistory([]);
    saveLocalHistory([]);
    setPendingQueue([]);
    savePendingSyncQueue([]);
  };

  const handleExportCsv = () => {
    if (!config) return;
    const csv = buildResultCsv(
      machine,
      product,
      shift,
      operator.trim() || pilotName || '—',
      config,
      safeEntries,
      calculated,
      resultTimestamp,
      activeTypes
    );
    const blob = new Blob(['\uFEFF' + csv], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeName = [machine, product, shift, activeTypes.join('_')]
      .filter(Boolean)
      .join('_')
      .replace(/[^a-z0-9]+/gi, '_');
    link.href = url;
    link.download = `production_${safeName || 'pilot'}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const printableTicketHtml = useMemo(() => {
    if (!config || activeTypes.length === 0) return '';
    return buildThermalTicketHtml(
      machine,
      product,
      shift,
      operator.trim() || pilotName || '—',
      config,
      safeEntries,
      calculated,
      resultTimestamp,
      activeTypes
    );
  }, [
    config,
    activeTypes,
    machine,
    product,
    shift,
    operator,
    pilotName,
    safeEntries,
    calculated,
    resultTimestamp,
  ]);

  const printViaHiddenIframe = (html: string): boolean => {
    try {
      const iframe = document.createElement('iframe');
      iframe.setAttribute('aria-hidden', 'true');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '1px';
      iframe.style.height = '1px';
      iframe.style.opacity = '0';
      iframe.style.border = '0';
      iframe.style.pointerEvents = 'none';
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow?.document;
      if (!doc || !iframe.contentWindow) {
        document.body.removeChild(iframe);
        return false;
      }

      doc.open();
      doc.write(html);
      doc.close();

      window.setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch {
          try {
            window.print();
          } catch {
            // Printing may be restricted in sandboxed preview frames
          }
        } finally {
          window.setTimeout(() => {
            if (iframe.parentNode) {
              iframe.parentNode.removeChild(iframe);
            }
          }, 1500);
        }
      }, 150);

      return true;
    } catch {
      return false;
    }
  };

  const handlePrint = () => {
    if (!config || activeTypes.length === 0) return;
    setPrintStatus(null);

    let inIframe = false;
    try {
      inIframe = window.self !== window.top;
    } catch {
      inIframe = true;
    }

    if (inIframe) {
      setPrintPreviewOpen(true);
      setPrintStatus(
        'L’impression directe est bloquée dans cet aperçu intégré. Cliquez sur « Télécharger PDF » pour obtenir votre ticket 100×160 mm prêt à imprimer.'
      );
      return;
    }

    const printed = printViaHiddenIframe(printableTicketHtml);
    if (!printed) {
      setPrintPreviewOpen(true);
      setPrintStatus(
        'Utilisez « Télécharger PDF » pour imprimer votre ticket 100×160 mm.'
      );
    }
  };

  const handleDownloadPdf = () => {
    if (!config || activeTypes.length === 0) return;
    try {
      const filename = downloadTicketPdf(
        machine,
        product,
        shift,
        operator.trim() || pilotName || '—',
        config,
        safeEntries,
        calculated,
        resultTimestamp,
        activeTypes
      );
      setPrintStatus(
        `PDF téléchargé (${filename}). Ouvrez-le pour imprimer au format 100×160 mm.`
      );
    } catch {
      setPrintStatus('Impossible de générer le PDF. Veuillez réessayer.');
    }
  };

  const canShareFiles = (() => {
    try {
      return (
        typeof navigator !== 'undefined' && typeof navigator.share === 'function'
      );
    } catch {
      return false;
    }
  })();

  const handleSharePdf = async () => {
    if (!config || activeTypes.length === 0) return;
    try {
      const file = buildTicketPdfFile(
        machine,
        product,
        shift,
        operator.trim() || pilotName || '—',
        config,
        safeEntries,
        calculated,
        resultTimestamp,
        activeTypes
      );
      if (
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: `Ticket ${machine}${product ? ` — ${product}` : ''}`,
          files: [file],
        });
        return;
      }
      handleDownloadPdf();
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        handleDownloadPdf();
      }
    }
  };

  const pendingCount = pendingQueue.length;

  return (
    <div className="min-h-screen bg-[#e8f0f9] text-[#102a4c]">
      {/* Top COPAG Production Pilot Bar */}
      <header className="no-print bg-[#123a78] text-white border-b-4 border-[#f6b324]">
        <div className="max-w-[960px] mx-auto px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
          <button
            type="button"
            onClick={handleReset}
            className="flex items-center gap-2.5 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f6b324] rounded-md"
          >
            {!logoFailed ? (
              <img
                src="/assets/copag-logo.png"
                alt="COPAG"
                referrerPolicy="no-referrer"
                onError={() => setLogoFailed(true)}
                className="w-[44px] h-[44px] rounded-full bg-white p-[2px] object-contain shrink-0"
              />
            ) : (
              <div className="w-[44px] h-[44px] rounded-full bg-white text-[#123a78] flex items-center justify-center font-display font-bold text-xs shrink-0">
                COPAG
              </div>
            )}
            <div>
              <span className="block font-display font-bold text-[22px] tracking-[0.2px] leading-none whitespace-nowrap">
                Production Pilot
              </span>
              {pilotName && (
                <span className="mt-1 inline-flex items-center gap-1 text-[12px] text-[#f6b324] font-medium leading-none">
                  <UserIcon className="w-3 h-3" />
                  <span>Pilote : {pilotName}</span>
                </span>
              )}
            </div>
          </button>

          <div className="flex items-center gap-2 flex-wrap">
            <nav aria-label="Navigation principale" className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setView('wizard')}
                className={`min-h-[38px] px-3 rounded-[6px] text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  view === 'wizard'
                    ? 'bg-[#f6b324] text-[#102a4c]'
                    : 'bg-white/10 text-[#dbe4ea] hover:bg-white/20'
                }`}
              >
                Saisie
              </button>
              <button
                type="button"
                onClick={() => setView('settings')}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-[6px] text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  view === 'settings'
                    ? 'bg-[#f6b324] text-[#102a4c]'
                    : 'bg-white/10 text-[#dbe4ea] hover:bg-white/20'
                }`}
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Machines &amp; Taux</span>
              </button>
            </nav>

            <button
              type="button"
              onClick={() => {
                setPilotRequired(false);
                setPilotModalOpen(true);
              }}
              title="Modifier le nom du pilote"
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-[6px] bg-white/10 hover:bg-white/20 text-white text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {pilotName || 'Nom pilote'}
              </span>
            </button>

            <PWAInstallButton />

            {authReady && !user && (
              <button
                type="button"
                disabled={authBusy}
                onClick={handleSignIn}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-[6px] bg-white text-[#123a78] hover:bg-[#f2f6fc] text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{authBusy ? 'Connexion...' : 'Connexion Google'}</span>
              </button>
            )}

            {authReady && user && (
              <button
                type="button"
                disabled={authBusy}
                onClick={handleSignOut}
                title={user.email ?? 'Déconnexion'}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-[6px] bg-white/12 hover:bg-white/22 text-white text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Déconnexion</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Wrapper */}
      <main className="print-wrap max-w-[960px] mx-auto px-2.5 sm:px-4 pt-4 pb-16">
        {/* Offline status bar */}
        {!isOnline && (
          <div className="no-print mb-3.5 px-4 py-2.5 rounded-[8px] bg-[#fef7e6] border border-[#f6b324]/70 flex items-center justify-between gap-3 flex-wrap text-[13px] text-[#5c3d00]">
            <div className="flex items-center gap-2 font-medium">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>
                Mode hors ligne actif — vos calculs sont sauvegardés sur cet appareil et seront envoyés automatiquement dès le retour d&apos;Internet.
                {pendingCount > 0
                  ? ` (${pendingCount} en attente)`
                  : ''}
              </span>
            </div>
          </div>
        )}

        {/* Pending offline queue bar when online */}
        {isOnline && pendingCount > 0 && (
          <div className="no-print mb-3.5 px-4 py-2.5 rounded-[8px] bg-white border border-[#1a5db0]/40 flex items-center justify-between gap-3 flex-wrap text-[13px]">
            <div className="flex items-center gap-2 text-[#123a78] font-medium">
              <RefreshCw
                className={`w-4 h-4 shrink-0 text-[#1a5db0] ${
                  syncingQueue ? 'animate-spin' : ''
                }`}
              />
              <span>
                {pendingCount}{' '}
                {pendingCount > 1
                  ? 'productions enregistrées hors ligne en attente de synchronisation.'
                  : 'production enregistrée hors ligne en attente de synchronisation.'}
              </span>
            </div>
            {isCloudSynced ? (
              <button
                type="button"
                disabled={syncingQueue}
                onClick={() => void flushPendingSync()}
                className="min-h-[34px] px-3 rounded-[6px] bg-[#1a5db0] hover:bg-[#144a90] disabled:opacity-50 text-white text-[12px] font-semibold cursor-pointer whitespace-nowrap"
              >
                {syncingQueue ? 'Synchronisation...' : 'Synchroniser maintenant'}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="text-[#1a5db0] font-semibold hover:underline cursor-pointer whitespace-nowrap"
              >
                Se connecter pour envoyer
              </button>
            )}
          </div>
        )}

        {/* Signed-out subtle info bar */}
        {isOnline && authReady && !user && pendingCount === 0 && (
          <div className="no-print mb-3.5 px-4 py-2.5 rounded-[8px] bg-white border border-[#d3deec] flex items-center justify-between gap-3 flex-wrap text-[13px]">
            <div className="flex items-center gap-2 text-[#2a4468]">
              <HardDrive className="w-4 h-4 text-[#5d6b78] shrink-0" />
              <span>
                Connectez-vous avec Google pour sauvegarder et retrouver uniquement vos propres productions sur tous vos appareils.
              </span>
            </div>
            <button
              type="button"
              disabled={authBusy}
              onClick={handleSignIn}
              className="text-[#1a5db0] font-semibold hover:underline cursor-pointer whitespace-nowrap"
            >
              Connexion Google
            </button>
          </div>
        )}

        {authReady && user && !user.emailVerified && (
          <div className="no-print mb-3.5 px-4 py-2.5 rounded-[8px] bg-[#fef7e6] border border-[#f6b324]/60 text-[13px] text-[#5c3d00]">
            Votre adresse e-mail doit être vérifiée pour synchroniser vos productions dans le cloud.
          </div>
        )}

        {syncNotice && (
          <div
            role="status"
            className="no-print mb-3.5 px-4 py-2.5 rounded-[8px] bg-[#edf7ec] border border-[#3f8f3a]/30 text-[13px] text-[#1e5c1b] flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{syncNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setSyncNotice(null)}
              aria-label="Fermer la notification"
              className="text-[#1e5c1b] hover:bg-[#3f8f3a]/10 rounded p-1 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {syncError && (
          <div
            role="alert"
            className="no-print mb-3.5 px-4 py-2.5 rounded-[8px] bg-red-50 border border-red-200 text-[13px] text-red-800 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{syncError}</span>
            </div>
            <button
              type="button"
              onClick={() => setSyncError(null)}
              aria-label="Fermer l’alerte"
              className="text-red-700 hover:bg-red-100 rounded p-1 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* SETTINGS VIEW: Machines & Material Rates Editor */}
        {view === 'settings' && (
          <MachineEditor
            catalog={catalog}
            isCloudSynced={Boolean(isCloudSynced && isOnline)}
            saving={catalogSaving}
            onSave={handleSaveCatalog}
            onResetDefaults={handleResetCatalogDefaults}
            onBackToEntry={() => setView('wizard')}
          />
        )}

        {/* WIZARD VIEW */}
        {view === 'wizard' && (
          <>
            {/* 4-Step Progress Bar */}
            <nav
              aria-label="Étapes de saisie"
              className="no-print grid grid-cols-4 gap-2 mb-[18px]"
            >
              {STEP_LABELS.map((label, index) => {
                const isActive = index <= step;
                const isCurrent = index === step;
                const canJump = index < step;
                return (
                  <button
                    key={label}
                    type="button"
                    disabled={!canJump && !isCurrent}
                    onClick={() => handleStepJump(index)}
                    className={`border-t-[5px] pt-[7px] text-left font-display font-semibold text-[14px] flex items-baseline gap-1.5 transition-colors ${
                      isActive
                        ? 'border-[#1a5db0] text-[#102a4c]'
                        : 'border-[#c8d4e4] text-[#7b8791]'
                    } ${canJump ? 'cursor-pointer hover:text-[#1a5db0]' : 'cursor-default'}`}
                  >
                    <b className="text-[16px] tabular-nums">{index + 1}</b>
                    <span className="hidden sm:inline truncate">{label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Active Step Card */}
            <section className="print-card bg-white border border-[#d3deec] rounded-[10px] p-4 sm:p-[26px] shadow-[0_1px_0_#fff_inset,0_2px_6px_rgba(20,32,43,0.06)]">
              {/* STEP 0: Machine Selection */}
              {step === 0 && (
                <div>
                  <h1 className="font-display font-bold text-[25px] sm:text-[30px] leading-[1.15] text-[#102a4c] m-0 mb-1.5">
                    Nouvelle production
                  </h1>
                  <p className="text-[#5d6b78] m-0 mb-[22px] max-w-[62ch]">
                    {pilotName
                      ? `Pilote : ${pilotName} — choisissez la machine utilisée.`
                      : 'Choisissez la machine utilisée.'}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {machineNames.map((name) => {
                      const entry = catalog[name];
                      const selected = machine === name;
                      const metaText = hasProducts(entry)
                        ? `${Object.keys(entry.products).length} formats · ${Object.keys(entry.products).join(' / ')}`
                        : `${entry.types.map((t) => t.toUpperCase()).join(' + ')} · ${entry.materials.length} articles`;

                      return (
                        <button
                          key={name}
                          type="button"
                          onClick={() => handlePickMachine(name)}
                          className={`relative min-h-[84px] rounded-[8px] px-4 py-[18px] text-left border-[1.5px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#f6b324] ${
                            selected
                              ? 'border-[#1a5db0] bg-[#e3eefb] shadow-[inset_6px_0_0_#1a5db0]'
                              : 'border-[#d3deec] bg-white hover:border-[#1a5db0] hover:bg-[#f5f9fe]'
                          }`}
                        >
                          {selected && (
                            <Check
                              aria-hidden="true"
                              className="w-[18px] h-[18px] text-[#1a5db0] absolute top-2.5 right-3.5"
                            />
                          )}
                          <div className="font-display font-semibold text-[18px] leading-snug text-[#102a4c] pr-6">
                            {name}
                          </div>
                          <div className="mt-1 text-[12px] font-normal text-[#5d6b78]">
                            {metaText}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-end gap-2.5 mt-6 flex-wrap">
                    <button
                      type="button"
                      disabled={!machine}
                      onClick={handleNext}
                      className="inline-flex items-center justify-center gap-2 min-h-[48px] px-[22px] py-3.5 rounded-[8px] bg-[#1a5db0] hover:bg-[#144a90] disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold text-[16px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#f6b324]"
                    >
                      <span>Suivant</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 1: Format / Product & Pallet Type Selection */}
              {step === 1 && machine && (
                <div>
                  <h1 className="font-display font-bold text-[25px] sm:text-[30px] leading-[1.15] text-[#102a4c] m-0 mb-1.5">
                    {machine}
                  </h1>
                  <p className="text-[#5d6b78] m-0 mb-[22px] max-w-[62ch]">
                    {products.length > 0
                      ? 'Choisissez le format de production puis le type de palette (Standard ou Euro).'
                      : getMachineConfig(catalog, machine, '')?.types.length === 2
                        ? 'Choisissez le type de palette utilisé avant de saisir les quantités.'
                        : 'Vérifiez le type de palette disponible pour cette machine.'}
                  </p>

                  {/* Product selector for multi-product machines */}
                  {products.length > 0 && (
                    <div className="mb-6">
                      <h2 className="font-display font-semibold text-[16px] text-[#2a4468] m-0 mb-2.5">
                        1. Format produit
                      </h2>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {products.map((prodName) => {
                          const selected = product === prodName;
                          const prodConfig = getMachineConfig(
                            catalog,
                            machine,
                            prodName
                          );
                          const palletSummary = prodConfig
                            ? prodConfig.types
                                .map(
                                  (t) =>
                                    `${t.toUpperCase()} : ${fmt(prodConfig.pallets[t])} u/pal`
                                )
                                .join(' · ')
                            : '';
                          return (
                            <button
                              key={prodName}
                              type="button"
                              onClick={() => handlePickProduct(prodName)}
                              className={`relative min-h-[84px] rounded-[8px] px-4 py-[18px] text-left border-[1.5px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#f6b324] ${
                                selected
                                  ? 'border-[#1a5db0] bg-[#e3eefb] shadow-[inset_6px_0_0_#1a5db0]'
                                  : 'border-[#d3deec] bg-white hover:border-[#1a5db0] hover:bg-[#f5f9fe]'
                              }`}
                            >
                              {selected && (
                                <Check
                                  aria-hidden="true"
                                  className="w-[18px] h-[18px] text-[#1a5db0] absolute top-2.5 right-3.5"
                                />
                              )}
                              <div className="font-display font-semibold text-[20px] text-[#102a4c] pr-6">
                                {prodName}
                              </div>
                              <div className="mt-1 text-[12px] text-[#5d6b78] tabular-nums">
                                {palletSummary}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Mandatory Pallet Type selector */}
                  {config && config.types.length > 1 && (
                    <div>
                      <h2 className="font-display font-semibold text-[16px] text-[#2a4468] m-0 mb-2.5">
                        {products.length > 0
                          ? '2. Type de palette'
                          : 'Type de palette'}
                      </h2>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {config.types.map((type) => {
                          const isSelected =
                            selectedTypes.length === 1 &&
                            selectedTypes[0] === type;
                          const hasSpecificRates = Boolean(
                            config.materialRatesByType?.[type] &&
                              Object.keys(config.materialRatesByType[type]!)
                                .length > 0
                          );
                          return (
                            <button
                              key={type}
                              type="button"
                              onClick={() => handleSelectPalletMode([type])}
                              className={`relative min-h-[96px] rounded-[8px] px-4 py-4 text-left border-[1.5px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#f6b324] ${
                                isSelected
                                  ? 'border-[#1a5db0] bg-[#e3eefb] shadow-[inset_6px_0_0_#1a5db0]'
                                  : 'border-[#d3deec] bg-white hover:border-[#1a5db0] hover:bg-[#f5f9fe]'
                              }`}
                            >
                              {isSelected && (
                                <Check
                                  aria-hidden="true"
                                  className="w-[18px] h-[18px] text-[#1a5db0] absolute top-2.5 right-3.5"
                                />
                              )}
                              <div className="font-display font-bold text-[20px] text-[#102a4c] pr-6">
                                {type.toUpperCase()}
                              </div>
                              <div className="mt-1 text-[13px] font-medium text-[#2a4468] tabular-nums">
                                {fmt(config.pallets[type])} unités / palette
                              </div>
                              {hasSpecificRates && (
                                <div className="mt-1 text-[11px] text-[#5d6b78]">
                                  Taux matières spécifiques {type.toUpperCase()}
                                </div>
                              )}
                            </button>
                          );
                        })}

                        <button
                          type="button"
                          onClick={() => handleSelectPalletMode([...config.types])}
                          className={`relative min-h-[96px] rounded-[8px] px-4 py-4 text-left border-[1.5px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#f6b324] ${
                            selectedTypes.length === config.types.length
                              ? 'border-[#1a5db0] bg-[#e3eefb] shadow-[inset_6px_0_0_#1a5db0]'
                              : 'border-[#d3deec] bg-white hover:border-[#1a5db0] hover:bg-[#f5f9fe]'
                          }`}
                        >
                          {selectedTypes.length === config.types.length && (
                            <Check
                              aria-hidden="true"
                              className="w-[18px] h-[18px] text-[#1a5db0] absolute top-2.5 right-3.5"
                            />
                          )}
                          <div className="font-display font-bold text-[20px] text-[#102a4c] pr-6">
                            {config.types.map((t) => t.toUpperCase()).join(' + ')}
                          </div>
                          <div className="mt-1 text-[13px] font-medium text-[#2a4468]">
                            Les deux formats
                          </div>
                          <div className="mt-1 text-[11px] text-[#5d6b78]">
                            Saisie et impression séparées
                          </div>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Single pallet type machine confirmation */}
                  {config && config.types.length === 1 && (
                    <div className="border-[1.5px] border-[#d3deec] bg-[#f5f9fe] rounded-[10px] p-4 sm:p-5">
                      <div className="text-[13px] font-semibold text-[#1a5db0] mb-3">
                        Machine sélectionnée · {config.materials.length} matières
                      </div>
                      <div className="bg-white border border-[#d3deec] rounded-[8px] px-4 py-3 flex items-center justify-between gap-3">
                        <strong className="font-display font-bold text-[18px] bg-[#123a78] text-white px-2.5 py-0.5 rounded-[5px]">
                          {config.types[0].toUpperCase()}
                        </strong>
                        <span className="text-[14px] font-semibold text-[#2a4468] tabular-nums">
                          {fmt(config.pallets[config.types[0]])} unités / palette
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2.5 mt-6 flex-wrap">
                    <button
                      type="button"
                      onClick={handleBack}
                      className="inline-flex items-center justify-center gap-2 min-h-[48px] px-[22px] py-3.5 rounded-[8px] bg-[#e3eaf4] hover:bg-[#d3ddec] text-[#1d3557] font-semibold text-[16px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#f6b324]"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      <span>Retour</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canAdvanceFromStep1}
                      onClick={handleNext}
                      className="inline-flex items-center justify-center gap-2 min-h-[48px] px-[22px] py-3.5 rounded-[8px] bg-[#1a5db0] hover:bg-[#144a90] disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold text-[16px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#f6b324]"
                    >
                      <span>Suivant</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 2: Traceability + Fast +/- Production Quantities */}
              {step === 2 && config && (
                <div>
                  <h1 className="font-display font-bold text-[25px] sm:text-[30px] leading-[1.15] text-[#102a4c] m-0 mb-1.5">
                    Quantités de production
                  </h1>
                  <p className="text-[#5d6b78] m-0 mb-[18px] max-w-[62ch]">
                    {activeTypes.length === 1
                      ? `Renseignez le poste, le pilote et les quantités pour le format ${activeTypes[0].toUpperCase()}.`
                      : 'Renseignez le poste, le pilote et les quantités pour Standard et Euro.'}
                  </p>

                  {/* Shift & Pilot Traceability Panel */}
                  <div className="border-[1.5px] border-[#d3deec] bg-[#f5f9fe] rounded-[10px] p-4 mb-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <div className="font-semibold text-[13px] text-[#2a4468] mb-2">
                          Poste (équipe)
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          {SHIFTS.map((s) => {
                            const active = shift === s;
                            return (
                              <button
                                key={s}
                                type="button"
                                onClick={() => setShift(s)}
                                className={`min-h-[46px] px-2 rounded-[8px] font-semibold text-[14px] border-[1.5px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#f6b324] ${
                                  active
                                    ? 'bg-[#123a78] border-[#123a78] text-white'
                                    : 'bg-white border-[#bcc5cc] text-[#102a4c] hover:border-[#1a5db0]'
                                }`}
                              >
                                {s}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="operator-input"
                          className="block font-semibold text-[13px] text-[#2a4468] mb-2"
                        >
                          Pilote / Opérateur
                        </label>
                        <input
                          id="operator-input"
                          type="text"
                          value={operator}
                          onChange={(e) => handleOperatorChange(e.target.value)}
                          placeholder="Ex : Y. Benali ou OP-14"
                          maxLength={80}
                          className="w-full min-h-[46px] px-3.5 rounded-[8px] border-[1.5px] border-[#bcc5cc] bg-white text-[16px] font-medium text-[#102a4c] focus:outline-none focus:border-[#1a5db0] focus:ring-4 focus:ring-[#1a5db0]/20"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Pallet Quantities with Fast +/- Steppers */}
                  <div className="flex flex-col gap-3.5">
                    {activeTypes.map((type) => {
                      const entry = safeEntries[type] ?? createEmptyEntry();
                      const totalUnits = calculateTypeTotal(config, type, entry);
                      return (
                        <div
                          key={type}
                          className="border-[1.5px] border-[#d3deec] rounded-[10px] p-4 sm:p-[18px] bg-white"
                        >
                          <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
                            <strong className="font-display font-bold text-[22px] bg-[#123a78] text-white px-3 py-0.5 rounded-[5px]">
                              {type.toUpperCase()}
                            </strong>
                            <span className="bg-[#e8eff9] text-[#2a4468] rounded-[6px] px-2.5 py-1 text-[13px] font-medium tabular-nums">
                              {fmt(config.pallets[type])} unités / palette
                            </span>
                          </div>

                          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                            {/* Palettes */}
                            <div className="flex flex-col gap-1.5">
                              <div className="flex items-center justify-between">
                                <label
                                  htmlFor={`${type}-pallets`}
                                  className="font-semibold text-[14px] text-[#2a4468]"
                                >
                                  Nombre de palettes
                                </label>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleStepValue(type, 'pallets', 5)}
                                    className="px-2 py-0.5 text-[12px] font-semibold bg-[#e3eaf4] hover:bg-[#d3ddec] text-[#1d3557] rounded cursor-pointer"
                                  >
                                    +5
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleStepValue(type, 'pallets', 10)}
                                    className="px-2 py-0.5 text-[12px] font-semibold bg-[#e3eaf4] hover:bg-[#d3ddec] text-[#1d3557] rounded cursor-pointer"
                                  >
                                    +10
                                  </button>
                                </div>
                              </div>
                              <div className="flex items-stretch gap-1.5">
                                <button
                                  type="button"
                                  aria-label={`Diminuer palettes ${type}`}
                                  onClick={() => handleStepValue(type, 'pallets', -1)}
                                  className="w-12 shrink-0 min-h-[52px] rounded-[8px] border-[1.5px] border-[#bcc5cc] bg-[#f2f6fc] hover:bg-[#e3eaf4] active:bg-[#d3ddec] text-[#102a4c] inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Minus className="w-5 h-5" />
                                </button>
                                <input
                                  id={`${type}-pallets`}
                                  type="number"
                                  inputMode="numeric"
                                  min={0}
                                  step={1}
                                  value={entry.pallets}
                                  onFocus={(e) => {
                                    if (e.target.value === '0') e.target.select();
                                  }}
                                  onChange={(e) =>
                                    handleValueChange(type, 'pallets', e.target.value)
                                  }
                                  className="w-full min-w-0 px-2 py-2.5 border-[1.5px] border-[#bcc5cc] rounded-[8px] font-semibold text-[22px] text-center bg-white text-[#102a4c] tabular-nums focus:outline-none focus:border-[#1a5db0] focus:ring-4 focus:ring-[#1a5db0]/20"
                                />
                                <button
                                  type="button"
                                  aria-label={`Augmenter palettes ${type}`}
                                  onClick={() => handleStepValue(type, 'pallets', 1)}
                                  className="w-12 shrink-0 min-h-[52px] rounded-[8px] border-[1.5px] border-[#1a5db0] bg-[#e3eefb] hover:bg-[#d2e4f8] active:bg-[#c0daf5] text-[#123a78] inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Plus className="w-5 h-5" />
                                </button>
                              </div>
                            </div>

                            {/* Perte */}
                            <div className="flex flex-col gap-1.5">
                              <div className="flex items-center justify-between">
                                <label
                                  htmlFor={`${type}-perte`}
                                  className="font-semibold text-[14px] text-[#2a4468]"
                                >
                                  Perte (Unité)
                                </label>
                                <button
                                  type="button"
                                  onClick={() => handleStepValue(type, 'perte', 10)}
                                  className="px-2 py-0.5 text-[12px] font-semibold bg-[#e3eaf4] hover:bg-[#d3ddec] text-[#1d3557] rounded cursor-pointer"
                                >
                                  +10
                                </button>
                              </div>
                              <div className="flex items-stretch gap-1.5">
                                <button
                                  type="button"
                                  aria-label={`Diminuer perte ${type}`}
                                  onClick={() => handleStepValue(type, 'perte', -1)}
                                  className="w-12 shrink-0 min-h-[52px] rounded-[8px] border-[1.5px] border-[#bcc5cc] bg-[#f2f6fc] hover:bg-[#e3eaf4] active:bg-[#d3ddec] text-[#102a4c] inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Minus className="w-5 h-5" />
                                </button>
                                <input
                                  id={`${type}-perte`}
                                  type="number"
                                  inputMode="decimal"
                                  step="any"
                                  min={0}
                                  value={entry.perte}
                                  onFocus={(e) => {
                                    if (e.target.value === '0') e.target.select();
                                  }}
                                  onChange={(e) =>
                                    handleValueChange(type, 'perte', e.target.value)
                                  }
                                  className="w-full min-w-0 px-2 py-2.5 border-[1.5px] border-[#bcc5cc] rounded-[8px] font-semibold text-[22px] text-center bg-white text-[#102a4c] tabular-nums focus:outline-none focus:border-[#1a5db0] focus:ring-4 focus:ring-[#1a5db0]/20"
                                />
                                <button
                                  type="button"
                                  aria-label={`Augmenter perte ${type}`}
                                  onClick={() => handleStepValue(type, 'perte', 1)}
                                  className="w-12 shrink-0 min-h-[52px] rounded-[8px] border-[1.5px] border-[#1a5db0] bg-[#e3eefb] hover:bg-[#d2e4f8] active:bg-[#c0daf5] text-[#123a78] inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Plus className="w-5 h-5" />
                                </button>
                              </div>
                            </div>

                            {/* Fraction */}
                            <div className="flex flex-col gap-1.5">
                              <div className="flex items-center justify-between">
                                <label
                                  htmlFor={`${type}-fraction`}
                                  className="font-semibold text-[14px] text-[#2a4468]"
                                >
                                  Fraction (Unité)
                                </label>
                                <button
                                  type="button"
                                  onClick={() => handleStepValue(type, 'fraction', 10)}
                                  className="px-2 py-0.5 text-[12px] font-semibold bg-[#e3eaf4] hover:bg-[#d3ddec] text-[#1d3557] rounded cursor-pointer"
                                >
                                  +10
                                </button>
                              </div>
                              <div className="flex items-stretch gap-1.5">
                                <button
                                  type="button"
                                  aria-label={`Diminuer fraction ${type}`}
                                  onClick={() => handleStepValue(type, 'fraction', -1)}
                                  className="w-12 shrink-0 min-h-[52px] rounded-[8px] border-[1.5px] border-[#bcc5cc] bg-[#f2f6fc] hover:bg-[#e3eaf4] active:bg-[#d3ddec] text-[#102a4c] inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Minus className="w-5 h-5" />
                                </button>
                                <input
                                  id={`${type}-fraction`}
                                  type="number"
                                  inputMode="decimal"
                                  step="any"
                                  min={0}
                                  value={entry.fraction}
                                  onFocus={(e) => {
                                    if (e.target.value === '0') e.target.select();
                                  }}
                                  onChange={(e) =>
                                    handleValueChange(
                                      type,
                                      'fraction',
                                      e.target.value
                                    )
                                  }
                                  className="w-full min-w-0 px-2 py-2.5 border-[1.5px] border-[#bcc5cc] rounded-[8px] font-semibold text-[22px] text-center bg-white text-[#102a4c] tabular-nums focus:outline-none focus:border-[#1a5db0] focus:ring-4 focus:ring-[#1a5db0]/20"
                                />
                                <button
                                  type="button"
                                  aria-label={`Augmenter fraction ${type}`}
                                  onClick={() => handleStepValue(type, 'fraction', 1)}
                                  className="w-12 shrink-0 min-h-[52px] rounded-[8px] border-[1.5px] border-[#1a5db0] bg-[#e3eefb] hover:bg-[#d2e4f8] active:bg-[#c0daf5] text-[#123a78] inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Plus className="w-5 h-5" />
                                </button>
                              </div>
                            </div>
                          </div>

                          <div className="bg-[#123a78] text-[#dbe4ea] px-4 py-3.5 rounded-[8px] mt-4 flex items-baseline justify-between gap-3 border-l-[6px] border-[#f6b324]">
                            <span className="text-[14px] sm:text-[15px]">
                              Total fabrication (unités)
                            </span>
                            <strong className="font-display font-bold text-[28px] sm:text-[34px] text-white tabular-nums leading-none">
                              {fmt(totalUnits)}
                            </strong>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between gap-2.5 mt-6 flex-wrap">
                    <button
                      type="button"
                      onClick={handleBack}
                      className="inline-flex items-center justify-center gap-2 min-h-[48px] px-[22px] py-3.5 rounded-[8px] bg-[#e3eaf4] hover:bg-[#d3ddec] text-[#1d3557] font-semibold text-[16px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#f6b324]"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      <span>Retour</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleNext}
                      className="inline-flex items-center justify-center gap-2 min-h-[48px] px-[22px] py-3.5 rounded-[8px] bg-[#1a5db0] hover:bg-[#144a90] text-white font-semibold text-[16px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#f6b324]"
                    >
                      <span>Calculer</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 3: Results & Thermal Print Sheets */}
              {step === 3 && config && (
                <div>
                  <p className="no-print text-[#5d6b78] m-0 mb-2">
                    Vérifiez les résultats avant impression ({resultDateIso}).
                  </p>

                  {activeTypes.map((type, idx) => {
                    const entry = safeEntries[type] ?? createEmptyEntry();
                    const totalUnits = calculateTypeTotal(config, type, entry);
                    const rows = calculated[type] ?? [];

                    return (
                      <section
                        key={type}
                        className={`print-section ${
                          idx > 0
                            ? 'mt-[30px] pt-6 border-t-2 border-dashed border-[#d3deec]'
                            : ''
                        }`}
                      >
                        <div className="print-head mb-1.5">
                          <h1 className="print-head-kicker font-display font-bold text-[15px] text-[#5d6b78] tracking-[0.5px] m-0">
                            PRODUCTION
                          </h1>
                          <div className="print-head-machine text-[#102a4c]">
                            <b>{machine}</b>
                            {product ? ` — ${product}` : ''}
                          </div>
                          <div className="flex items-center gap-3 flex-wrap mt-2 mb-2">
                            <h2 className="print-head-type inline-block font-display font-semibold text-[19px] bg-[#123a78] text-white px-3 py-0.5 rounded-[5px] m-0">
                              {type.toUpperCase()}
                            </h2>
                            <span className="text-[14px] text-[#2a4468]">
                              Poste : <b>{shift}</b> · Pilote :{' '}
                              <b>{operator.trim() || pilotName || '—'}</b>
                            </span>
                          </div>
                        </div>

                        <div className="print-summary grid grid-cols-2 sm:grid-cols-4 gap-2.5 my-3.5">
                          <div className="print-metric bg-white border-[1.5px] border-[#d3deec] px-3.5 py-3 rounded-[8px]">
                            <span className="print-metric-label block text-[#5d6b78] text-[13px]">
                              Palettes
                            </span>
                            <b className="print-metric-value font-display font-bold text-[26px] text-[#102a4c] tabular-nums leading-tight">
                              {fmt(entry.pallets)}
                            </b>
                          </div>
                          <div className="print-metric bg-white border-[1.5px] border-[#d3deec] px-3.5 py-3 rounded-[8px]">
                            <span className="print-metric-label block text-[#5d6b78] text-[13px]">
                              Perte
                            </span>
                            <b className="print-metric-value font-display font-bold text-[26px] text-[#102a4c] tabular-nums leading-tight">
                              {fmt(entry.perte)}
                            </b>
                          </div>
                          <div className="print-metric bg-white border-[1.5px] border-[#d3deec] px-3.5 py-3 rounded-[8px]">
                            <span className="print-metric-label block text-[#5d6b78] text-[13px]">
                              Fraction
                            </span>
                            <b className="print-metric-value font-display font-bold text-[26px] text-[#102a4c] tabular-nums leading-tight">
                              {fmt(entry.fraction)}
                            </b>
                          </div>
                          <div className="print-metric bg-white border-[1.5px] border-[#d3deec] px-3.5 py-3 rounded-[8px]">
                            <span className="print-metric-label block text-[#5d6b78] text-[13px]">
                              Total fabrication
                            </span>
                            <b className="print-metric-value font-display font-bold text-[26px] text-[#102a4c] tabular-nums leading-tight">
                              {fmt(totalUnits)}
                            </b>
                          </div>
                        </div>

                        <h2 className="print-cons-title font-display font-semibold text-[19px] text-[#102a4c] mt-4 mb-2">
                          Consommation des matières
                        </h2>

                        <div className="overflow-x-auto">
                          <table className="print-table w-full border-collapse mt-2 text-[14px]">
                            <thead>
                              <tr>
                                <th className="text-left py-[11px] px-2 text-[#5d6b78] text-[13px] font-semibold border-b-2 border-[#123a78] whitespace-nowrap">
                                  Numéro d&apos;article
                                </th>
                                <th className="text-left py-[11px] px-2 text-[#5d6b78] text-[13px] font-semibold border-b-2 border-[#123a78]">
                                  Nom d&apos;article
                                </th>
                                <th className="text-right py-[11px] px-2 text-[#5d6b78] text-[13px] font-semibold border-b-2 border-[#123a78] whitespace-nowrap">
                                  Consommation
                                </th>
                                <th className="text-left py-[11px] px-2 text-[#5d6b78] text-[13px] font-semibold border-b-2 border-[#123a78] whitespace-nowrap">
                                  Unité
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {rows.map((item, rowIdx) => (
                                <tr
                                  key={`${item.code}-${rowIdx}`}
                                  className={rowIdx % 2 === 1 ? 'bg-[#f2f6fc]' : ''}
                                >
                                  <td className="py-[11px] px-2 border-b border-[#d3deec] whitespace-nowrap tabular-nums">
                                    {item.code}
                                  </td>
                                  <td className="py-[11px] px-2 border-b border-[#d3deec]">
                                    {item.name}
                                  </td>
                                  <td className="py-[11px] px-2 border-b border-[#d3deec] text-right font-semibold tabular-nums whitespace-nowrap">
                                    {fmt(item.qty, item.decimals)}
                                  </td>
                                  <td className="py-[11px] px-2 border-b border-[#d3deec] whitespace-nowrap">
                                    {item.unit}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <p className="print-date text-[12px] text-[#5d6b78] mt-3 mb-0 text-right tabular-nums">
                          Date : {resultTimestamp}
                        </p>
                      </section>
                    );
                  })}

                  {/* Result Actions */}
                  <div className="no-print flex items-center justify-between gap-2.5 mt-6 flex-wrap">
                    <button
                      type="button"
                      onClick={handleBack}
                      className="inline-flex items-center justify-center gap-2 min-h-[48px] px-[22px] py-3.5 rounded-[8px] bg-[#e3eaf4] hover:bg-[#d3ddec] text-[#1d3557] font-semibold text-[16px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#f6b324]"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      <span>Modifier</span>
                    </button>
                    <button
                      type="button"
                      disabled={savingRecord}
                      onClick={handleSave}
                      className="inline-flex items-center justify-center gap-2 min-h-[48px] px-[22px] py-3.5 rounded-[8px] bg-[#1a5db0] hover:bg-[#144a90] disabled:opacity-50 text-white font-semibold text-[16px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#f6b324]"
                    >
                      <Save className="w-4 h-4" />
                      <span>
                        {savingRecord
                          ? 'Enregistrement...'
                          : 'Enregistrer la production'}
                      </span>
                    </button>
                  </div>

                  <div className="no-print flex items-center justify-between gap-2.5 mt-3 flex-wrap">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <button
                        type="button"
                        onClick={handleDownloadPdf}
                        className="inline-flex items-center justify-center gap-2 min-h-[48px] px-[22px] py-3.5 rounded-[8px] bg-[#1a5db0] hover:bg-[#144a90] text-white font-semibold text-[16px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#f6b324]"
                      >
                        <FileText className="w-4 h-4" />
                        <span>Télécharger PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={handlePrint}
                        className="inline-flex items-center justify-center gap-2 min-h-[48px] px-[22px] py-3.5 rounded-[8px] bg-[#e3eaf4] hover:bg-[#d3ddec] text-[#1d3557] font-semibold text-[16px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#f6b324]"
                      >
                        <Printer className="w-4 h-4" />
                        <span>Imprimer</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleExportCsv}
                        className="inline-flex items-center justify-center gap-2 min-h-[48px] px-[22px] py-3.5 rounded-[8px] bg-[#e3eaf4] hover:bg-[#d3ddec] text-[#1d3557] font-semibold text-[16px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#f6b324]"
                      >
                        <Download className="w-4 h-4" />
                        <span>CSV</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleReset}
                      className="inline-flex items-center justify-center gap-2 min-h-[48px] px-[22px] py-3.5 rounded-[8px] bg-[#e3eaf4] hover:bg-[#d3ddec] text-[#1d3557] font-semibold text-[16px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#f6b324]"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Nouvelle saisie</span>
                    </button>
                  </div>

                  <p className="no-print text-[13px] text-[#5d6b78] mt-4 mb-0">
                    {activeTypes.length === 1
                      ? `Format ${activeTypes[0].toUpperCase()} prêt pour impression (ticket 100×160 mm).`
                      : 'Standard et Euro sont imprimés séparément, avec leurs propres quantités et consommations (format ticket 100×160 mm).'}
                  </p>
                </div>
              )}
            </section>

            {/* Private Per-User History Card */}
            <section className="no-print bg-white border border-[#d3deec] rounded-[10px] p-4 sm:p-[26px] mt-[18px] shadow-[0_1px_0_#fff_inset,0_2px_6px_rgba(20,32,43,0.06)]">
              <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
                <div className="flex items-center gap-2">
                  {isCloudSynced ? (
                    <Cloud className="w-5 h-5 text-[#1a5db0]" />
                  ) : (
                    <HardDrive className="w-5 h-5 text-[#5d6b78]" />
                  )}
                  <h2 className="font-display font-semibold text-[19px] text-[#102a4c] m-0">
                    {isCloudSynced
                      ? 'Mes productions (privées)'
                      : 'Mes productions (hors ligne)'}
                  </h2>
                </div>
                {!isCloudSynced && activeHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearLocalHistory}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium text-[#5d6b78] hover:text-red-700 bg-[#f2f6fc] hover:bg-red-50 rounded-[6px] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Vider</span>
                  </button>
                )}
              </div>

              {/* Filter controls (Machine, Shift, Date) */}
              {activeHistory.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 p-3 mb-3 rounded-[8px] bg-[#f5f9fe] border border-[#d3deec] items-end">
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="filter-machine"
                      className="text-[12px] font-semibold text-[#2a4468] flex items-center gap-1"
                    >
                      <Filter className="w-3 h-3" />
                      <span>Machine</span>
                    </label>
                    <select
                      id="filter-machine"
                      value={filterMachine}
                      onChange={(e) => setFilterMachine(e.target.value)}
                      className="min-h-[38px] px-2.5 rounded-[6px] border border-[#bcc5cc] bg-white text-[13px] text-[#102a4c] focus:outline-none focus:border-[#1a5db0]"
                    >
                      <option value="">Toutes</option>
                      {filterMachineOptions.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="filter-shift"
                      className="text-[12px] font-semibold text-[#2a4468]"
                    >
                      Poste
                    </label>
                    <select
                      id="filter-shift"
                      value={filterShift}
                      onChange={(e) => setFilterShift(e.target.value)}
                      className="min-h-[38px] px-2.5 rounded-[6px] border border-[#bcc5cc] bg-white text-[13px] text-[#102a4c] focus:outline-none focus:border-[#1a5db0]"
                    >
                      <option value="">Tous</option>
                      {SHIFTS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="filter-date"
                      className="text-[12px] font-semibold text-[#2a4468]"
                    >
                      Date
                    </label>
                    <input
                      id="filter-date"
                      type="date"
                      value={filterDate}
                      onChange={(e) => setFilterDate(e.target.value)}
                      className="min-h-[38px] px-2.5 rounded-[6px] border border-[#bcc5cc] bg-white text-[13px] text-[#102a4c] tabular-nums focus:outline-none focus:border-[#1a5db0]"
                    />
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-2 min-h-[38px]">
                    {hasActiveFilters ? (
                      <button
                        type="button"
                        onClick={() => {
                          setFilterMachine('');
                          setFilterShift('');
                          setFilterDate('');
                        }}
                        className="min-h-[38px] px-3 rounded-[6px] bg-white border border-[#d3deec] hover:bg-[#e3eaf4] text-[#1d3557] text-[13px] font-semibold cursor-pointer"
                      >
                        Effacer filtres
                      </button>
                    ) : (
                      <span className="text-[12px] text-[#5d6b78] tabular-nums">
                        {activeHistory.length}{' '}
                        {activeHistory.length > 1
                          ? 'enregistrements'
                          : 'enregistrement'}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {activeHistory.length === 0 ? (
                <p className="text-[#5d6b78] m-0 mt-2">
                  {isCloudSynced
                    ? 'Aucune production enregistrée sur votre compte.'
                    : 'Aucune production enregistrée sur cet appareil.'}
                </p>
              ) : filteredHistory.length === 0 ? (
                <p className="text-[#5d6b78] m-0 mt-2">
                  Aucun enregistrement ne correspond aux filtres sélectionnés.
                </p>
              ) : (
                <div>
                  {hasActiveFilters && (
                    <div className="text-[12px] text-[#5d6b78] mb-2 tabular-nums">
                      {filteredHistory.length} sur {activeHistory.length}{' '}
                      enregistrements affichés
                    </div>
                  )}

                  {displayedHistory.map((record) => {
                    const totalsText = Object.entries(record.totals)
                      .map(([k, v]) => `${k}: ${fmt(v)}`)
                      .join(' / ');
                    const statusLabel =
                      record.syncStatus === 'pending'
                        ? 'en attente de sync'
                        : record.source === 'cloud'
                          ? 'synchronisé'
                          : 'local';
                    return (
                      <div
                        key={record.id}
                        className="py-3 border-b border-[#d3deec] last:border-b-0 flex items-center justify-between gap-3 flex-wrap"
                      >
                        <button
                          type="button"
                          onClick={() => handleLoadRecord(record)}
                          className="text-left min-w-0 flex-1 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a5db0] rounded"
                        >
                          <div className="text-[#102a4c] group-hover:text-[#1a5db0] transition-colors font-semibold">
                            {record.machine} {record.product || ''}
                          </div>
                          <div className="text-[13px] text-[#5d6b78] tabular-nums">
                            {record.date} · {record.shift} · {record.operator || '—'} ·{' '}
                            {totalsText} · {statusLabel}
                          </div>
                        </button>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleLoadRecord(record)}
                            className="px-3 py-1.5 text-[13px] font-medium text-[#1d3557] bg-[#e3eaf4] hover:bg-[#d3ddec] rounded-[6px] transition-colors cursor-pointer"
                          >
                            Ouvrir
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteRecord(record)}
                            aria-label={`Supprimer l'enregistrement ${record.machine}`}
                            className="w-8 h-8 inline-flex items-center justify-center text-[#5d6b78] hover:text-red-700 hover:bg-red-50 rounded-[6px] transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {filteredHistory.length > 10 && (
                    <button
                      type="button"
                      onClick={() => setShowAllHistory((prev) => !prev)}
                      className="mt-3 text-[13px] font-medium text-[#1a5db0] hover:underline cursor-pointer"
                    >
                      {showAllHistory
                        ? 'Afficher les 10 derniers'
                        : `Voir tout l’historique (${filteredHistory.length})`}
                    </button>
                  )}
                </div>
              )}

              <p className="text-[13px] text-[#5d6b78] mt-4 mb-0">
                {isCloudSynced
                  ? 'Chaque utilisateur voit uniquement ses propres productions. Les saisies hors ligne sont envoyées automatiquement au retour d’Internet.'
                  : 'Les saisies sont conservées localement et envoyées sur votre compte dès votre connexion Internet.'}
              </p>
            </section>
          </>
        )}
      </main>

      {/* First-Time / Edit Pilot Name Modal */}
      <PilotNameModal
        open={pilotModalOpen}
        initialName={pilotName}
        required={pilotRequired && !pilotName}
        saving={savingPilot}
        onSave={handleSavePilotName}
        onClose={() => setPilotModalOpen(false)}
      />

      {/* Saved Confirmation Modal */}
      {savedModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="saved-modal-title"
          className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#102a4c]/50"
          onClick={() => setSavedModalOpen(false)}
        >
          <div
            className="w-full max-w-[400px] bg-white border border-[#d3deec] rounded-[12px] p-6 text-center shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <CheckCircle2 className="w-12 h-12 text-[#3f8f3a] mx-auto mb-3" />
            <h2
              id="saved-modal-title"
              className="font-display font-bold text-[24px] text-[#102a4c] m-0 mb-1.5"
            >
              Production enregistrée
            </h2>
            <p className="text-[#5d6b78] text-[15px] m-0 mb-5">
              {lastSavedMode === 'cloud'
                ? 'Enregistré sur votre compte cloud personnel.'
                : lastSavedMode === 'offline-queued'
                  ? 'Enregistré hors ligne — sera synchronisé automatiquement dès le retour d’Internet.'
                  : 'Enregistré sur cet appareil. Connectez-vous avec Google pour synchroniser.'}
            </p>
            <button
              type="button"
              onClick={() => setSavedModalOpen(false)}
              className="min-h-[46px] px-7 rounded-[8px] bg-[#1a5db0] hover:bg-[#144a90] text-white font-semibold text-[15px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#f6b324]"
            >
              Continuer
            </button>
          </div>
        </div>
      )}

      {/* Thermal Ticket Print Preview Modal (100×160 mm) */}
      {printPreviewOpen && printableTicketHtml && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="print-modal-title"
          className="no-print fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#102a4c]/60"
          onClick={() => setPrintPreviewOpen(false)}
        >
          <div
            className="w-full max-w-[680px] max-h-[92vh] bg-white border border-[#d3deec] rounded-[12px] shadow-xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 bg-[#123a78] text-white border-b-2 border-[#f6b324]">
              <div>
                <h2
                  id="print-modal-title"
                  className="font-display font-bold text-[20px] leading-tight m-0"
                >
                  Impression ticket (100×160 mm)
                </h2>
                <p className="text-[12px] text-[#dbe4ea] m-0 mt-0.5">
                  {machine}
                  {product ? ` — ${product}` : ''} · {shift} ·{' '}
                  {operator.trim() || pilotName || '—'} ·{' '}
                  {activeTypes.map((t) => t.toUpperCase()).join(' + ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPrintPreviewOpen(false)}
                aria-label="Fermer l’aperçu"
                className="w-9 h-9 inline-flex items-center justify-center rounded-md text-white/80 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {printStatus && (
              <div className="px-5 py-2.5 bg-[#fef7e6] border-b border-[#f6b324]/40 text-[13px] text-[#5c3d00]">
                {printStatus}
              </div>
            )}

            <div className="flex-1 min-h-[340px] bg-[#e8f0f9] p-3 overflow-hidden">
              <iframe
                ref={previewFrameRef}
                title="Aperçu ticket 100×160 mm"
                srcDoc={printableTicketHtml}
                className="w-full h-[55vh] max-h-[540px] bg-white border border-[#d3deec] rounded-[6px]"
              />
            </div>

            <div className="px-5 py-3.5 bg-white border-t border-[#d3deec] flex items-center justify-between gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-[8px] bg-[#1a5db0] hover:bg-[#144a90] text-white font-semibold text-[14px] transition-colors cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                <span>Télécharger PDF (100×160 mm)</span>
              </button>

              <div className="flex items-center gap-2 flex-wrap">
                {canShareFiles && (
                  <button
                    type="button"
                    onClick={handleSharePdf}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-[8px] bg-[#e3eaf4] hover:bg-[#d3ddec] text-[#1d3557] font-semibold text-[14px] transition-colors cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>Partager PDF</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-[8px] bg-[#e3eaf4] hover:bg-[#d3ddec] text-[#1d3557] font-semibold text-[14px] transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>CSV</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
