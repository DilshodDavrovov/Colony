'use strict';

window.addEventListener('DOMContentLoaded', () => {
    const engine   = new GameEngine();
    const renderer = new Renderer(
        document.getElementById('map-canvas'),
        document.getElementById('minimap')
    );
    const ui = new UIManager();

    function tag(ev) {
        if (!ev.year)  ev.year  = engine.state?.year  || 1;
        if (!ev.month) ev.month = MONTHS[(engine.state?.month - 1) % 12] || '?';
        return ev;
    }

    function fullRefresh() {
        const s = engine.state;
        if (!s) return;
        engine.refreshDeltas(); // analytical: buildings + market → per-turn deltas
        ui.updateResources(s);
        ui.updateTopBar(s);
        if (renderer.selected) {
            const info = engine.tileInfo(renderer.selected.x, renderer.selected.y);
            if (info) ui.updateTileInfo(info.tile, info.building);
        }
        renderer.invalidateMinimap();
    }

    // ── Global action handlers ────────────────────────────────────────────
    window._g = {
        repair(bid) {
            const r = engine.repair(bid);
            ui.log(tag(r.success
                ? { type: 'success', text: `Ремонт: -${r.cost}₽` }
                : { type: 'danger',  text: r.reason }
            ));
            fullRefresh();
        },
        demolish(x, y) {
            const r = engine.demolish(x, y);
            ui.log(tag(r.success
                ? { type: 'info',   text: `Здание снесено. Возврат +${r.refund}₽` }
                : { type: 'danger', text: r.reason }
            ));
            if (r.success) { renderer.selected = null; ui.updateTileInfo(null, null); }
            fullRefresh();
        },
        mktBuy(res) {
            const amt = parseInt(document.getElementById('mkt-buy-' + res)?.value) || 0;
            const r   = engine.marketTrade(res, 'buy', amt);
            if (r.success) {
                ui.showToast(`Куплено ${r.amount} шт → -${r.cost}₽`, 'success');
                fullRefresh();
                ui.showMarket(engine.state);
            } else {
                ui.showToast(r.reason, 'danger');
            }
        },
        mktSell(res) {
            const amt = parseInt(document.getElementById('mkt-sell-' + res)?.value) || 0;
            const r   = engine.marketTrade(res, 'sell', amt);
            if (r.success) {
                ui.showToast(`Продано ${r.amount} шт → +${r.cost}₽`, 'success');
                fullRefresh();
                ui.showMarket(engine.state);
            } else {
                ui.showToast(r.reason, 'danger');
            }
        },
        updateMarketAuto(res, action, rawVal) {
            engine.setMarketAuto(res, action, parseInt(rawVal) || 0);
            engine.refreshDeltas();
            ui.updateResources(engine.state);
        },
        bankLoan(productId) {
            const r = engine.takeLoan(productId);
            if (r.success) {
                ui.showToast(`Кредит получен: +${r.loan.amount}₽`, 'success');
                engine.refreshDeltas();
                fullRefresh();
                ui.showBank(engine.state);
            } else {
                ui.showToast(r.reason, 'danger');
            }
        },
        bankDeposit(productId) {
            const inp = document.getElementById('dep-inp-' + productId);
            const amt = parseInt(inp?.value) || 0;
            const r   = engine.makeDeposit(productId, amt);
            if (r.success) {
                ui.showToast(`Депозит открыт: −${r.deposit.invested}₽ → +${r.deposit.returnAmount}₽`, 'success');
                engine.refreshDeltas();
                fullRefresh();
                ui.showBank(engine.state);
            } else {
                ui.showToast(r.reason, 'danger');
            }
        }
    };

    // ── Wire UI callbacks ─────────────────────────────────────────────────
    ui.onNextTurn = () => {
        const res = engine.nextTurn();
        for (const e of res.events) ui.log(e);
        fullRefresh();
        if (engine.state.gameOver) {
            const reason = engine.state.resources.population <= 0
                ? 'Всё население погибло от голода или нехватки жилья.'
                : 'Казна колонии полностью истощена.';
            ui.showGameOver(reason);
        }
        if (engine.state.victory) ui.showVictory(engine.state.turn);
        if (res.salary !== undefined) {
            ui.log(tag({ type: 'info',
                text: `Ход ${engine.state.turn}: зарплаты -${res.salary}₽` }));
        }
    };

    ui.onSave = () => {
        const r = engine.save();
        ui.showToast(r.success ? '💾 Игра сохранена' : `Ошибка: ${r.error}`, r.success ? 'success' : 'danger');
        ui.log(tag({ type: r.success ? 'success' : 'danger',
            text: r.success ? 'Игра сохранена.' : `Ошибка: ${r.error}` }));
    };

    ui.onLoad = () => {
        const r = engine.load();
        if (r.success) {
            renderer.centerOn(engine.state.startPos.x, engine.state.startPos.y);
            fullRefresh();
            ui.showToast('📂 Сохранение загружено', 'success');
            ui.log(tag({ type: 'success', text: 'Сохранение загружено.' }));
        } else {
            ui.showModal('Ошибка загрузки', `<p>${r.error}</p>`);
        }
    };

    ui.onStats  = () => ui.showStats(engine.state);
    ui.onMarket = () => ui.showMarket(engine.state);
    ui.onBank   = () => ui.showBank(engine.state);
    ui.onBuild  = () => ui.showBuildModal(engine.state);

    ui.onBuildSel    = type => { renderer.buildMode = type; };
    ui.onBuildCancel = ()   => { renderer.buildMode = null; };
    renderer.onBuildCancelled = () => { ui.cancelBuild(); };

    renderer.onBuildClick = (x, y, type) => {
        const r = engine.place(type, x, y);
        if (r.success) {
            ui.log(tag({ type: 'success', text: `Построено: ${BUILDING_DEFS[type].name} в (${x},${y})` }));
            ui.cancelBuild();
            fullRefresh();
        } else {
            ui.showToast(r.reason, 'danger');
        }
    };

    renderer.onTileSelect = (x, y) => {
        const info = engine.tileInfo(x, y);
        if (info) ui.updateTileInfo(info.tile, info.building);
    };

    // ── Start / Load ──────────────────────────────────────────────────────
    function startNew() {
        const sp = engine.newGame();
        renderer.zoom = 1.8;
        renderer.centerOn(sp.x, sp.y);
        fullRefresh();
        ui.log({ type: 'success', year: 1, month: 'Январь',
            text: 'Добро пожаловать! Постройте Администрацию, чтобы начать развитие колонии.' });
    }

    window._startNew = startNew;
    window._loadSave = () => {
        const r = engine.load();
        if (r.success) {
            renderer.centerOn(engine.state.startPos.x, engine.state.startPos.y);
            fullRefresh();
            ui.closeModal();
            ui.log(tag({ type: 'success', text: 'Сохранение загружено.' }));
        }
    };

    window.game = { ui };
    window.UI   = ui;
    window._closeTileBar = () => {
        renderer.selected = null;
        ui.updateTileInfo(null, null);
    };
    window._closeBuild = () => {
        renderer.cancelBuild();
        ui.cancelBuild();
    };
    window._g.selectBuild = type => ui.selectBuild(type);

    if (engine.hasSave()) {
        startNew();
        ui.showModal('Продолжить игру?',
            `<p>Найдено сохранение. Загрузить?</p>
            <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
                <button onclick="window._loadSave()">📂 Загрузить</button>
                <button onclick="window._startNew();window.UI.closeModal()">🗺 Новая игра</button>
            </div>`, true);
    } else {
        startNew();
    }

    // ── Render loop ───────────────────────────────────────────────────────
    function loop() {
        if (engine.state) renderer.render(engine.state);
        requestAnimationFrame(loop);
    }
    loop();
});
