import Echo from 'laravel-echo';
import Pusher from 'pusher-js';

window.Pusher = Pusher;

const mockApiMeta = document.querySelector('meta[name="mock-api"]');
const isMockApi = mockApiMeta ? mockApiMeta.getAttribute('content') === 'true' : false;

const reverbKey = import.meta.env.VITE_REVERB_APP_KEY;

if (!isMockApi && reverbKey) {
    const wsHost = typeof window !== 'undefined' && window.location.hostname
        ? window.location.hostname
        : (import.meta.env.VITE_REVERB_HOST || 'localhost');

    window.Echo = new Echo({
        broadcaster: 'reverb',
        key: reverbKey,
        wsHost: wsHost,
        wsPort: import.meta.env.VITE_REVERB_PORT ?? 8080,
        wssPort: import.meta.env.VITE_REVERB_PORT ?? 443,
        forceTLS: (import.meta.env.VITE_REVERB_SCHEME ?? 'https') === 'https',
        enabledTransports: ['ws', 'wss'],
    });
} else if (import.meta.env.DEV) {
    console.log(isMockApi ? 'Mock API is enabled. WebSockets are disabled.' : 'Reverb app key is not configured. WebSockets are disabled.');
}
