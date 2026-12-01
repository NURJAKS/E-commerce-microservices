<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  ArrowUpDown,
  Bell,
  Check,
  ChevronDown,
  RotateCcw,
  Search,
  Sparkles,
  X,
  Zap,
} from 'lucide-vue-next';
import type { ProductDto } from '@shop/contracts';
import { useI18n } from '../i18n';
import { useCatalogStore } from '../stores/catalog.store';
import { useCartStore } from '../stores/cart.store';
import { useAuthStore } from '../stores/auth.store';
import { useToastStore } from '../stores/toast.store';

type SortValue = 'relevance' | 'newest' | 'price_asc' | 'price_desc';

const { t } = useI18n();
const catalogStore = useCatalogStore();
const cartStore = useCartStore();
const authStore = useAuthStore();
const toastStore = useToastStore();
const router = useRouter();

const localSearch = ref('');
const showSuggestions = ref(false);
const sortDropdownOpen = ref(false);
const sortDropdownRef = ref<HTMLElement | null>(null);
const alertedProductIds = ref<Set<string>>(new Set());
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let priceDebounceTimer: ReturnType<typeof setTimeout> | null = null;

const sortOptions = computed<
  Array<{ value: SortValue; label: string; hint: string }>
>(() => [
  ...(catalogStore.searchQuery
    ? [
        {
          value: 'relevance' as SortValue,
          label: t('catalog.sortBestMatch'),
          hint: t('catalog.sortBestMatchHint'),
        },
      ]
    : []),
  {
    value: 'newest',
    label: t('catalog.sortNewest'),
    hint: t('catalog.sortNewestHint'),
  },
  {
    value: 'price_asc',
    label: t('catalog.sortPriceAsc'),
    hint: t('catalog.sortPriceAscHint'),
  },
  {
    value: 'price_desc',
    label: t('catalog.sortPriceDesc'),
    hint: t('catalog.sortPriceDescHint'),
  },
]);

const activeSortLabel = computed(() => {
  const match = sortOptions.value.find((o) => o.value === catalogStore.sortBy);
  return match?.label || t('catalog.sortNewest');
});

const hasPriceFilter = computed(
  () => catalogStore.minPrice !== '' || catalogStore.maxPrice !== '',
);

// Hide internal failure-simulation promo code from public storefront marketing badges
const publicDiscounts = computed(() =>
  catalogStore.discounts.filter((d) => d.code !== 'FAIL_PAYMENT'),
);

const hasActiveFilters = computed(() =>
  Boolean(
    catalogStore.selectedCategoryId ||
      catalogStore.searchQuery ||
      catalogStore.minPrice !== '' ||
      catalogStore.maxPrice !== '' ||
      catalogStore.inStockOnly,
  ),
);

function handleDocumentClick(event: MouseEvent) {
  if (
    sortDropdownOpen.value &&
    sortDropdownRef.value &&
    !sortDropdownRef.value.contains(event.target as Node)
  ) {
    sortDropdownOpen.value = false;
  }
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    sortDropdownOpen.value = false;
    showSuggestions.value = false;
  }
}

onMounted(async () => {
  document.addEventListener('click', handleDocumentClick);
  document.addEventListener('keydown', handleKeydown);
  localSearch.value = catalogStore.searchQuery;
  await Promise.all([
    catalogStore.fetchCategories(),
    catalogStore.fetchDiscounts(),
    catalogStore.fetchProducts(),
    catalogStore.fetchPopularSearches(),
    catalogStore.fetchRecentlyViewed(),
  ]);
});

onUnmounted(() => {
  document.removeEventListener('click', handleDocumentClick);
  document.removeEventListener('keydown', handleKeydown);
  if (debounceTimer) clearTimeout(debounceTimer);
  if (priceDebounceTimer) clearTimeout(priceDebounceTimer);
});

function onPriceInput() {
  if (priceDebounceTimer) clearTimeout(priceDebounceTimer);
  priceDebounceTimer = setTimeout(() => {
    catalogStore.applyFilters();
  }, 350);
}

function clearPriceFilter() {
  catalogStore.minPrice = '';
  catalogStore.maxPrice = '';
  catalogStore.applyFilters();
}

function toggleInStockOnly() {
  catalogStore.inStockOnly = !catalogStore.inStockOnly;
  catalogStore.applyFilters();
}

function selectSort(value: SortValue) {
  catalogStore.sortBy = value;
  sortDropdownOpen.value = false;
  catalogStore.applyFilters();
}

function onSearchInput() {
  if (debounceTimer) clearTimeout(debounceTimer);
  const value = localSearch.value.trim();
  if (value.length < 2) {
    catalogStore.suggestions = [];
    showSuggestions.value = false;
    return;
  }
  debounceTimer = setTimeout(async () => {
    await catalogStore.fetchAutocomplete(value);
    showSuggestions.value = catalogStore.suggestions.length > 0;
  }, 200);
}

function onSearchSubmit() {
  showSuggestions.value = false;
  catalogStore.setSearch(localSearch.value);
}

function selectPopularTerm(term: string) {
  localSearch.value = term;
  showSuggestions.value = false;
  catalogStore.setSearch(term);
}

function openSuggestion(productId: string) {
  showSuggestions.value = false;
  router.push(`/products/${productId}`);
}

function handleResetFilters() {
  localSearch.value = '';
  showSuggestions.value = false;
  catalogStore.resetFilters();
}

function closeSuggestionsDelayed() {
  setTimeout(() => {
    showSuggestions.value = false;
  }, 160);
}

async function handleAddToCart(product: ProductDto) {
  await authStore.restoreSessionIfAvailable();
  if (!authStore.isAuthenticated) {
    router.push('/login');
    return;
  }
  await cartStore.addItem(product, 1);
  cartStore.isOpen = true;
}

async function handleNotifyStock(product: ProductDto) {
  await authStore.restoreSessionIfAvailable();
  if (!authStore.isAuthenticated) {
    router.push(`/products/${product.id}`);
    return;
  }
  try {
    await catalogStore.subscribeStockAlert(product.id);
    alertedProductIds.value = new Set([
      ...alertedProductIds.value,
      product.id,
    ]);
    toastStore.show(
      t('catalog.alertToastTitle'),
      t('catalog.alertToastBody', { title: product.title }),
      'success',
    );
  } catch (err: any) {
    toastStore.show(
      t('catalog.alertErrorTitle'),
      err?.response?.data?.message || t('catalog.alertErrorBody'),
      'error',
    );
  }
}
</script>

<template>
  <div class="space-y-8">
    <!-- Hero Banner & Active Promo Badges -->
    <section
      class="relative overflow-hidden rounded-2xl border border-indigo-500/20 bg-gradient-to-br from-slate-900 via-indigo-950/50 to-slate-900 p-8"
    >
      <div class="max-w-2xl space-y-3">
        <span
          class="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/10 px-3 py-1 text-xs font-semibold text-indigo-400 border border-indigo-500/20"
        >
          <Zap class="h-3.5 w-3.5 text-indigo-400" />
          {{ t('catalog.heroBadge') }}
        </span>
        <h1 class="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
          {{ t('catalog.heroTitle') }}
        </h1>
        <p class="text-sm text-slate-300 leading-relaxed">
          {{ t('catalog.heroSubtitle') }}
        </p>

        <!-- Promo Code Badges -->
        <div
          v-if="publicDiscounts.length > 0"
          class="pt-2 flex flex-wrap items-center gap-2"
        >
          <span class="text-xs font-medium text-slate-400">{{
            t('catalog.activePromos')
          }}</span>
          <span
            v-for="d in publicDiscounts"
            :key="d.id"
            class="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-300"
          >
            <code>{{ d.code }}</code>
            <span v-if="d.percentage > 0">(-{{ d.percentage }}%)</span>
            <span v-else-if="d.fixedAmount > 0">(-${{ d.fixedAmount }})</span>
          </span>
        </div>
      </div>
    </section>

    <!-- Smart Search (with Autocomplete & Popular Searches) + Filters -->
    <section
      class="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4"
    >
      <div
        class="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between"
      >
        <!-- Category Pills -->
        <div class="flex flex-wrap gap-2">
          <button
            @click="catalogStore.selectCategory('')"
            class="rounded-xl px-4 py-2 text-xs font-semibold transition"
            :class="
              catalogStore.selectedCategoryId === ''
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                : 'bg-slate-950 text-slate-300 border border-slate-800 hover:bg-slate-800'
            "
          >
            {{ t('catalog.allCategories') }}
          </button>
          <button
            v-for="cat in catalogStore.categories"
            :key="cat.id"
            @click="catalogStore.selectCategory(cat.id)"
            class="rounded-xl px-4 py-2 text-xs font-semibold transition"
            :class="
              catalogStore.selectedCategoryId === cat.id
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                : 'bg-slate-950 text-slate-300 border border-slate-800 hover:bg-slate-800'
            "
          >
            {{ cat.name }}
          </button>
        </div>

        <!-- Search with Autocomplete -->
        <form
          @submit.prevent="onSearchSubmit"
          class="relative flex w-full lg:w-96 gap-2"
        >
          <div class="relative flex-1">
            <Search
              class="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
            />
            <input
              v-model="localSearch"
              @input="onSearchInput"
              @focus="showSuggestions = catalogStore.suggestions.length > 0"
              @blur="closeSuggestionsDelayed"
              type="text"
              :placeholder="t('catalog.searchPlaceholder')"
              data-testid="catalog-search-input"
              class="w-full rounded-xl border border-slate-800 bg-slate-950/90 pl-10 pr-4 py-2 text-sm text-white placeholder-slate-500 transition-all duration-200 hover:border-slate-700 focus:border-indigo-500/80 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
            />

            <!-- Autocomplete Dropdown -->
            <div
              v-if="showSuggestions && catalogStore.suggestions.length > 0"
              class="absolute left-0 right-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border border-slate-700 bg-slate-950 shadow-2xl"
            >
              <button
                v-for="item in catalogStore.suggestions"
                :key="item.id"
                type="button"
                @mousedown.prevent="openSuggestion(item.id)"
                class="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-slate-900 transition border-b border-slate-800/70 last:border-b-0"
              >
                <div class="flex items-center gap-3 min-w-0">
                  <img
                    v-if="item.image"
                    :src="item.image"
                    :alt="item.title"
                    class="h-9 w-9 shrink-0 rounded-lg object-cover border border-slate-800"
                  />
                  <div class="min-w-0">
                    <div class="truncate text-xs font-bold text-white">
                      {{ item.title }}
                    </div>
                    <div class="text-[11px] text-slate-400">
                      {{ item.categoryName || t('catalog.catalogFallback') }} ·
                      {{
                        item.stock > 0
                          ? t('catalog.inStockCount', { count: item.stock })
                          : t('catalog.outOfStock')
                      }}
                    </div>
                  </div>
                </div>
                <span class="shrink-0 text-xs font-extrabold text-indigo-400">
                  ${{ item.price.toFixed(2) }}
                </span>
              </button>
            </div>
          </div>

          <button
            type="submit"
            class="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 transition"
          >
            {{ t('catalog.searchBtn') }}
          </button>
        </form>
      </div>

      <!-- Price Range, In-Stock & Sort Controls (Custom Glassmorphic Toolbar) -->
      <div
        class="flex flex-wrap items-center gap-3 border-t border-slate-800/80 pt-4 text-xs"
      >
        <!-- Unified Price Range Pill -->
        <div
          class="group inline-flex items-center rounded-xl border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 shadow-inner shadow-black/20 transition-all duration-200 hover:border-slate-700 focus-within:border-indigo-500/70 focus-within:ring-2 focus-within:ring-indigo-500/20"
        >
          <span
            class="mr-2 select-none text-[11px] font-semibold uppercase tracking-wider text-slate-500"
          >
            {{ t('catalog.priceLabel') }}
          </span>
          <div class="flex items-center">
            <span class="select-none text-slate-500 mr-1 font-medium">$</span>
            <input
              v-model="catalogStore.minPrice"
              @input="onPriceInput"
              @keyup.enter="catalogStore.applyFilters()"
              type="number"
              min="0"
              inputmode="numeric"
              :placeholder="t('catalog.minPlaceholder')"
              :aria-label="t('catalog.minPriceAria')"
              class="w-16 bg-transparent py-0.5 text-xs font-medium text-white placeholder-slate-500 tabular-nums focus:outline-none"
            />
          </div>
          <span class="mx-2 h-3.5 w-px bg-slate-800" aria-hidden="true"></span>
          <div class="flex items-center">
            <span class="select-none text-slate-500 mr-1 font-medium">$</span>
            <input
              v-model="catalogStore.maxPrice"
              @input="onPriceInput"
              @keyup.enter="catalogStore.applyFilters()"
              type="number"
              min="0"
              inputmode="numeric"
              :placeholder="t('catalog.maxPlaceholder')"
              :aria-label="t('catalog.maxPriceAria')"
              class="w-16 bg-transparent py-0.5 text-xs font-medium text-white placeholder-slate-500 tabular-nums focus:outline-none"
            />
          </div>
          <button
            v-if="hasPriceFilter"
            type="button"
            @click="clearPriceFilter"
            :aria-label="t('catalog.clearPriceAria')"
            class="ml-1.5 rounded-md p-0.5 text-slate-500 hover:bg-slate-800 hover:text-slate-200 transition"
          >
            <X class="h-3.5 w-3.5" />
          </button>
        </div>

        <!-- Custom Tactile Toggle Switch -->
        <button
          type="button"
          role="switch"
          :aria-checked="catalogStore.inStockOnly"
          @click="toggleInStockOnly"
          data-testid="in-stock-toggle"
          class="inline-flex cursor-pointer select-none items-center gap-2.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-all duration-200 active:scale-[0.98]"
          :class="
            catalogStore.inStockOnly
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200 shadow-sm shadow-emerald-500/15'
              : 'border-slate-800 bg-slate-950/90 text-slate-300 hover:border-slate-700 hover:bg-slate-900/90 hover:text-white'
          "
        >
          <span
            class="relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors duration-200"
            :class="
              catalogStore.inStockOnly
                ? 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.5)]'
                : 'bg-slate-700'
            "
          >
            <span
              class="inline-block h-3 w-3 transform rounded-full bg-white shadow-sm transition-transform duration-200"
              :class="
                catalogStore.inStockOnly ? 'translate-x-3.5' : 'translate-x-0.5'
              "
            />
          </span>
          <span>{{ t('catalog.inStockOnly') }}</span>
        </button>

        <!-- Custom Floating Glassmorphic Sort Dropdown -->
        <div ref="sortDropdownRef" class="relative">
          <button
            type="button"
            @click="sortDropdownOpen = !sortDropdownOpen"
            aria-haspopup="listbox"
            :aria-expanded="sortDropdownOpen"
            data-testid="sort-dropdown-trigger"
            class="inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition-all duration-200 active:scale-[0.98]"
            :class="
              sortDropdownOpen
                ? 'border-indigo-500/70 bg-slate-900 text-white ring-2 ring-indigo-500/20'
                : 'border-slate-800 bg-slate-950/90 text-slate-200 hover:border-slate-700 hover:bg-slate-900/90 hover:text-white'
            "
          >
            <ArrowUpDown class="h-3.5 w-3.5 text-indigo-400" />
            <span class="text-slate-400">{{ t('catalog.sortLabel') }}</span>
            <span class="font-semibold text-white">{{ activeSortLabel }}</span>
            <ChevronDown
              class="h-3.5 w-3.5 text-slate-400 transition-transform duration-200"
              :class="sortDropdownOpen ? 'rotate-180 text-indigo-300' : ''"
            />
          </button>

          <Transition name="popover">
            <div
              v-if="sortDropdownOpen"
              role="listbox"
              class="absolute left-0 top-full z-40 mt-2 w-60 overflow-hidden rounded-xl border border-slate-700/80 bg-slate-900/95 p-1.5 shadow-2xl shadow-black/60 backdrop-blur-xl"
            >
              <button
                v-for="option in sortOptions"
                :key="option.value"
                type="button"
                role="option"
                :aria-selected="catalogStore.sortBy === option.value"
                @click="selectSort(option.value)"
                class="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs transition-all duration-150"
                :class="
                  catalogStore.sortBy === option.value
                    ? 'bg-indigo-500/15 font-semibold text-indigo-200'
                    : 'font-medium text-slate-300 hover:bg-slate-800/80 hover:text-white'
                "
              >
                <span class="flex items-center gap-2">
                  <Sparkles
                    v-if="option.value === 'relevance'"
                    class="h-3.5 w-3.5 text-indigo-400"
                  />
                  <span>{{ option.label }}</span>
                </span>
                <span class="flex items-center gap-1.5">
                  <span
                    class="rounded-md bg-slate-800/80 px-1.5 py-0.5 text-[10px] text-slate-400"
                  >
                    {{ option.hint }}
                  </span>
                  <Check
                    v-if="catalogStore.sortBy === option.value"
                    class="h-3.5 w-3.5 text-indigo-400"
                  />
                </span>
              </button>
            </div>
          </Transition>
        </div>

        <button
          v-if="hasActiveFilters"
          type="button"
          @click="handleResetFilters"
          class="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2 text-xs font-semibold text-slate-300 transition-all duration-200 hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-200 active:scale-[0.98]"
        >
          <RotateCcw class="h-3.5 w-3.5" />
          {{ t('catalog.clearFilters') }}
        </button>
      </div>

      <!-- Popular Searches -->
      <div
        v-if="catalogStore.popularSearches.length > 0"
        class="flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-3"
      >
        <span class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {{ t('catalog.popularSearches') }}
        </span>
        <button
          v-for="item in catalogStore.popularSearches"
          :key="item.term"
          @click="selectPopularTerm(item.term)"
          class="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 text-[11px] font-medium text-indigo-300 hover:bg-indigo-500/20 transition"
        >
          {{ item.term }}
          <span class="ml-1 text-[10px] opacity-70">({{ item.count }})</span>
        </button>
      </div>
    </section>

    <!-- Product Grid -->
    <section>
      <div
        v-if="catalogStore.loading"
        class="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3"
      >
        <div
          v-for="n in 6"
          :key="n"
          class="h-80 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/50"
        ></div>
      </div>

      <div
        v-else-if="catalogStore.products.length === 0"
        class="rounded-2xl border border-slate-800 bg-slate-900/40 p-12 text-center text-slate-400"
      >
        {{ t('catalog.emptyProducts') }}
      </div>

      <div
        v-else
        class="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3"
      >
        <article
          v-for="product in catalogStore.products"
          :key="product.id"
          data-testid="product-card"
          class="group flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70 transition hover:border-indigo-500/40 hover:shadow-xl hover:shadow-indigo-950/20"
        >
          <router-link
            :to="`/products/${product.id}`"
            class="relative aspect-[16/10] overflow-hidden bg-slate-950"
          >
            <img
              :src="
                product.images?.[0] ||
                'https://images.unsplash.com/photo-1526738549149-8e07eca6c147?auto=format&fit=crop&w=800&q=80'
              "
              :alt="product.title"
              class="h-full w-full object-cover transition duration-300 group-hover:scale-105"
            />
            <span
              v-if="product.category"
              class="absolute left-3 top-3 rounded-lg bg-slate-950/80 px-2.5 py-1 text-[11px] font-medium text-indigo-300 backdrop-blur-sm"
            >
              {{ product.category.name }}
            </span>
            <span
              class="absolute right-3 top-3 rounded-lg px-2.5 py-1 text-[11px] font-semibold backdrop-blur-sm"
              :class="
                product.stock > 0
                  ? 'bg-emerald-950/80 text-emerald-300'
                  : 'bg-rose-950/80 text-rose-300'
              "
            >
              {{
                product.stock > 0
                  ? t('catalog.inStockCount', { count: product.stock })
                  : t('catalog.outOfStock')
              }}
            </span>
          </router-link>

          <div class="flex flex-1 flex-col justify-between p-5 space-y-4">
            <div>
              <div class="flex items-center justify-between gap-2">
                <router-link
                  :to="`/products/${product.id}`"
                  class="text-base font-bold text-white hover:text-indigo-400 transition line-clamp-1"
                >
                  {{ product.title }}
                </router-link>
                <span
                  v-if="(product.reviewsCount || 0) > 0"
                  class="shrink-0 inline-flex items-center gap-1 rounded-md bg-amber-500/10 border border-amber-500/20 px-1.5 py-0.5 text-[11px] font-bold text-amber-300"
                >
                  ★ {{ Number(product.avgRating || 0).toFixed(1) }}
                  <span class="text-[10px] text-amber-400/80"
                    >({{ product.reviewsCount }})</span
                  >
                </span>
              </div>
              <p class="mt-1.5 text-xs text-slate-400 line-clamp-2">
                {{ product.description }}
              </p>
            </div>

            <div class="flex items-center justify-between pt-2 border-t border-slate-800/80">
              <span
                class="text-lg font-extrabold text-white"
                data-testid="product-price"
              >
                ${{ Number(product.price).toFixed(2) }}
              </span>
              <button
                v-if="product.stock > 0"
                @click="handleAddToCart(product)"
                data-testid="add-to-cart-btn"
                class="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500"
              >
                {{ t('catalog.addToCart') }}
              </button>
              <button
                v-else
                @click="handleNotifyStock(product)"
                :disabled="alertedProductIds.has(product.id)"
                data-testid="notify-stock-btn"
                class="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/25 disabled:opacity-60"
              >
                <Check v-if="alertedProductIds.has(product.id)" class="h-3.5 w-3.5" />
                <Bell v-else class="h-3.5 w-3.5" />
                <span>
                  {{
                    alertedProductIds.has(product.id)
                      ? t('catalog.alertSet')
                      : t('catalog.notifyMe')
                  }}
                </span>
              </button>
            </div>
          </div>
        </article>
      </div>
    </section>

    <!-- Recently Viewed -->
    <section
      v-if="catalogStore.recentlyViewed.length > 0"
      class="rounded-2xl border border-slate-800 bg-slate-900/50 p-6 space-y-4"
    >
      <div class="flex items-center justify-between">
        <h2 class="text-sm font-bold uppercase tracking-wider text-slate-300">
          {{ t('catalog.recentlyViewed') }}
        </h2>
        <span class="text-xs text-slate-500">
          {{ t('catalog.recentlyViewedHint') }}
        </span>
      </div>

      <div class="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <router-link
          v-for="item in catalogStore.recentlyViewed"
          :key="item.id"
          :to="`/products/${item.id}`"
          class="group rounded-xl border border-slate-800 bg-slate-950/70 p-3 hover:border-indigo-500/40 transition space-y-2"
        >
          <img
            :src="
              item.images?.[0] ||
              'https://images.unsplash.com/photo-1526738549149-8e07eca6c147?auto=format&fit=crop&w=400&q=80'
            "
            :alt="item.title"
            class="aspect-[4/3] w-full rounded-lg object-cover"
          />
          <div class="truncate text-xs font-semibold text-white group-hover:text-indigo-300">
            {{ item.title }}
          </div>
          <div class="text-xs font-bold text-indigo-400">
            ${{ Number(item.price).toFixed(2) }}
          </div>
        </router-link>
      </div>
    </section>
  </div>
</template>
