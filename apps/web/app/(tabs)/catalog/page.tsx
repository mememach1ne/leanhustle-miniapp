'use client';

import type { CatalogProductDto, CatalogSortKey, CatalogTypeOption } from '@lean-poizon/shared';
import { CATALOG_TYPE_OPTIONS } from '@lean-poizon/shared';
import axios from 'axios';
import { useCallback, useEffect, useRef, useState } from 'react';

import { GiftRail } from '../../../components/season/gift-rail';
import { NewYearCountdown } from '../../../components/season/new-year-decor';
import { CatalogFilterDropdown } from '../../../components/ui/catalog-filter-dropdown';
import { CatalogGrid } from '../../../components/ui/catalog-grid';
import { CatalogHelpPopover } from '../../../components/ui/catalog-help-popover';
import { CatalogProductModal } from '../../../components/ui/catalog-product-modal';
import { CameraIcon, SearchIcon } from '../../../components/ui/icons';
import { PageSection } from '../../../components/ui/page-section';
import { catalogApi } from '../../../lib/api-client';
import { CATALOG_TYPE_LABELS_RU } from '../../../lib/catalog-type-labels';
import { extractAxiosMessage } from '../../../lib/error-utils';
import { shrinkImage } from '../../../lib/shrink-image';
import { hapticImpact } from '../../../lib/telegram-web-app';
import { useCatalogStore } from '../../../store/catalog-store';

const PAGE_LIMIT = 30;
/** The query goes to the server once typing pauses this long (Enter sends it at once). */
const SEARCH_DEBOUNCE_MS = 800;
/** While Poizon itself is searched in the background, page 1 is asked again this often. */
const SEARCH_POLL_MS = 5000;
const SEARCH_POLL_MAX = 10;

interface PhotoState {
  preview: string;
  status: 'loading' | 'done' | 'error';
  understood: string | null;
  items: CatalogProductDto[];
  error: string | null;
}

const TYPE_OPTIONS = CATALOG_TYPE_OPTIONS.map((type) => ({
  value: type,
  label: CATALOG_TYPE_LABELS_RU[type],
}));

const SORT_OPTIONS: Array<{ value: CatalogSortKey; label: string }> = [
  { value: 'price_asc', label: 'Сначала дешевле' },
  { value: 'price_desc', label: 'Сначала дороже' },
];

const SERVER_UNAVAILABLE_MESSAGE =
  'Сервер временно не отвечает. Попробуйте позже или найдите товар в оригинальном приложении Poizon и вставьте ссылку в «Калькулятор».';

/** Timeout, network failure or a 5xx from the api / catalog engine. */
const isServerUnavailable = (error: unknown): boolean =>
  axios.isAxiosError(error) && (!error.response || error.response.status >= 500);

type OpenDropdown = 'category' | 'sort' | 'help' | null;

export default function CatalogPage() {
  const [openDropdown, setOpenDropdown] = useState<OpenDropdown>(null);
  const [quickViewSpuId, setQuickViewSpuId] = useState<string | null>(null);
  const isFetchingRef = useRef(false);
  const requestIdRef = useRef(0);
  const pollCountRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [understood, setUnderstood] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [photo, setPhoto] = useState<PhotoState | null>(null);

  const selectedType = useCatalogStore((state) => state.selectedType);
  const sort = useCatalogStore((state) => state.sort);
  const searchText = useCatalogStore((state) => state.searchText);
  const debouncedQuery = useCatalogStore((state) => state.debouncedQuery);
  const items = useCatalogStore((state) => state.items);
  const page = useCatalogStore((state) => state.page);
  const hasMore = useCatalogStore((state) => state.hasMore);
  const error = useCatalogStore((state) => state.error);
  const isLoadingInitial = useCatalogStore((state) => state.isLoadingInitial);
  const isLoadingMore = useCatalogStore((state) => state.isLoadingMore);
  const hasFetchedOnce = useCatalogStore((state) => state.hasFetchedOnce);
  const scrollY = useCatalogStore((state) => state.scrollY);
  const feedSeed = useCatalogStore((state) => state.feedSeed);
  const refreshFeed = useCatalogStore((state) => state.refreshFeed);
  const setType = useCatalogStore((state) => state.setType);
  const setSort = useCatalogStore((state) => state.setSort);
  const setSearchText = useCatalogStore((state) => state.setSearchText);
  const commitSearchQuery = useCatalogStore((state) => state.commitSearchQuery);
  const startInitialLoad = useCatalogStore((state) => state.startInitialLoad);
  const startLoadMore = useCatalogStore((state) => state.startLoadMore);
  const setPageResult = useCatalogStore((state) => state.setPageResult);
  const setError = useCatalogStore((state) => state.setError);
  const setScrollY = useCatalogStore((state) => state.setScrollY);

  const hasFilters = Boolean(selectedType || debouncedQuery);

  const loadPage = useCallback(
    async (targetPage: number) => {
      // A new filter/search (page 1) always wins over an in-flight request;
      // only "load more" waits for the current one.
      if (targetPage > 1 && isFetchingRef.current) return;
      const requestId = ++requestIdRef.current;
      isFetchingRef.current = true;
      if (targetPage === 1) startInitialLoad();
      else startLoadMore();

      try {
        const response = hasFilters
          ? await catalogApi.search({
              type: selectedType ?? undefined,
              q: debouncedQuery || undefined,
              sort,
              page: targetPage,
              limit: PAGE_LIMIT,
            })
          : await catalogApi.list({
              page: targetPage,
              limit: PAGE_LIMIT,
              sort,
              seed: sort === 'best' ? feedSeed : undefined,
            });
        if (requestId !== requestIdRef.current) return;
        setPageResult(response.items, targetPage, response.hasMore, targetPage > 1);
        if (targetPage === 1) {
          pollCountRef.current = 0;
          setUnderstood(hasFilters ? (response.understood ?? null) : null);
          setSearching(Boolean(hasFilters && response.searching));
        }
      } catch (requestError) {
        if (requestId !== requestIdRef.current) return;
        setError(
          isServerUnavailable(requestError)
            ? SERVER_UNAVAILABLE_MESSAGE
            : (extractAxiosMessage(requestError) ?? SERVER_UNAVAILABLE_MESSAGE),
        );
      } finally {
        if (requestId === requestIdRef.current) isFetchingRef.current = false;
      }
    },
    [
      hasFilters,
      selectedType,
      debouncedQuery,
      sort,
      feedSeed,
      startInitialLoad,
      startLoadMore,
      setPageResult,
      setError,
    ],
  );

  // Debounce free-text typing into debouncedQuery (which drives the fetch)
  // — commitSearchQuery is a no-op if the value hasn't actually changed
  // (e.g. this firing again on remount with nothing new typed).
  useEffect(() => {
    const handle = setTimeout(() => commitSearchQuery(), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [searchText, commitSearchQuery]);

  // Fetch page 1 only if the current filter combo hasn't loaded yet —
  // returning to this tab with the same filters just re-renders what's
  // already in the store instead of re-fetching.
  useEffect(() => {
    if (!hasFetchedOnce) {
      void loadPage(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedType, sort, debouncedQuery, feedSeed]);

  // Restore scroll position when returning to an already-loaded feed; save
  // it on the way out (tab switch, or opening the quick-view modal).
  useEffect(() => {
    if (hasFetchedOnce && scrollY > 0) {
      requestAnimationFrame(() => window.scrollTo(0, scrollY));
    }
    return () => setScrollY(window.scrollY);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Poizon is being searched in the background — quietly ask for page 1
  // again until the new cards are in (or it gives up).
  useEffect(() => {
    if (!searching || !hasFilters) return;
    const requestId = requestIdRef.current;
    const handle = setTimeout(async () => {
      try {
        const response = await catalogApi.search({
          type: selectedType ?? undefined,
          q: debouncedQuery || undefined,
          sort,
          page: 1,
          limit: PAGE_LIMIT,
        });
        if (requestId !== requestIdRef.current) return;
        pollCountRef.current += 1;
        if (response.items.length >= items.length) {
          setPageResult(response.items, 1, response.hasMore, false);
        }
        setSearching(Boolean(response.searching) && pollCountRef.current < SEARCH_POLL_MAX);
      } catch {
        setSearching(false);
      }
    }, SEARCH_POLL_MS);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searching, items.length, hasFilters, selectedType, debouncedQuery, sort]);

  const searchByPhoto = useCallback(async (file: File) => {
    hapticImpact('light');
    let preview = '';
    try {
      preview = await shrinkImage(file);
    } catch {
      setPhoto({
        preview: '',
        status: 'error',
        understood: null,
        items: [],
        error: 'Не получилось открыть фото — попробуйте другое.',
      });
      return;
    }
    setPhoto({ preview, status: 'loading', understood: null, items: [], error: null });
    try {
      const result = await catalogApi.photoSearch(preview);
      setPhoto({
        preview,
        status: 'done',
        understood: result.understood,
        items: result.items,
        error: null,
      });
    } catch (photoError) {
      setPhoto({
        preview,
        status: 'error',
        understood: null,
        items: [],
        error:
          extractAxiosMessage(photoError) ?? 'Не получилось найти по фото — попробуйте ещё раз.',
      });
    }
  }, []);

  const loadMore = useCallback(() => {
    if (isFetchingRef.current || !hasMore) return;
    void loadPage(page + 1);
  }, [hasMore, page, loadPage]);

  const retry = useCallback(() => {
    void loadPage(page === 1 ? 1 : page);
  }, [loadPage, page]);

  const openProduct = useCallback((spuId: string) => {
    hapticImpact('light');
    setQuickViewSpuId(spuId);
  }, []);

  return (
    <PageSection className="lg:mx-auto lg:max-w-6xl">
      <h1 className="-mt-1 text-[26px] font-extrabold leading-tight text-white lg:hidden">
        Магазин
      </h1>

      {/* New Year picks go first, so search sits right next to the filters and the feed. */}
      {!photo && !hasFilters ? (
        <>
          <NewYearCountdown />
          <GiftRail key={feedSeed} seed={feedSeed} onOpen={openProduct} />
        </>
      ) : null}

      <div className="flex items-center gap-2 lg:max-w-3xl">
        <label className="lg-surface flex h-[46px] flex-1 items-center gap-2 rounded-2xl pl-3.5 pr-1.5 text-[var(--muted)] transition focus-within:border-[var(--accent)] lg:h-[52px]">
          <SearchIcon className="h-5 w-5 shrink-0" />
          <input
            type="text"
            value={searchText}
            onChange={(event) => {
              setSearchText(event.target.value);
              if (photo) setPhoto(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                commitSearchQuery();
                event.currentTarget.blur();
              }
            }}
            enterKeyHint="search"
            placeholder="Название, бренд или артикул"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-white outline-none placeholder:text-[var(--muted)]"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Найти по фото"
            title="Найти по фото"
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-[var(--accent)] transition hover:bg-white/5 active:scale-95 lg:h-10 lg:px-3"
          >
            <CameraIcon className="h-5 w-5" />
            <span className="hidden text-sm font-medium lg:inline">По фото</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void searchByPhoto(file);
            }}
          />
        </label>
        <CatalogHelpPopover
          isOpen={openDropdown === 'help'}
          onToggle={() => setOpenDropdown((prev) => (prev === 'help' ? null : 'help'))}
        />
      </div>

      {photo ? (
        <div className="lg-surface flex items-center gap-3 rounded-2xl p-2.5 lg:max-w-3xl">
          {photo.preview ? (
            <img
              src={photo.preview}
              alt=""
              className="h-12 w-12 shrink-0 rounded-xl object-cover"
            />
          ) : null}
          <div className="min-w-0 flex-1">
            <p className="text-xs text-[var(--muted)]">Поиск по фото</p>
            <p className="truncate text-sm font-semibold text-white">
              {photo.status === 'loading'
                ? 'Определяем товар…'
                : photo.status === 'error'
                  ? 'Не получилось'
                  : (photo.understood ?? 'Товар на фото не распознан')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPhoto(null)}
            aria-label="Закрыть поиск по фото"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white/60 transition hover:bg-white/5"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      ) : hasFilters && (understood || searching) ? (
        <p className="-mt-1 flex items-center gap-2 px-1 text-xs text-[var(--muted)]">
          {understood ? (
            <span className="truncate">
              Ищем: <span className="text-white/80">{understood}</span>
            </span>
          ) : null}
          {searching ? (
            <span className="flex shrink-0 items-center gap-1.5 text-[var(--accent)]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--accent)]" />
              ищем ещё на Poizon
            </span>
          ) : null}
        </p>
      ) : null}

      <div className={photo ? 'hidden' : 'flex flex-wrap gap-2'}>
        <CatalogFilterDropdown
          idleLabel="Все категории"
          options={TYPE_OPTIONS}
          selectedValue={selectedType}
          onSelect={(value) => {
            setType(value as CatalogTypeOption | null);
            setOpenDropdown(null);
          }}
          isOpen={openDropdown === 'category'}
          onToggle={() => setOpenDropdown((prev) => (prev === 'category' ? null : 'category'))}
        />
        <CatalogFilterDropdown
          idleLabel="Для вас"
          options={SORT_OPTIONS}
          selectedValue={sort === 'best' ? null : sort}
          onSelect={(value) => {
            setSort((value as CatalogSortKey) ?? 'best');
            setOpenDropdown(null);
          }}
          isOpen={openDropdown === 'sort'}
          onToggle={() => setOpenDropdown((prev) => (prev === 'sort' ? null : 'sort'))}
        />
        {/* «Обновить подборку» — next to «Для вас», which it renews. */}
        {!hasFilters && sort === 'best' ? (
          <button
            type="button"
            onClick={() => {
              hapticImpact('light');
              refreshFeed();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            aria-label="Обновить подборку"
            title="Обновить подборку"
            className="lg-surface grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full text-[#cfd1d5] transition hover:text-[var(--accent)] active:scale-95 active:rotate-[-90deg]"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8" />
              <path d="M4 3v5h5" />
              <path d="M4 13a8 8 0 0 0 14.3 4.9L20 16" />
              <path d="M20 21v-5h-5" />
            </svg>
          </button>
        ) : null}
      </div>

      {photo ? (
        <CatalogGrid
          items={photo.items}
          isLoadingInitial={photo.status === 'loading'}
          isLoadingMore={false}
          hasMore={false}
          error={photo.error}
          onLoadMore={() => undefined}
          onRetry={() => fileInputRef.current?.click()}
          onItemClick={openProduct}
          loadingTitle="Ищем по фото"
          loadingDescription="Определяем товар и подбираем похожие — до 40 секунд."
          emptyTitle="Ничего похожего не нашли"
          emptyDescription="Попробуйте другое фото, где товар виден целиком, или найдите его по названию."
        />
      ) : (
        <CatalogGrid
          items={items}
          isLoadingInitial={isLoadingInitial}
          isLoadingMore={isLoadingMore}
          hasMore={hasMore}
          error={error}
          onLoadMore={loadMore}
          onRetry={retry}
          onItemClick={openProduct}
          loadingTitle={hasFilters ? 'Ищем товары' : 'Загружаем магазин'}
          loadingDescription={hasFilters ? 'Обычно меньше секунды.' : 'Подбираем товары для вас.'}
          emptyTitle={
            hasFilters ? (searching ? 'Ищем на Poizon' : 'Ничего не найдено') : 'Магазин пока пуст'
          }
          emptyDescription={
            hasFilters
              ? searching
                ? 'Ищем этот товар на Poizon — подождите несколько секунд.'
                : 'Попробуйте написать иначе, по-английски или найти по фото.'
              : 'Каталог обновляется — загляните немного позже.'
          }
        />
      )}

      {quickViewSpuId ? (
        <CatalogProductModal spuId={quickViewSpuId} onClose={() => setQuickViewSpuId(null)} />
      ) : null}
    </PageSection>
  );
}
