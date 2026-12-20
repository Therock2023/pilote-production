import {
  AlertCircle,
  ArrowLeft,
  Check,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  MachineCatalogMap,
  MachineConfig,
  MaterialTuple,
  PRODUCTION_DATA,
  PalletType,
  cloneCatalog,
  fmt,
  hasProducts,
} from '../lib/productionData';

interface MachineEditorProps {
  catalog: MachineCatalogMap;
  isCloudSynced: boolean;
  saving: boolean;
  onSave: (nextCatalog: MachineCatalogMap) => Promise<void>;
  onResetDefaults: () => Promise<void>;
  onBackToEntry: () => void;
}

const UNITS = ['UNITE', 'KG', 'PIECE'] as const;

export function MachineEditor({
  catalog,
  isCloudSynced,
  saving,
  onSave,
  onResetDefaults,
  onBackToEntry,
}: MachineEditorProps) {
  const [draft, setDraft] = useState<MachineCatalogMap>(() =>
    cloneCatalog(catalog)
  );
  const [isDirty, setIsDirty] = useState(false);

  const machineNames = useMemo(() => Object.keys(draft), [draft]);
  const [selectedMachine, setSelectedMachine] = useState<string>(
    () => Object.keys(catalog)[0] ?? ''
  );
  const [selectedProduct, setSelectedProduct] = useState<string>('');

  // Inline creation states
  const [addingMachine, setAddingMachine] = useState(false);
  const [newMachineName, setNewMachineName] = useState('');
  const [newMachineMulti, setNewMachineMulti] = useState(false);
  const [newMachineProduct, setNewMachineProduct] = useState('1L');
  const [newMachineStdCap, setNewMachineStdCap] = useState('1020');
  const [newMachineHasEuro, setNewMachineHasEuro] = useState(false);
  const [newMachineEuroCap, setNewMachineEuroCap] = useState('870');

  const [addingProduct, setAddingProduct] = useState(false);
  const [newVariantName, setNewVariantName] = useState('');
  const [newVariantStdCap, setNewVariantStdCap] = useState('1020');
  const [newVariantHasEuro, setNewVariantHasEuro] = useState(true);
  const [newVariantEuroCap, setNewVariantEuroCap] = useState('870');

  const [confirmDeleteMachine, setConfirmDeleteMachine] = useState(false);
  const [confirmDeleteProduct, setConfirmDeleteProduct] = useState(false);
  const [confirmResetFactory, setConfirmResetFactory] = useState(false);

  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Keep draft synced with upstream cloud updates only when user has no unsaved edits
  useEffect(() => {
    if (!isDirty) {
      const next = cloneCatalog(catalog);
      setDraft(next);
      if (!next[selectedMachine]) {
        setSelectedMachine(Object.keys(next)[0] ?? '');
        setSelectedProduct('');
      }
    }
  }, [catalog, isDirty, selectedMachine]);

  const currentEntry = selectedMachine ? draft[selectedMachine] : undefined;
  const productNames = useMemo(
    () =>
      currentEntry && hasProducts(currentEntry)
        ? Object.keys(currentEntry.products)
        : [],
    [currentEntry]
  );

  // Ensure a valid selectedProduct when viewing a multi-product machine
  useEffect(() => {
    if (currentEntry && hasProducts(currentEntry)) {
      if (!selectedProduct || !currentEntry.products[selectedProduct]) {
        setSelectedProduct(Object.keys(currentEntry.products)[0] ?? '');
      }
    } else if (selectedProduct) {
      setSelectedProduct('');
    }
  }, [currentEntry, selectedProduct]);

  const currentConfig: MachineConfig | null = useMemo(() => {
    if (!currentEntry) return null;
    if (hasProducts(currentEntry)) {
      return currentEntry.products[selectedProduct] ?? null;
    }
    return currentEntry;
  }, [currentEntry, selectedProduct]);

  const supportsEuro = Boolean(currentConfig?.types.includes('euro'));

  const updateCurrentConfig = (updater: (cfg: MachineConfig) => MachineConfig) => {
    if (!selectedMachine) return;
    setDraft((prev) => {
      const entry = prev[selectedMachine];
      if (!entry) return prev;
      const next = { ...prev };
      if (hasProducts(entry)) {
        const prodCfg = entry.products[selectedProduct];
        if (!prodCfg) return prev;
        next[selectedMachine] = {
          products: {
            ...entry.products,
            [selectedProduct]: updater(prodCfg),
          },
        };
      } else {
        next[selectedMachine] = updater(entry);
      }
      return next;
    });
    setIsDirty(true);
    setNotice(null);
  };

  const handleToggleEuro = (enable: boolean) => {
    updateCurrentConfig((cfg) => {
      const nextTypes: PalletType[] = enable ? ['standard', 'euro'] : ['standard'];
      const nextPallets = { ...cfg.pallets };
      if (enable && (!nextPallets.euro || nextPallets.euro <= 0)) {
        nextPallets.euro = nextPallets.standard ?? 1000;
      }
      if (!enable) {
        delete nextPallets.euro;
      }
      const nextOverrides = cfg.materialRatesByType
        ? { ...cfg.materialRatesByType }
        : undefined;
      if (!enable && nextOverrides) {
        delete nextOverrides.euro;
      }
      return {
        ...cfg,
        types: nextTypes,
        pallets: nextPallets,
        materialRatesByType:
          nextOverrides && Object.keys(nextOverrides).length > 0
            ? nextOverrides
            : undefined,
      };
    });
  };

  const handleCapacityChange = (type: PalletType, rawValue: string) => {
    const parsed = Number(rawValue);
    updateCurrentConfig((cfg) => ({
      ...cfg,
      pallets: {
        ...cfg.pallets,
        [type]: Number.isFinite(parsed) && parsed >= 0 ? parsed : 0,
      },
    }));
  };

  const handleMaterialChange = (
    index: number,
    field: 'code' | 'name' | 'rate' | 'unit',
    value: string
  ) => {
    updateCurrentConfig((cfg) => {
      const oldTuple = cfg.materials[index];
      if (!oldTuple) return cfg;
      const oldCode = oldTuple[0];
      const nextMaterials: MaterialTuple[] = cfg.materials.map((item, idx) => {
        if (idx !== index) return item;
        const nextCode = field === 'code' ? value : item[0];
        const nextName = field === 'name' ? value : item[1];
        const nextRate =
          field === 'rate'
            ? value === ''
              ? 0
              : Number(value)
            : item[2];
        const nextUnit = field === 'unit' ? value : item[3];
        return [
          nextCode,
          nextName,
          Number.isFinite(nextRate) && nextRate >= 0 ? nextRate : 0,
          nextUnit,
        ];
      });

      // Keep Euro override aligned if material code changed
      let nextOverrides = cfg.materialRatesByType;
      if (field === 'code' && oldCode !== value && nextOverrides?.euro) {
        const euroMap = { ...nextOverrides.euro };
        if (oldCode in euroMap) {
          euroMap[value] = euroMap[oldCode];
          delete euroMap[oldCode];
          nextOverrides = { ...nextOverrides, euro: euroMap };
        }
      }

      return {
        ...cfg,
        materials: nextMaterials,
        materialRatesByType: nextOverrides,
      };
    });
  };

  const handleEuroOverrideChange = (code: string, rawValue: string) => {
    updateCurrentConfig((cfg) => {
      const currentEuro = { ...(cfg.materialRatesByType?.euro ?? {}) };
      const trimmed = rawValue.trim();
      if (trimmed === '') {
        delete currentEuro[code];
      } else {
        const parsed = Number(trimmed);
        if (Number.isFinite(parsed) && parsed >= 0) {
          currentEuro[code] = parsed;
        }
      }
      const nextByType = { ...(cfg.materialRatesByType ?? {}) };
      if (Object.keys(currentEuro).length > 0) {
        nextByType.euro = currentEuro;
      } else {
        delete nextByType.euro;
      }
      return {
        ...cfg,
        materialRatesByType:
          Object.keys(nextByType).length > 0 ? nextByType : undefined,
      };
    });
  };

  const handleAddMaterial = () => {
    updateCurrentConfig((cfg) => {
      const nextIdx = cfg.materials.length + 1;
      const newMat: MaterialTuple = [`MAT-${nextIdx}`, 'NOUVELLE MATIÈRE', 0, 'UNITE'];
      return {
        ...cfg,
        materials: [...cfg.materials, newMat],
      };
    });
  };

  const handleDeleteMaterial = (index: number) => {
    updateCurrentConfig((cfg) => {
      const removed = cfg.materials[index];
      const nextMaterials = cfg.materials.filter((_, i) => i !== index);
      let nextOverrides = cfg.materialRatesByType;
      if (removed && nextOverrides?.euro && removed[0] in nextOverrides.euro) {
        const euroMap = { ...nextOverrides.euro };
        delete euroMap[removed[0]];
        nextOverrides =
          Object.keys(euroMap).length > 0
            ? { ...nextOverrides, euro: euroMap }
            : undefined;
      }
      return {
        ...cfg,
        materials: nextMaterials,
        materialRatesByType: nextOverrides,
      };
    });
  };

  const handleCreateMachine = () => {
    const cleanName = newMachineName.trim().toUpperCase().slice(0, 80);
    if (!cleanName) {
      setNotice({ type: 'error', text: 'Entrez un nom de machine.' });
      return;
    }
    if (draft[cleanName]) {
      setNotice({
        type: 'error',
        text: `La machine « ${cleanName} » existe déjà.`,
      });
      return;
    }
    if (Object.keys(draft).length >= 40) {
      setNotice({
        type: 'error',
        text: 'Limite atteinte : 40 machines maximum.',
      });
      return;
    }
    const stdCap = Number(newMachineStdCap);
    const euroCap = Number(newMachineEuroCap);
    if (!Number.isFinite(stdCap) || stdCap <= 0) {
      setNotice({
        type: 'error',
        text: 'La capacité STANDARD doit être supérieure à 0.',
      });
      return;
    }
    if (newMachineHasEuro && (!Number.isFinite(euroCap) || euroCap <= 0)) {
      setNotice({
        type: 'error',
        text: 'La capacité EURO doit être supérieure à 0.',
      });
      return;
    }

    const baseCfg: MachineConfig = {
      pallets: newMachineHasEuro
        ? { standard: stdCap, euro: euroCap }
        : { standard: stdCap },
      types: newMachineHasEuro ? ['standard', 'euro'] : ['standard'],
      materials: [['EM-000001', 'NOUVEL ARTICLE', 1, 'UNITE']],
    };

    const nextDraft = { ...draft };
    if (newMachineMulti) {
      const prodName = newMachineProduct.trim().toUpperCase().slice(0, 80) || '1L';
      nextDraft[cleanName] = { products: { [prodName]: baseCfg } };
      setSelectedProduct(prodName);
    } else {
      nextDraft[cleanName] = baseCfg;
      setSelectedProduct('');
    }

    setDraft(nextDraft);
    setSelectedMachine(cleanName);
    setAddingMachine(false);
    setNewMachineName('');
    setIsDirty(true);
    setNotice({
      type: 'success',
      text: `Machine « ${cleanName} » ajoutée au brouillon. Cliquez sur « Enregistrer » pour valider.`,
    });
  };

  const handleDeleteMachine = () => {
    if (machineNames.length <= 1) {
      setNotice({
        type: 'error',
        text: 'Au moins une machine doit rester dans le catalogue.',
      });
      setConfirmDeleteMachine(false);
      return;
    }
    const nextDraft = { ...draft };
    delete nextDraft[selectedMachine];
    const remaining = Object.keys(nextDraft);
    setDraft(nextDraft);
    setSelectedMachine(remaining[0] ?? '');
    setSelectedProduct('');
    setConfirmDeleteMachine(false);
    setIsDirty(true);
    setNotice({
      type: 'success',
      text: 'Machine supprimée du brouillon. Cliquez sur « Enregistrer » pour valider.',
    });
  };

  const handleCreateProduct = () => {
    if (!currentEntry || !hasProducts(currentEntry)) return;
    const cleanProd = newVariantName.trim().toUpperCase().slice(0, 80);
    if (!cleanProd) {
      setNotice({ type: 'error', text: 'Entrez un nom de format produit.' });
      return;
    }
    if (currentEntry.products[cleanProd]) {
      setNotice({
        type: 'error',
        text: `Le format « ${cleanProd} » existe déjà.`,
      });
      return;
    }
    const stdCap = Number(newVariantStdCap);
    const euroCap = Number(newVariantEuroCap);
    if (!Number.isFinite(stdCap) || stdCap <= 0) {
      setNotice({
        type: 'error',
        text: 'La capacité STANDARD doit être supérieure à 0.',
      });
      return;
    }
    if (newVariantHasEuro && (!Number.isFinite(euroCap) || euroCap <= 0)) {
      setNotice({
        type: 'error',
        text: 'La capacité EURO doit être supérieure à 0.',
      });
      return;
    }

    const templateMaterials = currentConfig
      ? currentConfig.materials.map((m) => [...m] as MaterialTuple)
      : ([['EM-000001', 'NOUVEL ARTICLE', 1, 'UNITE']] as MaterialTuple[]);

    const newCfg: MachineConfig = {
      pallets: newVariantHasEuro
        ? { standard: stdCap, euro: euroCap }
        : { standard: stdCap },
      types: newVariantHasEuro ? ['standard', 'euro'] : ['standard'],
      materials: templateMaterials,
    };

    setDraft((prev) => {
      const entry = prev[selectedMachine];
      if (!entry || !hasProducts(entry)) return prev;
      return {
        ...prev,
        [selectedMachine]: {
          products: {
            ...entry.products,
            [cleanProd]: newCfg,
          },
        },
      };
    });
    setSelectedProduct(cleanProd);
    setAddingProduct(false);
    setNewVariantName('');
    setIsDirty(true);
    setNotice(null);
  };

  const handleDeleteProduct = () => {
    if (!currentEntry || !hasProducts(currentEntry)) return;
    if (productNames.length <= 1) {
      setNotice({
        type: 'error',
        text: 'Au moins un format produit doit rester pour cette machine.',
      });
      setConfirmDeleteProduct(false);
      return;
    }
    setDraft((prev) => {
      const entry = prev[selectedMachine];
      if (!entry || !hasProducts(entry)) return prev;
      const nextProducts = { ...entry.products };
      delete nextProducts[selectedProduct];
      return {
        ...prev,
        [selectedMachine]: { products: nextProducts },
      };
    });
    const remaining = productNames.filter((p) => p !== selectedProduct);
    setSelectedProduct(remaining[0] ?? '');
    setConfirmDeleteProduct(false);
    setIsDirty(true);
    setNotice(null);
  };

  const validateDraft = (data: MachineCatalogMap): string | null => {
    const names = Object.keys(data);
    if (names.length === 0) return 'Le catalogue doit contenir au moins une machine.';
    for (const mName of names) {
      const entry = data[mName];
      const configs = hasProducts(entry)
        ? Object.entries(entry.products)
        : [['', entry] as const];
      for (const [pName, cfg] of configs) {
        const label = pName ? `${mName} (${pName})` : mName;
        for (const t of cfg.types) {
          const cap = cfg.pallets[t];
          if (typeof cap !== 'number' || !Number.isFinite(cap) || cap <= 0) {
            return `Capacité ${t.toUpperCase()} invalide pour ${label}.`;
          }
        }
        for (const [code, name, rate] of cfg.materials) {
          if (!code.trim() || !name.trim()) {
            return `Chaque matière de ${label} doit avoir un code et un nom.`;
          }
          if (!Number.isFinite(rate) || rate < 0) {
            return `Taux invalide pour l’article ${code} (${label}).`;
          }
        }
      }
    }
    return null;
  };

  const handleSaveCatalog = async () => {
    const validationErr = validateDraft(draft);
    if (validationErr) {
      setNotice({ type: 'error', text: validationErr });
      return;
    }
    try {
      await onSave(draft);
      setIsDirty(false);
      setNotice({
        type: 'success',
        text: isCloudSynced
          ? 'Catalogue enregistré et synchronisé sur tous les appareils.'
          : 'Catalogue enregistré localement sur cet appareil.',
      });
    } catch {
      setNotice({
        type: 'error',
        text: 'Impossible d’enregistrer le catalogue. Vérifiez votre connexion.',
      });
    }
  };

  const handleResetFactory = async () => {
    try {
      await onResetDefaults();
      const fresh = cloneCatalog(PRODUCTION_DATA);
      setDraft(fresh);
      setSelectedMachine(Object.keys(fresh)[0] ?? '');
      setSelectedProduct('');
      setIsDirty(false);
      setConfirmResetFactory(false);
      setNotice({
        type: 'success',
        text: 'Valeurs d’usine restaurées avec succès.',
      });
    } catch {
      setNotice({
        type: 'error',
        text: 'Impossible de réinitialiser le catalogue.',
      });
    }
  };

  const handleDiscardChanges = () => {
    setDraft(cloneCatalog(catalog));
    setIsDirty(false);
    setNotice(null);
  };

  return (
    <section className="bg-white border border-[#d3deec] rounded-[10px] p-4 sm:p-[26px] shadow-[0_1px_0_#fff_inset,0_2px_6px_rgba(20,32,43,0.06)]">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 flex-wrap mb-4">
        <div>
          <h1 className="font-display font-bold text-[25px] sm:text-[30px] leading-[1.15] text-[#102a4c] m-0">
            Machines &amp; Taux matières
          </h1>
          <p className="text-[#5d6b78] text-[14px] m-0 mt-1">
            {isCloudSynced
              ? 'Les modifications sont synchronisées dans le cloud pour toute l’équipe.'
              : 'Mode local : les modifications sont conservées sur cet appareil.'}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={onBackToEntry}
            className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-[8px] bg-[#e3eaf4] hover:bg-[#d3ddec] text-[#1d3557] font-semibold text-[14px] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Retour à la saisie</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAddingMachine((prev) => !prev);
              setNotice(null);
            }}
            className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-[8px] bg-[#123a78] hover:bg-[#0e2e5f] text-white font-semibold text-[14px] transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Nouvelle machine</span>
          </button>
        </div>
      </div>

      {/* Inline status notice */}
      {notice && (
        <div
          role="status"
          className={`mb-4 px-4 py-3 rounded-[8px] text-[14px] flex items-center gap-2 border ${
            notice.type === 'success'
              ? 'bg-[#edf7ec] border-[#3f8f3a]/30 text-[#1e5c1b]'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {notice.type === 'success' ? (
            <Check className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Unsaved changes bar */}
      {isDirty && (
        <div className="mb-4 px-4 py-3 rounded-[8px] bg-[#fef7e6] border border-[#f6b324]/60 flex items-center justify-between gap-3 flex-wrap">
          <span className="text-[14px] font-medium text-[#5c3d00]">
            Modifications non enregistrées
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDiscardChanges}
              className="px-3 py-1.5 rounded-[6px] text-[13px] font-semibold bg-white border border-[#d3deec] text-[#1d3557] hover:bg-[#f2f6fc] cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveCatalog}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-[6px] text-[13px] font-semibold bg-[#1a5db0] hover:bg-[#144a90] disabled:opacity-50 text-white cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Enregistrement...' : 'Enregistrer'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Add new machine inline form */}
      {addingMachine && (
        <div className="mb-5 p-4 rounded-[10px] border-[1.5px] border-[#1a5db0]/40 bg-[#f5f9fe]">
          <h2 className="font-display font-semibold text-[18px] text-[#102a4c] m-0 mb-3">
            Ajouter une machine
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="flex flex-col gap-1 sm:col-span-2">
              <label className="text-[13px] font-semibold text-[#2a4468]">
                Nom de la machine
              </label>
              <input
                type="text"
                value={newMachineName}
                onChange={(e) => setNewMachineName(e.target.value)}
                placeholder="Ex : A3 SPEED 250ML"
                className="min-h-[42px] px-3 rounded-[8px] border border-[#bcc5cc] bg-white text-[14px] text-[#102a4c] focus:outline-none focus:border-[#1a5db0]"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[13px] font-semibold text-[#2a4468]">
                Capacité STANDARD (u/pal)
              </label>
              <input
                type="number"
                min={1}
                step={1}
                value={newMachineStdCap}
                onChange={(e) => setNewMachineStdCap(e.target.value)}
                className="min-h-[42px] px-3 rounded-[8px] border border-[#bcc5cc] bg-white text-[14px] text-[#102a4c] tabular-nums focus:outline-none focus:border-[#1a5db0]"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#2a4468]">
                <input
                  type="checkbox"
                  checked={newMachineHasEuro}
                  onChange={(e) => setNewMachineHasEuro(e.target.checked)}
                  className="w-4 h-4 accent-[#1a5db0]"
                />
                <span>Supporte EURO</span>
              </label>
              <input
                type="number"
                min={1}
                step={1}
                disabled={!newMachineHasEuro}
                value={newMachineEuroCap}
                onChange={(e) => setNewMachineEuroCap(e.target.value)}
                placeholder="u/pal EURO"
                className="min-h-[42px] px-3 rounded-[8px] border border-[#bcc5cc] bg-white disabled:bg-[#eef2f6] disabled:text-[#7b8791] text-[14px] text-[#102a4c] tabular-nums focus:outline-none focus:border-[#1a5db0]"
              />
            </div>
          </div>

          <div className="mt-3 flex items-center gap-4 flex-wrap">
            <label className="inline-flex items-center gap-2 text-[13px] font-medium text-[#2a4468] cursor-pointer">
              <input
                type="checkbox"
                checked={newMachineMulti}
                onChange={(e) => setNewMachineMulti(e.target.checked)}
                className="w-4 h-4 accent-[#1a5db0]"
              />
              <span>Machine multi-formats (ex : 1L SQ / 500ML SQ)</span>
            </label>
            {newMachineMulti && (
              <input
                type="text"
                value={newMachineProduct}
                onChange={(e) => setNewMachineProduct(e.target.value)}
                placeholder="Nom du premier format"
                className="min-h-[38px] px-3 rounded-[8px] border border-[#bcc5cc] bg-white text-[13px] text-[#102a4c]"
              />
            )}
          </div>

          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setAddingMachine(false)}
              className="min-h-[40px] px-4 rounded-[8px] bg-[#e3eaf4] hover:bg-[#d3ddec] text-[#1d3557] font-semibold text-[14px] cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={handleCreateMachine}
              className="min-h-[40px] px-4 rounded-[8px] bg-[#1a5db0] hover:bg-[#144a90] text-white font-semibold text-[14px] cursor-pointer"
            >
              Créer la machine
            </button>
          </div>
        </div>
      )}

      {/* Machine selector */}
      <div className="mb-5">
        <div className="text-[13px] font-semibold text-[#5d6b78] mb-2">
          Sélectionner une machine ({machineNames.length})
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {machineNames.map((name) => {
            const entry = draft[name];
            const isSelected = selectedMachine === name;
            const summary = hasProducts(entry)
              ? `${Object.keys(entry.products).length} formats`
              : `${entry.types.map((t) => t.toUpperCase()).join(' + ')} · ${entry.materials.length} art.`;
            return (
              <button
                key={name}
                type="button"
                onClick={() => {
                  setSelectedMachine(name);
                  setConfirmDeleteMachine(false);
                  setConfirmDeleteProduct(false);
                  setAddingProduct(false);
                }}
                className={`min-h-[60px] px-3.5 py-2.5 rounded-[8px] text-left border-[1.5px] transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-[#1a5db0] bg-[#e3eefb] shadow-[inset_5px_0_0_#1a5db0]'
                    : 'border-[#d3deec] bg-white hover:border-[#1a5db0] hover:bg-[#f5f9fe]'
                }`}
              >
                <div className="font-display font-semibold text-[16px] text-[#102a4c] leading-tight">
                  {name}
                </div>
                <div className="text-[12px] text-[#5d6b78] mt-0.5 tabular-nums">
                  {summary}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected machine details */}
      {selectedMachine && currentEntry && (
        <div className="border-t border-[#d3deec] pt-5">
          <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
            <h2 className="font-display font-bold text-[22px] text-[#102a4c] m-0">
              {selectedMachine}
            </h2>

            {!confirmDeleteMachine ? (
              <button
                type="button"
                disabled={machineNames.length <= 1}
                onClick={() => setConfirmDeleteMachine(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] text-[13px] font-medium text-red-700 bg-red-50 hover:bg-red-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Supprimer la machine</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 bg-red-50 border border-red-200 px-3 py-1.5 rounded-[8px]">
                <span className="text-[13px] text-red-800 font-medium">
                  Supprimer {selectedMachine} ?
                </span>
                <button
                  type="button"
                  onClick={handleDeleteMachine}
                  className="px-2.5 py-1 rounded-[5px] bg-red-700 text-white text-[12px] font-semibold cursor-pointer"
                >
                  Confirmer
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteMachine(false)}
                  className="px-2.5 py-1 rounded-[5px] bg-white text-[#1d3557] text-[12px] font-semibold border border-[#d3deec] cursor-pointer"
                >
                  Non
                </button>
              </div>
            )}
          </div>

          {/* Product variants switcher for multi-product machines */}
          {hasProducts(currentEntry) && (
            <div className="mb-4 p-3.5 rounded-[8px] bg-[#f5f9fe] border border-[#d3deec]">
              <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
                <span className="text-[13px] font-semibold text-[#2a4468]">
                  Formats produit
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAddingProduct((prev) => !prev)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-white border border-[#1a5db0]/40 text-[#1a5db0] text-[12px] font-semibold hover:bg-[#e3eefb] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Ajouter un format</span>
                  </button>
                  {productNames.length > 1 && !confirmDeleteProduct && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteProduct(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-red-50 text-red-700 text-[12px] font-semibold hover:bg-red-100 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Supprimer {selectedProduct}</span>
                    </button>
                  )}
                  {confirmDeleteProduct && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleDeleteProduct}
                        className="px-2.5 py-1 rounded-[5px] bg-red-700 text-white text-[12px] font-semibold cursor-pointer"
                      >
                        Confirmer
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteProduct(false)}
                        className="px-2.5 py-1 rounded-[5px] bg-white border border-[#d3deec] text-[#1d3557] text-[12px] font-semibold cursor-pointer"
                      >
                        Non
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {productNames.map((pName) => (
                  <button
                    key={pName}
                    type="button"
                    onClick={() => {
                      setSelectedProduct(pName);
                      setConfirmDeleteProduct(false);
                    }}
                    className={`min-h-[38px] px-4 rounded-[6px] font-semibold text-[14px] border cursor-pointer transition-colors ${
                      selectedProduct === pName
                        ? 'bg-[#123a78] border-[#123a78] text-white'
                        : 'bg-white border-[#d3deec] text-[#102a4c] hover:border-[#1a5db0]'
                    }`}
                  >
                    {pName}
                  </button>
                ))}
              </div>

              {addingProduct && (
                <div className="mt-3 pt-3 border-t border-[#d3deec] grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
                  <div className="flex flex-col gap-1">
                    <label className="text-[12px] font-semibold text-[#2a4468]">
                      Nom du format
                    </label>
                    <input
                      type="text"
                      value={newVariantName}
                      onChange={(e) => setNewVariantName(e.target.value)}
                      placeholder="Ex : 250ML SQ"
                      className="min-h-[38px] px-2.5 rounded-[6px] border border-[#bcc5cc] bg-white text-[13px]"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[12px] font-semibold text-[#2a4468]">
                      STANDARD (u/pal)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={newVariantStdCap}
                      onChange={(e) => setNewVariantStdCap(e.target.value)}
                      className="min-h-[38px] px-2.5 rounded-[6px] border border-[#bcc5cc] bg-white text-[13px] tabular-nums"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#2a4468]">
                      <input
                        type="checkbox"
                        checked={newVariantHasEuro}
                        onChange={(e) => setNewVariantHasEuro(e.target.checked)}
                        className="accent-[#1a5db0]"
                      />
                      <span>EURO (u/pal)</span>
                    </label>
                    <input
                      type="number"
                      min={1}
                      disabled={!newVariantHasEuro}
                      value={newVariantEuroCap}
                      onChange={(e) => setNewVariantEuroCap(e.target.value)}
                      className="min-h-[38px] px-2.5 rounded-[6px] border border-[#bcc5cc] bg-white disabled:bg-[#eef2f6] text-[13px] tabular-nums"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCreateProduct}
                      className="min-h-[38px] px-3.5 rounded-[6px] bg-[#1a5db0] text-white text-[13px] font-semibold cursor-pointer"
                    >
                      Ajouter
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddingProduct(false)}
                      className="min-h-[38px] px-3 rounded-[6px] bg-white border border-[#d3deec] text-[#1d3557] text-[13px] font-semibold cursor-pointer"
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Pallet capacities */}
          {currentConfig && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
                <div className="p-3.5 rounded-[8px] border border-[#d3deec] bg-[#f8fbff]">
                  <label className="block text-[13px] font-semibold text-[#2a4468] mb-1.5">
                    Capacité palette STANDARD (unités / palette)
                  </label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={currentConfig.pallets.standard ?? 0}
                    onChange={(e) =>
                      handleCapacityChange('standard', e.target.value)
                    }
                    className="w-full min-h-[44px] px-3 rounded-[8px] border border-[#bcc5cc] bg-white text-[18px] font-semibold text-[#102a4c] tabular-nums focus:outline-none focus:border-[#1a5db0]"
                  />
                </div>

                <div className="p-3.5 rounded-[8px] border border-[#d3deec] bg-[#f8fbff]">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#2a4468] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={supportsEuro}
                        onChange={(e) => handleToggleEuro(e.target.checked)}
                        className="w-4 h-4 accent-[#1a5db0]"
                      />
                      <span>Palette EURO activée</span>
                    </label>
                    {supportsEuro && (
                      <span className="text-[12px] text-[#5d6b78] tabular-nums">
                        {fmt(currentConfig.pallets.euro)} u/pal
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    disabled={!supportsEuro}
                    value={supportsEuro ? currentConfig.pallets.euro ?? 0 : ''}
                    placeholder={supportsEuro ? '' : 'Désactivé'}
                    onChange={(e) => handleCapacityChange('euro', e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-[8px] border border-[#bcc5cc] bg-white disabled:bg-[#eef2f6] disabled:text-[#7b8791] text-[18px] font-semibold text-[#102a4c] tabular-nums focus:outline-none focus:border-[#1a5db0]"
                  />
                </div>
              </div>

              {/* Materials & Rates Table */}
              <div className="flex items-center justify-between gap-2 flex-wrap mb-2.5">
                <h3 className="font-display font-semibold text-[18px] text-[#102a4c] m-0">
                  Matières et taux de consommation ({currentConfig.materials.length})
                </h3>
                <button
                  type="button"
                  onClick={handleAddMaterial}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-[8px] bg-[#e3eaf4] hover:bg-[#d3ddec] text-[#1d3557] font-semibold text-[13px] cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Ajouter une matière</span>
                </button>
              </div>

              <div className="overflow-x-auto border border-[#d3deec] rounded-[8px]">
                <table className="w-full border-collapse text-[13px] min-w-[680px]">
                  <thead className="bg-[#f2f6fc]">
                    <tr>
                      <th className="text-left py-2.5 px-2.5 font-semibold text-[#2a4468] border-b border-[#d3deec] w-[125px]">
                        Code article
                      </th>
                      <th className="text-left py-2.5 px-2.5 font-semibold text-[#2a4468] border-b border-[#d3deec]">
                        Nom d&apos;article
                      </th>
                      <th className="text-left py-2.5 px-2.5 font-semibold text-[#2a4468] border-b border-[#d3deec] w-[120px]">
                        Taux base
                      </th>
                      {supportsEuro && (
                        <th className="text-left py-2.5 px-2.5 font-semibold text-[#2a4468] border-b border-[#d3deec] w-[125px]">
                          Taux EURO*
                        </th>
                      )}
                      <th className="text-left py-2.5 px-2.5 font-semibold text-[#2a4468] border-b border-[#d3deec] w-[100px]">
                        Unité
                      </th>
                      <th className="w-[46px] border-b border-[#d3deec]" />
                    </tr>
                  </thead>
                  <tbody>
                    {currentConfig.materials.map(([code, name, rate, unit], idx) => {
                      const euroOverride =
                        currentConfig.materialRatesByType?.euro?.[code];
                      return (
                        <tr
                          key={`${idx}-${currentConfig.materials.length}`}
                          className={idx % 2 === 1 ? 'bg-[#fafcff]' : 'bg-white'}
                        >
                          <td className="p-1.5 border-b border-[#e5ecf5]">
                            <input
                              type="text"
                              value={code}
                              onChange={(e) =>
                                handleMaterialChange(idx, 'code', e.target.value)
                              }
                              className="w-full min-h-[38px] px-2 rounded-[6px] border border-[#d3deec] bg-white text-[13px] font-medium tabular-nums focus:outline-none focus:border-[#1a5db0]"
                            />
                          </td>
                          <td className="p-1.5 border-b border-[#e5ecf5]">
                            <input
                              type="text"
                              value={name}
                              onChange={(e) =>
                                handleMaterialChange(idx, 'name', e.target.value)
                              }
                              className="w-full min-h-[38px] px-2 rounded-[6px] border border-[#d3deec] bg-white text-[13px] focus:outline-none focus:border-[#1a5db0]"
                            />
                          </td>
                          <td className="p-1.5 border-b border-[#e5ecf5]">
                            <input
                              type="number"
                              step="any"
                              min={0}
                              value={rate}
                              onChange={(e) =>
                                handleMaterialChange(idx, 'rate', e.target.value)
                              }
                              className="w-full min-h-[38px] px-2 rounded-[6px] border border-[#d3deec] bg-white text-[13px] tabular-nums text-right focus:outline-none focus:border-[#1a5db0]"
                            />
                          </td>
                          {supportsEuro && (
                            <td className="p-1.5 border-b border-[#e5ecf5]">
                              <input
                                type="number"
                                step="any"
                                min={0}
                                value={
                                  euroOverride !== undefined
                                    ? String(euroOverride)
                                    : ''
                                }
                                placeholder="= base"
                                onChange={(e) =>
                                  handleEuroOverrideChange(code, e.target.value)
                                }
                                className="w-full min-h-[38px] px-2 rounded-[6px] border border-[#d3deec] bg-white text-[13px] tabular-nums text-right placeholder:text-[#8b98a5] focus:outline-none focus:border-[#1a5db0]"
                              />
                            </td>
                          )}
                          <td className="p-1.5 border-b border-[#e5ecf5]">
                            <select
                              value={UNITS.includes(unit as (typeof UNITS)[number]) ? unit : 'UNITE'}
                              onChange={(e) =>
                                handleMaterialChange(idx, 'unit', e.target.value)
                              }
                              className="w-full min-h-[38px] px-1.5 rounded-[6px] border border-[#d3deec] bg-white text-[13px] focus:outline-none focus:border-[#1a5db0]"
                            >
                              {UNITS.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-1.5 border-b border-[#e5ecf5] text-center">
                            <button
                              type="button"
                              onClick={() => handleDeleteMaterial(idx)}
                              aria-label={`Supprimer ${name}`}
                              className="w-8 h-8 inline-flex items-center justify-center rounded-[6px] text-[#5d6b78] hover:text-red-700 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {currentConfig.materials.length === 0 && (
                      <tr>
                        <td
                          colSpan={supportsEuro ? 6 : 5}
                          className="py-6 text-center text-[#5d6b78]"
                        >
                          Aucune matière configurée. Cliquez sur « Ajouter une matière ».
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              {supportsEuro && (
                <p className="text-[12px] text-[#5d6b78] mt-2 mb-0">
                  * Laissez le taux EURO vide pour utiliser automatiquement le taux de base.
                </p>
              )}
            </>
          )}
        </div>
      )}

      {/* Footer actions */}
      <div className="mt-6 pt-4 border-t border-[#d3deec] flex items-center justify-between gap-3 flex-wrap">
        {!confirmResetFactory ? (
          <button
            type="button"
            disabled={saving}
            onClick={() => setConfirmResetFactory(true)}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-[8px] bg-[#f2f6fc] hover:bg-[#e3eaf4] text-[#5d6b78] hover:text-[#102a4c] font-semibold text-[14px] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Réinitialiser (usine)</span>
          </button>
        ) : (
          <div className="flex items-center gap-2 flex-wrap bg-[#fef7e6] border border-[#f6b324]/60 px-3 py-2 rounded-[8px]">
            <span className="text-[13px] font-medium text-[#5c3d00]">
              Restaurer les valeurs d’usine ?
            </span>
            <button
              type="button"
              disabled={saving}
              onClick={handleResetFactory}
              className="px-3 py-1 rounded-[6px] bg-[#123a78] text-white text-[13px] font-semibold cursor-pointer"
            >
              Oui, réinitialiser
            </button>
            <button
              type="button"
              onClick={() => setConfirmResetFactory(false)}
              className="px-3 py-1 rounded-[6px] bg-white border border-[#d3deec] text-[#1d3557] text-[13px] font-semibold cursor-pointer"
            >
              Annuler
            </button>
          </div>
        )}

        <button
          type="button"
          disabled={saving || !isDirty}
          onClick={handleSaveCatalog}
          className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-[8px] bg-[#1a5db0] hover:bg-[#144a90] disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold text-[15px] transition-colors cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>
            {saving ? 'Enregistrement...' : 'Enregistrer les modifications'}
          </span>
        </button>
      </div>
    </section>
  );
}
