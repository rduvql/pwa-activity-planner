<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import type { Weekenders } from '../utils/weekenders.types';
import SearchableDropdown from './SearchableDropdown.vue';

type WeekendersApiEvent = Omit<Weekenders.Event, 'sunday'> & { sunday: string; };
type WeekendersApiResponse = Omit<Weekenders.JsonResponse, 'events'> & { events: WeekendersApiEvent[]; };
type WeekendersSearchFunction = (query: string, events: Weekenders.Event[]) => Weekenders.Event[];

const props = defineProps<{
    searchFunction?: WeekendersSearchFunction;
}>();

const emit = defineEmits<{
    close: [];
    select: [event: Weekenders.Event];
}>();

const weekendersEvents$ = ref<Weekenders.Event[]>([]);
const weekenderSearchError$ = ref<string | null>(null);
const weekenderSearchLoading$ = ref<boolean>(false);
const selectedWeekenderEvent$ = ref<Weekenders.Event | null>(null);

let weekenderRequestController: AbortController | null = null;
let weekenderRequestId = 0;

onMounted(() => {
    void fetchWeekendersEvents();
});

onUnmounted(() => {
    weekenderRequestId += 1;
    if (weekenderRequestController) {
        weekenderRequestController.abort();
        weekenderRequestController = null;
    }
});

const fetchWeekendersEvents = async () => {
    const requestId = ++weekenderRequestId;

    if (weekenderRequestController) {
        weekenderRequestController.abort();
    }

    weekenderRequestController = new AbortController();
    weekenderSearchLoading$.value = true;
    weekenderSearchError$.value = null;
    weekendersEvents$.value = [];

    try {
        const response = await fetch('https://weekenders.dance/events.json', {
            signal: weekenderRequestController.signal,
        });

        if (!response.ok) {
            throw new Error(`Request failed with status ${response.status}`);
        }

        const payload = await response.json() as WeekendersApiResponse;

        weekendersEvents$.value = payload.events.map((event) => ({
            ...event,
            sunday: new Date(event.sunday),
        }));
    } catch (error) {
        const isAbortError = error instanceof DOMException && error.name === 'AbortError';
        if (!isAbortError) {
            weekenderSearchError$.value = error instanceof Error ? error.message : 'Unknown request error';
        }
    } finally {
        if (requestId === weekenderRequestId) {
            weekenderSearchLoading$.value = false;
            weekenderRequestController = null;
        }
    }
};

const formatWeekenderEventLabel = (item: unknown): string => {
    const event = item as Weekenders.Event;
    const sunday = Number.isNaN(new Date(event.sunday).getTime())
        ? ''
        : new Date(event.sunday).toISOString().split('T')[0];
    return `[${event.country_code}] ${sunday} ${event.name}`.trim();
};

const getWeekenderEventDate = (event: Weekenders.Event): string => {
    return Number.isNaN(new Date(event.sunday).getTime())
        ? ''
        : new Date(event.sunday).toISOString().split('T')[0];
};

const defaultSearchWeekenderEvents = (query: string, events: Weekenders.Event[]): Weekenders.Event[] => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) {
        return events;
    }

    return events.filter((event) => {
        const sunday = getWeekenderEventDate(event);
        const dances = event.dances.join(' ');
        return `${event.name} ${event.country_code} ${sunday} ${dances}`
            .toLowerCase()
            .includes(normalized);
    });
};

const advancedSearchWeekenderEvents = (query: string, events: Weekenders.Event[]): Weekenders.Event[] => {
    const subwords = query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean);

    const hasYearToken = subwords.some((subword) => /^:\d{2,4}$/.test(subword));
    const nowTime = Date.now();
    const eventsToSearch = hasYearToken
        ? events
        : events.filter((event) => new Date(event.sunday).getTime() > nowTime);

    if (subwords.length === 0) {
        return eventsToSearch;
    }

    return eventsToSearch.filter((event) => {
        const name = event.name.toLowerCase();
        const countryCode = String(event.country_code ?? '').toLowerCase();
        const sunday = getWeekenderEventDate(event).toLowerCase();

        return subwords.every((subword) => {
            if (subword.startsWith(':')) {
                const commandValue = subword.slice(1);
                if (!commandValue) {
                    return false;
                }

                return countryCode.includes(commandValue) || sunday.includes(commandValue);
            }

            return name.includes(subword);
        });
    });
};

const searchWeekenderEvents = (query: string, items: unknown[]): unknown[] => {
    const events = items as Weekenders.Event[];
    const customSearch = props.searchFunction;

    if (customSearch) {
        return customSearch(query, events);
    }

    return advancedSearchWeekenderEvents(query, events);
};

const onWeekenderEventSelected = (item: unknown) => {
    const event = item as Weekenders.Event;
    selectedWeekenderEvent$.value = event;
    emit('select', event);
};
</script>

<template>
    <div class="bg-white rounded-lg shadow-md p-6 max-w-md border border-gray-200">
        <h3 class="text-lg font-semibold text-gray-800 mb-4">Second Form</h3>

        <SearchableDropdown
            :items="weekendersEvents$"
            :loading="weekenderSearchLoading$"
            :error="weekenderSearchError$"
            placeholder="Search event name, country or dance"
            empty-text="No events found"
            :item-to-label="formatWeekenderEventLabel"
            :search-function="searchWeekenderEvents"
            @select="onWeekenderEventSelected" />

        <p v-if="selectedWeekenderEvent$" class="text-sm text-gray-600 mt-3">
            Selected: {{ selectedWeekenderEvent$.name }}
        </p>

        <div class="flex gap-3 mt-4">
            <button
                @click="emit('close')"
                class="px-4 py-2 bg-gray-300 text-gray-700 rounded-md hover:bg-gray-400 font-medium">
                Close
            </button>
        </div>
    </div>
</template>
