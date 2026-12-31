import { cleanup, render } from '@testing-library/vue';
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import SearchableDropdown from '../../src/components/SearchableDropdown.vue';

afterEach(() => {
    cleanup();
    vi.useRealTimers();
});

describe('SearchableDropdown', () => {
    describe('UI interaction', () => {
        test('opens on focus, filters case-insensitively, and closes on selection', async () => {
            const view = render(SearchableDropdown, { props: { items: ['Paris', 'Berlin'] } });
            const input = view.getByRole('textbox') as HTMLInputElement;
            expect(view.queryByRole('list')).toBeNull();
            await userEvent.click(input);
            expect(view.getByRole('button', { name: 'Berlin' }).isConnected).toBe(true);
            await userEvent.fill(input, ' PAR ');
            const option = await view.findByRole('button', { name: 'Paris' });
            await vi.waitFor(() => expect(view.queryByRole('button', { name: 'Berlin' })).toBeNull());
            await userEvent.click(option);
            expect(input.value).toBe('Paris');
            expect(view.queryByRole('list')).toBeNull();
        });

        test('shows loading, error, and empty results', async () => {
            const view = render(SearchableDropdown, { props: { items: [], loading: true, emptyText: 'Nothing found' } });
            expect(view.getByText('Loading events...').isConnected).toBe(true);
            await view.rerender({ loading: false, error: 'Offline' });
            expect(view.getByText('Offline').isConnected).toBe(true);
            await view.rerender({ error: null });
            await userEvent.click(view.getByRole('textbox'));
            expect(view.getByText('Nothing found').isConnected).toBe(true);
        });
    });

    describe('component contract', () => {
        test('debounces custom search and emits the original item', async () => {
            vi.useFakeTimers();
            const items = [{ title: 'Paris' }, { title: 'Berlin' }];
            const label = vi.fn((item: unknown) => (item as { title: string }).title);
            const search = vi.fn((query: string, values: unknown[]) => values.filter(item => label(item).startsWith(query)));
            const wrapper = mount(SearchableDropdown, { props: { items, itemToLabel: label, searchFunction: search } });
            try {
                await wrapper.get('input').trigger('focus');
                await wrapper.get('input').setValue('Ber');
                await vi.advanceTimersByTimeAsync(499);
                expect(search).not.toHaveBeenCalledWith('Ber', items);
                await vi.advanceTimersByTimeAsync(1);
                expect(search).toHaveBeenCalledWith('Ber', items);
                expect(label).toHaveBeenCalledWith(items[1]);
                await wrapper.get('button').trigger('click');
                expect(wrapper.emitted('select')).toEqual([[items[1]]]);
            } finally {
                wrapper.unmount();
            }
        });
    });
});
