'use strict';

class GameEngine {
    constructor() {
        this.mapGen   = new MapGenerator(MAP_WIDTH, MAP_HEIGHT);
        this.bldSys   = new BuildingSystem();
        this.ecoSys   = new EconomySystem();
        this.evtSys   = new EventSystem();
        this.saveMgr  = new SaveManager();
        this.state    = null;
        this.running  = false;
        window._gameEconomy = this.ecoSys;
    }

    newGame() {
        const tiles    = this.mapGen.generate();
        const startPos = this.mapGen.findStart(tiles);
        this.state = {
            turn: 0, month: 1, year: 1,
            resources:      { ...STARTING_RESOURCES },
            resourceLimits: { ...BASE_RESOURCE_LIMITS },
            resourceDeltas: {},
            map:     { width: MAP_WIDTH, height: MAP_HEIGHT, tiles },
            buildings: [],
            market:   { auto: {} },
            bank:     { loans: [], deposits: [], nextId: 1 },
            tributeYear: 1,
            colonyName: 'Колония',
            lordName:   'Лорд',
            history:    [],
            startPos,
            gameOver: false, victory: false
        };
        this.bldSys.nextId = 1;
        this.running = true;
        return startPos;
    }

    // Recompute analytical per-turn deltas and store in state.
    // Called by fullRefresh() so the display always reflects current buildings + market.
    refreshDeltas() {
        if (this.state) this.state.resourceDeltas = this.ecoSys.computeDeltas(this.state);
    }

    nextTurn() {
        if (!this.running || this.state.gameOver || this.state.victory) return { events: [] };

        this.state.turn++;
        this.state.month = ((this.state.turn - 1) % 12) + 1;
        this.state.year  = Math.ceil(this.state.turn / 12);

        const events  = [];
        const turnRes = this.ecoSys.processTurn(this.state);
        const { events: econEvts, ...econStats } = turnRes;
        events.push(...econEvts);

        if (this.state.turn % 12 === 0) {
            events.push(...this.ecoSys.processAnnual(this.state));
            events.push(...this.evtSys.trigger(this.state));
        }

        const mo = MONTHS[(this.state.month - 1) % 12];
        for (const e of events) { e.year = this.state.year; e.month = mo; }

        if (this.state.resources.money < -8000) {
            this.state.gameOver = true;
            events.push({ type: 'danger', year: this.state.year, month: mo,
                text: 'Колония объявила банкротство! Игра окончена.' });
        }
        if (this.state.resources.population <= 0) {
            this.state.resources.population = 0;
            this.state.gameOver = true;
            events.push({ type: 'danger', year: this.state.year, month: mo,
                text: 'Колония вымерла. Никто не выжил.' });
        }
        if (this.state.resources.population >= 10000) {
            this.state.victory = true;
            events.push({ type: 'success', year: this.state.year, month: mo,
                text: 'ПОБЕДА! Население достигло 10 000 человек!' });
        }

        // History snapshot (keep last 120 turns)
        if (!this.state.history) this.state.history = [];
        this.state.history.push({
            t:  this.state.turn,
            $:  Math.floor(this.state.resources.money),
            p:  this.state.resources.population,
            f:  Math.floor(this.state.resources.food  || 0),
            w:  Math.floor(this.state.resources.wood  || 0),
            s:  Math.floor(this.state.resources.stone || 0),
            me: Math.floor(this.state.resources.metal || 0),
            fu: Math.floor(this.state.resources.fuel  || 0),
            b:  this.state.buildings.length
        });
        if (this.state.history.length > 120) this.state.history.shift();

        return { events, ...econStats };
    }

    place(type, x, y) {
        const r = this.bldSys.place(this.state, type, x, y);
        if (r.success) this.ecoSys.recalcLimits(this.state);
        return r;
    }

    repair(bid)   { return this.bldSys.repair(this.state, bid); }

    demolish(x, y) {
        const r = this.bldSys.demolish(this.state, x, y);
        if (r.success) this.ecoSys.recalcLimits(this.state);
        return r;
    }

    tileInfo(x, y) {
        if (x < 0 || y < 0 || x >= MAP_WIDTH || y >= MAP_HEIGHT) return null;
        const tile     = this.state.map.tiles[y][x];
        const building = tile.building ? this.state.buildings.find(b => b.id === tile.building) : null;
        return { tile, building };
    }

    // ── Market ────────────────────────────────────────────────────────────────
    marketTrade(resource, action, amount) {
        const prices = MARKET_PRICES[resource];
        if (!prices) return { success: false, reason: 'Ресурс недоступен' };
        const amt = Math.max(0, Math.floor(amount));
        if (amt === 0) return { success: false, reason: 'Укажите количество' };

        if (action === 'buy') {
            const cost = amt * prices.buy;
            if (this.state.resources.money < cost)
                return { success: false, reason: `Недостаточно денег (нужно ${cost}₽)` };
            const lim    = this.state.resourceLimits[resource] || Infinity;
            const actual = Math.min(amt, lim - Math.floor(this.state.resources[resource] || 0));
            if (actual <= 0) return { success: false, reason: 'Склад полон' };
            this.state.resources.money -= actual * prices.buy;
            this.state.resources[resource] = (this.state.resources[resource] || 0) + actual;
            return { success: true, amount: actual, cost: actual * prices.buy };
        } else {
            const have   = Math.floor(this.state.resources[resource] || 0);
            const actual = Math.min(amt, have);
            if (actual <= 0) return { success: false, reason: 'Нет ресурсов' };
            const earned = actual * prices.sell;
            this.state.resources[resource] -= actual;
            this.state.resources.money += earned;
            return { success: true, amount: actual, cost: earned };
        }
    }

    setMarketAuto(resource, action, amount) {
        if (!this.state.market) this.state.market = { auto: {} };
        if (!this.state.market.auto[resource]) this.state.market.auto[resource] = { buy: 0, sell: 0 };
        this.state.market.auto[resource][action] = Math.max(0, Math.floor(amount));
    }

    save()  { return this.saveMgr.save(this.state, { nextId: this.bldSys.nextId }); }

    load() {
        const r = this.saveMgr.load();
        if (!r.success) return r;
        this.state = r.data.state;
        this.bldSys.nextId = r.data.nextId || 1;
        // Migrate saves that predate market / deltas / bank / tribute
        if (!this.state.market)         this.state.market = { auto: {} };
        if (!this.state.resourceDeltas) this.state.resourceDeltas = {};
        if (!this.state.bank)           this.state.bank = { loans: [], deposits: [], nextId: 1 };
        if (!this.state.tributeYear)    this.state.tributeYear = (this.state.year || 1) + 1;
        if (!this.state.history)        this.state.history = [];
        if (!this.state.colonyName)     this.state.colonyName = 'Колония';
        if (!this.state.lordName)       this.state.lordName = 'Лорд';
        this.running = true;
        return { success: true };
    }

    // ── Bank ──────────────────────────────────────────────────────────────────
    takeLoan(productId) {
        const product = BANK_LOANS.find(p => p.id === productId);
        if (!product) return { success: false, reason: 'Продукт не найден' };
        const payPerTurn = Math.ceil(product.amount * (1 + product.rate) / product.turns);
        const loan = {
            id: this.state.bank.nextId++,
            product: productId,
            name: product.name,
            amount: product.amount,
            payPerTurn,
            turnsLeft: product.turns
        };
        this.state.bank.loans.push(loan);
        this.state.resources.money += product.amount;
        return { success: true, loan };
    }

    makeDeposit(productId, amount) {
        const product = BANK_DEPOSITS.find(p => p.id === productId);
        if (!product) return { success: false, reason: 'Продукт не найден' };
        const amt = Math.floor(amount);
        if (amt < product.minAmount)
            return { success: false, reason: `Минимальная сумма: ${product.minAmount}₽` };
        if (this.state.resources.money < amt)
            return { success: false, reason: 'Недостаточно средств' };
        const returnAmount = Math.floor(amt * (1 + product.rate));
        const dep = {
            id: this.state.bank.nextId++,
            product: productId,
            name: product.name,
            invested: amt,
            returnAmount,
            turnsLeft: product.turns
        };
        this.state.bank.deposits.push(dep);
        this.state.resources.money -= amt;
        return { success: true, deposit: dep };
    }

    hasSave() { return this.saveMgr.has(); }
}
