'use strict';

class BuildingSystem {
    constructor() { this.nextId = 1; }

    canPlace(state, type, x, y) {
        const def = BUILDING_DEFS[type];
        if (!def) return err('Неизвестный тип здания');
        if (x < 0 || y < 0 || x >= MAP_WIDTH || y >= MAP_HEIGHT) return err('За границей карты');

        const tile = state.map.tiles[y][x];
        if (tile.type === 'water') return err('Нельзя строить на воде');
        if (tile.building)        return err('Участок уже занят');

        // Terrain restriction (hard) for mine
        if (type === 'mine') {
            if (tile.type !== 'ore_deposit' && tile.type !== 'mountain')
                return err('Шахта — только в горах или на месторождении');
        }

        // Admin first
        if (type !== 'administration') {
            const hasAdmin = state.buildings.some(b => b.type === 'administration' && b.active);
            if (!hasAdmin) return err('Сначала постройте Администрацию');
        } else {
            if (state.buildings.some(b => b.type === 'administration'))
                return err('Администрация уже построена');
        }

        // Worker availability (skip for houses, roads, admin)
        if (def.workers > 0 && type !== 'administration') {
            const wTotal    = Math.floor(state.resources.population * WORKER_RATIO);
            const wEmployed = state.buildings
                .filter(b => b.active)
                .reduce((s, b) => s + (BUILDING_DEFS[b.type].workers || 0), 0);
            const wFree = wTotal - wEmployed;
            if (wFree < def.workers)
                return err(`Нужно ${def.workers} рабочих, свободно: ${Math.max(0, wFree)}. Стройте дома.`);
        }

        // Resource check
        for (const [res, need] of Object.entries(def.cost)) {
            const have = res === 'money' ? state.resources.money : (state.resources[res] || 0);
            if (have < need) return err(`Недостаточно: ${res} (нужно ${need}, есть ${Math.floor(have)})`);
        }

        return { ok: true };
    }

    place(state, type, x, y) {
        const check = this.canPlace(state, type, x, y);
        if (!check.ok) return { success: false, reason: check.reason };

        const def = BUILDING_DEFS[type];
        for (const [res, need] of Object.entries(def.cost)) {
            if (res === 'money') state.resources.money -= need;
            else state.resources[res] -= need;
        }

        const building = {
            id: `b${this.nextId++}`,
            type, x, y,
            durability: def.maxDurability,
            active: true
        };

        state.buildings.push(building);
        state.map.tiles[y][x].building = building.id;
        if (type === 'road') state.map.tiles[y][x].road = true;

        // House: immediately attract 3–4 new residents
        let newResidents = 0;
        if (type === 'house') {
            newResidents = 3 + (Math.random() < 0.5 ? 1 : 0);
            state.resources.population += newResidents;
        }

        return { success: true, building, newResidents };
    }

    demolish(state, x, y) {
        const tile = state.map.tiles[y][x];
        if (!tile.building) return { success: false, reason: 'Нет здания' };
        const idx = state.buildings.findIndex(b => b.id === tile.building);
        if (idx === -1) return { success: false, reason: 'Не найдено' };
        const b   = state.buildings[idx];
        const def = BUILDING_DEFS[b.type];
        const refund = Math.floor((def.cost.money || 0) * 0.3);
        state.resources.money += refund;
        state.buildings.splice(idx, 1);
        tile.building = null;
        tile.road     = false;
        return { success: true, refund };
    }

    repair(state, bid) {
        const b = state.buildings.find(b => b.id === bid);
        if (!b) return { success: false, reason: 'Здание не найдено' };
        const def    = BUILDING_DEFS[b.type];
        const needed = def.maxDurability - b.durability;
        if (needed <= 0) return { success: false, reason: 'Ремонт не нужен' };
        const cost = Math.ceil(needed * REPAIR_COST_PER_POINT);
        if (state.resources.money < cost)
            return { success: false, reason: `Нужно ${cost}₽ для ремонта` };
        state.resources.money -= cost;
        b.durability = def.maxDurability;
        b.active     = true;
        return { success: true, cost };
    }
}

function err(reason) { return { ok: false, reason }; }
