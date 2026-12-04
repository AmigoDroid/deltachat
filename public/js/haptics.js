import { preferences, systemAllowsVibration } from './sound.js';
const patterns = {menu:15, select:12, reply:14, record:18, lock:25, cancel:[15,30,15], error:[25,45,25], call:[150,100,150]};
export function haptic(event) {
    if (!preferences().vibration || globalThis.document?.hidden || !systemAllowsVibration() || !patterns[event]) return false;
    try { return globalThis.navigator?.vibrate?.(patterns[event]) || false; } catch { return false; }
}
