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
        // expose economy to EventSystem migration helper
        window._gameEconomy = this.ecoSys;
    }

    newGame() {
        const tiles    = this.mapGen.generate();
        const startPos = this.mapGen.findStart(tiles);
        this.state = {
            turn: 0, month: 1, year: 1,
            resources:     { ...STARTING_RESOURCES },
            resourceLimits:{ ...BASE_RESOURCE_LIMITS },
            map:     { width: MAP_WIDTH, height: MAP_HEIGHT, tiles },
            buildings: [],
            startPos,
            gameOver: false, victory: false
        };
        this.bldSys.nextId = 1;
        this.running = true;
        return startPos;
    }

    nextTurn() {
        if (!this.running || this.state.gameOver || this.state.victory) return { events: [] };

        this.state.turn++;
        this.state.month = ((this.state.turn - 1) % 12) + 1;
        this.state.year  = Math.ceil(this.state.turn / 12);

        const events = [];
        const turnRes = this.ecoSys.processTurn(this.state);
        const { events: econEvts, ...econStats } = turnRes;
        events.push(...econEvts);

        if (this.state.turn % 12 === 0) {
            const annualRes = this.ecoSys.processAnnual(this.state);
            events.push(...annualRes);
            const evtRes = this.evtSys.trigger(this.state);
            events.push(...evtRes);
        }

        // Tag with time
        const mo = MONTHS[(this.state.month - 1) % 12];
        for (const e of events) { e.year = this.state.year; e.month = mo; }

        // Win/lose checks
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

        return { events, ...econStats };
    }

    place(type, x, y) {
        const r = this.bldSys.place(this.state, type, x, y);
        if (r.success) this.ecoSys.recalcLimits(this.state);
        return r;
    }

    repair(bid) {
        return this.bldSys.repair(this.state, bid);
    }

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

    save() {
        return this.saveMgr.save(this.state, { nextId: this.bldSys.nextId });
    }

    load() {
        const r = this.saveMgr.load();
        if (!r.success) return r;
        this.state = r.data.state;
        this.bldSys.nextId = r.data.nextId || 1;
        this.running = true;
        return { success: true };
    }

    hasSave() { return this.saveMgr.has(); }
}
