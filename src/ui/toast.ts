export type ToastTone = 'info' | 'success' | 'error';

/**
 * Displays a temporary toast notification inside `#toast-container`.
 */
export function showToast(message: string, type: ToastTone = 'info'): void {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  const colors =
    type === 'error'
      ? 'bg-rose-600 text-white'
      : type === 'success'
        ? 'bg-emerald-600 text-white'
        : 'bg-slate-800 text-slate-100 border border-slate-700';
  el.className = `px-4 py-2.5 rounded-xl shadow-lg text-sm font-medium transition-all duration-300 ${colors}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.classList.add('opacity-0', 'translate-y-2');
    setTimeout(() => el.remove(), 300);
  }, 3200);
}
