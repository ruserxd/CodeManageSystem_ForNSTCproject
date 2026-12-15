import { defineConfig, devices } from '@playwright/test';

/**
 * E2E 測試設定
 *
 * 測試直接對「已經啟動的整套服務」執行（nginx → frontend / backend → MySQL），
 * 不會自己啟動伺服器。預設打本機 compose 的 nginx（http://localhost），
 * 要測其他環境時用 E2E_BASE_URL 指定（必須是會把 /api 轉給後端的位址，例如 nginx）。
 * 注意：Vite 開發伺服器（port 3000）沒有 /api proxy，不能拿來當 E2E_BASE_URL。
 */
export default defineConfig({
	testDir: './e2e',
	// 共用同一個 demo 帳號、同一個資料庫，不需要也不適合平行跑太多
	fullyParallel: false,
	workers: 1,
	retries: 0,
	// 被 nginx 限速時會等待後重試（e2e/helpers/demoData.js），單一測試可能超過預設的 30 秒
	timeout: 90_000,
	reporter: 'list',
	// 快照檔名不帶作業系統後綴：資料快照是 JSON，跟平台無關，macOS 與 Linux CI 要共用同一份基準
	snapshotPathTemplate: '{testDir}/__snapshots__/{testFileName}/{arg}{ext}',
	use: {
		baseURL: process.env.E2E_BASE_URL ?? 'http://localhost',
		trace: 'retain-on-failure'
	},
	projects: [
		{
			name: 'chromium',
			use: { ...devices['Desktop Chrome'] }
		}
	]
});
