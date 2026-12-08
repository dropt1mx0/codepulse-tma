import React from 'react';
import { CornerDownRight } from 'lucide-react';

interface MobileAccessoryBarProps {
  onInsert: (token: string, cursorOffset?: number) => void;
  onNextSlot: () => void;
  slotCount: number;
  activeSlotIndex: number;
}

interface QuickKey {
  id: string;
  label: string;
  insert: string;
  cursorOffset?: number;
  ariaLabel: string;
}

const QUICK_KEYS: QuickKey[] = [
  { id: 'tab', label: 'Tab', insert: '    ', ariaLabel: 'Вставить 4 пробела (Tab)' },
  { id: '(', label: '(', insert: '()', cursorOffset: 1, ariaLabel: 'Пара круглых скобок ()' },
  { id: ')', label: ')', insert: ')', ariaLabel: 'Закрывающая круглая скобка' },
  { id: '{', label: '{', insert: '{}', cursorOffset: 1, ariaLabel: 'Пара фигурных скобок {}' },
  { id: '}', label: '}', insert: '}', ariaLabel: 'Закрывающая фигурная скобка' },
  { id: '[', label: '[', insert: '[]', cursorOffset: 1, ariaLabel: 'Пара квадратных скобок []' },
  { id: ']', label: ']', insert: ']', ariaLabel: 'Закрывающая квадратная скобка' },
  { id: '"', label: '"', insert: '""', cursorOffset: 1, ariaLabel: 'Пара двойных кавычек ""' },
  { id: "'", label: "'", insert: "''", cursorOffset: 1, ariaLabel: "Пара одинарных кавычек ''" },
  { id: '=', label: '=', insert: '=', ariaLabel: 'Знак равно' },
  { id: ':', label: ':', insert: ':', ariaLabel: 'Двоеточие' },
  { id: ';', label: ';', insert: ';', ariaLabel: 'Точка с запятой' },
  { id: '<', label: '<', insert: '<', ariaLabel: 'Знак меньше' },
  { id: '>', label: '>', insert: '>', ariaLabel: 'Знак больше' },
  { id: '!', label: '!', insert: '!', ariaLabel: 'Восклицательный знак' },
  { id: '_', label: '_', insert: '_', ariaLabel: 'Нижнее подчёркивание' },
];

export const MobileAccessoryBar: React.FC<MobileAccessoryBarProps> = ({
  onInsert,
  onNextSlot,
  slotCount,
  activeSlotIndex,
}) => {
  return (
    <div
      className="bg-[#1B2130] border border-slate-700/80 rounded-2xl p-2 shadow-lg"
      data-testid="mobile-accessory-bar"
    >
      <div className="flex items-center justify-between gap-2 mb-2 px-1">
        <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
          Панель символов
        </span>
        {slotCount > 1 && (
          <button
            type="button"
            onPointerDown={(e) => e.preventDefault()}
            onClick={onNextSlot}
            data-testid="next-slot-btn"
            className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-xl bg-sky-500/20 border border-sky-400/50 text-sky-200 text-xs font-semibold active:translate-y-[1px] transition"
          >
            <span>
              Следующий пропуск ({activeSlotIndex >= 0 ? activeSlotIndex + 1 : 1}/{slotCount})
            </span>
            <CornerDownRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {QUICK_KEYS.map((key) => (
          <button
            key={key.id}
            type="button"
            aria-label={key.ariaLabel}
            data-testid={`acc-key-${key.id}`}
            onPointerDown={(e) => {
              e.preventDefault();
            }}
            onClick={() => onInsert(key.insert, key.cursorOffset)}
            className="shrink-0 min-w-[44px] h-[44px] px-2.5 rounded-xl bg-[#273044] hover:bg-[#313D56] active:bg-sky-600 active:translate-y-[1px] border-b-2 border-[#0F131C] text-slate-100 font-mono text-sm font-semibold flex items-center justify-center select-none transition"
          >
            {key.label}
          </button>
        ))}
      </div>
    </div>
  );
};
