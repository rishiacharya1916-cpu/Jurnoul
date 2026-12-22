import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onClose,
}: ConfirmModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-[#d8dce3] bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="confirm-modal-title" className="text-base font-bold text-[#0f172a]">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1 text-[#64748b] hover:bg-[#f1f5f9] hover:text-[#0f172a] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-[#475569]">{description}</p>
        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#d8dce3] bg-white px-4 py-2 text-sm font-semibold text-[#334155] transition-colors hover:bg-[#f1f5f9] cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
              onClose();
            }}
            className={`rounded-xl px-4 py-2 text-sm font-semibold text-white transition-colors cursor-pointer ${
              destructive
                ? 'bg-[#c22333] hover:bg-[#a31c29]'
                : 'bg-[#2654d5] hover:bg-[#1f46b3]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

interface RenameModalProps {
  open: boolean;
  currentName: string;
  onSave: (newName: string) => void;
  onClose: () => void;
}

export function RenameModal({ open, currentName, onSave, onClose }: RenameModalProps) {
  const [name, setName] = useState(currentName);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setName(currentName);
      setError('');
    }
  }, [open, currentName]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter an account name.');
      return;
    }
    onSave(trimmed);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rename-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-2xl border border-[#d8dce3] bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="rename-modal-title" className="text-base font-bold text-[#0f172a]">
            Rename Account
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close rename dialog"
            className="rounded-lg p-1 text-[#64748b] hover:bg-[#f1f5f9] hover:text-[#0f172a] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <label htmlFor="rename-account-input" className="mt-4 block text-sm font-semibold text-[#1e293b]">
          Account name
        </label>
        <input
          id="rename-account-input"
          type="text"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (error) setError('');
          }}
          autoFocus
          placeholder="e.g. Live, Prop, Crypto"
          className="mt-1.5 w-full rounded-xl border border-[#cfd5df] bg-[#f8fafc] px-3.5 py-2.5 text-sm font-medium text-[#0f172a] outline-none transition focus:border-[#2654d5] focus:bg-white focus:ring-2 focus:ring-[#2654d5]/15"
        />
        {error && <p className="mt-1.5 text-xs font-medium text-[#c22333]">{error}</p>}

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#d8dce3] bg-white px-4 py-2 text-sm font-semibold text-[#334155] transition-colors hover:bg-[#f1f5f9] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-xl bg-[#2654d5] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#1f46b3] cursor-pointer"
          >
            Save name
          </button>
        </div>
      </form>
    </div>
  );
}
