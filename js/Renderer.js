'use strict';

class Renderer {
    constructor(canvas, minimap) {
        this.canvas   = canvas;
        this.ctx      = canvas.getContext('2d');
        this.minimap  = minimap;
        this.mctx     = minimap.getContext('2d');

        this.tileSize  = TILE_SIZE;
        this.zoom      = 1.5;
        this.minZoom   = 0.3;
        this.maxZoom   = 10;
        this.offsetX   = 0;
        this.offsetY   = 0;

        this._drag     = false;
        this._dragSX   = 0;
        this._dragSY   = 0;
        this._moved    = false;

        this.hovered   = null;
        this.selected  = null;
        this.buildMode = null;

        // Callbacks set by main.js
        this.onBuildClick    = null;
        this.onTileSelect    = null;
        this.onBuildCancelled = null;

        this._minimapDirty = true;
        this._minimapCache = null;

        this._textures = {};
        this._loadTextures();

        this._bind();
        this._resize();
        window.addEventListener('resize', () => this._resize());
    }

    _loadTextures() {
        const terrainFiles = {
            water:       'water',
            plain_1:     'plain_1',
            plain_2:     'plain_2',
            plain_3:     'plain_3',
            forest:      'forest',
            mountain:    'mountains',
            ore_deposit: 'field',
            oil_field:   'oil_field'
        };
        for (const [key, file] of Object.entries(terrainFiles)) {
            const img = new Image();
            img.src = `textures/${file}.png`;
            img.onload = () => { this._minimapDirty = true; };
            this._textures[key] = img;
        }
        // Building textures — loaded from BUILDING_DEFS.texture field
        for (const [type, def] of Object.entries(BUILDING_DEFS)) {
            if (!def.texture) continue;
            const img = new Image();
            img.src = `textures/${def.texture}.png`;
            img.onload = () => { this._minimapDirty = true; };
            this._textures['bld_' + type] = img;
        }
    }

    _resize() {
        const c = this.canvas.parentElement;
        this.canvas.width  = c.clientWidth  || 800;
        this.canvas.height = c.clientHeight || 600;
        this._minimapDirty = true;
    }

    _bind() {
        const c = this.canvas;
        c.addEventListener('wheel',       e => this._wheel(e), { passive: false });
        c.addEventListener('mousedown',   e => this._down(e));
        c.addEventListener('mousemove',   e => this._move(e));
        c.addEventListener('mouseup',     e => this._up(e));
        c.addEventListener('mouseleave',  () => { this._drag = false; this.hovered = null; });
        c.addEventListener('click',       e => this._click(e));
        c.addEventListener('contextmenu', e => { e.preventDefault(); this.cancelBuild(); });

        // Touch events for mobile
        c.addEventListener('touchstart', e => this._tStart(e), { passive: false });
        c.addEventListener('touchmove',  e => this._tMove(e),  { passive: false });
        c.addEventListener('touchend',   e => this._tEnd(e),   { passive: false });

        this.minimap.addEventListener('click', e => this._minimapClick(e));
    }

    // ── Touch / pinch-zoom ────────────────────────────────────────────────
    _tStart(e) {
        e.preventDefault();
        if (e.touches.length === 1) {
            const t = e.touches[0];
            this._down({ clientX: t.clientX, clientY: t.clientY });
        } else if (e.touches.length === 2) {
            this._drag       = false;
            this._pinchDist  = this._tdist(e.touches[0], e.touches[1]);
            this._pinchZoom  = this.zoom;
            const r          = this.canvas.getBoundingClientRect();
            this._pinchCX    = ((e.touches[0].clientX + e.touches[1].clientX) / 2) - r.left;
            this._pinchCY    = ((e.touches[0].clientY + e.touches[1].clientY) / 2) - r.top;
        }
    }

    _tMove(e) {
        e.preventDefault();
        if (e.touches.length === 1 && !this._pinchDist) {
            const t = e.touches[0];
            this._move({ clientX: t.clientX, clientY: t.clientY });
        } else if (e.touches.length === 2 && this._pinchDist) {
            const dist  = this._tdist(e.touches[0], e.touches[1]);
            const ratio = dist / this._pinchDist;
            const nz    = Math.max(this.minZoom, Math.min(this.maxZoom, this._pinchZoom * ratio));
            // Zoom towards pinch midpoint
            const wx    = (this._pinchCX - this.offsetX) / (this.tileSize * this.zoom);
            const wy    = (this._pinchCY - this.offsetY) / (this.tileSize * this.zoom);
            this.zoom    = nz;
            this.offsetX = this._pinchCX - wx * this.tileSize * nz;
            this.offsetY = this._pinchCY - wy * this.tileSize * nz;
        }
    }

    _tEnd(e) {
        e.preventDefault();
        if (e.touches.length === 0) {
            if (!this._pinchDist && !this._moved && e.changedTouches.length === 1) {
                const t = e.changedTouches[0];
                this._click({ clientX: t.clientX, clientY: t.clientY });
            }
            this._drag      = false;
            this._moved     = false;
            this._pinchDist = 0;
        }
    }

    _tdist(t1, t2) {
        const dx = t1.clientX - t2.clientX;
        const dy = t1.clientY - t2.clientY;
        return Math.sqrt(dx * dx + dy * dy);
    }

    cancelBuild() {
        if (!this.buildMode) return;
        this.buildMode = null;
        this.onBuildCancelled && this.onBuildCancelled();
    }

    _ts() { return this.tileSize * this.zoom; }

    _wheel(e) {
        e.preventDefault();
        const r  = this.canvas.getBoundingClientRect();
        const mx = e.clientX - r.left;
        const my = e.clientY - r.top;
        const ts = this._ts();
        const wx = (mx - this.offsetX) / ts;
        const wy = (my - this.offsetY) / ts;
        this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom * (e.deltaY > 0 ? 0.88 : 1.14)));
        this.offsetX = mx - wx * this._ts();
        this.offsetY = my - wy * this._ts();
    }

    _down(e) {
        this._drag   = true;
        this._dragSX = e.clientX - this.offsetX;
        this._dragSY = e.clientY - this.offsetY;
        this._clickOriginX = e.clientX;
        this._clickOriginY = e.clientY;
        this._moved  = false;
    }

    _move(e) {
        if (this._drag) {
            const dx = Math.abs(e.clientX - this._clickOriginX);
            const dy = Math.abs(e.clientY - this._clickOriginY);
            if (dx + dy > 4) this._moved = true;
            this.offsetX = e.clientX - this._dragSX;
            this.offsetY = e.clientY - this._dragSY;
        }
        const r  = this.canvas.getBoundingClientRect();
        const ts = this._ts();
        const tx = Math.floor((e.clientX - r.left  - this.offsetX) / ts);
        const ty = Math.floor((e.clientY - r.top - this.offsetY) / ts);
        this.hovered = { x: tx, y: ty };
    }

    _up(_e) { this._drag = false; }

    _click(e) {
        if (this._moved) { this._moved = false; return; }
        const r  = this.canvas.getBoundingClientRect();
        const ts = this._ts();
        const tx = Math.floor((e.clientX - r.left  - this.offsetX) / ts);
        const ty = Math.floor((e.clientY - r.top - this.offsetY) / ts);
        if (tx < 0 || ty < 0 || tx >= MAP_WIDTH || ty >= MAP_HEIGHT) return;
        if (this.buildMode) {
            this.onBuildClick && this.onBuildClick(tx, ty, this.buildMode);
        } else {
            this.selected = { x: tx, y: ty };
            this.onTileSelect && this.onTileSelect(tx, ty);
        }
    }

    _minimapClick(e) {
        const r   = this.minimap.getBoundingClientRect();
        const mx  = e.clientX - r.left;
        const my  = e.clientY - r.top;
        const tx  = (mx / r.width)  * MAP_WIDTH;
        const ty  = (my / r.height) * MAP_HEIGHT;
        const ts  = this._ts();
        this.offsetX = this.canvas.width  / 2 - tx * ts;
        this.offsetY = this.canvas.height / 2 - ty * ts;
    }

    centerOn(x, y) {
        const ts = this._ts();
        this.offsetX = this.canvas.width  / 2 - x * ts;
        this.offsetY = this.canvas.height / 2 - y * ts;
    }

    _buildMinimapCache(tiles) {
        const oc = document.createElement('canvas');
        oc.width  = MAP_WIDTH;
        oc.height = MAP_HEIGHT;
        const octx = oc.getContext('2d');
        for (let y = 0; y < MAP_HEIGHT; y++) {
            for (let x = 0; x < MAP_WIDTH; x++) {
                const t = tiles[y][x];
                octx.fillStyle = t.building ? '#ffffff' : TILE_COLORS[t.type];
                octx.fillRect(x, y, 1, 1);
            }
        }
        this._minimapCache = oc;
        this._minimapDirty = false;
    }

    render(state) {
        if (!state || !state.map) return;
        const ctx  = this.ctx;
        const ts   = this._ts();
        const W    = this.canvas.width;
        const H    = this.canvas.height;
        const tiles = state.map.tiles;

        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = '#0a0f18';
        ctx.fillRect(0, 0, W, H);

        const x0 = Math.max(0, Math.floor(-this.offsetX / ts));
        const y0 = Math.max(0, Math.floor(-this.offsetY / ts));
        const x1 = Math.min(MAP_WIDTH,  Math.ceil((W - this.offsetX) / ts) + 1);
        const y1 = Math.min(MAP_HEIGHT, Math.ceil((H - this.offsetY) / ts) + 1);

        for (let ty = y0; ty < y1; ty++) {
            for (let tx = x0; tx < x1; tx++) {
                const tile = tiles[ty][tx];
                const px   = tx * ts + this.offsetX;
                const py   = ty * ts + this.offsetY;
                const texKey = tile.type === 'plain'
                    ? `plain_${tile.pv || 1}`
                    : tile.type;
                const tex = this._textures[texKey];
                if (tex && tex.complete && tex.naturalWidth > 0) {
                    ctx.drawImage(tex, px, py, ts, ts);
                } else {
                    ctx.fillStyle = TILE_COLORS[tile.type];
                    ctx.fillRect(px, py, ts, ts);
                }

                if (ts > 8) {
                    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
                    ctx.lineWidth = 0.5;
                    ctx.strokeRect(px, py, ts, ts);
                }

                if (tile.building) {
                    this._drawBuilding(ctx, tile.building, px, py, ts, state);
                }

                if (this.hovered && this.hovered.x === tx && this.hovered.y === ty) {
                    ctx.fillStyle = this.buildMode ? 'rgba(255,220,0,0.28)' : 'rgba(255,255,255,0.15)';
                    ctx.fillRect(px, py, ts, ts);
                }

                if (this.selected && this.selected.x === tx && this.selected.y === ty) {
                    ctx.strokeStyle = '#58a6ff';
                    ctx.lineWidth = 2;
                    ctx.strokeRect(px + 1, py + 1, ts - 2, ts - 2);
                }
            }
        }

        // Build mode: dim tiles outside admin range
        if (this.buildMode) {
            const admins = state.buildings.filter(b => b.type === 'administration' && b.active);
            if (admins.length > 0) {
                ctx.fillStyle = 'rgba(0,0,0,0.52)';
                for (let ty = y0; ty < y1; ty++) {
                    for (let tx = x0; tx < x1; tx++) {
                        const inRange = admins.some(a => Math.hypot(tx - a.x, ty - a.y) <= ADMIN_RANGE);
                        if (!inRange) {
                            ctx.fillRect(tx * ts + this.offsetX, ty * ts + this.offsetY, ts, ts);
                        }
                    }
                }
            }
            // Draw admin range circles (border only)
            ctx.strokeStyle = 'rgba(88,166,255,0.55)';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([3, 3]);
            for (const a of admins) {
                ctx.beginPath();
                ctx.arc(
                    a.x * ts + ts / 2 + this.offsetX,
                    a.y * ts + ts / 2 + this.offsetY,
                    (ADMIN_RANGE + 0.5) * ts, 0, Math.PI * 2
                );
                ctx.stroke();
            }
            ctx.setLineDash([]);
        }

        this._renderMinimap(state);
    }

    _drawBuilding(ctx, bid, px, py, ts, state) {
        const b   = state.buildings.find(b => b.id === bid);
        if (!b) return;
        const def = BUILDING_DEFS[b.type];
        if (!def) return;

        // Draw texture at full tile size (same as terrain)
        const tex = this._textures['bld_' + b.type];
        if (tex && tex.complete && tex.naturalWidth > 0) {
            ctx.drawImage(tex, px, py, ts, ts);
        } else {
            ctx.fillStyle = def.color;
            ctx.fillRect(px, py, ts, ts);
            if (ts >= 10) {
                ctx.fillStyle = 'rgba(255,255,255,0.9)';
                const fs = Math.max(5, ts * 0.26);
                ctx.font = `bold ${fs}px monospace`;
                ctx.textAlign    = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(def.symbol.slice(0, 3), px + ts / 2, py + ts / 2);
            }
        }

        // Health bar at bottom of tile
        const hp = b.durability / def.maxDurability;
        ctx.fillStyle = hp > 0.5 ? '#27ae60' : hp > 0.25 ? '#e67e22' : '#e74c3c';
        ctx.fillRect(px, py + ts - 3, ts * hp, 3);

        // Inactive: red overlay + ✕
        if (!b.active) {
            ctx.fillStyle = 'rgba(200,0,0,0.40)';
            ctx.fillRect(px, py, ts, ts);
            if (ts >= 12) {
                ctx.fillStyle = '#ff4444';
                ctx.font = `bold ${Math.max(8, ts * 0.4)}px sans-serif`;
                ctx.textAlign    = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('✕', px + ts / 2, py + ts / 2);
            }
        }
    }

    _renderMinimap(state) {
        if (this._minimapDirty) this._buildMinimapCache(state.map.tiles);

        const mc = this.minimap;
        const mx = this.mctx;

        // Draw cached terrain
        mx.clearRect(0, 0, mc.width, mc.height);
        mx.drawImage(this._minimapCache, 0, 0, mc.width, mc.height);

        // Buildings overlay
        const sx = mc.width  / MAP_WIDTH;
        const sy = mc.height / MAP_HEIGHT;
        for (const b of state.buildings) {
            const def = BUILDING_DEFS[b.type];
            if (!def) continue;
            mx.fillStyle = b.active ? def.color : '#600';
            mx.fillRect(b.x * sx, b.y * sy, Math.max(2, sx), Math.max(2, sy));
        }

        // Viewport rect
        const ts = this._ts();
        const vx = (-this.offsetX / ts) * sx;
        const vy = (-this.offsetY / ts) * sy;
        const vw = (this.canvas.width  / ts) * sx;
        const vh = (this.canvas.height / ts) * sy;
        mx.strokeStyle = '#ffffff';
        mx.lineWidth   = 1;
        mx.strokeRect(vx, vy, vw, vh);
    }

    invalidateMinimap() { this._minimapDirty = true; }
}
