'use client';

import type { SeasonMode, SeasonStateDto } from '@lean-poizon/shared';
import { useEffect, useState } from 'react';

import { apiClient } from '../../lib/api-client';
import { extractAxiosMessage } from '../../lib/error-utils';
import { useSeasonStore } from '../../lib/season';
import { SectionCard } from '../ui/section-card';

const OPTIONS: Array<{ value: SeasonMode; label: string }> = [
  { value: 'auto', label: 'По календарю' },
  { value: 'newyear', label: 'Новый год' },
  { value: 'off', label: 'Выключено' },
];

/** Owner switch for the seasonal design (admin → «Настройки»). */
export function SeasonSwitch() {
  const [state, setState] = useState<SeasonStateDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .get<SeasonStateDto>('/admin/season')
      .then((res) => setState(res.data))
      .catch(() => undefined);
  }, []);

  const choose = async (mode: SeasonMode) => {
    setError(null);
    try {
      const res = await apiClient.patch<SeasonStateDto>('/admin/season', { mode });
      setState(res.data);
      useSeasonStore.setState({ season: res.data.season });
    } catch (err) {
      setError(extractAxiosMessage(err) ?? 'Не удалось сохранить');
    }
  };

  return (
    <SectionCard className="lg:max-w-xl">
      <h2 className="text-base font-semibold text-white">Оформление</h2>
      <p className="mt-1 text-xs leading-5 text-white/55">
        Праздничная тема для всех клиентов. По календарю Новый год включается с 15 декабря по 10
        января.
        {state ? ` Сейчас: ${state.season === 'newyear' ? 'новогоднее' : 'обычное'}.` : ''}
      </p>
      <div className="mt-3 grid grid-cols-3 gap-1 rounded-[14px] border border-white/10 bg-white/[0.03] p-1">
        {OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => choose(o.value)}
            className={`h-9 rounded-[10px] text-xs font-semibold transition ${
              state?.mode === o.value
                ? 'bg-[var(--accent)] text-slate-950'
                : 'text-white/70 hover:text-white'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
      {error ? <p className="mt-2 text-xs text-rose-300">{error}</p> : null}
    </SectionCard>
  );
}
