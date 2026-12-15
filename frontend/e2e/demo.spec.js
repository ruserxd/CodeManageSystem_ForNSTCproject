import { expect } from '@playwright/test';
import {
	clickDemoLoginButton,
	demoLogin,
	fetchDemoData,
	normalizeDemoData,
	postDemoLogin,
	test
} from './helpers/demoData';

// 唯讀測試用的參數都指向不存在的東西：就算權限設定壞掉，也不會真的 clone 或刪除資料
const NOT_EXIST_PROJECT = '__e2e_not_exist__';
const NOT_EXIST_REPO = 'https://example.invalid/e2e/not-exist.git';

test.describe('訪客入口', () => {
	test('登入頁按「訪客體驗」進入唯讀的使用者頁', async ({ page }) => {
		await page.goto('/Login');
		await clickDemoLoginButton(page, '訪客體驗');

		await expect(page).toHaveURL(/\/UserPage$/);
		await expect(page.getByText('訪客模式（唯讀）')).toBeVisible();
		await expect(page.locator('a[href^="/ShowMethodDiff/"]').first()).toBeVisible();
		// 訪客不能 clone，所以不顯示輸入 repo URL 的表單
		await expect(page.getByPlaceholder('GitHub repository url')).toHaveCount(0);
		expect(await page.evaluate(() => localStorage.getItem('token'))).toBeTruthy();
	});

	test('首頁按「以訪客身分試用」進入唯讀的使用者頁', async ({ page }) => {
		await page.goto('/');
		await clickDemoLoginButton(page, '以訪客身分試用');

		await expect(page).toHaveURL(/\/UserPage$/);
		await expect(page.getByText('訪客模式（唯讀）')).toBeVisible();
	});
});

test.describe('訪客 API', () => {
	test('demo-login 回傳 DEMO 角色的 token，且不含密碼', async ({ request }) => {
		const response = await postDemoLogin(request);
		expect(response.status()).toBe(200);

		const body = await response.json();
		expect(body.success).toBe(true);
		expect(body.token).toBeTruthy();
		expect(body.myUser.userAuthority).toBe('DEMO');
		expect(body.myUser).not.toHaveProperty('userPassword');
	});

	test('訪客呼叫會寫入資料的端點一律 403', async ({ request, demoToken }) => {
		const headers = { Authorization: `Bearer ${demoToken}` };

		const calls = [
			[
				'POST /api/fetch-repo',
				request.post('/api/fetch-repo', {
					headers,
					params: { url: NOT_EXIST_REPO, commitId: 'HEAD' }
				})
			],
			[
				'POST /api/get-method-diff-temporary',
				request.post('/api/get-method-diff-temporary', {
					headers,
					params: { url: NOT_EXIST_REPO, commitId: 'HEAD' }
				})
			],
			// pullProject 對不存在的專案本來就會因擁有權檢查回 403，這一項只是附帶檢查；
			// 改用 demo 帳號真的擁有的專案雖能區分，但權限失效時會真的 pull，所以不採用
			[
				'GET /api/pullProject',
				request.get('/api/pullProject', { headers, params: { projectName: NOT_EXIST_PROJECT } })
			],
			[
				'GET /api/deleteData',
				request.get('/api/deleteData', { headers, params: { projectName: NOT_EXIST_PROJECT } })
			]
		];
		for (const [name, call] of calls) {
			expect((await call).status(), name).toBe(403);
		}
	});
});

test.describe('訪客瀏覽方法歷程', () => {
	test('選擇方法後顯示的 diff 與 API 回傳的 commit 一致', async ({ page, request, demoToken }) => {
		// 先從 API 挑一個有 diff、而且名稱在專案內唯一的方法，避免下拉選單出現同名選項
		const [project] = await fetchDemoData(request, demoToken);
		// 先依路徑與名稱排序再挑，讓挑到哪個方法不受 API 回傳順序影響（後端查詢沒有 ORDER BY）
		const methods = [...project.files]
			.sort((a, b) => a.filePath.localeCompare(b.filePath))
			.flatMap((file) =>
				[...file.methods].sort((a, b) => a.methodName.localeCompare(b.methodName))
			);
		const target = methods.find(
			(m) =>
				m.diffs.length > 0 &&
				methods.filter((other) => other.methodName === m.methodName).length === 1
		);
		expect(target, '範例專案中找不到可測試的方法').toBeTruthy();

		await page.goto('/Login');
		await clickDemoLoginButton(page, '訪客體驗');
		await page.locator(`a[href="/ShowMethodDiff/${project.projectName}"]`).click();

		await page.getByRole('combobox').fill(target.methodName);
		const diffResponse = page.waitForResponse((res) =>
			res.url().includes('/api/getDiffInfoByMethod')
		);
		// 用完全相同的 title 比對：子字串比對會讓 Shop(String) 同時對到 CarShop(String)
		await page
			.locator('.ant-select-dropdown')
			.getByTitle(target.methodName, { exact: true })
			.click();
		const shownDiffs = await (await diffResponse).json();

		expect(shownDiffs.map((d) => d.headRevstr)).toEqual(target.diffs.map((d) => d.headRevstr));
		for (const diff of shownDiffs) {
			const firstLine = diff.commitMessage.split('\n')[0].trim();
			await expect(page.getByText(firstLine).first()).toBeVisible();
		}
	});
});

test.describe('訪客資料每次都一樣', () => {
	test('正規化後不含資料庫自動編號，且結果與原始資料的順序無關', async ({ request, demoToken }) => {
		const raw = await fetchDemoData(request, demoToken);
		const normalized = normalizeDemoData(raw);

		expect(JSON.stringify(normalized)).not.toMatch(/"(projectId|filesId|methodId|diffInfoId)"/);

		// 把每一層陣列都反轉，模擬資料庫回傳順序不同的情況
		const reversed = structuredClone(raw)
			.reverse()
			.map((p) => ({
				...p,
				files: p.files.reverse().map((f) => ({
					...f,
					methods: f.methods.reverse().map((m) => ({ ...m, diffs: m.diffs.reverse() }))
				}))
			}));
		expect(normalizeDemoData(reversed)).toEqual(normalized);
	});

	test('兩個獨立的訪客 session 同時看到相同的資料', async ({
		request,
		playwright,
		baseURL,
		demoToken
	}) => {
		// 第二個 session 用獨立的 request context 重新登入，拿到另一個 token
		const otherSession = await playwright.request.newContext({ baseURL });
		try {
			const otherToken = await demoLogin(otherSession);
			const [first, second] = await Promise.all([
				fetchDemoData(request, demoToken),
				fetchDemoData(otherSession, otherToken)
			]);
			expect(normalizeDemoData(second)).toEqual(normalizeDemoData(first));
		} finally {
			await otherSession.dispose();
		}
	});

	test('與存在 repo 的基準快照一致', async ({ request, demoToken }) => {
		const normalized = normalizeDemoData(await fetchDemoData(request, demoToken));
		// 第一次執行或資料「應該」改變時，用 yarn test:e2e --update-snapshots 更新基準
		expect(JSON.stringify(normalized, null, 2)).toMatchSnapshot('demo-data.json');
	});
});
