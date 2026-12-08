import React from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Непредвиденная ошибка интерфейса' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[100dvh] bg-[var(--bg-canvas)] flex flex-col items-center justify-center p-6 text-center">
          <div className="w-16 h-16 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center mb-4">
            <WifiOff className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 mb-2">Что-то пошло не так</h2>
          <p className="text-sm text-slate-600 mb-6 max-w-xs">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="tactile-btn inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-[var(--accent-cobalt)] border-b-4 border-[var(--accent-cobalt-deep)] text-white font-semibold"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Перезагрузить</span>
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export const NetworkRetryScreen: React.FC<{
  message: string;
  onRetry: () => void;
  retrying?: boolean;
}> = ({ message, onRetry, retrying }) => (
  <div
    className="min-h-[100dvh] bg-[var(--bg-canvas)] flex flex-col items-center justify-center p-6 text-center"
    data-testid="network-retry-screen"
  >
    <div className="w-16 h-16 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mb-4 border-2 border-amber-200">
      <WifiOff className="w-8 h-8" />
    </div>
    <h2 className="text-xl font-bold text-slate-900 mb-2">Нет связи с сервером</h2>
    <p className="text-sm text-slate-600 mb-6 max-w-xs leading-relaxed">{message}</p>
    <button
      type="button"
      disabled={retrying}
      onClick={onRetry}
      data-testid="retry-connect-btn"
      className="tactile-btn min-h-[50px] px-7 py-3 rounded-2xl bg-[var(--accent-cobalt)] border-b-4 border-[var(--accent-cobalt-deep)] text-white font-bold inline-flex items-center gap-2 disabled:opacity-60"
    >
      <RefreshCw className={`w-4 h-4 ${retrying ? 'animate-spin' : ''}`} />
      <span>{retrying ? 'Подключаемся...' : 'Повторить попытку'}</span>
    </button>
  </div>
);
