import '../../src/style.css';
import { cleanup, render, within } from '@testing-library/vue';
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import ActivityCard from '../../src/components/ActivityCard.vue';
import type { Activity } from '../../src/types';
import { activity, png } from './fixtures';

afterEach(cleanup);

const event = activity({
    tasks: [
        { id: 'todo', text: 'Book train', completed: false },
        { id: 'done', text: 'Pack bag', completed: true },
    ],
    links: [{ id: 'link', url: 'https://example.com/train' }],
    image: [png],
});
const props = { activity: event, allActivities: [event], backupMode: false };

describe('ActivityCard', () => {
    describe('UI interaction', () => {
        test('opens the editor, cancels, then saves a new title', async () => {
            const view = render(ActivityCard, { props });
            await userEvent.click(view.getByRole('button', { name: 'Edit' }));
            await userEvent.fill(view.getByPlaceholderText('Activity title'), 'Canceled title');
            await userEvent.click(view.getByRole('button', { name: 'Cancel' }));
            expect(view.getByRole('heading', { name: event.title }).isConnected).toBe(true);
            await userEvent.click(view.getByRole('button', { name: 'Edit' }));
            await userEvent.fill(view.getByPlaceholderText('Activity title'), 'New title');
            await userEvent.click(view.getByRole('button', { name: 'Save' }));
            expect((view.emitted('update') as [Activity][] | undefined)?.[0]?.[0]).toMatchObject({ title: 'New title' });
        });

        test('adds a task and link and requires confirmation to delete the event', async () => {
            const view = render(ActivityCard, { props });
            const input = view.getByPlaceholderText('Add task or link');
            await userEvent.fill(input, 'Buy tickets');
            await userEvent.click(view.getByRole('button', { name: 'Add' }));
            await userEvent.fill(input, 'https://example.com/tickets');
            await userEvent.keyboard('{Enter}');
            expect((view.emitted('update') as [Activity][] | undefined)?.[0]?.[0]).toMatchObject({ tasks: [...event.tasks, { text: 'Buy tickets', completed: false }] });
            expect((view.emitted('update') as [Activity][] | undefined)?.[1]?.[0]).toMatchObject({ links: [...event.links, { url: 'https://example.com/tickets' }] });
            await userEvent.click(view.getByRole('button', { name: 'Delete' }));
            expect(view.emitted('delete')).toBeUndefined();
            await userEvent.click(view.getByRole('button', { name: 'Confirm ?' }));
            expect(view.emitted('delete')).toEqual([[event.id]]);
        });

        test('zooms and closes an image and offers restore in backup view', async () => {
            const view = render(ActivityCard, { props: { ...props, backupMode: true } });
            await userEvent.click(view.getByRole('img', { name: 'Activity image' }));
            await userEvent.click(view.getByRole('img', { name: 'Full page view' }).parentElement!, { position: { x: 30, y: 30 } });
            expect(view.queryByRole('img', { name: 'Full page view' })).toBeNull();
            expect(view.queryByRole('button', { name: 'Edit' })).toBeNull();
            expect(view.queryByRole('button', { name: 'Upload image' })).toBeNull();
            await userEvent.click(view.getByRole('button', { name: 'Restore' }));
            expect(view.emitted('restore')).toEqual([[event]]);
        });

        test('shows a fallback for a missing stored image', async () => {
            const view = render(ActivityCard, { props: { ...props, activity: activity({ image: ['idb:missing'] }) } });
            expect((await view.findByText('Image unavailable')).isConnected).toBe(true);
        });

        test('marks a task complete and confirms reopening a completed task', async () => {
            const view = render(ActivityCard, { props });
            await userEvent.click(view.getByText('Book train'));
            expect((view.emitted('update') as [Activity][] | undefined)?.[0]?.[0]).toMatchObject({ tasks: event.tasks.map(task => ({ ...task, completed: true })) });
            await userEvent.click(view.getByText('Pack bag'));
            expect(view.emitted('update')).toHaveLength(1);
            await userEvent.click(view.getByText('Pack bag'));
            expect((view.emitted('update') as [Activity][] | undefined)?.[1]?.[0]).toMatchObject({ tasks: event.tasks.map(task => ({ ...task, completed: false })) });
        });

        test.each([
            ['Book train', 'tasks', [event.tasks[1]]],
            ['example.com/train', 'links', []],
        ] as const)('confirms removal of %s', async (text, field, remaining) => {
            const view = render(ActivityCard, { props });
            const row = view.getByText(text).closest('label')?.parentElement
                ?? view.getByText(text).parentElement?.parentElement;
            expect(row).toBeTruthy();
            const remove = within(row!).getByRole('button');
            await userEvent.click(remove);
            expect(view.emitted('update')).toBeUndefined();
            await userEvent.click(remove);
            expect((view.emitted('update') as [Activity][] | undefined)?.[0]?.[0]).toMatchObject({ [field]: remaining });
        });
    });

    describe('component contract', () => {
        test('emits updated activity for color and confirmed image removal', async () => {
            const wrapper = mount(ActivityCard, { props });
            try {
                await wrapper.get('button[title="Cycle color"]').trigger('click');
                expect(wrapper.emitted('update')?.[0]).toEqual([{ ...event, color: 'blue' }]);
                await wrapper.get('[data-delete-image]').trigger('click');
                expect(wrapper.emitted('update')).toHaveLength(1);
                await wrapper.get('[data-delete-image]').trigger('click');
                expect(wrapper.emitted('update')?.[1]).toEqual([{ ...event, image: [] }]);
            } finally {
                wrapper.unmount();
            }
        });

        test('emits upload, delete, and restore with the matching activity', async () => {
            const wrapper = mount(ActivityCard, { props });
            try {
                const file = new File(['image'], 'photo.png', { type: 'image/png' });
                const files = new DataTransfer();
                files.items.add(file);
                const input = wrapper.get<HTMLInputElement>('input[type=file]');
                input.element.files = files.files;
                await input.trigger('change');
                const upload = wrapper.emitted<[string, File]>('uploadImage')?.[0];
                expect(upload?.[0]).toBe(event.id);
                expect(upload?.[1].name).toBe(file.name);
                await wrapper.get('[data-delete-activity]').trigger('click');
                await wrapper.get('[data-delete-activity]').trigger('click');
                expect(wrapper.emitted('delete')).toEqual([[event.id]]);
                await wrapper.setProps({ backupMode: true });
                await wrapper.get('button').trigger('click');
                expect(wrapper.emitted('restore')).toEqual([[event]]);
            } finally {
                wrapper.unmount();
            }
        });

        test('emits a trimmed title with its edited date range', async () => {
            const wrapper = mount(ActivityCard, { props });
            try {
                await wrapper.get('button[data-delete-task]').trigger('click');
                await wrapper.get('input[placeholder="Activity title"]').setValue('  Updated  ');
                const dates = wrapper.findAll('input[type=date]');
                await dates[0]!.setValue('2027-07-01');
                await dates[1]!.setValue('2027-07-03');
                await wrapper.get('input[placeholder="Activity title"]').trigger('keypress.enter');
                expect(wrapper.emitted<[Activity]>('update')).toEqual([[{
                    ...event, title: 'Updated', dateStart: '2027-07-01', dateEnd: '2027-07-03',
                }]]);
            } finally {
                wrapper.unmount();
            }
        });
    });
});
