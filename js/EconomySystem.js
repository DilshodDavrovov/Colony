'use strict';

class EconomySystem {

    processTurn(state) {
        const events = [];

        // ── 0. Bank payments & deposit maturities ─────────────────────────────
        events.push(...this._processBank(state));

        // ── 0b. Market auto-trades ────────────────────────────────────────────
        events.push(...this._processMarket(state));

        // ── 1. Re-enable buildings that stopped due to resources ──────────────
        for (const b of state.buildings) {
            if (!b.active && b.durability > 0) b.active = true;
        }

        // ── 2. Housing ────────────────────────────────────────────────────────
        let housingCap = 0;
        for (const b of state.buildings)
            if (b.active) housingCap += BUILDING_DEFS[b.type].populationCapacity || 0;
        state.resources.housingCapacity = housingCap;
        const housingActive = housingCap > 0;

        // ── 3. Workers ────────────────────────────────────────────────────────
        const wTotal    = Math.floor(state.resources.population * WORKER_RATIO);
        let   wEmployed = 0;
        for (const b of state.buildings)
            if (b.active) wEmployed += BUILDING_DEFS[b.type].workers || 0;
        state.resources.workersTotal    = wTotal;
        state.resources.workersEmployed = wEmployed;
        const workerEff = (wTotal > 0 && wEmployed > 0) ? Math.min(1, wTotal / wEmployed) : 1;
        if (workerEff < 0.98 && wEmployed > 0) {
            events.push({ type: 'warning',
                text: `Нехватка рабочих (${wEmployed}/${wTotal}) — производство снижено` });
        }

        // ── 4. Energy balance ─────────────────────────────────────────────────
        let energySupply = 0, energyDemand = 0;
        for (const b of state.buildings) {
            if (!b.active) continue;
            const def = BUILDING_DEFS[b.type];
            energySupply += def.production.energy || 0;
            energyDemand += def.consumption.energy || 0;
        }
        state.resources.energy = energySupply;
        const energyRatio = energyDemand > 0 ? Math.min(1, energySupply / energyDemand) : 1;
        if (energyRatio < 1)
            events.push({ type: 'warning', text: `Дефицит энергии: ${energySupply}/${energyDemand} кВт` });

        // ── 5. Logistics bonus ────────────────────────────────────────────────
        let logBonus = 0;
        for (const b of state.buildings)
            if (b.active && BUILDING_DEFS[b.type].logisticsBonus)
                logBonus += BUILDING_DEFS[b.type].logisticsBonus;
        logBonus = Math.min(0.5, logBonus);

        // ── 6. Production & building wear ─────────────────────────────────────
        for (const b of state.buildings) {
            if (!b.active) continue;
            const def = BUILDING_DEFS[b.type];

            if (def.consumption.fuel) {
                if (state.resources.fuel < def.consumption.fuel) {
                    b.active = false;
                    events.push({ type: 'warning', text: `${def.name} остановлена — нет топлива` });
                    continue;
                }
                state.resources.fuel -= def.consumption.fuel;
            }

            const energyEff = def.consumption.energy ? energyRatio : 1;
            const wEff      = def.workers > 0 ? workerEff : 1;

            for (const [res, baseAmt] of Object.entries(def.production)) {
                if (res === 'energy') continue;
                let amt = baseAmt * energyEff * wEff;
                if (b.type === 'sawmill' && state.map.tiles[b.y][b.x].type === 'forest')   amt *= 1.5;
                if (b.type === 'quarry'  && state.map.tiles[b.y][b.x].type === 'mountain') amt *= 1.5;
                amt *= (1 + logBonus);
                amt  = Math.floor(amt);
                const limit  = state.resourceLimits[res] || Infinity;
                const actual = Math.min(amt, limit - (state.resources[res] || 0));
                if (actual > 0) state.resources[res] = (state.resources[res] || 0) + actual;
            }

            b.durability -= def.wearPerTurn;
            if (b.durability <= 0) {
                b.durability = 0;
                b.active     = false;
                events.push({ type: 'danger', text: `${def.name} (${b.x},${b.y}) сломалась!` });
            } else if (Math.floor(b.durability) === 24) {
                events.push({ type: 'warning', text: `${def.name} (${b.x},${b.y}) — срочный ремонт!` });
            }
        }

        // ── 7. Food consumption & famine ──────────────────────────────────────
        const foodNeeded = Math.max(1, Math.ceil(state.resources.population / FOOD_CONSUMPTION_DIVISOR));
        state.resources.food = Math.max(0, (state.resources.food || 0) - foodNeeded);
        if (state.resources.food === 0) {
            const loss = Math.max(1, Math.floor(state.resources.population * FAMINE_LOSS_RATE));
            state.resources.population = Math.max(0, state.resources.population - loss);
            state._famine = true;
            events.push({ type: 'danger', text: `🍂 ГОЛОД! Население: -${loss} чел.` });
        } else {
            state._famine = false;
        }

        // ── 8. Housing shortage ───────────────────────────────────────────────
        if (housingActive && state.resources.population > housingCap) {
            const excess = state.resources.population - housingCap;
            const loss   = Math.max(1, Math.floor(excess * HOUSING_SHORTAGE_LOSS_RATE));
            state.resources.population = Math.max(0, state.resources.population - loss);
            state._housingShortage = true;
            events.push({ type: 'warning', text: `🏠 Нехватка жилья! Население: -${loss} чел.` });
        } else {
            state._housingShortage = false;
        }

        // ── 9. Salaries ───────────────────────────────────────────────────────
        const salary = wEmployed * SALARY_PER_WORKER;
        state.resources.money -= salary;

        return { events, salary, energySupply, energyDemand };
    }

    processAnnual(state) {
        const events = [];

        const housingCap = state.resources.housingCapacity || 0;
        const freHousing = housingCap - state.resources.population;

        if (housingCap > 0 && freHousing > 0 && !state._famine && !state._housingShortage) {
            const growth = Math.max(1, Math.floor(freHousing * POP_GROWTH_RATE));
            const actual = Math.min(growth, freHousing);
            state.resources.population += actual;
            events.push({ type: 'success',
                text: `👥 Прирост населения: +${actual} жит. (всего ${state.resources.population})` });
        } else if (!housingCap) {
            events.push({ type: 'info', text: '🏠 Постройте Администрацию для учёта жилья.' });
        } else if (state._famine) {
            events.push({ type: 'danger', text: '👥 Прирост заблокирован — голод.' });
        } else if (state._housingShortage) {
            events.push({ type: 'warning', text: '👥 Прирост заблокирован — нехватка жилья.' });
        } else if (freHousing <= 0) {
            events.push({ type: 'info', text: '🏠 Жильё заполнено. Стройте дома для роста.' });
        }

        let maint = 0;
        for (const b of state.buildings)
            maint += Math.ceil((BUILDING_DEFS[b.type].cost.money || 0) * YEARLY_MAINTENANCE_RATE);
        state.resources.money -= maint;
        if (maint > 0)
            events.push({ type: 'info', text: `🔧 Ежегодное обслуживание: -${maint}₽` });

        // ── Дань Королю ──────────────────────────────────────────────────────
        const tYear   = state.tributeYear || 1;
        const tribute = calcTribute(tYear);
        state.resources.money -= tribute;
        state.tributeYear = tYear + 1;
        if (state.resources.money < 0) {
            events.push({ type: 'danger',
                text: `👑 Дань Королю: −${tribute}₽ — КАЗНА ПУСТА! Долг перед Короной растёт.` });
        } else {
            events.push({ type: 'info',
                text: `👑 Дань Королю уплачена: −${tribute}₽. Следующий год: −${calcTribute(tYear + 1)}₽` });
        }

        this.recalcLimits(state);
        return events;
    }

    // ── Bank ──────────────────────────────────────────────────────────────────
    _processBank(state) {
        if (!state.bank) return [];
        const events = [];
        // Loan repayments
        for (const loan of [...state.bank.loans]) {
            state.resources.money -= loan.payPerTurn;
            loan.turnsLeft--;
            if (loan.turnsLeft <= 0) {
                state.bank.loans = state.bank.loans.filter(l => l.id !== loan.id);
                events.push({ type: 'success', text: `🏦 Кредит "${loan.name}" полностью погашен!` });
            }
        }
        // Deposit maturities
        for (const dep of [...state.bank.deposits]) {
            dep.turnsLeft--;
            if (dep.turnsLeft <= 0) {
                state.resources.money += dep.returnAmount;
                state.bank.deposits = state.bank.deposits.filter(d => d.id !== dep.id);
                events.push({ type: 'success',
                    text: `🏦 Депозит "${dep.name}" закрыт: +${dep.returnAmount}₽` });
            }
        }
        return events;
    }

    // ── Market ────────────────────────────────────────────────────────────────
    _processMarket(state) {
        if (!state.market?.auto) return [];
        const events = [];
        for (const [res, orders] of Object.entries(state.market.auto)) {
            const prices = MARKET_PRICES[res];
            if (!prices) continue;

            if (orders.sell > 0) {
                const amt = Math.min(orders.sell, Math.floor(state.resources[res] || 0));
                if (amt > 0) {
                    state.resources[res] -= amt;
                    const earned = amt * prices.sell;
                    state.resources.money += earned;
                    events.push({ type: 'info', text: `🏪 Авто-продажа: ${amt} × ${res} → +${earned}₽` });
                }
            }
            if (orders.buy > 0) {
                const canAfford = prices.buy > 0 ? Math.floor(state.resources.money / prices.buy) : 0;
                const lim       = state.resourceLimits[res] || Infinity;
                const space     = lim - Math.floor(state.resources[res] || 0);
                const amt       = Math.min(orders.buy, canAfford, space);
                if (amt > 0) {
                    const cost = amt * prices.buy;
                    state.resources[res] = (state.resources[res] || 0) + amt;
                    state.resources.money -= cost;
                    events.push({ type: 'info', text: `🏪 Авто-покупка: ${amt} × ${res} → -${cost}₽` });
                }
            }
        }
        return events;
    }

    // ── Analytical per-turn deltas ────────────────────────────────────────
    // Computes expected change per turn for each resource from building
    // production/consumption, food demand, salaries, and market auto-orders.
    computeDeltas(state) {
        const res    = state.resources;
        const deltas = { money: 0, wood: 0, stone: 0, metal: 0, fuel: 0, food: 0 };

        // Worker efficiency — count all non-broken buildings (durability > 0),
        // because processTurn re-enables them in step 1 before computing workers.
        const wTotal    = Math.floor(res.population * WORKER_RATIO);
        const wEmployed = state.buildings
            .filter(b => b.durability > 0)
            .reduce((s, b) => s + (BUILDING_DEFS[b.type].workers || 0), 0);
        const workerEff = (wTotal > 0 && wEmployed > 0) ? Math.min(1, wTotal / wEmployed) : 1;

        // Energy balance — from all non-broken buildings
        let energySupply = 0, energyDemand = 0;
        for (const b of state.buildings) {
            if (b.durability <= 0) continue;
            const def = BUILDING_DEFS[b.type];
            energySupply += def.production.energy || 0;
            energyDemand += def.consumption.energy || 0;
        }
        const energyRatio = energyDemand > 0 ? Math.min(1, energySupply / energyDemand) : 1;

        // Logistics bonus
        let logBonus = 0;
        for (const b of state.buildings)
            if (b.durability > 0 && BUILDING_DEFS[b.type].logisticsBonus)
                logBonus += BUILDING_DEFS[b.type].logisticsBonus;
        logBonus = Math.min(0.5, logBonus);

        // Simulate available fuel (after fuel-consuming buildings run)
        let simFuel = Math.floor(res.fuel || 0);

        // Building production / fuel consumption
        for (const b of state.buildings) {
            if (b.durability <= 0) continue;  // skip broken buildings only
            const def = BUILDING_DEFS[b.type];

            if (def.consumption.fuel) {
                if (simFuel < def.consumption.fuel) continue;  // would stop for no fuel
                simFuel -= def.consumption.fuel;
                deltas.fuel -= def.consumption.fuel;
            }

            for (const [k, baseAmt] of Object.entries(def.production)) {
                if (k === 'energy') continue;
                const eEff = def.consumption.energy ? energyRatio : 1;
                const wEff = def.workers > 0 ? workerEff : 1;
                let amt = baseAmt * eEff * wEff;
                if (b.type === 'sawmill' && state.map.tiles[b.y][b.x].type === 'forest')   amt *= 1.5;
                if (b.type === 'quarry'  && state.map.tiles[b.y][b.x].type === 'mountain') amt *= 1.5;
                amt *= (1 + logBonus);
                deltas[k] = (deltas[k] || 0) + Math.floor(amt);
            }
        }

        // Food consumed by population
        deltas.food -= Math.max(1, Math.ceil(res.population / FOOD_CONSUMPTION_DIVISOR));

        // Salaries
        deltas.money -= wEmployed * SALARY_PER_WORKER;

        // Tribute — amortised per turn (annual / 12)
        deltas.money -= Math.floor(calcTribute(state.tributeYear || 1) / 12);

        // Active bank loan repayments
        if (state.bank?.loans) {
            for (const loan of state.bank.loans) {
                deltas.money -= loan.payPerTurn;
            }
        }

        // Market auto-orders — use actual amounts (mirrors _processMarket logic)
        if (state.market?.auto) {
            for (const [k, orders] of Object.entries(state.market.auto)) {
                const prices = MARKET_PRICES[k];
                if (!prices) continue;
                const have = Math.floor(state.resources[k] || 0);
                const lim  = state.resourceLimits?.[k] || Infinity;
                if (orders.sell > 0) {
                    const sell = Math.min(orders.sell, have);
                    deltas[k]    = (deltas[k] || 0) - sell;
                    deltas.money += sell * prices.sell;
                }
                if (orders.buy > 0) {
                    const canAfford = prices.buy > 0 ? Math.floor((res.money || 0) / prices.buy) : 0;
                    const space     = Math.max(0, lim - have);
                    const buy       = Math.min(orders.buy, canAfford, space);
                    deltas[k]    = (deltas[k] || 0) + buy;
                    deltas.money -= buy * prices.buy;
                }
            }
        }

        // Population: show per-turn loss if famine or housing shortage is active
        const housingCap = res.housingCapacity || 0;
        if (res.food === 0 && res.population > 0) {
            deltas.population = -Math.max(1, Math.floor(res.population * FAMINE_LOSS_RATE));
        } else if (housingCap > 0 && res.population > housingCap) {
            const excess = res.population - housingCap;
            deltas.population = -Math.max(1, Math.floor(excess * HOUSING_SHORTAGE_LOSS_RATE));
        } else {
            deltas.population = 0;
        }

        for (const k of Object.keys(deltas)) deltas[k] = Math.round(deltas[k]);
        return deltas;
    }

    popCapacity(state) { return state.resources.housingCapacity || 50; }

    recalcLimits(state) {
        const lim = { ...BASE_RESOURCE_LIMITS };
        for (const b of state.buildings) {
            if (!b.active) continue;
            const bonus = BUILDING_DEFS[b.type].storageBonus;
            if (bonus)
                for (const [r, v] of Object.entries(bonus)) lim[r] = (lim[r] || 0) + v;
        }
        state.resourceLimits = lim;
    }
}
