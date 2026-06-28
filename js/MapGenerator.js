'use strict';

class MapGenerator {
    constructor(width, height, seed) {
        this.width  = width;
        this.height = height;
        this.seed   = seed !== undefined ? seed : (Math.random() * 99999 | 0);
        let s = this.seed;
        this._rng = () => {
            s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
            return s / 4294967296;
        };
    }

    _noise(passes) {
        const W = this.width, H = this.height;
        const g = new Float32Array(W * H);
        for (let i = 0; i < g.length; i++) g[i] = this._rng();
        const tmp = new Float32Array(W * H);
        for (let p = 0; p < passes; p++) {
            for (let y = 0; y < H; y++) {
                for (let x = 0; x < W; x++) {
                    let sum = 0, cnt = 0;
                    for (let dy = -1; dy <= 1; dy++) {
                        for (let dx = -1; dx <= 1; dx++) {
                            const nx = x + dx, ny = y + dy;
                            if (nx >= 0 && nx < W && ny >= 0 && ny < H) {
                                sum += g[ny * W + nx]; cnt++;
                            }
                        }
                    }
                    tmp[y * W + x] = sum / cnt;
                }
            }
            g.set(tmp);
        }
        let mn = Infinity, mx = -Infinity;
        for (let i = 0; i < g.length; i++) { if (g[i] < mn) mn = g[i]; if (g[i] > mx) mx = g[i]; }
        const range = mx - mn || 1;
        for (let i = 0; i < g.length; i++) g[i] = (g[i] - mn) / range;
        return g;
    }

    generate() {
        const W = this.width, H = this.height;
        const cx = W / 2, cy = H / 2;
        const maxR = Math.min(cx, cy) * 0.92;

        const hCoarse = this._noise(8); // large landforms
        const hMid    = this._noise(4); // rolling hills
        const hFine   = this._noise(1); // surface texture
        const wNX     = this._noise(3); // domain-warp X
        const wNY     = this._noise(3); // domain-warp Y
        const moist   = this._noise(5); // forest vs plain
        // Sea-channel noise: smooth contour lines → thin water fingers into land
        const chanN   = this._noise(6);

        const wAmp = maxR * 0.20;

        const tiles = [];
        for (let y = 0; y < H; y++) {
            tiles[y] = [];
            for (let x = 0; x < W; x++) {
                const i = y * W + x;
                const m = moist[i];
                const h = hCoarse[i] * 0.55 + hMid[i] * 0.30 + hFine[i] * 0.15;

                const wx = (wNX[i] - 0.5) * 2 * wAmp;
                const wy = (wNY[i] - 0.5) * 2 * wAmp;
                const d  = Math.hypot(x + wx - cx, y + wy - cy) / maxR;

                const isle = d < 0.60
                    ? 1.0
                    : Math.max(0, 1.0 - Math.pow((d - 0.60) / 0.40, 1.5));

                let isLand = h * 0.48 + isle * 0.52 > 0.34;

                // Sea channels: ridge lines of chanN carve thin water paths inland.
                // Ridge value = 1 at chanN=0.5 (contour peak), 0 at extremes.
                // Threshold rises inland so channels narrow as they penetrate deeper.
                if (isLand && d > 0.22) {
                    const ridge = 1 - Math.abs(chanN[i] - 0.5) * 2;
                    const thr   = 0.89 + Math.max(0, 0.78 - d) * 0.14;
                    if (ridge > thr) isLand = false;
                }

                let type;
                if (!isLand) {
                    type = 'water';
                } else if (h < 0.40) {
                    type = m > 0.50 ? 'forest' : 'plain';
                } else if (h < 0.68) {
                    type = m > 0.62 ? 'forest' : 'plain';
                } else {
                    type = 'mountain';
                }

                tiles[y][x] = { x, y, type, building: null,
                    pv: type === 'plain' ? (this._rng() * 3 | 0) + 1 : 0 };
            }
        }

        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++)
                if (tiles[y][x].type === 'mountain' && this._rng() < 0.14)
                    tiles[y][x].type = 'ore_deposit';

        // Scatter rare oil fields on plains
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++)
                if (tiles[y][x].type === 'plain' && this._rng() < 0.003)
                    tiles[y][x].type = 'oil_field';

        this._ensureResources(tiles);
        return tiles;
    }

    // Guarantee minimum counts of each resource type so every game is playable
    _ensureResources(tiles) {
        const W = this.width, H = this.height;
        const buckets = { plain: [], forest: [], mountain: [], ore_deposit: [], oil_field: [] };

        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                const t = tiles[y][x];
                if (buckets[t.type]) buckets[t.type].push(t);
            }

        const ensure = (need, from, to) => {
            const deficit = need - buckets[to].length;
            if (deficit <= 0) return;
            const src = buckets[from].slice();
            for (let i = src.length - 1; i > 0; i--) {
                const j = Math.floor(this._rng() * (i + 1));
                [src[i], src[j]] = [src[j], src[i]];
            }
            for (let i = 0; i < Math.min(deficit, src.length); i++) {
                const t = src[i];
                const oi = buckets[t.type].indexOf(t);
                if (oi !== -1) buckets[t.type].splice(oi, 1);
                t.type = to;
                buckets[to].push(t);
            }
        };

        ensure(100, 'plain', 'forest');
        ensure(80,  'plain', 'mountain');
        ensure(20,  'mountain', 'ore_deposit');
        ensure(5,   'plain', 'oil_field');     // ≥ 5 нефтяных месторождений
    }

    findStart(tiles) {
        const W = this.width, H = this.height;
        const cx = W / 2 | 0, cy = H / 2 | 0;
        let best = null, bestScore = -1;

        for (let y = cy - 20; y <= cy + 20; y++) {
            for (let x = cx - 20; x <= cx + 20; x++) {
                if (y < 3 || y >= H - 3 || x < 3 || x >= W - 3) continue;
                if (tiles[y][x].type !== 'plain') continue;
                let plains = 0;
                for (let dy = -3; dy <= 3; dy++) {
                    for (let dx = -3; dx <= 3; dx++) {
                        const t = tiles[y + dy] && tiles[y + dy][x + dx];
                        if (t && (t.type === 'plain' || t.type === 'forest')) plains++;
                    }
                }
                const d2 = (x - cx) ** 2 + (y - cy) ** 2;
                const score = plains - d2 * 0.04;
                if (score > bestScore) { bestScore = score; best = { x, y }; }
            }
        }
        return best || { x: cx, y: cy };
    }
}
