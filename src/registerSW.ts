import { registerSW } from 'virtual:pwa-register';

const updateSW = registerSW({
  onNeedRefresh() {
    console.log('New content available. Please refresh.');
    // In a real app, show a toast with a refresh button
    // updateSW(true);
  },
  onOfflineReady() {
    console.log('App ready to work offline');
  },
});
