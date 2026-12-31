import { vi } from 'vitest';
import type { Activity } from '../../src/types';

export const activity = (overrides: Partial<Activity> = {}): Activity => ({
    id: 'one',
    title: 'Weekend trip',
    dateStart: '2027-06-12',
    dateEnd: '2027-06-13',
    tasks: [],
    links: [],
    image: [],
    color: 'white',
    ...overrides,
});

export const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aGN0AAAAASUVORK5CYII=';

export const weekenders = [
    { name: 'Paris Swing', country_code: 'FR', sunday: '2027-06-13', links: [{ url: 'https://example.com/paris' }] },
    { name: 'Berlin Blues', country_code: 'DE', sunday: '2025-06-15', links: [] },
];

export function mockWeekenders() {
    vi.setSystemTime(new Date('2026-12-01T12:00:00Z'));
    const fetchResource = globalThis.fetch.bind(globalThis);
    return vi.spyOn(globalThis, 'fetch').mockImplementation((input, options) =>
        input === 'https://weekenders.dance/events.json'
            ? Promise.resolve(Response.json({ events: weekenders }))
            : fetchResource(input, options));
}
