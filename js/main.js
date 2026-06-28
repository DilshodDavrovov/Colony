'use strict';

window.addEventListener('DOMContentLoaded', () => {
    const engine   = new GameEngine();
    const renderer = new Renderer(
        document.getElementById('map-canvas'),
        document.getElementById('minimap')
    );
    const ui = new UIManager();

    // ── Helpers ───────────────────────────────────────────────────────────
    function tag(ev) {
        if (!ev.year)  ev.year  = engine.state?.year  || 1;
        if (!ev.month) ev.month = MONTHS[(engine.state?.month - 1) % 12] || '?';
        return ev;
    }

    function fullRefresh() {
        const s = engine.state;
        if (!s) return;
        ui.updateResources(s);
        ui.updateTopBar(s);
        if (renderer.selected) {
            const info = engine.tileInfo(renderer.selected.x, renderer.selected.y);
            if (info) ui.updateTileInfo(info.tile, info.building);
        }
        renderer.invalidateMinimap();
    }

    // ── Expose global helpers used by inline onclick in UIManager ─────────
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
            if (r.success) renderer.selected = null;
            ui.updateTileInfo(null, null);
            fullRefresh();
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
        if (engine.state.victory)  ui.showVictory(engine.state.turn);
        // Ежемесячная сводка в лог
        if (res.taxes !== undefined) {
            ui.log(tag({ type: 'info',
                text: `Ход ${engine.state.turn}: налоги +${res.taxes}₽, зарплаты -${res.salary}₽` }));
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

    ui.onStats = () => {
        ui.showStats(engine.state, engine.ecoSys.popCapacity(engine.state));
    };

    ui.onBuildSel = type => { renderer.buildMode = type; };
    ui.onBuildCancel = ()  => { renderer.buildMode = null; };
    renderer.onBuildCancelled = () => { ui.cancelBuild(); };

    renderer.onBuildClick = (x, y, type) => {
        const r = engine.place(type, x, y);
        if (r.success) {
            ui.log(tag({ type: 'success', text: `Построено: ${BUILDING_DEFS[type].name} в (${x},${y})` }));
            ui.cancelBuild(); // return to selection mode (#3)
            fullRefresh();
        } else {
            ui.showToast(r.reason, 'danger'); // toast for errors (#4)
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

    window._startNew  = startNew;
    window._loadSave  = () => {
        const r = engine.load();
        if (r.success) {
            renderer.centerOn(engine.state.startPos.x, engine.state.startPos.y);
            fullRefresh();
            ui.closeModal();
            ui.log(tag({ type: 'success', text: 'Сохранение загружено.' }));
        }
    };

    // Expose for mobile stats button, modal buttons, and tile-bar close
    window.game = { ui };
    window.UI   = ui; // legacy alias
    window._closeTileBar = () => {
        renderer.selected = null;
        ui.updateTileInfo(null, null);
    };

    if (engine.hasSave()) {
        startNew(); // show map immediately while dialog is open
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
