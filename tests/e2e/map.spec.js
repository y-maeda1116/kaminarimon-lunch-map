// @ts-check
const path = require('path');
const fs = require('fs');
const { test, expect } = require('@playwright/test');
const { lunchSpots } = require('../../lunchSpots.js');

const LEAFLET_DIST = path.dirname(require.resolve('leaflet/dist/leaflet.js'));
// 1x1 の透明 PNG（地図タイルの代わり）
const BLANK_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

// 外のサイトにはつながない: Leaflet はローカルのファイル、地図タイルは空の画像を返す
test.beforeEach(async ({ page }) => {
  await page.route('https://unpkg.com/leaflet@1.9.4/dist/**', (route) => {
    const file = path.join(LEAFLET_DIST, new URL(route.request().url()).pathname.split('/dist/')[1]);
    return route.fulfill({ path: file });
  });
  await page.route('https://*.tile.openstreetmap.org/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: BLANK_PNG }),
  );
});

/** 'HH:MM' を分にする */
const toMin = (s) => {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
};

/** アプリとは別に数えた、その時刻に営業中の店の数（平日のみ、開始・終了を含む） */
function expectedOpen(hh, mm, weekday) {
  if (!weekday) return 0;
  const t = hh * 60 + mm;
  return lunchSpots.filter((s) => toMin(s.start) <= t && t <= toMin(s.end)).length;
}

const openMarkers = (page) => page.locator('.leaflet-marker-icon.bg-blue-600');
const closedMarkers = (page) => page.locator('.leaflet-marker-icon.bg-gray-400');

test('店の数だけマーカーが出て、中心の雷門のピンもある', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-16T12:00:00+09:00')); // 水曜
  await page.goto('/');
  await expect(page.locator('h1')).toContainText('雷門周辺 平日ランチマップ');
  const total = lunchSpots.length;
  await expect(openMarkers(page).or(closedMarkers(page))).toHaveCount(total);
  await expect(page.locator('.leaflet-marker-icon.bg-red-500')).toHaveCount(1);
  await expect(page.locator('.leaflet-control-attribution')).toContainText('OpenStreetMap');
});

test('平日の昼は、営業時間内の店が青いマーカーになる', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-16T12:00:00+09:00')); // 水曜
  await page.goto('/');
  await expect(page.locator('#time-status')).toHaveText('現在: 12:00 (水)');
  const open = expectedOpen(12, 0, true);
  expect(open).toBeGreaterThan(0);
  await expect(openMarkers(page)).toHaveCount(open);
  await expect(closedMarkers(page)).toHaveCount(lunchSpots.length - open);
});

test('平日の朝 6 時（いちばん早い開店 6:30 より前）は、どの店も時間外', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-16T06:00:00+09:00'));
  await page.goto('/');
  await expect(page.locator('#time-status')).toHaveText('現在: 6:00 (水)');
  expect(expectedOpen(6, 0, true)).toBe(0);
  await expect(openMarkers(page)).toHaveCount(0);
});

test('終了時刻ちょうどはまだ営業中として扱う', async ({ page }) => {
  // 14:00 に終わる店がいちばん多い
  await page.clock.setFixedTime(new Date('2026-12-16T14:00:00+09:00'));
  await page.goto('/');
  await expect(openMarkers(page)).toHaveCount(expectedOpen(14, 0, true));
  const endsAt14 = lunchSpots.filter((s) => s.end === '14:00').length;
  expect(endsAt14).toBeGreaterThan(0);
  // 1 分すぎると、14:00 に終わる店はすべて時間外になる
  await page.clock.setFixedTime(new Date('2026-12-16T14:01:00+09:00'));
  await page.reload();
  await expect(openMarkers(page)).toHaveCount(expectedOpen(14, 1, true));
  expect(expectedOpen(14, 0, true) - expectedOpen(14, 1, true)).toBe(endsAt14);
});

test('土曜と日曜は、昼でもすべて時間外', async ({ page }) => {
  for (const [iso, label] of [
    ['2026-12-19T12:00:00+09:00', '土'],
    ['2026-12-20T12:00:00+09:00', '日'],
  ]) {
    await page.clock.setFixedTime(new Date(iso));
    await page.goto('/');
    await expect(page.locator('#time-status')).toHaveText(`現在: 12:00 (${label})`);
    await expect(openMarkers(page)).toHaveCount(0);
    await expect(closedMarkers(page)).toHaveCount(lunchSpots.length);
  }
});

test('マーカーを押すと、店名・ジャンル・ランチ時間・予算が出る', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-16T12:00:00+09:00'));
  await page.goto('/');
  const spot = lunchSpots[0];
  // Leaflet はマーカーを追加した順に並べる。0 番は中心の雷門、1 番が先頭の店
  await page.locator('.leaflet-marker-icon').nth(1).click({ force: true });
  const popup = page.locator('.leaflet-popup-content');
  await expect(popup).toBeVisible();
  await expect(popup.locator('h3')).toHaveText(spot.name);
  await expect(popup).toContainText(`ジャンル: ${spot.genre}`);
  await expect(popup).toContainText(`${spot.start} 〜 ${spot.end}`);
  await expect(popup).toContainText(spot.budget);
  const isOpen = toMin(spot.start) <= 12 * 60 && 12 * 60 <= toMin(spot.end);
  await expect(popup).toContainText(isOpen ? '営業中' : '時間外/定休');
});
