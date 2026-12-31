/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { playwright } from '@vitest/browser-playwright';
import vue from '@vitejs/plugin-vue';
import { VitePWA } from 'vite-plugin-pwa';

const isVitest = process.env.VITEST === "true";

export default defineConfig({
    server: {
        host: isVitest ? "127.0.0.1" : "0.0.0.0",
        open: !isVitest,
    },
    base: isVitest ? "/" : "/planner/",
    publicDir: "public",
    plugins: [
        vue(),
        !isVitest && VitePWA({
            registerType: 'autoUpdate',
            includeAssets: ['schedule.ico', 'schedule.png'],
            workbox: {
                navigateFallback: '/planner/index.html',
                navigateFallbackAllowlist: [/^\/planner\/(?:index\.html)?(?:\?.*)?$/],
            },
            manifest: {
                name: 'Activity Planner',
                short_name: 'Planner',
                description: 'Plan activities with integrated todo lists',
                theme_color: '#6366f1',
                start_url: "/planner/",
                scope: '/planner/',
                icons: [
                    {
                        src: '/planner/schedule.png',
                        sizes: '512x512',
                        type: 'image/png'
                    }
                ]
            }
        })
    ],
    test: {
        include: ['tests/components/**/*.test.ts'],
        browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: 'chromium' }],
        },
        coverage: {
            provider: 'v8',
            include: ['src/**/*.vue'],
            reporter: ['text', 'html'],
        },
    },
});
