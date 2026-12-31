<script setup lang="ts">
import { mdiBugOutline, mdiCheckCircleOutline, mdiContentSaveOutline, mdiDownloadOutline, mdiListBoxOutline, mdiPlusCircleOutline, mdiUploadOutline } from '@mdi/js';
import { useEventListener, useLocalStorage } from '@vueuse/core';
import { computed, onMounted, reactive, readonly, ref, toRef, watch, type UnwrapNestedRefs } from 'vue';
import ButtonIcon from './components/ButtonIcon.vue';
import EventSearchForm from './components/EventSearchForm.vue';
import MonthView from './components/MonthView.vue';
import type { Activity, BackupEntry } from './types';
import { getMonthsBetween, isSameMonth } from './utils/dateUtils';
import { useImageStorage } from './utils/imageStorage';
import { ACTIVITIES_STORAGE_KEY, BACKUPS_STORAGE_KEY, formatDate, getLocalStorageSizeMB, OLD_ACTIVITIES_KEY } from './utils/storage.utils';
import { createDownloadLink } from './utils/utils';
import type { Weekenders } from './utils/weekenders.types';

type PlannerBackup = {
    readStoredBackups: () => string | null;
    persistBackups: (backups: BackupEntry[]) => void;
    saveBackup: (reason?: string) => boolean;
    readonly backupMode: boolean;
    readonly previewActivities: Activity[] | null;
};

function usePlanner() {
    const {
        exportImage: _exportImage,
        isStoredImage: _isStoredImage,
        removeUnusedImages: _removeUnusedImages,
        replaceEmbeddedImages: _replaceEmbeddedImages,
        storeEmbeddedImages: _storeEmbeddedImages,
        storeImage: _storeImage
    } = useImageStorage();

    const _activities$ = useLocalStorage<Activity[]>(ACTIVITIES_STORAGE_KEY, []);

    const _statusMessage = ref('');
    const _errorMessage = ref('');
    const _initializing = ref(true);

    let _backup: PlannerBackup;
    const _connectBackup = (backup: PlannerBackup) => { _backup = backup; };
    const _backupMode = computed(() => _backup.backupMode);
    const _currentActivities = computed(() => _activities$.value);
    const _displayedActivities = computed(() => _backup.previewActivities ?? _currentActivities.value);
    const _viewRevision = ref(0);
    const _refreshActivityView = () => { _viewRevision.value++; };
    const _setStatusMessage = (message: string) => { _statusMessage.value = message; };
    const _setErrorMessage = (message: string) => { _errorMessage.value = message; };

    const _persistActivities = (activities: Activity[]) => {
        localStorage.setItem(ACTIVITIES_STORAGE_KEY, JSON.stringify(activities));
        _activities$.value = activities;
    };

    const _readActivities = (key = ACTIVITIES_STORAGE_KEY): Activity[] =>
        JSON.parse(localStorage.getItem(key) ?? '[]');

    const _cleanUpImages = (images: Iterable<string>) => {
        void _removeUnusedImages(images, () => {
            const backups: BackupEntry[] = JSON.parse(_backup.readStoredBackups() ?? '[]');
            return new Set([
                ..._readActivities(),
                ..._readActivities(OLD_ACTIVITIES_KEY),
                ...backups.flatMap(backup => backup.activities),
            ].flatMap(activity => activity.image ?? []));
        }).catch(error => console.error('Could not clear unused images', error));
    };

    const _normalizeActivity = (activity: Activity & { todos?: Activity['tasks']; }): Activity => {
        const { todos = [], ...current } = activity;
        return {
            ...current,
            tasks: current.tasks ?? todos.filter(task => !task.text.startsWith('http')),
            links: current.links ?? todos.filter(task => task.text.startsWith('http'))
                .map(task => ({ id: task.id, url: task.text })),
            image: current.image ?? [],
        };
    };

    async function __migrate_to_indexeddb_images() {
        let references: Map<string, string> | undefined;
        try {
            const activityData = localStorage.getItem(ACTIVITIES_STORAGE_KEY);
            const backupData = _backup.readStoredBackups();
            const legacyData = localStorage.getItem(OLD_ACTIVITIES_KEY);
            const legacy: Activity[] = JSON.parse(legacyData ?? '[]');
            const current: Activity[] = JSON.parse(activityData ?? '[]');
            const backups: BackupEntry[] = JSON.parse(backupData ?? '[]');
            const activities = (legacy.length ? legacy : current).map(_normalizeActivity);
            const normalizedBackups = backups.map(backup => ({
                ...backup,
                activities: backup.activities.map(_normalizeActivity),
            }));

            const embeddedImages = await _storeEmbeddedImages([
                ...activities,
                ...normalizedBackups.flatMap(backup => backup.activities),
            ]);
            references = embeddedImages;
            if (activityData !== localStorage.getItem(ACTIVITIES_STORAGE_KEY) ||
                backupData !== _backup.readStoredBackups() ||
                legacyData !== localStorage.getItem(OLD_ACTIVITIES_KEY)) {
                throw new Error('Planner data changed in another tab during migration.');
            }

            const migrated = activities.map(activity => _replaceEmbeddedImages(activity, embeddedImages));
            const migratedBackups = normalizedBackups.map(backup => ({
                ...backup,
                activities: backup.activities.map(activity => _replaceEmbeddedImages(activity, embeddedImages)),
            }));
            if (JSON.stringify(migrated) !== JSON.stringify(current) || legacy.length) {
                _persistActivities(migrated);
            }
            if (legacyData !== null) localStorage.removeItem(OLD_ACTIVITIES_KEY);
            if (JSON.stringify(migratedBackups) !== JSON.stringify(backups)) {
                _backup.persistBackups(migratedBackups);
            }
        } catch (error) {
            if (references) _cleanUpImages(references.values());
            console.error('Could not migrate planner data', error);
            _errorMessage.value = 'Could not move existing images to browser storage. Reload to try again.';
        } finally {
            _initializing.value = false;
        }
    }

    const _exportJSON = async () => {
        try {
            const exportedImages = new Map<string, Promise<string>>();
            const activities = await Promise.all(_activities$.value.map(async activity => ({
                ...activity,
                image: await Promise.all((activity.image ?? []).map(image => {
                    if (!_isStoredImage(image)) return image;
                    let data = exportedImages.get(image);
                    if (!data) {
                        data = _exportImage(image);
                        exportedImages.set(image, data);
                    }
                    return data;
                })),
            })));
            createDownloadLink(JSON.stringify(activities, null, 2), `activity-planner-export-${Date.now()}.json`, 'application/json');
            _errorMessage.value = '';
        } catch (error) {
            console.error('Could not export planner data', error);
            _errorMessage.value = 'Could not export events and images. Please try again.';
        }
    };

    const _importJSON = async (event: Event) => {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0];
        input.value = '';
        if (!file || _backupMode.value) return;

        let references: Map<string, string> | undefined;
        const previous = localStorage.getItem(ACTIVITIES_STORAGE_KEY);
        const revision = _viewRevision.value;
        try {
            const imported: Activity[] = JSON.parse(await file.text());
            if (!Array.isArray(imported) || imported.some(activity =>
                !activity || typeof activity.id !== 'string' || typeof activity.title !== 'string' ||
                !Number.isFinite(Date.parse(activity.dateStart)) ||
                (activity.image != null && (!Array.isArray(activity.image) ||
                    activity.image.some(image => typeof image !== 'string' || _isStoredImage(image))))
            )) {
                throw new Error('Invalid planner export.');
            }
            const activities = imported.map(_normalizeActivity);
            const embeddedImages = await _storeEmbeddedImages(activities);
            references = embeddedImages;
            if (revision !== _viewRevision.value || previous !== localStorage.getItem(ACTIVITIES_STORAGE_KEY)) {
                throw new Error('Planner data changed during import.');
            }
            const replaced = _activities$.value;
            _persistActivities(activities.map(activity => _replaceEmbeddedImages(activity, embeddedImages)));
            _viewRevision.value++;
            _errorMessage.value = '';
            _cleanUpImages(replaced.flatMap(activity => activity.image ?? []));
        } catch (error) {
            if (references) _cleanUpImages(references.values());
            console.error('Could not import planner data', error);
            _errorMessage.value = 'Could not import events and images. Check the file or try again.';
        }
    };

    const _monthList = computed(() => {
        if (_displayedActivities.value.length === 0) {
            // Show current month if no activities
            return [new Date()];
        }

        const dates = _displayedActivities.value.map(a => new Date(a.dateStart));
        const minDate = new Date(Math.min(...dates.map(d => d.getTime())));
        const maxDate = new Date(Math.max(...dates.map(d => d.getTime())));

        return getMonthsBetween(minDate, maxDate);
    });

    const _getActivitiesListForMonth = (month: Date): Activity[] => {
        return _displayedActivities.value
            .filter(activity => isSameMonth(new Date(activity.dateStart), month))
            .sort((a, b) => new Date(a.dateStart).getTime() - new Date(b.dateStart).getTime());
    };

    const _monthViews = computed(() => _monthList.value.map(month => ({
        month,
        key: `${_viewRevision.value}-${month.toISOString()}`,
        activities: _getActivitiesListForMonth(month),
    })));

    const _appendActivity = (activity: Activity) => {
        _activities$.value.push(activity);
    };

    const _updateActivity = (updatedActivity: Activity) => {
        if (_backupMode.value) return;
        const index = _activities$.value.findIndex(a => a.id === updatedActivity.id);
        const previous = _activities$.value[index];
        if (!previous) return;

        try {
            const next = [..._activities$.value];
            next[index] = updatedActivity;
            _persistActivities(next);
            const remaining = new Set(updatedActivity.image ?? []);
            _cleanUpImages((previous.image ?? []).filter(image => !remaining.has(image)));
            _errorMessage.value = '';
        } catch {
            _errorMessage.value = 'Could not save event changes. Free up storage and try again.';
        }
    };

    const _uploadImage = async (id: string, file: File) => {
        if (_backupMode.value) return;
        const revision = _viewRevision.value;
        let image: string | undefined;
        try {
            image = await _storeImage(file);
            const current = _activities$.value.find(activity => activity.id === id);
            if (!current || revision !== _viewRevision.value) {
                _cleanUpImages([image]);
                return;
            }

            const updated = { ...current, image: [...(current.image ?? []), image] };
            _persistActivities(_activities$.value.map(activity => activity.id === id ? updated : activity));
            _errorMessage.value = '';
        } catch (error) {
            if (image) _cleanUpImages([image]);
            console.error('Could not save image', error);
            _errorMessage.value = 'Could not save image. Free up browser storage and try again.';
        }
    };

    const _deleteActivity = (id: string) => {
        if (_backupMode.value) return;
        const activity = _activities$.value.find(a => a.id === id);
        if (!activity || !_backup.saveBackup(`Before deleting “${activity.title}”`)) return;
        _activities$.value = _activities$.value.filter(a => a.id !== id);
    };

    const _displayedDebugInfo = ref(false);
    const _debugData = computed(() => JSON.stringify({ activities$: _activities$.value }, null, 2));
    const _toggleDebugInfo = () => { _displayedDebugInfo.value = !_displayedDebugInfo.value; };
    const _closeDebugInfo = () => { _displayedDebugInfo.value = false; };

    return {
        connectBackup: _connectBackup,
        backupMode: _backupMode,
        currentActivities: _currentActivities,
        persistActivities: _persistActivities,
        refreshActivityView: _refreshActivityView,
        setStatusMessage: _setStatusMessage,
        setErrorMessage: _setErrorMessage,
        cleanUpImages: _cleanUpImages,
        displayedActivities: _displayedActivities,
        monthViews: _monthViews,
        initializing: readonly(_initializing),
        statusMessage: readonly(_statusMessage),
        errorMessage: readonly(_errorMessage),
        appendActivity: _appendActivity,
        updateActivity: _updateActivity,
        uploadImage: _uploadImage,
        deleteActivity: _deleteActivity,
        exportJSON: _exportJSON,
        importJSON: _importJSON,
        displayedDebugInfo: readonly(_displayedDebugInfo),
        debugData: _debugData,
        toggleDebugInfo: _toggleDebugInfo,
        closeDebugInfo: _closeDebugInfo,
        __migrate_to_indexeddb_images: __migrate_to_indexeddb_images
    };
}

type Planner = UnwrapNestedRefs<ReturnType<typeof usePlanner>>;

type BackupView = {
    listOpen: boolean;
    previewTimestamp?: number;
};

function useBackup(_planner: Planner) {
    const _backups$ = useLocalStorage<BackupEntry[]>(BACKUPS_STORAGE_KEY, []);
    const _readStoredBackups = () => localStorage.getItem(BACKUPS_STORAGE_KEY);

    const _persistBackups = (backups: BackupEntry[]) => {
        localStorage.setItem(BACKUPS_STORAGE_KEY, JSON.stringify(backups));
        _backups$.value = backups;
    };

    const _displayedBackupList = ref<boolean>(false);
    const _backupIcon = ref(mdiContentSaveOutline);

    const _previewBackup = ref<BackupEntry | null>(null);
    const _backupMode = computed(() => _previewBackup.value !== null);
    const _previewActivities = computed(() => _previewBackup.value?.activities ?? null);

    const _previewBackupName = computed(() => _previewBackup.value?.name ?? null);

    const _applyBackupView = (view: BackupView | null) => {
        const backup = _backups$.value.find(b => b.timestamp === view?.previewTimestamp);
        _displayedBackupList.value = view !== null && (view.listOpen || !backup);
        if (backup?.timestamp === _previewBackup.value?.timestamp) return;

        _previewBackup.value = backup ? JSON.parse(JSON.stringify(backup)) : null;
        _planner.refreshActivityView();
        _planner.setStatusMessage('');
    };

    const _syncBackupViewFromHistory = () => _applyBackupView(history.state?.plannerBackupView ?? null);
    useEventListener('popstate', _syncBackupViewFromHistory);

    const _setBackupView = (view: BackupView) => {
        const currentState = history.state;
        if (!view.listOpen && view.previewTimestamp === undefined) {
            if (currentState?.plannerBackupView) history.back();
            return;
        }

        // The list and preview share one entry so Back always returns to the planner.
        const state = { ...currentState, plannerBackupView: view };
        if (currentState?.plannerBackupView) history.replaceState(state, '');
        else history.pushState(state, '');
        _applyBackupView(view);
    };

    const _showBackupList = () => _setBackupView({ listOpen: true, previewTimestamp: _previewBackup.value?.timestamp });
    const _hideBackupList = () => _setBackupView({ listOpen: false, previewTimestamp: _previewBackup.value?.timestamp });
    const _leaveBackupView = () => _setBackupView({ listOpen: _displayedBackupList.value });

    const _saveBackup = (reason = ''): boolean => {
        try {
            const entry: BackupEntry = {
                timestamp: Math.max(Date.now(), ..._backups$.value.map(b => b.timestamp + 1)),
                name: `${formatDate(new Date())} [${_planner.currentActivities.length}]${reason ? ` — ${reason}` : ''}`,
                activities: JSON.parse(JSON.stringify(_planner.currentActivities)),
            };
            const next = [..._backups$.value, entry];
            // Persist first: a quota error must never allow the deletion to continue.
            _persistBackups(next);
            _planner.setErrorMessage('');
            return true;
        } catch {
            _planner.setErrorMessage('Could not save backup. Your events have been kept. Free up storage and try again.');
            return false;
        }
    };

    const _restoreActivity = (activity: Activity) => {
        if (!_backupMode.value) return;
        try {
            const restored: Activity = JSON.parse(JSON.stringify(activity));
            restored.id = crypto.randomUUID();
            const next = [..._planner.currentActivities, restored];
            _planner.persistActivities(next);
            _planner.setErrorMessage('');
            _planner.setStatusMessage(`Restored “${activity.title}” to current events.`);
        } catch {
            _planner.setErrorMessage('Could not restore event. Free up storage and try again.');
        }
    };

    const _createBackupEntry = () => {
        if (_backupMode.value || !_saveBackup()) return;
        _backupIcon.value = mdiCheckCircleOutline;

        setTimeout(() => {
            _backupIcon.value = mdiContentSaveOutline;
        }, 2000);
    };

    const _previewBackupEntry = (key: number) => {
        if (!_backups$.value.some(b => b.timestamp === key)) return;
        _setBackupView({ listOpen: false, previewTimestamp: key });
        _planner.setStatusMessage('');
        _planner.setErrorMessage('');
    };

    const _removeBackupEntry = (key: number) => {
        const backup = _backups$.value.find(b => b.timestamp === key);
        if (!backup) return;
        try {
            _persistBackups(_backups$.value.filter(b => b.timestamp !== key));
            if (_previewBackup.value?.timestamp === key) _leaveBackupView();
            _planner.cleanUpImages(backup.activities.flatMap(activity => activity.image ?? []));
            _planner.setErrorMessage('');
        } catch {
            _planner.setErrorMessage('Could not remove backup. Please try again.');
        }
    };

    const _backupsList = computed(() => _backups$.value
        .toSorted((a, b) => b.timestamp - a.timestamp)
        .map(({ timestamp, name }) => ({ timestamp, name })));

    return {
        readStoredBackups: _readStoredBackups,
        persistBackups: _persistBackups,
        saveBackup: _saveBackup,
        backupMode: _backupMode,
        previewActivities: _previewActivities,
        syncBackupViewFromHistory: _syncBackupViewFromHistory,
        displayedBackupList: readonly(_displayedBackupList),
        backupIcon: readonly(_backupIcon),
        previewBackupName: _previewBackupName,
        backupsList: _backupsList,
        showBackupList: _showBackupList,
        hideBackupList: _hideBackupList,
        leaveBackupView: _leaveBackupView,
        createBackupEntry: _createBackupEntry,
        previewBackupEntry: _previewBackupEntry,
        removeBackupEntry: _removeBackupEntry,
        restoreActivity: _restoreActivity,
    };
}

type NewActivityState = {
    showAddForm: boolean;
    showSecondaryForm: boolean;
    title: string;
    startDate: string;
    endDate: string;
    links: Activity['links'];
};

function useNewActivityForm(_planner: Planner) {
    const _newActivityState = reactive<NewActivityState>({
        showAddForm: false,
        showSecondaryForm: false,
        title: '',
        startDate: '',
        endDate: '',
        links: []
    });

    watch(() => _newActivityState.startDate, () => {
        if (_newActivityState.endDate === "") {
            _newActivityState.endDate = _newActivityState.startDate;
        }
    });

    const _addActivity = () => {
        if (_planner.backupMode) return;
        if (!_newActivityState.showAddForm && !_newActivityState.showSecondaryForm) {
            _newActivityState.showAddForm = true;
            return;
        }

        if (_newActivityState.showAddForm) {
            _newActivityState.showAddForm = false;
            _newActivityState.showSecondaryForm = true;
            return;
        }

        _newActivityState.showSecondaryForm = false;
        _newActivityState.showAddForm = true;
    };

    const _addActivityButtonText = computed(() => {
        return _newActivityState.showAddForm ? 'Search Event' : 'Add Manual';
    });

    const _resetNewActivityState = () => {
        _newActivityState.title = "";
        _newActivityState.startDate = "";
        _newActivityState.endDate = "";
        _newActivityState.links = [];
        _newActivityState.showAddForm = false;
        _newActivityState.showSecondaryForm = false;
    };

    const _normalizeDateInput = (dateValue: Date | string): string => {
        const parsedDate = new Date(dateValue);
        if (Number.isNaN(parsedDate.getTime())) {
            return "";
        }
        return parsedDate.toISOString().slice(0, 10);
    };

    const _onWeekenderEventSelected = (event: Weekenders.Event) => {
        const importedLinks = (event.links ?? [])
            .filter((link) => Boolean(link.url))
            .map((link, index) => ({
                id: `${Date.now()}-${index}`,
                url: link.url,
            }));

        const eventDate = _normalizeDateInput(event.sunday);
        _newActivityState.title = event.name;
        _newActivityState.startDate = eventDate;
        _newActivityState.endDate = eventDate;
        _newActivityState.links = importedLinks;
        _newActivityState.showSecondaryForm = false;
        _newActivityState.showAddForm = true;
    };

    const _cancelAddActivity = () => {
        _resetNewActivityState();
    };

    const _addActivitySubmit = () => {
        if (_planner.backupMode) return;
        if (!_newActivityState.title.trim() || !_newActivityState.startDate) return;

        const newActivity: Activity = {
            id: Date.now().toString(),
            title: _newActivityState.title.trim(),
            dateStart: _newActivityState.startDate,
            dateEnd: _newActivityState.endDate || _newActivityState.startDate,
            links: [..._newActivityState.links],
            tasks: [],
            image: [],
            color: "white"
        };

        _planner.appendActivity(newActivity);

        _resetNewActivityState();
    };

    const _showAddForm = computed(() => _newActivityState.showAddForm);
    const _showSecondaryForm = computed(() => _newActivityState.showSecondaryForm);
    const _links = computed(() => _newActivityState.links);
    const _title = toRef(_newActivityState, 'title');
    const _startDate = toRef(_newActivityState, 'startDate');
    const _endDate = toRef(_newActivityState, 'endDate');
    const _closeEventSearch = () => { _newActivityState.showSecondaryForm = false; };

    return {
        showAddForm: _showAddForm,
        showSecondaryForm: _showSecondaryForm,
        links: _links,
        title: _title,
        startDate: _startDate,
        endDate: _endDate,
        addActivityButtonText: _addActivityButtonText,
        closeEventSearch: _closeEventSearch,
        addActivity: _addActivity,
        onWeekenderEventSelected: _onWeekenderEventSelected,
        cancelAddActivity: _cancelAddActivity,
        addActivitySubmit: _addActivitySubmit,
    };
}

const planner = reactive(usePlanner());
const backup = reactive(useBackup(planner));
planner.connectBackup(backup);
const newActivityForm = reactive(useNewActivityForm(planner));

const localStorageSize$ = ref(getLocalStorageSizeMB());
const indexedDbSize$ = ref('Calculating…');
const { getStorageSizeMB } = useImageStorage();

onMounted(async () => {
    backup.syncBackupViewFromHistory();
    await planner.__migrate_to_indexeddb_images();
    try {
        indexedDbSize$.value = `~ ${await getStorageSizeMB()} MB`;
    } catch {
        indexedDbSize$.value = 'Unavailable';
    }
});
</script>

<template>
    <div v-if="planner.displayedDebugInfo"
        class="fixed inset-0 bg-white/95 flex items-center justify-center p-4 z-50 overflow-hidden"
        @click="planner.closeDebugInfo">

        <div class="overflow-y-auto max-h-screen w-full max-w-4xl">
            <pre><code>{{ planner.debugData }}</code></pre>
        </div>
    </div>

    <!-- backup viewer "modal" -->
    <div v-if="backup.displayedBackupList"
        class="fixed inset-0 bg-black/95 flex items-center justify-center p-4 z-50"
        @click="backup.hideBackupList">

        <!-- display the backups -->
        <div
            @click.stop="() => { /* prevent closing modal on click inside */ }">

            <h2 class="text-2xl font-bold text-white mb-4"> Backups ({{ backup.backupsList.length }}) </h2>

            <ul class="space-y-2 max-h-96 overflow-y-auto">
                <li v-for="backupKey in backup.backupsList" :key="backupKey.timestamp"
                    class="bg-gray-800 text-white p-4 rounded-lg flex flex-wrap justify-between items-center gap-4">
                    <span class="">
                        {{ backupKey.name }}
                    </span>

                    <button
                        @click.stop="() => backup.previewBackupEntry(backupKey.timestamp)"
                        class="px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 font-medium">
                        Preview
                    </button>

                    <button
                        @click.stop="() => backup.removeBackupEntry(backupKey.timestamp)"
                        class="px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 font-medium">
                        Delete
                    </button>
                </li>
            </ul>
        </div>
    </div>

    <div :class="['min-h-screen', planner.backupMode ? 'bg-gray-200' : 'bg-linear-to-br from-indigo-50 to-blue-50']">

        <div class="container mx-auto px-4 py-8 max-w-7xl" :inert="planner.initializing">
            <header class="mb-8">
                <h1 class="text-4xl font-bold text-gray-800 mb-2"> Event Planner
                    ({{ planner.displayedActivities.length }})
                </h1>
                <p class="text-gray-600">localStorage size ~ {{ localStorageSize$ }} MB</p>
                <p class="text-gray-600">IndexedDB size {{ indexedDbSize$ }}</p>
            </header>

            <div v-if="planner.backupMode"
                class="mb-6 p-4 bg-gray-100 border border-gray-400 rounded-lg flex flex-wrap items-center justify-between gap-4">
                <p class="font-semibold text-gray-800">Backup preview: {{ backup.previewBackupName }}</p>
                <button @click="backup.leaveBackupView" class="px-4 py-2 bg-gray-700 text-white rounded-md">Leave backup
                    view</button>
                <button @click="backup.showBackupList"
                    class="px-4 py-2 border border-gray-500 rounded-md">Backups</button>
            </div>
            <p v-if="planner.statusMessage" role="status" class="mb-4 text-green-800">{{ planner.statusMessage }}</p>
            <p v-if="planner.errorMessage" role="alert" class="mb-4 text-red-700">{{ planner.errorMessage }}</p>

            <!-- Action Menu -->
            <div v-if="!planner.backupMode"
                class="mb-8 p-4 bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden">
                <div class="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <!-- Backup Actions -->
                    <ButtonIcon
                        class="border-blue-600 text-blue-700 bg-blue-50"
                        @click="backup.createBackupEntry()"
                        text="Backup"
                        :icon="backup.backupIcon">
                    </ButtonIcon>

                    <ButtonIcon
                        @click="backup.showBackupList"
                        class="border-blue-600 text-blue-700 bg-blue-50"
                        text="Backups"
                        :icon="mdiListBoxOutline">
                    </ButtonIcon>

                    <!-- Export -->
                    <ButtonIcon
                        @click="planner.exportJSON()"
                        class="border-purple-600 text-purple-700 bg-purple-50"
                        text="Export"
                        :icon="mdiUploadOutline">
                    </ButtonIcon>

                    <!-- Import  -->
                    <ButtonIcon
                        @click="($refs.fileInput as HTMLInputElement)!.click()"
                        class="border-purple-600 text-purple-700 bg-purple-50"
                        text="Import"
                        :icon="mdiDownloadOutline">
                    </ButtonIcon>

                    <ButtonIcon
                        @click="planner.toggleDebugInfo"
                        class="border-gray-600 text-gray-700 bg-gray-50"
                        :text="planner.displayedDebugInfo ? 'Hide Debug' : 'Show Debug'"
                        :icon="mdiBugOutline">
                    </ButtonIcon>

                    <!-- Add Activity -->
                    <ButtonIcon
                        class="border-green-600 text-green-700 bg-green-50"
                        @click="newActivityForm.addActivity()"
                        :text="newActivityForm.addActivityButtonText"
                        :icon="mdiPlusCircleOutline">
                    </ButtonIcon>
                </div>
            </div>

            <!--               -->
            <!-- MAIN ADD FORM -->
            <!--               -->
            <div v-if="!planner.backupMode && newActivityForm.showAddForm" class="mb-8">
                <div
                    class="bg-white rounded-lg shadow-md p-6 max-w-md border border-gray-200">
                    <h3 class="text-lg font-semibold text-gray-800 mb-4">New Activity</h3>

                    <input
                        v-model="newActivityForm.title"
                        type="text"
                        placeholder="Activity title"
                        class="w-full px-4 py-2 border border-gray-300 rounded-md mb-3 focus:outline-hidden focus:ring-2 focus:ring-indigo-500" />
                    <input
                        v-model="newActivityForm.startDate"
                        type="date"
                        class="w-full px-4 py-2 border border-gray-300 rounded-md mb-4 focus:outline-hidden focus:ring-2 focus:ring-indigo-500" />
                    <input
                        v-model="newActivityForm.endDate"
                        type="date"
                        class="w-full px-4 py-2 border border-gray-300 rounded-md mb-4 focus:outline-hidden focus:ring-2 focus:ring-indigo-500" />

                    <div v-if="newActivityForm.links.length > 0"
                        class="mb-4 p-3 rounded-md bg-blue-50 border border-blue-200">
                        <p class="text-sm font-medium text-blue-900 mb-2">Imported links</p>
                        <ul class="space-y-1">
                            <li v-for="link in newActivityForm.links" :key="link.id"
                                class="text-sm text-blue-800 break-all">
                                {{ link.url }}
                            </li>
                        </ul>
                    </div>

                    <div class="flex gap-3">
                        <button
                            @click="newActivityForm.addActivitySubmit"
                            class="px-4 py-2 bg-indigo-600 text-white rounded-md hover:bg-indigo-700 font-medium">
                            Create
                        </button>
                        <button
                            @click="newActivityForm.cancelAddActivity"
                            class="px-4 py-2 bg-gray-300 text-gray-700 rounded-md hover:bg-gray-400 font-medium">
                            Cancel
                        </button>
                    </div>
                </div>
            </div>

            <!--                    -->
            <!-- SECONDARY ADD FORM -->
            <!--                    -->
            <EventSearchForm
                v-if="!planner.backupMode && newActivityForm.showSecondaryForm"
                class="mb-8"
                @close="newActivityForm.closeEventSearch"
                @select="newActivityForm.onWeekenderEventSelected" />

            <div class="space-y-8">
                <MonthView
                    v-for="view in planner.monthViews"
                    :key="view.key"
                    :month="view.month"
                    :backup-mode="planner.backupMode"
                    :all-activities="planner.displayedActivities"
                    @restore-activity="backup.restoreActivity"
                    :activities="view.activities"
                    @update-activity="planner.updateActivity"
                    @upload-image="planner.uploadImage"
                    @delete-activity="planner.deleteActivity" />
            </div>
        </div>

        <input
            ref="fileInput"
            type="file"
            accept="application/json"
            class="hidden"
            @change="planner.importJSON($event)" />
    </div>
</template>
