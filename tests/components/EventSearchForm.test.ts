import { cleanup, render } from '@testing-library/vue';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import type { Weekenders } from '../../src/utils/weekenders.types';
import EventSearchForm from '../../src/components/EventSearchForm.vue';
import SearchableDropdown from '../../src/components/SearchableDropdown.vue';
import { mockWeekenders, weekenders } from './fixtures';

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe('EventSearchForm', () => {
    describe('UI interaction', () => {
        test('searches by name, country, and year and shows the selected event', async () => {
            mockWeekenders();
            const view = render(EventSearchForm);
            const input = view.getByRole('textbox');
            await userEvent.click(input);
            await view.findByRole('button', { name: /Paris Swing/ });
            expect(view.queryByRole('button', { name: /Berlin Blues/ })).toBeNull();
            await userEvent.fill(input, 'berlin :de :2025');
            await userEvent.click(await view.findByRole('button', { name: /Berlin Blues/ }));
            expect(view.getByText('Selected: Berlin Blues').isConnected).toBe(true);
        });

        test('shows loading and a failed request', async () => {
            let resolve!: (response: Response) => void;
            vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(done => { resolve = done; }));
            const view = render(EventSearchForm);
            expect((await view.findByText('Loading events...')).isConnected).toBe(true);
            resolve(new Response(null, { status: 503 }));
            expect((await view.findByText('Request failed with status 503')).isConnected).toBe(true);
        });
    });

    describe('component contract', () => {
        test('passes normalized events to custom search and emits select and close', async () => {
            mockWeekenders();
            const searchFunction = vi.fn((_query: string, events: Weekenders.Event[]) => events);
            const normalized = weekenders.map(event => ({ ...event, sunday: new Date(event.sunday) }));
            const wrapper = mount(EventSearchForm, { props: { searchFunction }, global: { stubs: { SearchableDropdown: true } } });
            try {
                await flushPromises();
                const dropdown = wrapper.getComponent(SearchableDropdown);
                await vi.waitFor(() => expect(dropdown.props('items')).toEqual(normalized));
                const items = dropdown.props('items');
                expect(items).toEqual(normalized);
                dropdown.props('searchFunction')?.('paris', items);
                expect(searchFunction).toHaveBeenCalledWith('paris', normalized);
                dropdown.vm.$emit('select', items[0]);
                await wrapper.get('button').trigger('click');
                expect(wrapper.emitted('select')).toEqual([[normalized[0]]]);
                expect(wrapper.emitted('close')).toEqual([[]]);
            } finally {
                wrapper.unmount();
            }
        });

        test('aborts an in-flight request on unmount', () => {
            const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}));
            const wrapper = mount(EventSearchForm);
            const signal = fetch.mock.calls[0]?.[1]?.signal;
            expect(signal?.aborted).toBe(false);
            wrapper.unmount();
            expect(signal?.aborted).toBe(true);
        });
    });
});
