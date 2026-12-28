# 自動啟動網頁預覽伺服器規範

每次開啟本專案或展開新對話時，網頁預覽伺服器（Next.js Dev Server，`http://localhost:3000`）會透過以下機制自動啟動：
- Antigravity 生命週期 Hook：`.agents/hooks.json`（`SessionStart` 自動執行 `scripts/start-preview-server.ps1 -HookMode`）
- IDE 開啟資料夾自動任務：`.vscode/tasks.json`（`runOn: folderOpen`）

若在 Windows PowerShell 中需手動重啟預覽伺服器，請勿直接執行 POSIX 格式的 `npm run dev`，請改用：
```powershell
$env:NODE_OPTIONS='--max-old-space-size=2048'; npx next dev -H 0.0.0.0 -p 3000
```
或直接執行：
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-preview-server.ps1
```
