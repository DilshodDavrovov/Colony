'use strict';

class UIManager {
    constructor() {
        this.onNextTurn    = null;
        this.onSave        = null;
        this.onLoad        = null;
        this.onStats       = null;
        this.onMarket      = null;
        this.onBank        = null;
        this.onBuild       = null;
        this.onBuildSel    = null;
        this.onBuildCancel = null;

        this._log = [];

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
                try { localStorage.setItem('panel_' + id, now ? '1' : '0'); } catch (_) {}
            });
            try {
                const id    = hdr.dataset.target;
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
        window._mobToggle = (which) => {
            const lp = document.getElementById('left-panel');
            const bm = document.getElementById('bottom');
            if (which === 'res') {
                const was = lp.classList.contains('mob-open');
                lp.classList.toggle('mob-open', !was);
                bm?.classList.remove('mob-open');
            } else if (which === 'log') {
                const was = bm?.classList.contains('mob-open');
                bm?.classList.toggle('mob-open', !was);
                lp.classList.remove('mob-open');
            } else if (which === 'next') {
                this.onNextTurn?.();
            }
        };
        document.getElementById('map-wrap')?.addEventListener('click', () => {
            document.getElementById('left-panel')?.classList.remove('mob-open');
        });
    }

    // ── Buttons ───────────────────────────────────────────────────────────
    _bindButtons() {
        this._el('btn-next-turn').onclick  = () => this.onNextTurn?.();
        this._el('btn-save').onclick       = () => this.onSave?.();
        this._el('btn-load').onclick       = () => this.onLoad?.();
        this._el('btn-stats').onclick      = () => this.onStats?.();
        this._el('btn-market').onclick     = () => this.onMarket?.();
        this._el('btn-bank').onclick       = () => this.onBank?.();
        this._el('btn-build').onclick      = () => this.onBuild?.();
        this._el('modal-close').onclick    = () => this.closeModal();
        this._el('modal-overlay').onclick  = e => {
            if (e.target === this._el('modal-overlay') && !this._hideClose) this.closeModal();
        };
        document.addEventListener('keydown', e => {
            if (e.key === 'Escape') { this.cancelBuild(); if (!this._hideClose) this.closeModal(); }
            if ((e.key === 'n' || e.key === 'N') && !e.target.closest('input,textarea,button'))
                this.onNextTurn?.();
        });
    }

    // ── Build modal ───────────────────────────────────────────────────────
    showBuildModal(state) {
        const res = state?.resources || {};
        const TERRAIN = { plain: 'Равнина', forest: 'Лес', mountain: 'Горы', ore_deposit: 'Рудник', oil_field: 'Нефтяное месторождение' };
        const ri = r => this._ri(r);

        let cards = '';
        for (const [type, def] of Object.entries(BUILDING_DEFS)) {
            const canAfford = Object.entries(def.cost).every(([r, v]) =>
                (r === 'money' ? (res.money || 0) : (res[r] || 0)) >= v);

            const iconHtml = def.texture
                ? `<img src="textures/${def.texture}.png" class="bld-sym-img" alt="${def.symbol}">`
                : `<span class="bld-sym" style="background:${def.color};width:40px;height:40px;font-size:10px">${def.symbol}</span>`;

            const costHtml = Object.entries(def.cost).map(([r, v]) => {
                const have = r === 'money' ? (res.money || 0) : (res[r] || 0);
                const cls  = have >= v ? '' : ' class="bld-card-miss"';
                return `<span${cls}>${v}${ri(r)}</span>`;
            }).join(' ');

            const prodHtml = Object.entries(def.production || {})
                .map(([r, v]) => `+${v}${ri(r)}/ход`).join(' ');
            const consHtml = Object.entries(def.consumption || {})
                .map(([r, v]) => `−${v}${ri(r)}/ход`).join(' ');
            const storHtml = def.storageBonus
                ? Object.entries(def.storageBonus).map(([r, v]) => `+${v}${ri(r)}`).join(' ')
                : '';
            const terrain  = def.allowedTerrain.map(t => TERRAIN[t] || t).join(', ');

            cards += `<div class="bld-card${canAfford ? '' : ' bld-card-dim'}">
                <div class="bld-card-head">
                    ${iconHtml}
                    <div class="bld-card-title">
                        <b>${def.name}</b>
                        <span class="bld-card-desc">${def.description}</span>
                    </div>
                </div>
                <div class="bld-card-body">
                    <div class="bld-card-row">
                        <span class="bld-card-lbl">Стоимость</span>
                        <span class="bld-card-val">${costHtml}</span>
                    </div>
                    ${prodHtml ? `<div class="bld-card-row">
                        <span class="bld-card-lbl">Производит</span>
                        <span class="bld-card-val bld-card-prod">${prodHtml}</span>
                    </div>` : ''}
                    ${consHtml ? `<div class="bld-card-row">
                        <span class="bld-card-lbl">Потребляет</span>
                        <span class="bld-card-val bld-card-cons">${consHtml}</span>
                    </div>` : ''}
                    ${def.workers > 0 ? `<div class="bld-card-row">
                        <span class="bld-card-lbl">Рабочих</span>
                        <span class="bld-card-val">${def.workers} чел</span>
                    </div>` : ''}
                    ${def.populationCapacity > 0 ? `<div class="bld-card-row">
                        <span class="bld-card-lbl">Жильё</span>
                        <span class="bld-card-val">${def.populationCapacity} жит</span>
                    </div>` : ''}
                    ${storHtml ? `<div class="bld-card-row">
                        <span class="bld-card-lbl">Склад</span>
                        <span class="bld-card-val">${storHtml}</span>
                    </div>` : ''}
                    <div class="bld-card-row">
                        <span class="bld-card-lbl">Местность</span>
                        <span class="bld-card-val" style="color:var(--dim)">${terrain}</span>
                    </div>
                    <div class="bld-card-row">
                        <span class="bld-card-lbl">Прочность</span>
                        <span class="bld-card-val" style="color:var(--dim)">${def.maxDurability} (−${def.wearPerTurn}/ход)</span>
                    </div>
                </div>
                <button class="bld-card-btn" onclick="window._g.selectBuild('${type}')">🏗 Строить</button>
            </div>`;
        }

        this.showModal('🏗 Строительство', `<div class="bld-modal-grid">${cards}</div>`, false, { wide: true });
    }

    selectBuild(type) {
        const def = BUILDING_DEFS[type];
        this.closeModal();
        const iconHtml = def.texture
            ? `<img src="textures/${def.texture}.png" style="width:20px;height:20px;border-radius:3px;object-fit:cover;flex-shrink:0;image-rendering:pixelated" alt="">`
            : `<span class="bld-sym" style="background:${def.color};width:20px;height:20px;font-size:7px;flex-shrink:0">${def.symbol}</span>`;
        const ind = this._el('build-indicator');
        ind.innerHTML = `${iconHtml}
            <span>Строить: <b>${def.name}</b></span>
            <span style="color:var(--dim);font-size:11px">— нажмите на карту</span>
            <button class="build-mode-cancel" onclick="window._closeBuild?.()">✕</button>`;
        ind.classList.add('visible');
        this.onBuildSel?.(type);
    }

    cancelBuild() {
        const ind = this._el('build-indicator');
        if (ind) { ind.classList.remove('visible'); ind.innerHTML = ''; }
        this.onBuildCancel?.();
    }

    // ── Resources ─────────────────────────────────────────────────────────
    updateResources(state) {
        const res = state.resources;
        const lim = state.resourceLimits;
        const d   = state.resourceDeltas || {};

        const housingCap = res.housingCapacity != null ? res.housingCapacity
            : state.buildings.filter(b => b.active)
                .reduce((s, b) => s + (BUILDING_DEFS[b.type].populationCapacity || 0), 0);
        const wTotal    = res.workersTotal    != null ? res.workersTotal
            : Math.floor(res.population * WORKER_RATIO);
        const wEmployed = res.workersEmployed != null ? res.workersEmployed
            : state.buildings.filter(b => b.active)
                .reduce((s, b) => s + (BUILDING_DEFS[b.type].workers || 0), 0);

        const delta = (key) => {
            const v = d[key];
            if (!v) return '';
            const cls  = v > 0 ? 'pos' : 'neg';
            const sign = v > 0 ? '+' : '';
            return `<span class="res-delta ${cls}">${sign}${v}</span>`;
        };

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

        html += row('💰', 'Деньги',
            `${Math.floor(res.money || 0).toLocaleString('ru')}₽${delta('money')}`, null);
        html += row('⚡', 'Энергия',
            `${Math.floor(res.energy || 0)} кВт${delta('energy')}`, null);
        html += row('👥', 'Население',
            `${res.population} чел${delta('population')}`, null);

        if (housingCap > 0) {
            const hPct = Math.min(100, (res.population / housingCap) * 100);
            const hCls = hPct > 90 ? 'r' : hPct > 70 ? 'y' : 'g';
            html += row('🏠', 'Жильё',
                `${res.population}<span class="res-max">/${housingCap}</span>`, hPct, hCls);
        } else {
            html += row('🏠', 'Жильё', '<span class="res-dim">Нет данных</span>', null);
        }

        const wFree = wTotal - wEmployed;
        const wPct  = wTotal > 0 ? Math.min(100, (wEmployed / wTotal) * 100) : 0;
        const wCls  = wPct > 95 ? 'r' : wPct > 75 ? 'y' : 'g';
        html += row('👷', 'Рабочие',
            `${wEmployed}<span class="res-max">/${wTotal}</span>` +
            `<span class="res-free ${wFree < 0 ? 'res-over' : ''}"> (св: ${Math.max(0, wFree)})</span>`,
            wPct, wCls);

        for (const it of [
            { k:'food',  name:'Еда',     icon:'🌾' },
            { k:'wood',  name:'Дерево',  icon:'🌲' },
            { k:'stone', name:'Камень',  icon:'🪨' },
            { k:'metal', name:'Металл',  icon:'⚙'  },
            { k:'fuel',  name:'Топливо', icon:'🛢'  }
        ]) {
            const val  = Math.floor(res[it.k] || 0);
            const maxv = lim?.[it.k];
            if (maxv) {
                const pct = Math.min(100, (val / maxv) * 100);
                const cls = pct > 60 ? 'g' : pct > 25 ? 'y' : 'r';
                html += row(it.icon, it.name,
                    `${val.toLocaleString('ru')}<span class="res-max">/${maxv}</span>${delta(it.k)}`, pct, cls);
            } else {
                html += row(it.icon, it.name, `${val.toLocaleString('ru')}${delta(it.k)}`, null);
            }
        }

        this._el('res-panel').innerHTML = html;
    }

    updateTopBar(state) {
        const mo = MONTHS[(state.month - 1) % 12];
        this._el('hud-date').textContent  = `Год ${state.year} · ${mo} · Ход ${state.turn}`;
        this._el('hud-pop').textContent   = `👥 ${state.resources.population}`;
        this._el('hud-money').textContent = `💰 ${Math.floor(state.resources.money).toLocaleString('ru')}₽`;

        const titleEl = this._el('game-title');
        if (titleEl && state.colonyName) {
            titleEl.textContent = `🏝 ${state.colonyName}`;
            titleEl.title = `Лорд ${state.lordName || ''}`;
        }

        const tEl = this._el('hud-tribute');
        if (tEl) {
            const tYear   = state.tributeYear || 1;
            const tAmount = calcTribute(tYear);
            const tLeft   = tYear * 12 - state.turn;
            tEl.textContent = `👑 ${tAmount.toLocaleString('ru')}₽ · ${tLeft} ходов`;
            tEl.className   = 'hud-item hud-tribute' + (tLeft <= 3 ? ' urgent' : '');
        }
    }

    showWelcome() {
        const body = `
        <div style="background:linear-gradient(160deg,#1a1408,#221a08);border:1px solid #7a5c10;border-radius:8px;padding:22px 24px;position:relative">
            <div style="text-align:center;color:#c9a227;font-size:11px;letter-spacing:3px;text-transform:uppercase;margin-bottom:6px">⚜ Королевский Указ ⚜</div>
            <div style="text-align:center;color:#7a6535;font-size:10px;font-style:italic;margin-bottom:18px;letter-spacing:1px">Год от основания Королевства 1043-й</div>

            <p style="color:#e8d5a3;line-height:1.8;margin-bottom:12px">
                Слушайте, <b style="color:#c9a227">благородный лорд</b>!
            </p>
            <p style="color:#cdc09a;line-height:1.8;margin-bottom:12px">
                Именем Его Величества повелеваем вам отправиться на сей остров и основать там
                процветающую колонию во славу Короны. На вас возложена особая миссия — развить
                сильную экономику и усмирить местных туземцев, установив порядок и власть Короля.
            </p>

            <div style="background:rgba(0,0,0,.35);border-left:3px solid #7a5c10;border-radius:0 4px 4px 0;padding:12px 16px;margin:16px 0">
                <div style="color:#c9a227;font-size:12px;font-weight:700;margin-bottom:10px">Ваши обязанности перед Короной:</div>
                <div style="color:#c8b88a;font-size:12px;line-height:2">
                    🏗&nbsp; Развить колонию и приумножить население до <b style="color:#e8d5a3">10 000</b> душ<br>
                    ⚔&nbsp; Усмирить туземцев и установить порядок на острове<br>
                    👑&nbsp; Ежегодно выплачивать дань Короне — <b style="color:#e8d5a3">300₽</b> в первый год, более в каждый следующий
                </div>
            </div>

            <p style="color:#c9603c;font-style:italic;line-height:1.8;margin-bottom:18px">
                ⚠ Знайте — невыплата подати в срок будет расценена как государственная измена
                и повлечёт суровое наказание!
            </p>

            <div style="border-top:1px solid rgba(122,92,16,.5);padding-top:14px;text-align:right;color:#7a6535;font-size:11px;font-style:italic;line-height:1.7">
                — <b style="color:#a88030">Его Величество, Король Эдвард IV</b><br>
                <span style="font-size:10px">Верховный владыка Острова и Покровитель Колоний</span>
            </div>

            <button style="width:100%;margin-top:18px;background:linear-gradient(135deg,#7a5c10,#c9a227);border-color:#c9a227;color:#1a1408;font-weight:700;font-size:13px;padding:10px 0;letter-spacing:.5px"
                onclick="window.UI.showNameInput()">
                ⚔ Принять задание и отправиться на остров
            </button>
        </div>`;
        this.showModal('', body, false, {});
        this._el('modal-title').innerHTML = '';
    }

    showNameInput() {
        const body = `
        <div style="text-align:center;margin-bottom:20px">
            <div style="font-size:36px;margin-bottom:8px">🏝</div>
            <p style="color:var(--dim);font-size:13px;line-height:1.7">
                Задание принято! Назовите колонию и укажите ваш лорд-титул —<br>они войдут в историю.
            </p>
        </div>
        <div style="display:flex;flex-direction:column;gap:14px;margin-bottom:20px">
            <div>
                <label style="display:block;font-size:11px;color:#c9a227;margin-bottom:6px;letter-spacing:1px;font-weight:700">НАЗВАНИЕ КОЛОНИИ</label>
                <input id="ni-colony" type="text" value="Колония" maxlength="32"
                    style="width:100%;padding:10px 12px;background:rgba(0,0,0,.4);border:1px solid #4a3a10;border-radius:6px;color:#e8d5a3;font-size:14px;box-sizing:border-box"
                    onkeydown="if(event.key==='Enter')window.UI._nameInputSubmit()">
            </div>
            <div>
                <label style="display:block;font-size:11px;color:#c9a227;margin-bottom:6px;letter-spacing:1px;font-weight:700">ВАШ ЛОРД-ТИТУЛ</label>
                <input id="ni-lord" type="text" value="Лорд" maxlength="32"
                    style="width:100%;padding:10px 12px;background:rgba(0,0,0,.4);border:1px solid #4a3a10;border-radius:6px;color:#e8d5a3;font-size:14px;box-sizing:border-box"
                    onkeydown="if(event.key==='Enter')window.UI._nameInputSubmit()">
            </div>
        </div>
        <button style="width:100%;padding:12px;font-size:14px;font-weight:700;background:linear-gradient(135deg,#2d4a2d,#3fb950);border-color:#3fb950;color:#0d1117;letter-spacing:.5px"
            onclick="window.UI._nameInputSubmit()">
            ⚔ Отправиться на остров!
        </button>`;
        this.showModal('⚜ Основание колонии', body, false, {});
        setTimeout(() => {
            const inp = document.getElementById('ni-colony');
            if (inp) { inp.focus(); inp.select(); }
        }, 80);
    }

    _nameInputSubmit() {
        const colony = (document.getElementById('ni-colony')?.value || '').trim() || 'Колония';
        const lord   = (document.getElementById('ni-lord')?.value   || '').trim() || 'Лорд';
        if (window._g?.setColonyInfo) window._g.setColonyInfo(colony, lord);
        this.closeModal();
    }

    // ── Tile info modal (shown on building click) ─────────────────────────
    updateTileInfo(tile, building) {
        if (!tile || !building) return;

        const def    = BUILDING_DEFS[building.type];
        const hp     = Math.floor(building.durability);
        const hpPct  = Math.round(hp / def.maxDurability * 100);
        const hpCls  = hpPct > 60 ? 'g' : hpPct > 25 ? 'y' : 'r';
        const repCost = Math.ceil((def.maxDurability - building.durability) * REPAIR_COST_PER_POINT);
        const refund  = Math.floor((def.cost.money || 0) * 0.3);
        const ri = r => this._ri(r);
        const TERRAIN = { plain: 'Равнина', forest: 'Лес', mountain: 'Горы', ore_deposit: 'Рудник', oil_field: 'Нефтяное месторождение' };

        const iconHtml = def.texture
            ? `<img src="textures/${def.texture}.png" style="width:48px;height:48px;border-radius:7px;object-fit:cover;image-rendering:pixelated;flex-shrink:0" alt="">`
            : `<span class="bld-sym" style="background:${def.color};width:48px;height:48px;font-size:12px;flex-shrink:0">${def.symbol}</span>`;

        const prodRows = Object.entries(def.production || {})
            .map(([r, v]) => `<div class="bld-card-row">
                <span class="bld-card-lbl">${r === 'energy' ? 'Выдаёт энергию' : 'Производит'}</span>
                <span class="bld-card-val bld-card-prod">+${v}${ri(r)}/ход</span>
            </div>`).join('');
        const consRows = Object.entries(def.consumption || {})
            .map(([r, v]) => `<div class="bld-card-row">
                <span class="bld-card-lbl">Потребляет</span>
                <span class="bld-card-val bld-card-cons">−${v}${ri(r)}/ход</span>
            </div>`).join('');

        const row = (lbl, val) => `<div class="bld-card-row">
            <span class="bld-card-lbl">${lbl}</span>
            <span class="bld-card-val">${val}</span>
        </div>`;

        const body = `
            <div style="display:flex;align-items:flex-start;gap:12px;margin-bottom:14px">
                ${iconHtml}
                <div style="flex:1;min-width:0">
                    <div style="font-size:15px;font-weight:700;margin-bottom:3px">${def.name}</div>
                    <div style="font-size:11px;color:var(--dim);margin-bottom:6px">${def.description}</div>
                    <div style="font-size:12px;font-weight:600;color:${building.active ? 'var(--ok)' : 'var(--danger)'}">
                        ${building.active ? '✓ Работает' : '✕ Остановлена'}
                    </div>
                    <div style="font-size:11px;color:var(--dim);margin-top:2px">Клетка: (${tile.x}, ${tile.y})</div>
                </div>
            </div>

            <div style="margin-bottom:12px">
                <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--dim);margin-bottom:4px">
                    <span>Прочность</span><span>${hp} / ${def.maxDurability}</span>
                </div>
                <div class="res-bar" style="height:5px"><div class="res-fill ${hpCls}" style="width:${hpPct}%"></div></div>
            </div>

            <div style="display:flex;flex-direction:column;gap:3px;margin-bottom:14px">
                ${prodRows}${consRows}
                ${def.workers > 0 ? row('Рабочих', `${def.workers} чел`) : ''}
                ${def.populationCapacity > 0 ? row('Жильё', `${def.populationCapacity} жит`) : ''}
                ${def.storageBonus ? row('Склад',
                    Object.entries(def.storageBonus).map(([r,v]) => `+${v}${ri(r)}`).join(' ')) : ''}
                ${row('Износ', `−${def.wearPerTurn}/ход`)}
                ${row('Местность', def.allowedTerrain.map(t => TERRAIN[t] || t).join(', '))}
            </div>

            <div style="display:flex;gap:8px;flex-wrap:wrap">
                ${hp < def.maxDurability
                    ? `<button onclick="window._g.repair('${building.id}')">🔧 Ремонт ${repCost}₽</button>`
                    : ''}
                <button style="border-color:var(--danger);color:var(--danger)"
                    onclick="window._g.demolish(${tile.x},${tile.y})">🗑 Снести (+${refund}₽)</button>
            </div>`;

        this.showModal(def.name, body);
    }

    // ── Market modal ──────────────────────────────────────────────────────
    showMarket(state) {
        const res    = state.resources;
        const lim    = state.resourceLimits;
        const auto   = state.market?.auto || {};
        const deltas = state.resourceDeltas || {};
        const NAMES  = {
            wood:'🌲 Дерево', stone:'🪨 Камень',
            metal:'⚙ Металл', fuel:'🛢 Топливо', food:'🌾 Еда'
        };

        let cards = '';
        for (const [k, prices] of Object.entries(MARKET_PRICES)) {
            const have = Math.floor(res[k] || 0);
            const maxv = lim?.[k] || 999;
            const ab   = auto[k]?.buy  || 0;
            const as_  = auto[k]?.sell || 0;
            const d    = deltas[k] || 0;

            const dSign = d > 0 ? '+' : '';
            const dCls  = d > 0 ? 'var(--ok)' : d < 0 ? 'var(--danger)' : 'var(--dim)';
            const dHint = d > 0
                ? `излишек: авто-продажа ≈ ${d}/ход`
                : d < 0
                ? `дефицит: авто-покупка ≈ ${Math.abs(d)}/ход`
                : 'баланс нулевой';

            cards += `
            <div class="mkt-card">
                <div class="mkt-card-head">
                    <span class="mkt-res-name">${NAMES[k]}</span>
                    <span class="mkt-have">${have} / ${maxv}</span>
                </div>
                <div class="mkt-delta-row">
                    <span class="mkt-delta-lbl">∆/ход</span>
                    <span style="font-weight:700;color:${dCls}">${dSign}${d}</span>
                    <span class="mkt-delta-hint">${dHint}</span>
                    ${d > 0
                        ? `<button class="mkt-fill-btn" onclick="document.getElementById('mkt-asell-${k}').value=${d};window._g.updateMarketAuto('${k}','sell',${d})">→ авто</button>`
                        : d < 0
                        ? `<button class="mkt-fill-btn" onclick="document.getElementById('mkt-abuy-${k}').value=${Math.abs(d)};window._g.updateMarketAuto('${k}','buy',${Math.abs(d)})">→ авто</button>`
                        : ''}
                </div>
                <div class="mkt-card-body">
                    <div class="mkt-group">
                        <span class="mkt-lbl">Купить <b>${prices.buy}₽</b>/шт</span>
                        <div class="mkt-row">
                            <input class="mkt-inp" id="mkt-buy-${k}" type="number" value="10" min="1" max="9999">
                            <button onclick="window._g.mktBuy('${k}')">Купить</button>
                        </div>
                    </div>
                    <div class="mkt-group">
                        <span class="mkt-lbl">Продать <b>${prices.sell}₽</b>/шт</span>
                        <div class="mkt-row">
                            <input class="mkt-inp" id="mkt-sell-${k}" type="number" value="10" min="1" max="9999">
                            <button onclick="window._g.mktSell('${k}')">Продать</button>
                        </div>
                    </div>
                    <div class="mkt-group mkt-auto-group">
                        <span class="mkt-lbl">Авто / ход</span>
                        <div class="mkt-row">
                            <label class="mkt-auto-lbl">Купить
                                <input class="mkt-inp mkt-auto-inp" id="mkt-abuy-${k}" type="number"
                                    value="${ab}" min="0" max="9999"
                                    oninput="window._g.updateMarketAuto('${k}','buy',this.value)">
                            </label>
                            <label class="mkt-auto-lbl">Продать
                                <input class="mkt-inp mkt-auto-inp" id="mkt-asell-${k}" type="number"
                                    value="${as_}" min="0" max="9999"
                                    oninput="window._g.updateMarketAuto('${k}','sell',this.value)">
                            </label>
                        </div>
                    </div>
                </div>
            </div>`;
        }

        this.showModal('🏪 Рынок', `
            <div class="mkt-grid">${cards}</div>
            <p style="margin-top:10px;font-size:11px;color:var(--dim)">
                Авто-ордера исполняются в начале каждого хода. Кнопка «→ авто» заполняет авто-ордер по текущей дельте.
            </p>
        `, false, { wide: true });
    }

    // ── Bank modal ────────────────────────────────────────────────────────
    showBank(state) {
        const bank  = state.bank || { loans: [], deposits: [] };
        const money = Math.floor(state.resources.money || 0);
        const fmt   = n => n.toLocaleString('ru');

        // ── Loan products
        const loanRows = BANK_LOANS.map(p => {
            const pay   = Math.ceil(p.amount * (1 + p.rate) / p.turns);
            const total = pay * p.turns;
            return `<div class="bank-row">
                <div class="bank-row-info">
                    <b>${p.name}</b>
                    <span class="bank-detail">${fmt(p.amount)}₽ · ${p.turns} ходов · +${p.rate * 100}%</span>
                    <span class="bank-sub">Выплата: ${pay}₽/ход, итого: ${fmt(total)}₽</span>
                </div>
                <button onclick="window._g.bankLoan('${p.id}')">Взять</button>
            </div>`;
        }).join('');

        // ── Active loans
        let activeLoans = '';
        if (bank.loans.length) {
            activeLoans = '<div class="bank-active-hdr">Активные кредиты</div>';
            for (const l of bank.loans) {
                const left = fmt(l.payPerTurn * l.turnsLeft);
                activeLoans += `<div class="bank-active-row">
                    <span>• ${l.name} — осталось ${l.turnsLeft} ходов</span>
                    <span class="res-delta neg">−${l.payPerTurn}₽/ход (долг ${left}₽)</span>
                </div>`;
            }
        }

        // ── Deposit products
        const depRows = BANK_DEPOSITS.map(p => {
            const ex = Math.floor(p.minAmount * (1 + p.rate));
            return `<div class="bank-row">
                <div class="bank-row-info">
                    <b>${p.name}</b>
                    <span class="bank-detail">${p.turns} ходов · +${p.rate * 100}%</span>
                    <span class="bank-sub">Пример: ${fmt(p.minAmount)}₽ → ${fmt(ex)}₽</span>
                </div>
                <div class="bank-inp-wrap">
                    <input type="number" class="bank-inp" id="dep-inp-${p.id}"
                        min="${p.minAmount}" max="${money}" value="${p.minAmount}"
                        placeholder="Сумма">
                    <button onclick="window._g.bankDeposit('${p.id}')">Открыть</button>
                </div>
            </div>`;
        }).join('');

        // ── Active deposits
        let activeDeps = '';
        if (bank.deposits.length) {
            activeDeps = '<div class="bank-active-hdr">Активные депозиты</div>';
            for (const d of bank.deposits) {
                const profit = d.returnAmount - d.invested;
                activeDeps += `<div class="bank-active-row">
                    <span>• ${d.name} — ${fmt(d.invested)}₽ → ${fmt(d.returnAmount)}₽</span>
                    <span class="res-delta pos">+${fmt(profit)}₽, осталось ${d.turnsLeft} ходов</span>
                </div>`;
            }
        }

        this.showModal('🏦 Банк', `
            <div class="bank-balance">Средства на балансе: <b>${fmt(money)}₽</b></div>
            <div class="bank-section">
                <div class="bank-section-title">💳 Кредиты</div>
                ${loanRows}
                ${activeLoans}
            </div>
            <div class="bank-section">
                <div class="bank-section-title">💰 Депозиты</div>
                ${depRows}
                ${activeDeps}
            </div>
        `);
    }

    // ── Stats modal ───────────────────────────────────────────────────────
    showStats(state) {
        const res    = state.resources;
        const lim    = state.resourceLimits;
        const d      = state.resourceDeltas || {};
        const hist   = state.history || [];
        const active = state.buildings.filter(b => b.active).length;
        const broken = state.buildings.length - active;
        const wTotal    = Math.floor(res.population * WORKER_RATIO);
        const wEmployed = state.buildings.filter(b => b.active)
            .reduce((s, b) => s + (BUILDING_DEFS[b.type].workers || 0), 0);
        const housingCap = res.housingCapacity || 0;

        const dCell = (key, unit = '') => {
            const v = d[key];
            if (!v) return '<td>—</td>';
            const cls  = v > 0 ? 'color:var(--ok)' : 'color:var(--danger)';
            const sign = v > 0 ? '+' : '';
            return `<td style="${cls};font-weight:600">${sign}${v}${unit}</td>`;
        };
        const ch = (pts, color) => `<div class="stat-chart-wrap">${this._svgChart(pts, color)}</div>`;

        const summaryPane = `
            <table class="stat-tbl">
                <thead><tr><th>Показатель</th><th>Значение</th><th>За ход</th></tr></thead>
                <tbody>
                    <tr><td>Колония</td><td colspan="2"><b>${state.colonyName||'Колония'}</b> · Лорд ${state.lordName||'—'}</td></tr>
                    <tr><td>Ход / Год</td><td>${state.turn} · Год ${state.year}</td><td>—</td></tr>
                    <tr><td>Население</td><td>${res.population}${housingCap?' / '+housingCap:''}</td>${dCell('population',' чел')}</tr>
                    <tr><td>Рабочие</td><td>${wEmployed} / ${wTotal}</td><td>—</td></tr>
                    <tr><td>Деньги</td><td>${Math.floor(res.money).toLocaleString('ru')}₽</td>${dCell('money','₽')}</tr>
                    <tr><td>Еда</td><td>${Math.floor(res.food||0)} / ${lim.food||200}</td>${dCell('food')}</tr>
                    <tr><td>Дерево</td><td>${res.wood} / ${lim.wood}</td>${dCell('wood')}</tr>
                    <tr><td>Камень</td><td>${res.stone} / ${lim.stone}</td>${dCell('stone')}</tr>
                    <tr><td>Металл</td><td>${res.metal} / ${lim.metal}</td>${dCell('metal')}</tr>
                    <tr><td>Топливо</td><td>${res.fuel} / ${lim.fuel}</td>${dCell('fuel')}</tr>
                    <tr><td>Энергия</td><td>${res.energy||0} кВт</td>${dCell('energy',' кВт')}</tr>
                    <tr><td>Зданий</td><td>${state.buildings.length} (раб: ${active}, сломано: ${broken})</td><td>—</td></tr>
                </tbody>
            </table>
            <p style="margin-top:10px;font-size:11px;color:#888">До победы: ${Math.max(0,10000-res.population)} жит.</p>`;

        const moneyPane = `
            <div class="stat-chart-block"><div class="stat-chart-label">💰 Деньги (₽)</div>
            ${ch(hist.map(h=>h.$),'#58a6ff')}</div>`;

        const popPane = `
            <div class="stat-chart-block"><div class="stat-chart-label">👥 Население</div>
            ${ch(hist.map(h=>h.p),'#3fb950')}</div>`;

        const resPane = `
            <div class="stat-chart-block"><div class="stat-chart-label">🌾 Еда</div>${ch(hist.map(h=>h.f),'#56d364')}</div>
            <div class="stat-chart-block"><div class="stat-chart-label">🌲 Дерево</div>${ch(hist.map(h=>h.w),'#8b5cf6')}</div>
            <div class="stat-chart-block"><div class="stat-chart-label">🪨 Камень</div>${ch(hist.map(h=>h.s),'#94a3b8')}</div>
            <div class="stat-chart-block"><div class="stat-chart-label">⚙ Металл</div>${ch(hist.map(h=>h.me),'#f97316')}</div>
            <div class="stat-chart-block"><div class="stat-chart-label">🛢 Топливо</div>${ch(hist.map(h=>h.fu),'#ef4444')}</div>`;

        const bldPane = `
            <div class="stat-chart-block"><div class="stat-chart-label">🏗 Количество зданий</div>
            ${ch(hist.map(h=>h.b),'#c9a227')}</div>`;

        const body = `
            <div class="stat-tabs">
                <button class="stat-tab active" onclick="window._g.statTab('summary',this)">Сводка</button>
                <button class="stat-tab" onclick="window._g.statTab('money',this)">💰 Деньги</button>
                <button class="stat-tab" onclick="window._g.statTab('pop',this)">👥 Население</button>
                <button class="stat-tab" onclick="window._g.statTab('res',this)">📦 Ресурсы</button>
                <button class="stat-tab" onclick="window._g.statTab('bld',this)">🏗 Постройки</button>
            </div>
            <div id="stat-pane-summary" class="stat-pane">${summaryPane}</div>
            <div id="stat-pane-money"   class="stat-pane" style="display:none">${moneyPane}</div>
            <div id="stat-pane-pop"     class="stat-pane" style="display:none">${popPane}</div>
            <div id="stat-pane-res"     class="stat-pane" style="display:none">${resPane}</div>
            <div id="stat-pane-bld"     class="stat-pane" style="display:none">${bldPane}</div>`;

        this.showModal('📊 Статистика колонии', body, false, { wide: true });
    }

    _svgChart(data, color) {
        if (!data || data.length < 2)
            return '<p style="text-align:center;color:var(--dim);padding:22px 0;font-size:12px">Данных пока нет — сыграйте несколько ходов</p>';

        const w = 480, h = 130;
        const pl = 46, pr = 8, pt = 8, pb = 20;
        const cw = w - pl - pr, ch = h - pt - pb;
        const mn = Math.min(...data), mx = Math.max(...data);
        const rng = mx - mn || 1;
        const X = i => (pl + (i / (data.length - 1)) * cw).toFixed(1);
        const Y = v => (pt + ch - ((v - mn) / rng) * ch).toFixed(1);
        const fmtN = v => Math.abs(v) >= 10000 ? (v/1000).toFixed(0)+'k' : Math.abs(v) >= 1000 ? (v/1000).toFixed(1)+'k' : Math.round(v).toString();
        const gid = 'g' + color.replace('#', '');

        const line = data.map((v, i) => `${i ? 'L' : 'M'}${X(i)} ${Y(v)}`).join('');
        const area = `${line} L${X(data.length-1)} ${pt+ch} L${pl} ${pt+ch} Z`;

        const grid = [0, 0.25, 0.5, 0.75, 1].map(t => {
            const v = mn + rng * t, y = Y(v);
            return `<line x1="${pl}" y1="${y}" x2="${w-pr}" y2="${y}" stroke="rgba(255,255,255,.07)"/>
                    <text x="${pl-3}" y="${parseFloat(y)+3.5}" fill="#555" font-size="8" text-anchor="end">${fmtN(v)}</text>`;
        }).join('');

        const step = Math.max(1, Math.ceil(data.length / 8));
        const dots = data.map((v, i) =>
            (i % step === 0 || i === data.length - 1)
                ? `<circle cx="${X(i)}" cy="${Y(v)}" r="2.5" fill="${color}"/>`
                : ''
        ).join('');

        return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:${h}px;display:block;overflow:visible">
            <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="${color}" stop-opacity="0.28"/>
                <stop offset="100%" stop-color="${color}" stop-opacity="0.01"/>
            </linearGradient></defs>
            ${grid}
            <path d="${area}" fill="url(#${gid})"/>
            <path d="${line}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>
            ${dots}
            <text x="${pl}" y="${h-2}" fill="#444" font-size="8">Ход 1</text>
            <text x="${w-pr}" y="${h-2}" fill="#444" font-size="8" text-anchor="end">Ход ${data.length}</text>
        </svg>`;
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

    // ── Toast ─────────────────────────────────────────────────────────────
    showToast(text, type = 'info', duration = 3200) {
        const container = this._el('toast-container');
        if (!container) return;
        const toast = document.createElement('div');
        toast.className   = `toast toast-${type}`;
        toast.textContent = text;
        container.appendChild(toast);
        toast.offsetHeight;
        toast.classList.add('show');
        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.parentNode && toast.remove(), 380);
        }, duration);
    }

    // ── Modal ─────────────────────────────────────────────────────────────
    showModal(title, body, hideClose = false, opts = {}) {
        this._hideClose = hideClose;
        this._el('modal-title').innerHTML       = title;
        this._el('modal-body').innerHTML        = body;
        this._el('modal-close').style.display   = hideClose ? 'none' : '';
        this._el('modal-box').className         = opts.wide ? 'modal-wide' : '';
        this._el('modal-overlay').style.display = 'flex';
    }

    closeModal() {
        this._hideClose = false;
        this._el('modal-overlay').style.display = 'none';
    }

    showGameOver(reason, state) {
        if (state && window._saveLeaderboard) window._saveLeaderboard(state);
        const colony = state?.colonyName || 'Колония';
        const lord   = state?.lordName   || 'Лорд';
        this.showModal('💀 Колония погибла', `
            <p style="margin-bottom:8px">${reason}</p>
            <p style="color:#888;font-size:12px">Остров опустел… Лорд ${lord} покидает ${colony}.</p>
            <button style="margin-top:16px;width:100%" onclick="location.reload()">🔄 В главное меню</button>
        `, true);
    }

    showVictory(turns, state) {
        if (state && window._saveLeaderboard) window._saveLeaderboard(state);
        const colony = state?.colonyName || 'Колония';
        const lord   = state?.lordName   || 'Лорд';
        this.showModal('🏆 Победа!', `
            <p>Население <b>${colony}</b> достигло <b>10 000</b> человек!</p>
            <p style="color:#888;margin-top:6px">Лорд ${lord} вошёл в историю. Прошло ходов: ${turns}</p>
            <button style="margin-top:16px;width:100%" onclick="location.reload()">🔄 В главное меню</button>
        `, true);
    }

    _el(id) { return document.getElementById(id); }
    _ri(r)  {
        return { money:'₽', wood:'🌲', stone:'🪨', metal:'⚙',
                 fuel:'🛢', energy:'⚡', food:'🌾' }[r] || r;
    }
}
