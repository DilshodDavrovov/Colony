'use strict';

class UIManager {
    constructor() {
        this.onNextTurn   = null;
        this.onSave       = null;
        this.onLoad       = null;
        this.onStats      = null;
        this.onBuildSel   = null;
        this.onBuildCancel = null;

        this._log = [];
        this._activeMobPanel = null;

        this._buildPanel();
        this._bindButtons();
        this._initCollapse();
        this._initMobile();
    }

    // ── Panel collapse ────────────────────────────────────────────────────
    _initCollapse() {
        document.querySelectorAll('.pnl-hdr[data-target]').forEach(hdr => {
            hdr.addEventListener('click', () => {
                const id   = hdr.dataset.target;
                const body = document.getElementById(id);
                if (!body) return;
                const now = body.classList.toggle('collapsed');
                hdr.classList.toggle('is-collapsed', now);
                // Persist
                try { localStorage.setItem('panel_' + id, now ? '1' : '0'); } catch (_) {}
            });
            // Restore
            try {
                const id   = hdr.dataset.target;
                const saved = localStorage.getItem('panel_' + id);
                if (saved === '1') {
                    document.getElementById(id)?.classList.add('collapsed');
                    hdr.classList.add('is-collapsed');
                }
            } catch (_) {}
        });
    }

    // ── Mobile panel toggles ──────────────────────────────────────────────
    _initMobile() {
        const panels = { res: 'left-panel', build: 'right-panel' };
        window._mobToggle = (which) => {
            // Close all then open requested
            const lp = document.getElementById('left-panel');
            const rp = document.getElementById('right-panel');
            const bm = document.getElementById('bottom');

            if (which === 'res') {
                const wasOpen = lp.classList.contains('mob-open');
                lp.classList.toggle('mob-open', !wasOpen);
                rp.classList.remove('mob-open');
                bm && bm.classList.remove('mob-open');
            } else if (which === 'build') {
                const wasOpen = rp.classList.contains('mob-open');
                rp.classList.toggle('mob-open', !wasOpen);
                lp.classList.remove('mob-open');
                bm && bm.classList.remove('mob-open');
            } else if (which === 'log') {
                const wasOpen = bm && bm.classList.contains('mob-open');
                if (bm) bm.classList.toggle('mob-open', !wasOpen);
                lp.classList.remove('mob-open');
                rp.classList.remove('mob-open');
            } else if (which === 'next') {
                this.onNextTurn && this.onNextTurn();
            }
        };

        // Tap on map closes open mobile panels
        document.getElementById('map-wrap')?.addEventListener('click', () => {
            document.getElementById('left-panel')?.classList.remove('mob-open');
            document.getElementById('right-panel')?.classList.remove('mob-open');
        });
    }

    // ── Buttons ───────────────────────────────────────────────────────────
    _bindButtons() {
        this._el('btn-next-turn').onclick = () => this.onNextTurn && this.onNextTurn();
        this._el('btn-save').onclick      = () => this.onSave && this.onSave();
        this._el('btn-load').onclick      = () => this.onLoad && this.onLoad();
        this._el('btn-stats').onclick     = () => this.onStats && this.onStats();
        this._el('btn-cancel-build').onclick = () => this.cancelBuild();
        this._el('modal-close').onclick   = () => this.closeModal();
        this._el('modal-overlay').onclick = e => {
            if (e.target === this._el('modal-overlay')) this.closeModal();
        };
        document.addEventListener('keydown', e => {
            if (e.key === 'Escape') this.cancelBuild();
            if ((e.key === 'n' || e.key === 'N') && !e.target.closest('input,textarea,button'))
                this.onNextTurn && this.onNextTurn();
        });
    }

    // ── Building panel ────────────────────────────────────────────────────
    _buildPanel() {
        const panel = this._el('buildings-panel');
        panel.innerHTML = '';
        for (const [type, def] of Object.entries(BUILDING_DEFS)) {
            const cost = Object.entries(def.cost).map(([r, v]) => `${v}${this._ri(r)}`).join(' ');
            const div  = document.createElement('div');
            div.className    = 'bld-btn';
            div.dataset.type = type;
            div.innerHTML    = `
                <div class="bld-top">
                    <span class="bld-sym" style="background:${def.color}">${def.symbol}</span>
                    <span class="bld-name">${def.name}</span>
                </div>
                <div class="bld-cost">${cost}</div>`;
            div.title   = def.description;
            div.onclick = () => this.selectBuild(type);
            panel.appendChild(div);
        }
    }

    selectBuild(type) {
        document.querySelectorAll('.bld-btn').forEach(b => b.classList.remove('active'));
        document.querySelector(`.bld-btn[data-type="${type}"]`)?.classList.add('active');
        const def = BUILDING_DEFS[type];
        this._el('build-info').style.display = 'block';
        this._el('build-info-text').innerHTML =
            `<b>${def.name}</b> — <small>${def.description}</small>`;
        this.onBuildSel && this.onBuildSel(type);
    }

    cancelBuild() {
        document.querySelectorAll('.bld-btn').forEach(b => b.classList.remove('active'));
        this._el('build-info').style.display = 'none';
        this.onBuildCancel && this.onBuildCancel();
    }

    // ── Resources ─────────────────────────────────────────────────────────
    updateResources(state) {
        const res = state.resources;
        const lim = state.resourceLimits;

        // Compute live housing & worker values (fallback if processTurn not yet run)
        const housingCap = res.housingCapacity != null
            ? res.housingCapacity
            : state.buildings.filter(b => b.active)
                .reduce((s, b) => s + (BUILDING_DEFS[b.type].populationCapacity || 0), 0);
        const wTotal     = res.workersTotal     != null
            ? res.workersTotal
            : Math.floor(res.population * WORKER_RATIO);
        const wEmployed  = res.workersEmployed  != null
            ? res.workersEmployed
            : state.buildings.filter(b => b.active)
                .reduce((s, b) => s + (BUILDING_DEFS[b.type].workers || 0), 0);

        const row = (icon, name, valHtml, barPct, barCls) => {
            const barHtml = barPct != null
                ? `<div class="res-bar"><div class="res-fill ${barCls}" style="width:${barPct}%"></div></div>`
                : '';
            return `<div class="res-row">
                <span class="res-ico">${icon}</span>
                <span class="res-lbl">${name}</span>
                <span class="res-val">${valHtml}</span>
                ${barHtml}
            </div>`;
        };

        let html = '';

        // Money & energy (no bar)
        html += row('💰', 'Деньги',  `${Math.floor(res.money || 0).toLocaleString('ru')}₽`, null);
        html += row('⚡', 'Энергия', `${Math.floor(res.energy || 0)} кВт`, null);

        // Population (no bar)
        html += row('👥', 'Население', `${res.population} чел`, null);

        // Housing
        if (housingCap > 0) {
            const hPct = Math.min(100, (res.population / housingCap) * 100);
            const hCls = hPct > 90 ? 'r' : hPct > 70 ? 'y' : 'g';
            html += row('🏠', 'Жильё',
                `${res.population}<span class="res-max">/${housingCap}</span>`, hPct, hCls);
        } else {
            html += row('🏠', 'Жильё', '<span class="res-dim">Нет данных</span>', null);
        }

        // Workers
        const wFree = wTotal - wEmployed;
        const wPct  = wTotal > 0 ? Math.min(100, (wEmployed / wTotal) * 100) : 0;
        const wCls  = wPct > 95 ? 'r' : wPct > 75 ? 'y' : 'g';
        html += row('👷', 'Рабочие',
            `${wEmployed}<span class="res-max">/${wTotal}</span>` +
            `<span class="res-free ${wFree < 0 ? 'res-over' : ''}"> (св: ${Math.max(0, wFree)})</span>`,
            wPct, wCls);

        // Food, wood, stone, metal, fuel
        const matItems = [
            { k:'food',  name:'Еда',     icon:'🌾' },
            { k:'wood',  name:'Дерево',  icon:'🌲' },
            { k:'stone', name:'Камень',  icon:'🪨' },
            { k:'metal', name:'Металл',  icon:'⚙'  },
            { k:'fuel',  name:'Топливо', icon:'🛢'  }
        ];
        for (const it of matItems) {
            const val  = Math.floor(res[it.k] || 0);
            const maxv = lim && lim[it.k];
            if (maxv) {
                const pct = Math.min(100, (val / maxv) * 100);
                const cls = pct > 60 ? 'g' : pct > 25 ? 'y' : 'r';
                html += row(it.icon, it.name,
                    `${val.toLocaleString('ru')}<span class="res-max">/${maxv}</span>`, pct, cls);
            } else {
                html += row(it.icon, it.name, `${val.toLocaleString('ru')}`, null);
            }
        }

        this._el('res-panel').innerHTML = html;
    }

    updateTopBar(state) {
        const mo = MONTHS[(state.month - 1) % 12];
        this._el('hud-date').textContent  = `Год ${state.year} · ${mo} · Ход ${state.turn}`;
        this._el('hud-pop').textContent   = `👥 ${state.resources.population}`;
        this._el('hud-money').textContent = `💰 ${Math.floor(state.resources.money).toLocaleString('ru')}₽`;
    }

    updateTileInfo(tile, building) {
        const bar   = this._el('tile-bar');
        const inner = this._el('tile-bar-inner');
        if (!tile) {
            bar.classList.remove('visible');
            inner.innerHTML = '';
            return;
        }
        const tn = TILE_NAMES[tile.type] || tile.type;
        let html = `<span class="tbi-terrain">${tn}</span>
                    <span class="tbi-coord">(${tile.x}, ${tile.y})</span>`;
        if (building) {
            const def     = BUILDING_DEFS[building.type];
            const hp      = building.durability.toFixed(0);
            const stCls   = building.active ? 'tbi-ok' : 'tbi-bad';
            const stTxt   = building.active ? '✓ Работает' : '✕ Сломана';
            const repCost = Math.ceil((def.maxDurability - building.durability) * REPAIR_COST_PER_POINT);
            const refund  = Math.floor((def.cost.money || 0) * 0.3);
            html += `
                <span class="tbi-sep">·</span>
                <span class="tbi-bname">${def.name}</span>
                <span class="tbi-hp">${hp}%</span>
                <span class="${stCls}">${stTxt}</span>
                <button class="tbi-btn" onclick="window._g.repair('${building.id}')">🔧 ${repCost}₽</button>
                <button class="tbi-btn tbi-demo" onclick="window._g.demolish(${tile.x},${tile.y})">🗑 +${refund}₽</button>
            `;
        }
        inner.innerHTML = html;
        bar.classList.add('visible');
    }

    // ── Event log ─────────────────────────────────────────────────────────
    log(ev) {
        this._log.unshift(ev);
        if (this._log.length > 60) this._log.length = 60;
        this._renderLog();
    }

    _renderLog() {
        this._el('event-log').innerHTML = this._log.slice(0, 25).map(e =>
            `<div class="log-row log-${e.type || 'info'}">
                <span class="log-t">[${e.year || '?'}г ${e.month || '?'}]</span>
                <span>${e.text}</span>
            </div>`
        ).join('');
    }

    // ── Toast (#4) ────────────────────────────────────────────────────────
    showToast(text, type = 'info', duration = 3200) {
        const container = this._el('toast-container');
        if (!container) return;
        const toast = document.createElement('div');
        toast.className   = `toast toast-${type}`;
        toast.textContent = text;
        container.appendChild(toast);
        // Two-frame trick to trigger CSS transition
        toast.offsetHeight;
        toast.classList.add('show');
        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.parentNode && toast.remove(), 380);
        }, duration);
    }

    // ── Modal ─────────────────────────────────────────────────────────────
    showModal(title, body, hideClose = false) {
        this._el('modal-title').innerHTML    = title;
        this._el('modal-body').innerHTML     = body;
        this._el('modal-close').style.display = hideClose ? 'none' : '';
        this._el('modal-overlay').style.display = 'flex';
    }

    closeModal() {
        this._el('modal-overlay').style.display = 'none';
        this._el('modal-close').style.display   = '';
    }

    showStats(state, popCap) {
        const res    = state.resources;
        const lim    = state.resourceLimits;
        const active = state.buildings.filter(b => b.active).length;
        const broken = state.buildings.length - active;
        const wTotal    = Math.floor(res.population * WORKER_RATIO);
        const wEmployed = state.buildings.filter(b => b.active)
            .reduce((s, b) => s + (BUILDING_DEFS[b.type].workers || 0), 0);
        const housingCap = res.housingCapacity || 0;
        this.showModal('📊 Статистика колонии', `
            <table class="stat-tbl">
                <tr><td>Ход</td><td>${state.turn}</td></tr>
                <tr><td>Год / Месяц</td><td>${state.year} / ${MONTHS[(state.month - 1) % 12]}</td></tr>
                <tr><td>Население</td><td>${res.population}${housingCap ? ' / ' + housingCap + ' жилья' : ''}</td></tr>
                <tr><td>Рабочие</td><td>${wEmployed} занято / ${wTotal} всего</td></tr>
                <tr><td>Деньги</td><td>${Math.floor(res.money).toLocaleString('ru')}₽</td></tr>
                <tr><td>Еда</td><td>${Math.floor(res.food || 0)} / ${lim.food || 200}</td></tr>
                <tr><td>Дерево</td><td>${res.wood} / ${lim.wood}</td></tr>
                <tr><td>Камень</td><td>${res.stone} / ${lim.stone}</td></tr>
                <tr><td>Металл</td><td>${res.metal} / ${lim.metal}</td></tr>
                <tr><td>Топливо</td><td>${res.fuel} / ${lim.fuel}</td></tr>
                <tr><td>Энергия</td><td>${res.energy || 0} кВт</td></tr>
                <tr><td>Зданий</td><td>${state.buildings.length} (раб.: ${active}, сломано: ${broken})</td></tr>
            </table>
            <p style="margin-top:10px;font-size:11px;color:#888">До победы: ${Math.max(0, 10000 - res.population)} жит.</p>
        `);
    }

    showGameOver(reason) {
        this.showModal('💀 Колония погибла', `
            <p style="margin-bottom:12px">${reason}</p>
            <p style="color:#888;font-size:12px">Остров опустел…</p>
            <button style="margin-top:16px;width:100%" onclick="location.reload()">🔄 Новая игра</button>
        `, true);
    }

    showVictory(turns) {
        this.showModal('🏆 Победа!', `
            <p>Население достигло <b>10 000</b> человек!</p>
            <p style="color:#888;margin-top:8px">Прошло ходов: ${turns}</p>
            <button style="margin-top:16px;width:100%" onclick="location.reload()">Играть снова</button>
        `, true);
    }

    _el(id) { return document.getElementById(id); }
    _ri(r)  { return { money:'₽', wood:'🌲', stone:'🪨', metal:'⚙', fuel:'🛢', energy:'⚡', food:'🌾' }[r] || r; }
}
