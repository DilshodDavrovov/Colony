'use strict';

class EconomySystem {

    processTurn(state) {
        const events = [];

        // ── 0. Re-enable buildings that stopped due to resources ──────────
        for (const b of state.buildings) {
            if (!b.active && b.durability > 0) b.active = true;
        }

        // ── 1. Housing ────────────────────────────────────────────────────
        let housingCap = 0;
        for (const b of state.buildings) {
            if (b.active) housingCap += BUILDING_DEFS[b.type].populationCapacity || 0;
        }
        state.resources.housingCapacity = housingCap;
        const housingActive = housingCap > 0;

        // ── 2. Workers ────────────────────────────────────────────────────
        const wTotal    = Math.floor(state.resources.population * WORKER_RATIO);
        let   wEmployed = 0;
        for (const b of state.buildings) {
            if (b.active) wEmployed += BUILDING_DEFS[b.type].workers || 0;
        }
        state.resources.workersTotal    = wTotal;
        state.resources.workersEmployed = wEmployed;
        const workerEff = (wTotal > 0 && wEmployed > 0)
            ? Math.min(1, wTotal / wEmployed)
            : 1;
        if (workerEff < 0.98 && wEmployed > 0) {
            events.push({ type: 'warning',
                text: `Нехватка рабочих (${wEmployed}/${wTotal}) — производство снижено` });
        }

        // ── 3. Energy balance ─────────────────────────────────────────────
        let energySupply = 0, energyDemand = 0;
        for (const b of state.buildings) {
            if (!b.active) continue;
            const def = BUILDING_DEFS[b.type];
            energySupply += def.production.energy || 0;
            energyDemand += def.consumption.energy || 0;
        }
        state.resources.energy = energySupply;
        const energyRatio = energyDemand > 0 ? Math.min(1, energySupply / energyDemand) : 1;
        if (energyRatio < 1) {
            events.push({ type: 'warning',
                text: `Дефицит энергии: ${energySupply}/${energyDemand} кВт` });
        }

        // ── 4. Logistics bonus ────────────────────────────────────────────
        let logBonus = 0;
        for (const b of state.buildings) {
            if (b.active && BUILDING_DEFS[b.type].logisticsBonus)
                logBonus += BUILDING_DEFS[b.type].logisticsBonus;
        }
        logBonus = Math.min(0.5, logBonus);

        // ── 5. Production & building wear ─────────────────────────────────
        for (const b of state.buildings) {
            if (!b.active) continue;
            const def = BUILDING_DEFS[b.type];

            // Fuel gate
            if (def.consumption.fuel) {
                if (state.resources.fuel < def.consumption.fuel) {
                    b.active = false;
                    events.push({ type: 'warning', text: `${def.name} остановлена — нет топлива` });
                    continue;
                }
                state.resources.fuel -= def.consumption.fuel;
            }

            // Combined efficiency: energy × workers × logistics
            const energyEff = def.consumption.energy ? energyRatio : 1;
            const wEff      = def.workers > 0 ? workerEff : 1;

            for (const [res, baseAmt] of Object.entries(def.production)) {
                if (res === 'energy') continue;
                let amt = baseAmt * energyEff * wEff;

                if (b.type === 'sawmill' && state.map.tiles[b.y][b.x].type === 'forest')  amt *= 1.5;
                if (b.type === 'quarry'  && state.map.tiles[b.y][b.x].type === 'mountain') amt *= 1.5;

                amt *= (1 + logBonus);
                amt  = Math.floor(amt);

                const limit  = state.resourceLimits[res] || Infinity;
                const actual = Math.min(amt, limit - (state.resources[res] || 0));
                if (actual > 0) state.resources[res] = (state.resources[res] || 0) + actual;
            }

            // Wear
            b.durability -= def.wearPerTurn;
            if (b.durability <= 0) {
                b.durability = 0;
                b.active     = false;
                events.push({ type: 'danger', text: `${def.name} (${b.x},${b.y}) сломалась!` });
            } else if (Math.floor(b.durability) === 24) {
                events.push({ type: 'warning', text: `${def.name} (${b.x},${b.y}) — срочный ремонт!` });
            }
        }

        // ── 6. Food consumption & famine ──────────────────────────────────
        const foodNeeded = Math.max(1, Math.ceil(state.resources.population / FOOD_CONSUMPTION_DIVISOR));
        state.resources.food = Math.max(0, (state.resources.food || 0) - foodNeeded);

        if (state.resources.food === 0) {
            const famineLoss = Math.max(1, Math.floor(state.resources.population * 0.025));
            state.resources.population = Math.max(0, state.resources.population - famineLoss);
            state._famine = true;
            events.push({ type: 'danger',
                text: `🍂 ГОЛОД! Нет продовольствия. Население: -${famineLoss} чел.` });
        } else {
            state._famine = false;
        }

        // ── 7. Housing shortage ───────────────────────────────────────────
        if (housingActive && state.resources.population > housingCap) {
            const excess = state.resources.population - housingCap;
            const loss   = Math.max(1, Math.floor(excess * 0.06));
            state.resources.population = Math.max(0, state.resources.population - loss);
            state._housingShortage = true;
            events.push({ type: 'warning',
                text: `🏠 Нехватка жилья! Население: -${loss} чел.` });
        } else {
            state._housingShortage = false;
        }

        // ── 8. Salaries ───────────────────────────────────────────────────
        const salary = wEmployed * SALARY_PER_WORKER;
        state.resources.money -= salary;

        // ── 9. Taxes ──────────────────────────────────────────────────────
        const taxes = Math.floor(state.resources.population * TAX_PER_PERSON);
        state.resources.money += taxes;

        return { events, salary, taxes, energySupply, energyDemand };
    }

    processAnnual(state) {
        const events = [];

        // Population growth through housing
        const housingCap = state.resources.housingCapacity || 0;
        const freHousing = housingCap - state.resources.population;
        const hasHousing = housingCap > 0;

        if (hasHousing && freHousing > 0 && !state._famine && !state._housingShortage) {
            const growth = Math.max(1, Math.floor(freHousing * POP_GROWTH_RATE));
            const actual = Math.min(growth, freHousing);
            state.resources.population += actual;
            events.push({ type: 'success',
                text: `👥 Прирост населения: +${actual} жит. (всего ${state.resources.population})` });
        } else if (!hasHousing) {
            events.push({ type: 'info', text: '🏠 Постройте Администрацию для учёта жилья.' });
        } else if (state._famine) {
            events.push({ type: 'danger', text: '👥 Прирост заблокирован — голод.' });
        } else if (state._housingShortage) {
            events.push({ type: 'warning', text: '👥 Прирост заблокирован — нехватка жилья.' });
        } else if (freHousing <= 0) {
            events.push({ type: 'info', text: '🏠 Жильё заполнено. Стройте дома для роста.' });
        }

        // Maintenance
        let maint = 0;
        for (const b of state.buildings) {
            maint += Math.ceil((BUILDING_DEFS[b.type].cost.money || 0) * YEARLY_MAINTENANCE_RATE);
        }
        state.resources.money -= maint;
        if (maint > 0)
            events.push({ type: 'info', text: `🔧 Ежегодное обслуживание: -${maint}₽` });

        this.recalcLimits(state);
        return events;
    }

    popCapacity(state) {
        return state.resources.housingCapacity || 50;
    }

    recalcLimits(state) {
        const lim = { ...BASE_RESOURCE_LIMITS };
        for (const b of state.buildings) {
            if (!b.active) continue;
            const bonus = BUILDING_DEFS[b.type].storageBonus;
            if (bonus) {
                for (const [r, v] of Object.entries(bonus))
                    lim[r] = (lim[r] || 0) + v;
            }
        }
        state.resourceLimits = lim;
    }
}
