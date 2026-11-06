<script setup lang="ts">
import { refDebounced } from '@vueuse/core';
import { computed, ref } from 'vue';

type DropdownItem = unknown;
type SearchFunction = (query: string, items: DropdownItem[]) => DropdownItem[];
type ItemToLabelFunction = (item: DropdownItem) => string;

const props = withDefaults(defineProps<{
    items: DropdownItem[];
    loading?: boolean;
    error?: string | null;
    placeholder?: string;
    emptyText?: string;
    itemToLabel?: ItemToLabelFunction;
    searchFunction?: SearchFunction;
}>(), {
    loading: false,
    error: null,
    placeholder: 'Search...',
    emptyText: 'No results found',
});

const emit = defineEmits<{
    select: [item: DropdownItem];
}>();

const query$ = ref('');
const debouncedQuery$ = refDebounced(query$, 500);
const isOpen$ = ref(false);

const getItemLabel = (item: DropdownItem): string => {
    if (props.itemToLabel) {
        return props.itemToLabel(item);
    }
    return String(item ?? '');
};

const defaultSearchFunction = (query: string, items: DropdownItem[]): DropdownItem[] => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) {
        return items;
    }

    return items.filter((item) => {
        return getItemLabel(item).toLowerCase().includes(normalized);
    });
};

const filteredItems$ = computed(() => {
    const searchFunction = props.searchFunction ?? defaultSearchFunction;
    return searchFunction(debouncedQuery$.value, props.items ?? []);
});

const onFocus = () => {
    isOpen$.value = true;
};

const onSelect = (item: DropdownItem) => {
    emit('select', item);
    query$.value = getItemLabel(item);
    isOpen$.value = false;
};
</script>

<template>
    <div class="w-full">
        <input
            v-model="query$"
            type="text"
            :placeholder="placeholder"
            class="w-full px-4 py-2 border border-gray-300 rounded-md focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
            @focus="onFocus" />

        <div v-if="loading" class="text-sm text-gray-600 mt-2">
            Loading events...
        </div>

        <div v-else-if="error" class="text-sm text-red-600 mt-2">
            {{ error }}
        </div>

        <ul
            v-else-if="isOpen$"
            class="mt-2 max-h-60 overflow-y-auto border border-gray-200 rounded-md bg-white">
            <li v-if="filteredItems$.length === 0" class="px-3 py-2 text-sm text-gray-500">
                {{ emptyText }}
            </li>

            <li v-for="(item, index) in filteredItems$" :key="`${getItemLabel(item)}-${index}`">
                <button
                    class="w-full text-left px-3 py-2 hover:bg-gray-100 text-sm"
                    @click="onSelect(item)">
                    {{ getItemLabel(item) }}
                </button>
            </li>
        </ul>
    </div>
</template>
