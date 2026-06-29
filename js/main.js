'use strict';

window.addEventListener('DOMContentLoaded', () => {
    const engine   = new GameEngine();
    const renderer = new Renderer(
        document.getElementById('map-canvas'),
        document.getElementById('minimap')
    );
    const ui = new UIManager();

    window.UI  = ui;
    window.game = { ui };

    // ── Leaderboard ───────────────────────────────────────────────────────
    window._saveLeaderboard = (state) => {
        try {
            const board = JSON.parse(localStorage.getItem('colony_leaderboard') || '[]');
            board.unshift({
                colony:  state.colonyName || 'Колония',
                lord:    state.lordName   || 'Лорд',
                pop:     state.resources.population,
                year:    state.year,
                turn:    state.turn,
                victory: !!state.victory,
                date:    new Date().toLocaleDateString('ru')
            });
            if (board.length > 20) board.length = 20;
            localStorage.setItem('colony_leaderboard', JSON.stringify(board));
        } catch (_) {}
    };

    function getLeaderboard() {
        try { return JSON.parse(localStorage.getItem('colony_leaderboard') || '[]'); }
        catch (_) { return []; }
    }

    // ── Main menu ─────────────────────────────────────────────────────────
    function hideMainMenu() {
        const mm = document.getElementById('main-menu');
        if (!mm) return;
        mm.classList.add('mm-hiding');
        setTimeout(() => { mm.style.display = 'none'; }, 460);
    }

    window._mmNew = () => {
        hideMainMenu();
        startNew();
        ui.showWelcome();
    };

    window._mmLoad = () => {
        const r = engine.load();
        if (!r.success) { alert('Нет сохранения для загрузки.'); return; }
        hideMainMenu();
        renderer.centerOn(engine.state.startPos.x, engine.state.startPos.y);
        renderer.invalidateMinimap();
        fullRefresh();
        ui.log(tag({ type: 'success', text: '📂 Игра загружена.' }));
    };

    window._mmScores = () => {
        const board = getLeaderboard();
        const listEl = document.getElementById('mm-scores-list');
        if (!listEl) return;

        if (board.length === 0) {
            listEl.innerHTML = '<div class="mm-scores-empty">Рекордов пока нет. Сыграйте первую партию!</div>';
        } else {
            listEl.innerHTML = `<table>
                <thead><tr>
                    <th>#</th><th>Колония</th><th>Лорд</th>
                    <th>Население</th><th>Год</th><th>Дата</th>
                </tr></thead>
                <tbody>${board.map((e, i) => `<tr class="${e.victory ? 'victory' : ''}">
                    <td>${i + 1}</td>
                    <td>${e.colony}${e.victory ? ' 🏆' : ''}</td>
                    <td>${e.lord}</td>
                    <td>${(e.pop || 0).toLocaleString('ru')}</td>
                    <td>${e.year || '?'}</td>
                    <td>${e.date || ''}</td>
                </tr>`).join('')}</tbody>
            </table>`;
        }
        document.getElementById('mm-actions').style.display     = 'none';
        document.getElementById('mm-scores-panel').style.display = '';
    };

    window._mmBack = () => {
        document.getElementById('mm-actions').style.display     = '';
        document.getElementById('mm-scores-panel').style.display = 'none';
    };

    // Disable Load button if no save exists
    const loadBtn = document.getElementById('mm-load-btn');
    if (loadBtn && !engine.hasSave()) loadBtn.disabled = true;

    // ── Helpers ───────────────────────────────────────────────────────────
    function tag(ev) {
        if (!ev.year)  ev.year  = engine.state?.year  || 1;
        if (!ev.month) ev.month = MONTHS[(engine.state?.month - 1) % 12] || '?';
        return ev;
    }

    function fullRefresh() {
        const s = engine.state;
        if (!s) return;
        engine.refreshDeltas();
        ui.updateResources(s);
        ui.updateTopBar(s);
        renderer.invalidateMinimap();
    }

    function startNew() {
        const sp = engine.newGame();
        renderer.zoom = 1.8;
        renderer.centerOn(sp.x, sp.y);
        fullRefresh();
        ui.log({ type: 'success', year: 1, month: 'Январь',
            text: 'Добро пожаловать! Постройте Администрацию, чтобы начать развитие колонии.' });
    }

    window._startNew = () => { startNew(); ui.showWelcome(); };
    window._loadSave = () => {
        const r = engine.load();
        if (r.success) {
            renderer.centerOn(engine.state.startPos.x, engine.state.startPos.y);
            fullRefresh();
            ui.closeModal();
            ui.log(tag({ type: 'success', text: 'Сохранение загружено.' }));
        }
    };

    window._closeBuild = () => {
        renderer.cancelBuild();
        ui.cancelBuild();
    };

    // ── Global action handlers ────────────────────────────────────────────
    window._g = {
        repair(bid) {
            const r = engine.repair(bid);
            ui.log(tag(r.success
                ? { type: 'success', text: `Ремонт: -${r.cost}₽` }
                : { type: 'danger',  text: r.reason }
            ));
            if (r.success) ui.closeModal();
            fullRefresh();
        },
        demolish(x, y) {
            const r = engine.demolish(x, y);
            ui.log(tag(r.success
                ? { type: 'info',   text: `Здание снесено. Возврат +${r.refund}₽` }
                : { type: 'danger', text: r.reason }
            ));
            if (r.success) { renderer.selected = null; ui.closeModal(); }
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
        },
        setColonyInfo(colony, lord) {
            if (!engine.state) return;
            engine.state.colonyName = colony;
            engine.state.lordName   = lord;
            fullRefresh();
        },
        statTab(name, btn) {
            document.querySelectorAll('.stat-tab').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            document.querySelectorAll('.stat-pane').forEach(p => { p.style.display = 'none'; });
            const pane = document.getElementById('stat-pane-' + name);
            if (pane) pane.style.display = '';
        },
        selectBuild: type => ui.selectBuild(type)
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
            ui.showGameOver(reason, engine.state);
        }
        if (engine.state.victory) ui.showVictory(engine.state.turn, engine.state);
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

    // ── Render loop ───────────────────────────────────────────────────────
    function loop() {
        if (engine.state) renderer.render(engine.state);
        requestAnimationFrame(loop);
    }
    loop();
});
