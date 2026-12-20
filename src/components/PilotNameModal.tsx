import { UserCheck, X } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';

interface PilotNameModalProps {
  open: boolean;
  initialName: string;
  required?: boolean;
  saving?: boolean;
  onSave: (name: string) => void | Promise<void>;
  onClose?: () => void;
}

export function PilotNameModal({
  open,
  initialName,
  required = false,
  saving = false,
  onSave,
  onClose,
}: PilotNameModalProps) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName(initialName);
      setError(null);
    }
  }, [open, initialName]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) {
      setError('Veuillez saisir votre nom de pilote.');
      return;
    }
    setError(null);
    await onSave(clean.slice(0, 80));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pilot-modal-title"
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#102a4c]/60"
      onClick={() => {
        if (!required && onClose) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[420px] bg-white border border-[#d3deec] rounded-[12px] p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-[8px] bg-[#e3eefb] text-[#1a5db0] flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="pilot-modal-title"
                className="font-display font-bold text-[22px] text-[#102a4c] m-0 leading-tight"
              >
                Nom du pilote
              </h2>
              <p className="text-[13px] text-[#5d6b78] m-0">
                {required
                  ? 'Configuration initiale'
                  : 'Modifier votre nom affiché'}
              </p>
            </div>
          </div>

          {!required && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="w-8 h-8 inline-flex items-center justify-center rounded-md text-[#5d6b78] hover:bg-[#e3eaf4] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <p className="text-[14px] text-[#5d6b78] m-0 mb-4 leading-relaxed">
          Ce nom sera affiché dans l&apos;application et pré-rempli automatiquement sur vos tickets de production.
        </p>

        <label
          htmlFor="pilot-name-field"
          className="block text-[13px] font-semibold text-[#2a4468] mb-1.5"
        >
          Votre nom de pilote
        </label>
        <input
          id="pilot-name-field"
          type="text"
          autoFocus
          maxLength={80}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (error) setError(null);
          }}
          placeholder="Ex : Y. Benali"
          className="w-full min-h-[48px] px-3.5 rounded-[8px] border-[1.5px] border-[#bcc5cc] bg-white text-[16px] font-medium text-[#102a4c] focus:outline-none focus:border-[#1a5db0] focus:ring-4 focus:ring-[#1a5db0]/20"
        />

        {error && (
          <p className="text-[13px] text-red-700 mt-1.5 mb-0">{error}</p>
        )}

        <div className="flex items-center justify-end gap-2 mt-5">
          {!required && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-[8px] bg-[#e3eaf4] hover:bg-[#d3ddec] text-[#1d3557] font-semibold text-[14px] cursor-pointer"
            >
              Annuler
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-6 rounded-[8px] bg-[#1a5db0] hover:bg-[#144a90] disabled:opacity-50 text-white font-semibold text-[14px] cursor-pointer"
          >
            {saving ? 'Enregistrement...' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </div>
  );
}
