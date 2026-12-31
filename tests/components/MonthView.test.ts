import { cleanup, render } from '@testing-library/vue';
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, test } from 'vitest';
import ActivityCard from '../../src/components/ActivityCard.vue';
import MonthView from '../../src/components/MonthView.vue';
import { activity } from './fixtures';

afterEach(cleanup);

const month = new Date(2027, 5, 1);
const event = activity();

describe('MonthView', () => {
    describe('UI interaction', () => {
        test('shows the heading and either the empty message or event cards', async () => {
            const view = render(MonthView, { props: { month, activities: [], allActivities: [event], backupMode: false } });
            expect(view.getByRole('heading', { level: 2 }).textContent).toBeTruthy();
            expect(view.getByText('No activities planned for this month').isConnected).toBe(true);
            await view.rerender({ activities: [event] });
            expect(view.getByRole('heading', { name: event.title }).isConnected).toBe(true);
        });
    });

    describe('component contract', () => {
        test('forwards card props and all four event payloads', () => {
            const allActivities = [event, activity({ id: 'two' })];
            const wrapper = mount(MonthView, {
                props: { month, activities: [event], allActivities, backupMode: true },
                global: { stubs: { ActivityCard: true } },
            });
            try {
                const child = wrapper.getComponent(ActivityCard);
                expect(child.props()).toEqual({ activity: event, allActivities, backupMode: true });
                const file = new File(['image'], 'image.png', { type: 'image/png' });
                child.vm.$emit('update', event);
                child.vm.$emit('uploadImage', event.id, file);
                child.vm.$emit('delete', event.id);
                child.vm.$emit('restore', event);
                expect(wrapper.emitted('updateActivity')).toEqual([[event]]);
                expect(wrapper.emitted('uploadImage')).toEqual([[event.id, file]]);
                expect(wrapper.emitted('deleteActivity')).toEqual([[event.id]]);
                expect(wrapper.emitted('restoreActivity')).toEqual([[event]]);
            } finally {
                wrapper.unmount();
            }
        });
    });
});
