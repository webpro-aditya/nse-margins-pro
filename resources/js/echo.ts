import Echo from 'laravel-echo';
import Pusher from 'pusher-js';

window.Pusher = Pusher;

const mockApiMeta = document.querySelector('meta[name="mock-api"]');
const isMockApi = mockApiMeta ? mockApiMeta.getAttribute('content') === 'true' : false;

if (!isMockApi) {
    const wsHost = typeof window !== 'undefined' && window.location.hostname
        ? window.location.hostname
        : (import.meta.env.VITE_REVERB_HOST || 'localhost');

    window.Echo = new Echo({
        broadcaster: 'reverb',
        key: import.meta.env.VITE_REVERB_APP_KEY,
        wsHost: wsHost,
        wsPort: import.meta.env.VITE_REVERB_PORT ?? 8080,
        wssPort: import.meta.env.VITE_REVERB_PORT ?? 443,
        forceTLS: (import.meta.env.VITE_REVERB_SCHEME ?? 'https') === 'https',
        enabledTransports: ['ws', 'wss'],
    });
} else {
    console.log('Mock API is enabled. WebSockets are disabled.');
}
