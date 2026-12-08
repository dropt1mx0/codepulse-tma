import React, { useState } from 'react';
import { Code2, Mail, Sparkles, Terminal } from 'lucide-react';

interface AuthScreenProps {
  onDevLogin: () => Promise<void>;
  onPwaLogin: (email: string) => Promise<void>;
  loading: boolean;
  error?: string | null;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onDevLogin,
  onPwaLogin,
  loading,
  error,
}) => {
  const [email, setEmail] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    await onPwaLogin(email.trim());
  };

  return (
    <div
      className="min-h-[100dvh] bg-[var(--bg-canvas)] flex flex-col justify-between p-6"
      data-testid="auth-screen"
    >
      <div className="pt-8">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900 text-white text-xs font-semibold mb-6">
          <Terminal className="w-3.5 h-3.5 text-sky-400" />
          <span>Telegram Mini App · Mobile EdTech</span>
        </div>

        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 leading-tight mb-3">
          Код по 3 минуты в день — прямо со смартфона
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed mb-6">
          Интерактивные уроки по Python, JavaScript и C++: микро-теория, сборка из
          блоков и встроенный редактор вставки кода с проверкой в песочнице.
        </p>

        <div className="rounded-2xl bg-[#121620] p-4 border border-slate-800 shadow-lg font-mono text-xs text-slate-200 mb-6">
          <div className="flex items-center gap-1.5 text-slate-400 mb-2">
            <Code2 className="w-3.5 h-3.5 text-sky-400" />
            <span>lesson_01.py</span>
          </div>
          <div className="text-slate-400">def sum_list(nums):</div>
          <div className="pl-4">
            <span className="text-sky-300">for</span>{' '}
            <span className="px-1.5 py-0.5 rounded bg-sky-500/25 border border-sky-400/60 text-sky-200">
              n in nums
            </span>
            :
          </div>
          <div className="pl-8 text-emerald-300">total += n</div>
        </div>
      </div>

      <div className="space-y-4 pb-4">
        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 font-medium">
            {error}
          </div>
        )}

        <button
          type="button"
          disabled={loading}
          onClick={onDevLogin}
          data-testid="dev-login-btn"
          className="tactile-btn w-full min-h-[54px] px-5 py-3.5 rounded-2xl bg-[var(--accent-cobalt)] border-b-4 border-[var(--accent-cobalt-deep)] text-white font-bold flex items-center justify-center gap-2 disabled:opacity-60"
        >
          <Sparkles className="w-5 h-5" />
          <span>{loading ? 'Входим...' : 'Быстрый старт (Демо TMA)'}</span>
        </button>

        <form onSubmit={handleSubmit} className="space-y-2.5 pt-2 border-t border-[var(--border-stone)]">
          <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Или войти как PWA по Email
          </label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                data-testid="pwa-email-input"
                className="w-full min-h-[48px] pl-10 pr-3 rounded-xl bg-white border border-[var(--border-stone)] text-sm text-slate-900 focus:outline-none focus:border-blue-500"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !email.trim()}
              data-testid="pwa-login-btn"
              className="tactile-btn min-h-[48px] px-4 rounded-xl bg-slate-900 border-b-4 border-slate-950 text-white text-sm font-bold disabled:opacity-45"
            >
              Войти
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
