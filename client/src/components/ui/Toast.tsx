/**
 * Minimal toast notification system.
 * Usage:
 *   const { toasts, toast } = useToast();
 *   toast.success('Saved!');
 *   toast.error('Something went wrong');
 *   <ToastContainer toasts={toasts} onDismiss={dismiss} />
 */
import { useState, useCallback, type ReactNode } from 'react';
import { CheckCircle, XCircle, AlertTriangle, Info, X } from 'lucide-react';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  variant: ToastVariant;
  message: string;
}

const icons: Record<ToastVariant, ReactNode> = {
  success: <CheckCircle  className="h-5 w-5 text-green-500 flex-shrink-0" />,
  error:   <XCircle      className="h-5 w-5 text-red-500 flex-shrink-0" />,
  warning: <AlertTriangle className="h-5 w-5 text-yellow-500 flex-shrink-0" />,
  info:    <Info          className="h-5 w-5 text-blue-500 flex-shrink-0" />,
};

const bgClass: Record<ToastVariant, string> = {
  success: 'bg-green-50  border-green-200',
  error:   'bg-red-50    border-red-200',
  warning: 'bg-yellow-50 border-yellow-200',
  info:    'bg-blue-50   border-blue-200',
};

// ── Hook ─────────────────────────────────────────────────────────────────────

export function useToast() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const add = useCallback((variant: ToastVariant, message: string, duration = 4000) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts(prev => [...prev, { id, variant, message }]);
    setTimeout(() => dismiss(id), duration);
    return id;
  }, [dismiss]);

  const toast = {
    success: (msg: string) => add('success', msg),
    error:   (msg: string) => add('error',   msg, 6000),
    warning: (msg: string) => add('warning', msg, 5000),
    info:    (msg: string) => add('info',    msg),
  };

  return { toasts, toast, dismiss };
}

// ── Container ─────────────────────────────────────────────────────────────────

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 w-80">
      {toasts.map(t => (
        <div
          key={t.id}
          className={`flex items-start gap-3 px-4 py-3 rounded-xl border shadow-lg ${bgClass[t.variant]}`}
          role="alert"
        >
          {icons[t.variant]}
          <p className="text-sm text-gray-800 flex-1 leading-snug">{t.message}</p>
          <button
            onClick={() => onDismiss(t.id)}
            className="text-gray-400 hover:text-gray-600 flex-shrink-0 mt-0.5"
            aria-label="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
