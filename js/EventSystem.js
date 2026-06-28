'use strict';

class EventSystem {
    trigger(state) {
        if (state.turn < 10) {
            return Math.random() < 0.35 ? [this._good(state)] : [];
        }

        const r = Math.random();
        if      (r < 0.10) return [this._crisis(state)];
        else if (r < 0.18) return [this._fire(state)];
        else if (r < 0.26) return [this._priceRise(state)];
        else if (r < 0.38) return [this._discovery(state)];
        else if (r < 0.48) return [this._migration(state)];
        else if (r < 0.60) return [this._good(state)];
        return [];
    }

    _crisis(state) {
        const loss = Math.floor(Math.abs(state.resources.money) * 0.12 + 600);
        state.resources.money -= loss;
        return { type: 'danger', title: '💸 Экономический кризис',
            text: `Непредвиденные расходы: -${loss}₽ из казны.` };
    }

    _fire(state) {
        const targets = state.buildings.filter(b => b.active && b.type !== 'road');
        if (!targets.length) return this._good(state);
        const b   = targets[Math.floor(Math.random() * targets.length)];
        const def = BUILDING_DEFS[b.type];
        b.durability = Math.max(0, b.durability - 45);
        if (b.durability === 0) b.active = false;
        return { type: 'danger', title: '🔥 Пожар!',
            text: `${def.name} (${b.x},${b.y}) повреждена огнём. Прочность: ${b.durability.toFixed(0)}%.` };
    }

    _priceRise(state) {
        const ress = ['wood','stone','metal','fuel'];
        const res  = ress[Math.floor(Math.random() * ress.length)];
        const loss = Math.floor((state.resources[res] || 0) * 0.22 + 5);
        state.resources[res] = Math.max(0, (state.resources[res] || 0) - loss);
        const names = { wood:'дерева', stone:'камня', metal:'металла', fuel:'топлива' };
        return { type: 'warning', title: '📈 Рост цен',
            text: `Нехватка ${names[res]}. Потеряно ${loss} ед. из запасов.` };
    }

    _discovery(state) {
        const mts = [];
        for (let y = 0; y < MAP_HEIGHT; y++)
            for (let x = 0; x < MAP_WIDTH; x++) {
                const t = state.map.tiles[y][x];
                if (t.type === 'mountain' && !t.building) mts.push(t);
            }
        if (!mts.length) return this._good(state);
        const t = mts[Math.floor(Math.random() * mts.length)];
        t.type = 'ore_deposit';
        return { type: 'success', title: '⛏ Открытие!',
            text: `Геологи нашли месторождение руды в (${t.x},${t.y})! Стройте шахту.` };
    }

    _migration(state) {
        const cap      = window._gameEconomy ? window._gameEconomy.popCapacity(state) : 9999;
        const count    = Math.floor(15 + Math.random() * 80);
        const overflow = state.resources.population >= cap;
        if (overflow) {
            const loss = Math.floor(count * 0.5);
            state.resources.population = Math.max(10, state.resources.population - loss);
            return { type: 'warning', title: '👤 Отток',
                text: `${loss} жителей уехали из-за нехватки жилья.` };
        }
        const actual = Math.min(count, cap - state.resources.population);
        state.resources.population += actual;
        return { type: 'success', title: '👥 Миграция',
            text: `${actual} новых жителей прибыло на остров!` };
    }

    _good(state) {
        const opts = [
            () => {
                const b = Math.floor(400 + Math.random() * 2000);
                state.resources.money += b;
                return { type: 'success', title: '💰 Субсидия', text: `Получена субсидия от материка: +${b}₽` };
            },
            () => {
                const w = Math.floor(20 + Math.random() * 60);
                state.resources.wood = Math.min(state.resourceLimits.wood || 300, (state.resources.wood || 0) + w);
                return { type: 'success', title: '🚢 Поставка', text: `Корабль привёз дерево: +${w} ед.` };
            },
            () => {
                const s = Math.floor(15 + Math.random() * 45);
                state.resources.stone = Math.min(state.resourceLimits.stone || 300, (state.resources.stone || 0) + s);
                return { type: 'success', title: '🚢 Поставка', text: `Корабль привёз камень: +${s} ед.` };
            },
            () => {
                const f = Math.floor(10 + Math.random() * 25);
                state.resources.fuel = Math.min(state.resourceLimits.fuel || 60, (state.resources.fuel || 0) + f);
                return { type: 'success', title: '⛽ Поставка', text: `Доставлено топливо: +${f} ед.` };
            }
        ];
        return opts[Math.floor(Math.random() * opts.length)]();
    }
}
