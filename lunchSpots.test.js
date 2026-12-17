const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { lunchSpots } = require('./lunchSpots');

// --- テスト用定数 ---
const CENTER_LAT = 35.71113;
const CENTER_LNG = 139.79637;
const RADIUS_M = 1000;
const REQUIRED_FIELDS = ['name', 'genre', 'lat', 'lng', 'start', 'end', 'budget'];

// 2点間の距離をメートルで計算
function distanceM(lat1, lng1, lat2, lng2) {
    const dlat = (lat2 - lat1) * 111000;
    const dlng = (lng2 - lng1) * 90000;
    return Math.sqrt(dlat * dlat + dlng * dlng);
}

// --- テスト ---

describe('lunchSpots データ整合性', () => {
    it('1件以上の店舗が存在する', () => {
        assert.ok(lunchSpots.length > 0, 'lunchSpotsが空');
    });

    it('全店舗に必須フィールドが揃っている', () => {
        lunchSpots.forEach((spot, i) => {
            REQUIRED_FIELDS.forEach(field => {
                assert.ok(spot[field] !== undefined && spot[field] !== null && spot[field] !== '',
                    `#${i} "${spot.name || '?'}" に ${field} が不足`);
            });
        });
    });

    it('全店舗のnameが重複していない', () => {
        const names = lunchSpots.map(s => s.name);
        const unique = new Set(names);
        assert.equal(unique.size, names.length, '重複するnameが存在する');
    });

    it('緯度が浅草周辺の妥当な範囲内 (35.69〜35.73)', () => {
        lunchSpots.forEach((spot, i) => {
            assert.ok(spot.lat >= 35.69 && spot.lat <= 35.73,
                `#${i} "${spot.name}" lat=${spot.lat} が範囲外`);
        });
    });

    it('経度が浅草周辺の妥当な範囲内 (139.78〜139.82)', () => {
        lunchSpots.forEach((spot, i) => {
            assert.ok(spot.lng >= 139.78 && spot.lng <= 139.82,
                `#${i} "${spot.name}" lng=${spot.lng} が範囲外`);
        });
    });

    it('全店舗が半径1km圏内にある', () => {
        const outliers = [];
        lunchSpots.forEach((spot, i) => {
            const dist = distanceM(CENTER_LAT, CENTER_LNG, spot.lat, spot.lng);
            if (dist > RADIUS_M) {
                outliers.push(`#${i} "${spot.name}" ${Math.round(dist)}m`);
            }
        });
        assert.equal(outliers.length, 0,
            `半径${RADIUS_M}m圏外: ${outliers.join(', ')}`);
    });

    it('営業開始・終了時刻が HH:MM 形式', () => {
        const timeRe = /^\d{2}:\d{2}$/;
        lunchSpots.forEach((spot, i) => {
            assert.ok(timeRe.test(spot.start),
                `#${i} "${spot.name}" start="${spot.start}" が不正`);
            assert.ok(timeRe.test(spot.end),
                `#${i} "${spot.name}" end="${spot.end}" が不正`);
        });
    });

    it('営業開始 < 営業終了（時刻が逆転していない）', () => {
        lunchSpots.forEach((spot, i) => {
            const [sh, sm] = spot.start.split(':').map(Number);
            const [eh, em] = spot.end.split(':').map(Number);
            const start = sh * 60 + sm;
            const end = eh * 60 + em;
            assert.ok(start < end,
                `#${i} "${spot.name}" start=${spot.start} >= end=${spot.end}`);
        });
    });

    it('予算表記に円マークが含まれている', () => {
        lunchSpots.forEach((spot, i) => {
            assert.ok(spot.budget.includes('¥'),
                `#${i} "${spot.name}" budget="${spot.budget}" に¥なし`);
        });
    });
});

describe('isLunchTime ロジック', () => {
    // テスト用に isLunchTime を再現
    function isLunchTime(startStr, endStr, mockDate) {
        const day = mockDate.getDay();
        if (day === 0 || day === 6) return false;
        const [sHour, sMin] = startStr.split(':').map(Number);
        const [eHour, eMin] = endStr.split(':').map(Number);
        const start = new Date(mockDate).setHours(sHour, sMin, 0, 0);
        const end = new Date(mockDate).setHours(eHour, eMin, 0, 0);
        return mockDate.getTime() >= start && mockDate.getTime() <= end;
    }

    it('平日12時は営業時間内（11:00-14:00）→ true', () => {
        const mon = new Date(2026, 5, 8, 12, 0); // 月曜12時
        assert.equal(isLunchTime('11:00', '14:00', mon), true);
    });

    it('平日10時は営業時間外（11:00-14:00）→ false', () => {
        const mon = new Date(2026, 5, 8, 10, 0);
        assert.equal(isLunchTime('11:00', '14:00', mon), false);
    });

    it('平日15時は営業時間外（11:00-14:00）→ false', () => {
        const mon = new Date(2026, 5, 8, 15, 0);
        assert.equal(isLunchTime('11:00', '14:00', mon), false);
    });

    it('土曜は問わず false', () => {
        const sat = new Date(2026, 5, 13, 12, 0); // 土曜12時
        assert.equal(isLunchTime('11:00', '14:00', sat), false);
    });

    it('日曜は問わず false', () => {
        const sun = new Date(2026, 5, 14, 12, 0); // 日曜12時
        assert.equal(isLunchTime('11:00', '14:00', sun), false);
    });

    it('境界：開始時刻ぴったり → true', () => {
        const mon = new Date(2026, 5, 8, 11, 0);
        assert.equal(isLunchTime('11:00', '14:00', mon), true);
    });

    it('境界：終了時刻ぴったり → true', () => {
        const mon = new Date(2026, 5, 8, 14, 0);
        assert.equal(isLunchTime('11:00', '14:00', mon), true);
    });
});

describe('index.html と lunchSpots.js の連携', () => {
    const fs = require('node:fs');

    it('index.html は lunchSpots.js を script タグで読み込む', () => {
        const html = fs.readFileSync(require('node:path').resolve(__dirname, './index.html'), 'utf8');
        assert.ok(html.includes('<script src="lunchSpots.js"></script>'), 'lunchSpots.js が読み込まれていない');
    });

    it('index.html に店舗データのインライン定義が残っていない', () => {
        const html = fs.readFileSync(require('node:path').resolve(__dirname, './index.html'), 'utf8');
        assert.ok(!html.includes('const lunchSpots = ['), 'インラインデータが残っている');
        assert.ok(!html.includes('genre: "'), '店舗データの断片が残っている');
    });

    it('lunchSpots.js はブラウザ向けにグローバルへ公開している', () => {
        const js = fs.readFileSync(require('node:path').resolve(__dirname, './lunchSpots.js'), 'utf8');
        assert.ok(js.includes('globalThis.lunchSpots'), 'グローバル公開がない');
    });
});

describe('Tailwind CDN 除去の整合性', () => {
    const fs = require('node:fs');
    const html = fs.readFileSync(require('node:path').resolve(__dirname, './index.html'), 'utf8');
    const css = fs.readFileSync(require('node:path').resolve(__dirname, './styles.css'), 'utf8');

    it('index.html に Tailwind CDN への参照が残っていない', () => {
        assert.ok(!html.includes('cdn.jsdelivr.net/npm/@tailwindcss'), 'Tailwind CDN が残っている');
        assert.ok(!html.includes('cdn.tailwindcss.com'), 'Tailwind CDN が残っている');
        assert.ok(html.includes('href="styles.css"'), 'styles.css が読み込まれていない');
    });

    it('index.html / JS で使う全クラスが styles.css で定義されている', () => {
        // class="..." / className: '...' / className: `...` / 三項演算子の文字列リテラルから収集
        const patterns = [
            /class="([^"]+)"/g,
            /className:\s*'([^']+)'/g,
            /className:\s*`([^`]+)`/g,
            // eslint-disable-next-line security/detect-unsafe-regex -- 入力はこのリポジトリの index.html / styles.css だけで、区切りの - で分かれるため指数的な再試行は起きない（テスト内のみ）
            /'((?:bg|text)-[\w-]+(?:\s+[\w-]+)*)'/g,
        ];
        const used = new Set();
        for (const re of patterns) {
            for (const m of html.matchAll(re)) {
                m[1].split(/\s+/).forEach(t => {
                    // eslint-disable-next-line security/detect-unsafe-regex -- 入力はこのリポジトリの index.html / styles.css だけで、区切りの - で分かれるため指数的な再試行は起きない（テスト内のみ）
                    if (/^[a-z][a-z0-9]*(-[a-z0-9.]+)*$/.test(t)) used.add(t);
                });
            }
        }
        assert.ok(used.size > 30, `クラスの収集に失敗した(used=${used.size})`);

        const missing = [...used].filter(t => !css.includes(`.${t.replace(/\./g, '\\.')}`));
        assert.deepEqual(missing, [], `styles.css に定義がないクラス: ${missing.join(', ')}`);
    });

    it('styles.css に未使用のクラス定義がない', () => {
        // eslint-disable-next-line security/detect-unsafe-regex -- 入力はこのリポジトリの index.html / styles.css だけで、区切りの - で分かれるため指数的な再試行は起きない（テスト内のみ）
        const defined = [...css.matchAll(/^\.([a-z][a-z0-9]*(-[a-z0-9.]+)*)\s*[,{]/gm)]
            .map(m => m[1].replace(/\\\./g, '.'));
        assert.ok(defined.length > 30, `クラス定義の抽出に失敗した(defined=${defined.length})`);

        const patterns = [
            /class="([^"]+)"/g,
            /className:\s*'([^']+)'/g,
            /className:\s*`([^`]+)`/g,
            // eslint-disable-next-line security/detect-unsafe-regex -- 入力はこのリポジトリの index.html / styles.css だけで、区切りの - で分かれるため指数的な再試行は起きない（テスト内のみ）
            /'((?:bg|text)-[\w-]+(?:\s+[\w-]+)*)'/g,
        ];
        const used = new Set();
        for (const re of patterns) {
            for (const m of html.matchAll(re)) {
                m[1].split(/\s+/).forEach(t => {
                    // eslint-disable-next-line security/detect-unsafe-regex -- 入力はこのリポジトリの index.html / styles.css だけで、区切りの - で分かれるため指数的な再試行は起きない（テスト内のみ）
                    if (/^[a-z][a-z0-9]*(-[a-z0-9.]+)*$/.test(t)) used.add(t);
                });
            }
        }
        // hover:/md: 等のバリアントや reset 以外で、未使用の定義があれば検出
        const unused = defined.filter(t => !used.has(t));
        assert.deepEqual(unused, [], `使用されていないクラス定義: ${unused.join(', ')}`);
    });
});
