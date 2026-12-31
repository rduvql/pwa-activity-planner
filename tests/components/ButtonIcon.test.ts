import { cleanup, render } from '@testing-library/vue';
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import ButtonIcon from '../../src/components/ButtonIcon.vue';

afterEach(cleanup);

describe('ButtonIcon', () => {
    describe('UI interaction', () => {
        test('renders and activates a named button', async () => {
            const onClick = vi.fn();
            const { getByRole } = render(ButtonIcon, {
                props: { text: 'Save', icon: 'M0 0' },
                attrs: { onClick },
            });
            await userEvent.click(getByRole('button', { name: 'Save' }));
            expect(onClick).toHaveBeenCalledOnce();
        });
    });

    describe('component contract', () => {
        test('updates text and icon props and forwards the native click', async () => {
            const onClick = vi.fn();
            const wrapper = mount(ButtonIcon, { props: { text: 'Save', icon: 'M0 0' }, attrs: { onClick } });
            try {
                await wrapper.setProps({ text: 'Export', icon: 'M1 1' });
                expect(wrapper.get('button').text()).toBe('Export');
                expect(wrapper.get('path').attributes('d')).toBe('M1 1');
                await wrapper.get('button').trigger('click');
                expect(onClick.mock.calls[0]?.[0]).toBeInstanceOf(MouseEvent);
            } finally {
                wrapper.unmount();
            }
        });
    });
});
