import { test as base, expect } from '@playwright/test';

// nginx 對 /api/demo-login 限速：每個 IP 15 次／分、瞬間最多 6 次，超過回 429（nginx/nginx.conf）
const RATE_LIMIT_RETRIES = 6;
const RATE_LIMIT_WAIT_MS = 5_000;

/**
 * 呼叫 POST /api/demo-login，被限速（429）時等待後重試，回傳最後一次的回應
 */
export async function postDemoLogin(request) {
	for (let attempt = 0; ; attempt++) {
		const response = await request.post('/api/demo-login');
		if (response.status() !== 429 || attempt >= RATE_LIMIT_RETRIES) {
			return response;
		}
		await new Promise((resolve) => setTimeout(resolve, RATE_LIMIT_WAIT_MS));
	}
}

/**
 * 以訪客身分登入，回傳 token（直接打 API，不經過畫面）
 */
export async function demoLogin(request) {
	const response = await postDemoLogin(request);
	expect(response.status()).toBe(200);
	const body = await response.json();
	expect(body.success).toBe(true);
	return body.token;
}

/**
 * 在畫面上按訪客登入的按鈕；被限速（429）時等待後再按一次，就像使用者會做的那樣
 */
export async function clickDemoLoginButton(page, buttonName) {
	for (let attempt = 0; ; attempt++) {
		const loginResponse = page.waitForResponse((res) => res.url().includes('/api/demo-login'));
		await page.getByRole('button', { name: buttonName }).click();
		const status = (await loginResponse).status();
		if (status === 429 && attempt < RATE_LIMIT_RETRIES) {
			await page.waitForTimeout(RATE_LIMIT_WAIT_MS);
			continue;
		}
		expect(status, '訪客登入 API').toBe(200);
		return;
	}
}

/**
 * 整次執行共用一個訪客 token（worker 範圍的 fixture），避免每個測試都登入一次而被限速
 */
export const test = base.extend({
	demoToken: [
		async ({ playwright }, use, workerInfo) => {
			const request = await playwright.request.newContext({
				baseURL: workerInfo.project.use.baseURL
			});
			await use(await demoLogin(request));
			await request.dispose();
		},
		{ scope: 'worker', timeout: 60_000 }
	]
});

/**
 * 抓出訪客看得到的全部資料：專案 → 檔案 → 方法 → 每個方法的 diff
 * 回傳的是 API 的原始資料（含資料庫自動編號），比較前要先經過 normalizeDemoData
 */
export async function fetchDemoData(request, token) {
	const headers = { Authorization: `Bearer ${token}` };
	const getJson = async (url, params) => {
		const response = await request.get(url, { headers, params });
		expect(response.status(), `${url} ${JSON.stringify(params ?? {})}`).toBe(200);
		return response.json();
	};

	const projectNames = await getJson('/api/getProjectNames');
	const projects = [];
	for (const projectName of projectNames) {
		const structure = await getJson('/api/getProjectStructure', { projectName });
		for (const file of structure.files) {
			for (const method of file.methods) {
				method.diffs = await getJson('/api/getDiffInfoByMethod', { methodId: method.methodId });
			}
		}
		projects.push(structure);
	}
	return projects;
}

/**
 * 把原始資料轉成「只留下分析結果本身」的形式，讓不同次登入、不同次重建資料庫都能比較
 *
 * 輸入（fetchDemoData 的回傳值）：
 * [{ projectId, projectName, headRevstr,
 *    files: [{ filesId, fileName, filePath,
 *      methods: [{ methodId, methodName, diffCount,
 *        diffs: [{ diffInfoId, author, authorEmail, commitMessage, commitTime, diffCode, headRevstr }] }] }] }]
 */
export function normalizeDemoData(projects) {
	// 只保留分析結果本身；不保留：
	// - projectId / filesId / methodId / diffInfoId：資料庫自動編號，重建資料庫就會變
	// - authorEmail：快照會 commit 進公開 repo，不需要記錄 email
	// 保留 diffCount（與 diffs 數量重複），用來同時守住 #179（diffCount 永遠是 0）
	const byText = (key) => (a, b) => a[key].localeCompare(b[key]);
	const firstSha = (method) => [...method.diffs].map((d) => d.headRevstr).sort()[0] ?? '';
	// 後端查詢檔案、方法時沒有 ORDER BY，所以每一層都自己排序；sort 會改原陣列，先複製
	return [...projects].sort(byText('projectName')).map((project) => ({
		projectName: project.projectName,
		headRevstr: project.headRevstr,
		files: [...project.files].sort(byText('filePath')).map((file) => ({
			fileName: file.fileName,
			filePath: file.filePath,
			// 同名方法（例如兩個檔案都有 addCar）只在各自的檔案內排序，不會互相混淆
			// 同一檔案內若有完全同名的方法（例如內部類別），再以 diff SHA 中字典序最小者固定順序
			methods: [...file.methods]
				.sort(
					(a, b) =>
						a.methodName.localeCompare(b.methodName) || firstSha(a).localeCompare(firstSha(b))
				)
				.map((method) => ({
					methodName: method.methodName,
					diffCount: method.diffCount,
					// 與 API 相同：新的 commit 在前；同一時間的 commit 再依 SHA 固定順序
					diffs: [...method.diffs]
						.sort(
							(a, b) =>
								b.commitTime.localeCompare(a.commitTime) || a.headRevstr.localeCompare(b.headRevstr)
						)
						.map((diff) => ({
							headRevstr: diff.headRevstr,
							commitTime: diff.commitTime,
							author: diff.author,
							commitMessage: diff.commitMessage,
							diffCode: diff.diffCode
						}))
				}))
		}))
	}));
}
