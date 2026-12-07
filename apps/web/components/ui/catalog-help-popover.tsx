'use client';

import { hapticSelection } from '../../lib/telegram-web-app';
import { InfoIcon } from './icons';

/**
 * Small "?" pill next to the filter dropdowns — explains the non-obvious
 * rules of the search/filter panel (Russian or English, budget, article,
 * photo search, live Poizon top-up, category+text can be combined).
 * Anchored panel, same mechanics as CatalogFilterDropdown, but right-0
 * since this button sits at the end of the pill row and a left-anchored
 * panel would risk overflowing the viewport on narrow phones.
 */
export function CatalogHelpPopover({
  isOpen,
  onToggle,
}: {
  isOpen: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          hapticSelection();
          onToggle();
        }}
        aria-label="Как пользоваться поиском и фильтрами"
        className="lg-chip grid h-[46px] w-[46px] shrink-0 place-items-center rounded-full text-[#cfd1d5] transition active:scale-95 lg:h-[52px] lg:w-[52px]"
      >
        <InfoIcon className="h-5 w-5" />
      </button>

      {isOpen ? (
        <>
          <div className="fixed inset-0 z-40" onClick={onToggle} />

          <div className="lg-surface-strong absolute right-0 top-[calc(100%+8px)] z-50 w-72 max-w-[calc(100vw-2.5rem)] rounded-[20px] p-4">
            <h4 className="text-sm font-semibold text-white">Как искать товары</h4>
            <ul className="mt-3 space-y-2.5 text-xs leading-5 text-[var(--muted)]">
              <li>
                <span className="text-white">Пишите как удобно</span> — по-русски или по-английски.
                Например: <span className="text-white">белые найки</span>,{' '}
                <span className="text-white">пуховик норт фейс</span>,{' '}
                <span className="text-white">джорданы 4</span>.
              </li>
              <li>
                <span className="text-white">Укажите бюджет</span> прямо в запросе:{' '}
                <span className="text-white">кроссовки до 10000</span>.
              </li>
              <li>
                <span className="text-white">Знаете артикул</span> — введите его, например{' '}
                <span className="text-white">DD1391-100</span>, и откроется именно этот товар.
              </li>
              <li>
                <span className="text-white">Ищите по фото.</span> Нажмите на камеру и загрузите
                снимок или скриншот вещи — покажем такую же или похожие.
              </li>
              <li>
                <span className="text-white">Не нашлось сразу?</span> Мы сами дозапросим Poizon —
                новые товары появятся в выдаче через несколько секунд.
              </li>
              <li>
                <span className="text-white">Категорию и поиск можно сочетать</span> — например,
                «Куртки» и бренд в поиске.
              </li>
              <li>
                <span className="text-white">Подборка «Для вас»</span> сохраняется, даже если
                закрыть приложение. Новая — по кнопке обновления рядом.
              </li>
            </ul>
          </div>
        </>
      ) : null}
    </div>
  );
}
