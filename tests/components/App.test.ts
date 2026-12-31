import { cleanup, render, within } from '@testing-library/vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import App from '../../src/App.vue';
import ActivityCard from '../../src/components/ActivityCard.vue';
import type { Activity, BackupEntry } from '../../src/types';
import { useImageStorage } from '../../src/utils/imageStorage';
import { ACTIVITIES_STORAGE_KEY, BACKUPS_STORAGE_KEY, OLD_ACTIVITIES_KEY } from '../../src/utils/storage.utils';
import { activity, mockWeekenders, png } from './fixtures';

const readActivities = (): Activity[] => JSON.parse(localStorage.getItem(ACTIVITIES_STORAGE_KEY) ?? '[]');
const readBackups = (): BackupEntry[] => JSON.parse(localStorage.getItem(BACKUPS_STORAGE_KEY) ?? '[]');
const seedActivities = (...activities: Activity[]) => localStorage.setItem(ACTIVITIES_STORAGE_KEY, JSON.stringify(activities));
const ready = (container: ParentNode) => vi.waitFor(() => expect(container.querySelector('[inert]')).toBeNull());
const deleteDatabase = () => new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase('activity-planner');
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
});
const clearPlannerStorage = () => {
    for (const key of [ACTIVITIES_STORAGE_KEY, BACKUPS_STORAGE_KEY, OLD_ACTIVITIES_KEY]) localStorage.removeItem(key);
};

let wrapper: VueWrapper | undefined;
beforeEach(clearPlannerStorage);
afterEach(async () => {
    wrapper?.unmount();
    wrapper = undefined;
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
    clearPlannerStorage();
    await deleteDatabase();
});

describe('App', () => {
    describe('UI interaction', () => {
        test('displays the size of images stored in IndexedDB', async () => {
            const { storeImage } = useImageStorage();
            await storeImage(new File([new Uint8Array(1024 * 1024)], 'photo.png'));
            const view = render(App);
            expect((await view.findByText('IndexedDB size ~ 1.000 MB')).isConnected).toBe(true);
        });

        test('cancels a draft, fills an empty end date, and creates an event', async () => {
            const view = render(App);
            await ready(view.container);
            await userEvent.click(view.getByRole('button', { name: 'Add Manual' }));
            await userEvent.fill(view.getByPlaceholderText('Activity title'), 'Canceled');
            await userEvent.click(view.getByRole('button', { name: 'Cancel' }));
            await userEvent.click(view.getByRole('button', { name: 'Add Manual' }));
            const title = view.getByPlaceholderText('Activity title') as HTMLInputElement;
            expect(title.value).toBe('');
            await userEvent.fill(title, 'Manual trip');
            const dates = view.container.querySelectorAll<HTMLInputElement>('input[type=date]');
            await userEvent.fill(dates[0]!, '2027-06-12');
            expect(dates[1]?.value).toBe('2027-06-12');
            await userEvent.click(view.getByRole('button', { name: 'Create' }));
            expect((await view.findByRole('heading', { name: 'Manual trip' })).isConnected).toBe(true);
            expect(readActivities()[0]).toMatchObject({ title: 'Manual trip', dateEnd: '2027-06-12' });
            await userEvent.click(view.getByRole('button', { name: 'Add Manual' }));
            expect((view.getByPlaceholderText('Activity title') as HTMLInputElement).value).toBe('');
        });

        test('selects a search result and starts a draft with its links', async () => {
            mockWeekenders();
            const view = render(App);
            await ready(view.container);
            await userEvent.click(view.getByRole('button', { name: 'Add Manual' }));
            await userEvent.click(view.getByRole('button', { name: 'Search Event' }));
            await userEvent.click(view.getByPlaceholderText('Search event name, country or dance'));
            await userEvent.click(await view.findByRole('button', { name: /Paris Swing/ }));
            expect((view.getByPlaceholderText('Activity title') as HTMLInputElement).value).toBe('Paris Swing');
            expect(view.getByText('https://example.com/paris').isConnected).toBe(true);
            await userEvent.click(view.getByRole('button', { name: 'Create' }));
            expect(readActivities()[0]).toMatchObject({ dateStart: '2027-06-13', links: [{ url: 'https://example.com/paris' }] });
        });

        test('shows debug data and creates, previews, restores, and removes a backup', async () => {
            const event = activity();
            seedActivities(event);
            const view = render(App);
            await ready(view.container);
            await userEvent.click(view.getByRole('button', { name: 'Show Debug' }));
            const debug = view.container.querySelector('pre');
            expect(debug?.textContent).toContain(event.title);
            await userEvent.click(debug!);
            await userEvent.click(view.getByRole('button', { name: 'Backup' }));
            expect(readBackups()).toHaveLength(1);
            await userEvent.click(view.getByRole('button', { name: 'Backups' }));
            await userEvent.click(view.getByRole('button', { name: 'Preview' }));
            expect(view.queryByRole('button', { name: 'Add Manual' })).toBeNull();
            await userEvent.click(view.getByRole('button', { name: 'Restore' }));
            expect(view.getByRole('status').textContent).toContain('Restored');
            await userEvent.click(view.getByRole('button', { name: /Leave backup view/ }));
            expect(readActivities().map(item => item.id)).toHaveLength(2);
            expect(readActivities()[1]?.id).not.toBe(event.id);
            await view.findByRole('button', { name: 'Add Manual' });
            await userEvent.click(view.getByRole('button', { name: 'Backups' }));
            const row = view.getByRole('button', { name: 'Preview' }).closest('li')!;
            await userEvent.click(within(row).getByRole('button', { name: 'Delete' }));
            expect(readBackups()).toEqual([]);
            history.back();
            await vi.waitFor(() => expect(view.queryByRole('heading', { name: 'Backups (0)' })).toBeNull());
        });

        test.each(['list', 'preview', 'list over preview'])('returns to the planner when going back from the backup %s', async (screen) => {
            seedActivities(activity({ title: 'Current event' }));
            const backups: BackupEntry[] = [{
                timestamp: 1,
                name: 'Earlier backup',
                activities: [activity({ title: 'Earlier event' })],
            }];
            localStorage.setItem(BACKUPS_STORAGE_KEY, JSON.stringify(backups));
            const view = render(App);
            await ready(view.container);
            await userEvent.click(view.getByRole('button', { name: 'Add Manual' }));
            await userEvent.fill(view.getByPlaceholderText('Activity title'), 'Unfinished draft');

            await userEvent.click(view.getByRole('button', { name: 'Backups' }));
            if (screen !== 'list') {
                await userEvent.click(view.getByRole('button', { name: 'Preview' }));
                expect(view.getByRole('heading', { name: 'Earlier event' }).isConnected).toBe(true);
                if (screen === 'list over preview') {
                    await userEvent.click(view.getByRole('button', { name: 'Backups' }));
                }
            }

            history.back();
            await vi.waitFor(() => {
                expect(view.queryByRole('heading', { name: 'Backups (1)' })).toBeNull();
                expect(view.queryByRole('heading', { name: 'Earlier event' })).toBeNull();
                expect(view.getByRole('heading', { name: 'Current event' }).isConnected).toBe(true);
                expect((view.getByPlaceholderText('Activity title') as HTMLInputElement).value).toBe('Unfinished draft');
            });
        });
    });

    describe('component contract', () => {
        test('persists edits and makes a backup before deleting', async () => {
            const event = activity();
            seedActivities(event);
            wrapper = mount(App);
            await ready(wrapper.element);
            const card = wrapper.getComponent(ActivityCard);
            card.vm.$emit('update', { ...event, title: 'Updated' });
            expect(readActivities()[0]?.title).toBe('Updated');
            card.vm.$emit('delete', event.id);
            await vi.waitFor(() => expect(readActivities()).toEqual([]));
            expect(readBackups()[0]?.activities[0]?.title).toBe('Updated');
        });

        test('keeps the activity when saving its backup fails', async () => {
            const event = activity();
            seedActivities(event);
            wrapper = mount(App);
            await ready(wrapper.element);
            const setItem = Storage.prototype.setItem;
            vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
                if (key === BACKUPS_STORAGE_KEY) throw new DOMException('Full', 'QuotaExceededError');
                setItem.call(this, key, value);
            });
            wrapper.getComponent(ActivityCard).vm.$emit('delete', event.id);
            await vi.waitFor(() => expect(wrapper?.get('[role=alert]').text()).toContain('Could not save backup'));
            expect(readActivities()).toEqual([event]);
        });

        test('migrates active and backup data to one IndexedDB image', async () => {
            const event = activity({ image: [png] });
            localStorage.setItem(OLD_ACTIVITIES_KEY, JSON.stringify([event]));
            localStorage.setItem(BACKUPS_STORAGE_KEY, JSON.stringify([{ timestamp: 1, name: 'Legacy backup', activities: [event] }]));
            wrapper = mount(App);
            await ready(wrapper.element);
            const id = readActivities()[0]?.image[0];
            expect(id).toMatch(/^idb:/);
            expect(readBackups()[0]?.activities[0]?.image).toEqual([id]);
            expect(localStorage.getItem(OLD_ACTIVITIES_KEY)).toBeNull();
            await vi.waitFor(() => expect(wrapper?.get('img[alt="Activity image"]').attributes('src')).toMatch(/^blob:/));
        });

        test('preserves embedded data if IndexedDB cannot open', async () => {
            const event = activity({ image: [png] });
            seedActivities(event);
            vi.spyOn(indexedDB, 'open').mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError'); });
            wrapper = mount(App);
            await ready(wrapper.element);
            await vi.waitFor(() => expect(wrapper?.text()).toContain('IndexedDB size Unavailable'));
            expect(wrapper.get('[role=alert]').text()).toContain('Could not move existing images');
            expect(readActivities()).toEqual([event]);
            expect(wrapper.get('img[alt="Activity image"]').attributes('src')).toBe(png);
            wrapper.getComponent(ActivityCard).vm.$emit('uploadImage', event.id, new File(['image'], 'photo.png'));
            await vi.waitFor(() => expect(wrapper?.get('[role=alert]').text()).toContain('Could not save image'));
            expect(readActivities()).toEqual([event]);
        });

        test('uploads, round-trips a portable export, and removes a retired image', async () => {
            const event = activity();
            seedActivities(event);
            wrapper = mount(App, { attachTo: document.body });
            await ready(wrapper.element);
            const file = new File([await (await fetch(png)).blob()], 'photo.png', { type: 'image/png' });
            wrapper.getComponent(ActivityCard).vm.$emit('uploadImage', event.id, file);
            await vi.waitFor(() => expect(readActivities()[0]?.image[0]).toMatch(/^idb:/));
            const originalId = readActivities()[0]!.image[0]!;
            const createUrl = vi.spyOn(URL, 'createObjectURL');
            vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
            const exportButton = wrapper.findAll('button').find(button => button.text() === 'Export')!;
            await exportButton.trigger('click');
            let exported: Blob | undefined;
            await vi.waitFor(() => {
                exported = createUrl.mock.calls.map(([blob]) => blob).find(blob => blob instanceof Blob && blob.type === 'application/json') as Blob | undefined;
                expect(exported).toBeDefined();
            });
            const json = await exported!.text();
            expect(JSON.parse(json)[0].image).toEqual([png]);
            const input = wrapper.get<HTMLInputElement>('input[accept="application/json"]');
            const files = new DataTransfer();
            files.items.add(new File([json], 'export.json', { type: 'application/json' }));
            input.element.files = files.files;
            await input.trigger('change');
            await vi.waitFor(() => expect(readActivities()[0]?.image[0]).not.toBe(originalId));
            expect(readActivities()[0]?.image[0]).toMatch(/^idb:/);
            const imageExists = (id: string) => new Promise<boolean>((resolve, reject) => {
                const open = indexedDB.open('activity-planner', 1);
                open.onerror = () => reject(open.error);
                open.onsuccess = () => {
                    const database = open.result;
                    const request = database.transaction('images').objectStore('images').get(id);
                    database.close();
                    request.onsuccess = () => resolve(Boolean(request.result));
                    request.onerror = () => reject(request.error);
                };
            });
            await vi.waitFor(async () => expect(await imageExists(originalId)).toBe(false));
        });
    });
});
