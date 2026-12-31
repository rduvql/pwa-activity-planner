<script setup lang="ts">
import { mdiBugOutline, mdiCheckCircleOutline, mdiContentSaveOutline, mdiDownloadOutline, mdiListBoxOutline, mdiPlusCircleOutline, mdiUploadOutline } from '@mdi/js';
import { useLocalStorage } from '@vueuse/core';
import { computed, onMounted, reactive, ref, watch } from 'vue';
import ButtonIcon from './components/ButtonIcon.vue';
import EventSearchForm from './components/EventSearchForm.vue';
import MonthView from './components/MonthView.vue';
import type { Activity, BackupEntry } from './types';
import { getMonthsBetween, isSameMonth } from './utils/dateUtils';
import { ACTIVITIES_STORAGE_KEY, BACKUPS_STORAGE_KEY, formatDate, getLocalStorageSizeMB, OLD_ACTIVITIES_KEY } from './utils/storage.utils';
import { createDownloadLink } from './utils/utils';
import type { Weekenders } from './utils/weekenders.types';

const activities$ = useLocalStorage<Activity[]>(ACTIVITIES_STORAGE_KEY, []);
const backups$ = useLocalStorage<BackupEntry[]>(BACKUPS_STORAGE_KEY, []);

type NewActivityState = {
    showAddForm: boolean;
    showSecondaryForm: boolean;
    title: string;
    startDate: string;
    endDate: string;
    links: Activity['links'];
};

const newActivityState = reactive<NewActivityState>({
    showAddForm: false,
    showSecondaryForm: false,
    title: '',
    startDate: '',
    endDate: '',
    links: []
});

const displayedDebugInfo = ref<boolean>(false);
const displayedBackupList = ref<boolean>(false);
const backupIcon = ref(mdiContentSaveOutline);

const previewBackup = ref<BackupEntry | null>(null);
const backupMode = computed(() => previewBackup.value !== null);
const displayedActivities = computed(() => previewBackup.value?.activities ?? activities$.value);
const viewRevision = ref(0);
const statusMessage = ref('');
const errorMessage = ref('');

const leaveBackupView = () => {
    previewBackup.value = null;
    viewRevision.value++;
    statusMessage.value = '';
};

const saveBackup = (reason = ''): boolean => {
    try {
        const entry: BackupEntry = {
            timestamp: Math.max(Date.now(), ...backups$.value.map(b => b.timestamp + 1)),
            name: `${formatDate(new Date())} [${activities$.value.length}]${reason ? ` — ${reason}` : ''}`,
            activities: JSON.parse(JSON.stringify(activities$.value)),
        };
        const next = [...backups$.value, entry];
        // Persist first: a quota error must never allow the deletion to continue.
        localStorage.setItem(BACKUPS_STORAGE_KEY, JSON.stringify(next));
        backups$.value = next;
        errorMessage.value = '';
        return true;
    } catch {
        errorMessage.value = 'Could not save backup. Your events have been kept. Free up storage and try again.';
        return false;
    }
};

const restoreActivity = (activity: Activity) => {
    if (!backupMode.value) return;
    try {
        const restored: Activity = JSON.parse(JSON.stringify(activity));
        restored.id = crypto.randomUUID();
        const next = [...activities$.value, restored];
        localStorage.setItem(ACTIVITIES_STORAGE_KEY, JSON.stringify(next));
        activities$.value = next;
        errorMessage.value = '';
        statusMessage.value = `Restored “${activity.title}” to current events.`;
    } catch {
        errorMessage.value = 'Could not restore event. Free up storage and try again.';
    }
};

const monthList = computed(() => {
    if (displayedActivities.value.length === 0) {
        // Show current month if no activities
        return [new Date()];
    }

    const dates = displayedActivities.value.map(a => new Date(a.dateStart));
    const minDate = new Date(Math.min(...dates.map(d => d.getTime())));
    const maxDate = new Date(Math.max(...dates.map(d => d.getTime())));

    return getMonthsBetween(minDate, maxDate);
});

const backupsList = computed(() => {
    return backups$.value.toSorted((a, b) => b.timestamp - a.timestamp);
});

watch(() => newActivityState.startDate, () => {
    if (newActivityState.endDate === "") {
        newActivityState.endDate = newActivityState.startDate;
    }
});

onMounted(() => {
    // migration stuffs of old values

    let data: Activity[] = JSON.parse(localStorage.getItem(OLD_ACTIVITIES_KEY) || "[]");
    if (data.length > 0) {
        activities$.value = data;
        localStorage.removeItem(OLD_ACTIVITIES_KEY);
    }
    activities$.value.forEach(activity => {
        if (!activity.tasks) {
            activity.tasks = (activity as any)["todos"]?.filter((t: any) => !t.text.startsWith('http')).map((t: any) => ({
                id: t.id,
                text: t.text,
                completed: t.completed
            })) || [];
        }
        if (!activity.links) {
            activity.links = (activity as any)["todos"]?.filter((t: any) => t.text.startsWith('http')).map((t: any) => ({
                id: t.id,
                url: t.text
            })) || [];
        }
        delete (activity as any)["todos"];
    });
});

//
//
//

const MAIN_BUTTON_ACTIONS = {

    createBackupEntry: () => {
        if (backupMode.value || !saveBackup()) return;
        backupIcon.value = mdiCheckCircleOutline;

        setTimeout(() => {
            backupIcon.value = mdiContentSaveOutline;
        }, 2000);
    },

    displayBackupList: () => {
        displayedBackupList.value = true;
    },

    exportJSON: () => {
        const data = JSON.stringify(activities$.value, null, 2);
        createDownloadLink(data, `activity-planner-export-${Date.now()}.json`, 'application/json');
    },

    importJSON: (event: Event) => {
        if (backupMode.value) return;
        const save = (jsonData: string) => {
            if (backupMode.value) return;
            try {
                const importedActivities: Activity[] = JSON.parse(jsonData);
                activities$.value = importedActivities;
            } catch (error) {
                console.error('Invalid JSON data', error);
            }
        };

        const input = event.target as HTMLInputElement;
        if (input.files && input.files[0]) {
            const file = input.files[0];
            const reader = new FileReader();
            reader.onload = (e) => {
                if (e.target?.result) {
                    save(e.target.result as string);
                }
            };
            reader.readAsText(file);
        }
    },

    addActivity: () => {
        if (backupMode.value) return;
        if (!newActivityState.showAddForm && !newActivityState.showSecondaryForm) {
            newActivityState.showAddForm = true;
            return;
        }

        if (newActivityState.showAddForm) {
            newActivityState.showAddForm = false;
            newActivityState.showSecondaryForm = true;
            return;
        }

        newActivityState.showSecondaryForm = false;
        newActivityState.showAddForm = true;
    },
    getAddActivityButtonText: () => {
        if (!newActivityState.showAddForm && !newActivityState.showSecondaryForm) {
            return 'Add Manual';
        }
        if (newActivityState.showAddForm) {
            return 'Search Event';
        }
        if (newActivityState.showSecondaryForm) {
            return 'Add Manual';
        }
        return "";
    }
};

const BACKUP_LIST_ACTIONS = {

    previewBackupEntry: (key: number) => {
        const backup = backups$.value.find(b => b.timestamp === key);
        if (!backup) return;
        previewBackup.value = JSON.parse(JSON.stringify(backup));
        viewRevision.value++;
        statusMessage.value = '';
        errorMessage.value = '';
        displayedBackupList.value = false;
    },

    removeBackupEntry: (key: number) => {
        if (previewBackup.value?.timestamp === key) leaveBackupView();
        backups$.value = backups$.value.filter(b => b.timestamp !== key);
    },
};

//
//
//

const getActivitiesListForMonth = (month: Date): Activity[] => {
    return displayedActivities.value
        .filter(activity => isSameMonth(new Date(activity.dateStart), month))
        .sort((a, b) => new Date(a.dateStart).getTime() - new Date(b.dateStart).getTime());
};

const resetNewActivityState = () => {
    newActivityState.title = "";
    newActivityState.startDate = "";
    newActivityState.endDate = "";
    newActivityState.links = [];
    newActivityState.showAddForm = false;
    newActivityState.showSecondaryForm = false;
};

const normalizeDateInput = (dateValue: Date | string): string => {
    const parsedDate = new Date(dateValue);
    if (Number.isNaN(parsedDate.getTime())) {
        return "";
    }
    return parsedDate.toISOString().slice(0, 10);
};

const onWeekenderEventSelected = (event: Weekenders.Event) => {
    const importedLinks = (event.links ?? [])
        .filter((link) => Boolean(link.url))
        .map((link, index) => ({
            id: `${Date.now()}-${index}`,
            url: link.url,
        }));

    const eventDate = normalizeDateInput(event.sunday);
    newActivityState.title = event.name;
    newActivityState.startDate = eventDate;
    newActivityState.endDate = eventDate;
    newActivityState.links = importedLinks;
    newActivityState.showSecondaryForm = false;
    newActivityState.showAddForm = true;
};

const cancelAddActivity = () => {
    resetNewActivityState();
};

const addActivitySubmit = () => {
    if (backupMode.value) return;
    if (!newActivityState.title.trim() || !newActivityState.startDate) return;

    const newActivity: Activity = {
        id: Date.now().toString(),
        title: newActivityState.title.trim(),
        dateStart: newActivityState.startDate,
        dateEnd: newActivityState.endDate || newActivityState.startDate,
        links: [...newActivityState.links],
        tasks: [],
        image: [],
        color: "white"
    };

    activities$.value.push(newActivity);

    resetNewActivityState();
};

const updateActivity = (updatedActivity: Activity) => {
    if (backupMode.value) return;
    const index = activities$.value.findIndex(a => a.id === updatedActivity.id);
    if (index !== -1) {
        activities$.value[index] = updatedActivity;
    }
};

const deleteActivity = (id: string) => {
    if (backupMode.value) return;
    const activity = activities$.value.find(a => a.id === id);
    if (!activity || !saveBackup(`Before deleting “${activity.title}”`)) return;
    activities$.value = activities$.value.filter(a => a.id !== id);
};
</script>

<template>
    <div v-if="displayedDebugInfo"
        class="fixed inset-0 bg-white/95 flex items-center justify-center p-4 z-50 overflow-hidden"
        @click="displayedDebugInfo = false">

        <div class="overflow-y-auto max-h-screen w-full max-w-4xl">
            <pre><code>{{ JSON.stringify({ activities$ }, null, 2) }}</code></pre>
        </div>
    </div>

    <!-- backup viewer "modal" -->
    <div v-if="displayedBackupList"
        class="fixed inset-0 bg-black/95 flex items-center justify-center p-4 z-50"
        @click="displayedBackupList = false">

        <!-- display the backups -->
        <div
            @click.stop="() => { /* prevent closing modal on click inside */ }">

            <h2 class="text-2xl font-bold text-white mb-4"> Backups ({{ backups$.length }}) </h2>

            <ul class="space-y-2 max-h-96 overflow-y-auto">
                <li v-for="backupKey in backupsList" :key="backupKey.timestamp"
                    class="bg-gray-800 text-white p-4 rounded-lg flex flex-wrap justify-between items-center gap-4">
                    <span class="">
                        {{ backupKey.name }}
                    </span>

                    <button
                        @click.stop="() => BACKUP_LIST_ACTIONS.previewBackupEntry(backupKey.timestamp)"
                        class="px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 font-medium">
                        Preview
                    </button>

                    <button
                        @click.stop="() => BACKUP_LIST_ACTIONS.removeBackupEntry(backupKey.timestamp)"
                        class="px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 font-medium">
                        Delete
                    </button>
                </li>
            </ul>
        </div>
    </div>

    <div :class="['min-h-screen', backupMode ? 'bg-gray-200' : 'bg-linear-to-br from-indigo-50 to-blue-50']">

        <div class="container mx-auto px-4 py-8 max-w-7xl">
            <header class="mb-8">
                <h1 class="text-4xl font-bold text-gray-800 mb-2"> Event Planner ({{ displayedActivities.length }})
                </h1>
                <p class="text-gray-600">localStorage size ~ {{ getLocalStorageSizeMB() }} MB</p>
            </header>

            <div v-if="previewBackup"
                class="mb-6 p-4 bg-gray-100 border border-gray-400 rounded-lg flex flex-wrap items-center justify-between gap-4">
                <p class="font-semibold text-gray-800">Backup preview: {{ previewBackup.name }}</p>
                <button @click="leaveBackupView" class="px-4 py-2 bg-gray-700 text-white rounded-md">Leave backup
                    view</button>
                <button @click="MAIN_BUTTON_ACTIONS.displayBackupList()"
                    class="px-4 py-2 border border-gray-500 rounded-md">Backups</button>
            </div>
            <p v-if="statusMessage" role="status" class="mb-4 text-green-800">{{ statusMessage }}</p>
            <p v-if="errorMessage" role="alert" class="mb-4 text-red-700">{{ errorMessage }}</p>

            <!-- Action Menu -->
            <div v-if="!backupMode"
                class="mb-8 p-4 bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden">
                <div class="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <!-- Backup Actions -->
                    <ButtonIcon
                        class="border-blue-600 text-blue-700 bg-blue-50"
                        @click="MAIN_BUTTON_ACTIONS.createBackupEntry()"
                        text="Backup"
                        :icon="backupIcon">
                    </ButtonIcon>

                    <ButtonIcon
                        @click="MAIN_BUTTON_ACTIONS.displayBackupList()"
                        class="border-blue-600 text-blue-700 bg-blue-50"
                        text="Backups"
                        :icon="mdiListBoxOutline">
                    </ButtonIcon>

                    <!-- Export -->
                    <ButtonIcon
                        @click="MAIN_BUTTON_ACTIONS.exportJSON()"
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
                        @click="displayedDebugInfo = !displayedDebugInfo"
                        class="border-gray-600 text-gray-700 bg-gray-50"
                        :text="displayedDebugInfo ? 'Hide Debug' : 'Show Debug'"
                        :icon="mdiBugOutline">
                    </ButtonIcon>

                    <!-- Add Activity -->
                    <ButtonIcon
                        class="border-green-600 text-green-700 bg-green-50"
                        @click="MAIN_BUTTON_ACTIONS.addActivity()"
                        :text="MAIN_BUTTON_ACTIONS.getAddActivityButtonText()"
                        :icon="mdiPlusCircleOutline">
                    </ButtonIcon>
                </div>
            </div>

            <!--               -->
            <!-- MAIN ADD FORM -->
            <!--               -->
            <div v-if="!backupMode && newActivityState.showAddForm" class="mb-8">
                <div
                    class="bg-white rounded-lg shadow-md p-6 max-w-md border border-gray-200">
                    <h3 class="text-lg font-semibold text-gray-800 mb-4">New Activity</h3>

                    <input
                        v-model="newActivityState.title"
                        type="text"
                        placeholder="Activity title"
                        class="w-full px-4 py-2 border border-gray-300 rounded-md mb-3 focus:outline-hidden focus:ring-2 focus:ring-indigo-500" />
                    <input
                        v-model="newActivityState.startDate"
                        type="date"
                        class="w-full px-4 py-2 border border-gray-300 rounded-md mb-4 focus:outline-hidden focus:ring-2 focus:ring-indigo-500" />
                    <input
                        v-model="newActivityState.endDate"
                        type="date"
                        class="w-full px-4 py-2 border border-gray-300 rounded-md mb-4 focus:outline-hidden focus:ring-2 focus:ring-indigo-500" />

                    <div v-if="newActivityState.links.length > 0"
                        class="mb-4 p-3 rounded-md bg-blue-50 border border-blue-200">
                        <p class="text-sm font-medium text-blue-900 mb-2">Imported links</p>
                        <ul class="space-y-1">
                            <li v-for="link in newActivityState.links" :key="link.id"
                                class="text-sm text-blue-800 break-all">
                                {{ link.url }}
                            </li>
                        </ul>
                    </div>

                    <div class="flex gap-3">
                        <button
                            @click="addActivitySubmit"
                            class="px-4 py-2 bg-indigo-600 text-white rounded-md hover:bg-indigo-700 font-medium">
                            Create
                        </button>
                        <button
                            @click="cancelAddActivity"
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
                v-if="!backupMode && newActivityState.showSecondaryForm"
                class="mb-8"
                @close="() => newActivityState.showSecondaryForm = false"
                @select="onWeekenderEventSelected" />

            <div class="space-y-8">
                <MonthView
                    v-for="month in monthList"
                    :key="`${viewRevision}-${month.toISOString()}`"
                    :month="month"
                    :backup-mode="backupMode"
                    :all-activities="displayedActivities"
                    @restore-activity="restoreActivity"
                    :activities="getActivitiesListForMonth(month)"
                    @update-activity="updateActivity"
                    @delete-activity="deleteActivity" />
            </div>
        </div>

        <input
            ref="fileInput"
            type="file"
            accept="application/json"
            class="hidden"
            @change="MAIN_BUTTON_ACTIONS.importJSON($event)" />
    </div>
</template>
