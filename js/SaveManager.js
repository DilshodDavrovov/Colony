'use strict';

class SaveManager {
    constructor(key = 'island_colony_v1') { this.key = key; }

    save(state, extra = {}) {
        try {
            const data = { ver: 1, ts: Date.now(), state: JSON.parse(JSON.stringify(state)), ...extra };
            localStorage.setItem(this.key, JSON.stringify(data));
            return { success: true };
        } catch (e) { return { success: false, error: e.message }; }
    }

    load() {
        try {
            const raw = localStorage.getItem(this.key);
            if (!raw) return { success: false, error: 'Сохранение не найдено' };
            return { success: true, data: JSON.parse(raw) };
        } catch (e) { return { success: false, error: e.message }; }
    }

    has()    { return !!localStorage.getItem(this.key); }
    remove() { localStorage.removeItem(this.key); }
}
