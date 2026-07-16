# DancePet — 桌宠跟拍

Electron 透明置顶桌宠 + three-vrm 角色 + 音频门控跟拍编舞。

## 要求

- Node.js ≥ 20
- macOS 13.2+ / Windows 10 1809+（环回采集）
- 环回强跟拍需授予**屏幕录制/系统音频**权限（macOS 设置 → 隐私）

## 安装与运行

```bash
cd /Users/phosa/data/project/moyu/dance
npm install
npm run dev
```

验证：

```bash
npm run typecheck
npm run build
npm run test
```

## 托盘功能

| 菜单项 | 说明 |
|--------|------|
| 跟拍模式 | **强跟拍** / **弱跟拍** / **演示** |
| 隐私与设置 | 本地隐私说明、全屏避让、自启、自动更新开关 |
| 检查更新 | 打包版 + publish URL 配置后可用 |
| 换肤 / 导入 VRM | 热切换模型 |
| 大小 | 托盘或右键面板滑块，**10%–180%**（以中心为锚点缩放，角色不位移） |
| 显示 / 隐藏 / 退出 | 隐藏时暂停渲染（0 fps） |

## 功耗与全屏

- 跳舞：**30 fps** 上限（`RenderLoop`）
- idle 可见：**15 fps**
- 隐藏 / 全屏避让：**暂停 rAF**，停止 WebGL 渲染
- macOS：AppleScript 检测前台窗口是否铺满桌面
- Windows：`build/scripts/detect-win-fullscreen.ps1`（user32 + 主屏 bounds）
- 测试隐藏路径：`PET_FORCE_FULLSCREEN=1 npm run dev`

## 打包与签名

```bash
npm run dist          # 有证书时签名
npm run dist:unsigned # 无证书，跳过 CSC 自动发现
npm run pack          # 仅目录输出，便于本地试跑
```

### macOS 公证（占位，需 Apple 开发者账号）

构建前设置环境变量：

| 变量 | 说明 |
|------|------|
| `CSC_LINK` / `CSC_KEY_PASSWORD` | Developer ID Application 证书 (.p12) |
| `APPLE_ID` | Apple ID 邮箱 |
| `APPLE_APP_SPECIFIC_PASSWORD` | 应用专用密码 |
| `APPLE_TEAM_ID` | Team ID（`electron-builder.yml` → `mac.notarize.teamId`） |

`electron-builder.yml` 已启用 `hardenedRuntime` + `build/entitlements.mac.plist`。无上述变量时仍可用 `dist:unsigned` 产出未签名 `.app` / `.dmg`。

### 自动更新

1. 修改 `electron-builder.yml` 中 `publish.url` 为真实 generic 服务器（需 `latest.yml` + 安装包）
2. 设置页或默认 `autoUpdate: true`
3. 开发/CI 禁用：`PET_DISABLE_UPDATER=1`
4. 代码入口：`src/main/updater.ts`（启动 8s 后静默检查；托盘可手动检查）

## 隐私

- 音频**仅在内存中**实时分析，不落盘、不上传
- 设置页（托盘 → 隐私与设置）明示上述策略与跟拍模式说明
- macOS `NSAudioCaptureUsageDescription` 见 `electron-builder.yml`

## 验收

手测矩阵：[docs/a14-acceptance.md](docs/a14-acceptance.md)（EDM / 流行 / 古典 / lo-fi / 说唱 / 播客 / 静音）

自动化：`npm run test`（编舞阈值 / 迟滞 / 完整舞选曲）

## 编舞原则

连贯性优先于踩点：播歌约 **1 秒**后起舞；跳舞为 **Mixamo 完整动捕**，按 **BPM 分档 + 随机** 选曲。详见 [docs/choreography.md](docs/choreography.md)。构建：`npm run dances:build`。

## 项目结构（shell / ops）

```
src/main/
  fullscreen.ts      # 全屏检测（macOS + Win PowerShell）
  updater.ts         # electron-updater
  settingsWindow.ts  # 设置窗
  crashGuard.ts      # 渲染崩溃重建
  settings.ts        # 持久化 + 开机自启
src/renderer/src/runtime/
  renderLoop.ts      # 30 / 15 / paused fps
build/
  entitlements.mac.plist
  scripts/detect-win-fullscreen.ps1
docs/a14-acceptance.md
```

## 舞步库（完整动捕）

- **完整舞蹈动捕**：`clipLibrary.ts`（Samba / Hip Hop / Rumba / Twist / YMCA 等整段）
- **构建**：`npm run dances:build`
- **播放**：编舞引擎整段循环，不拼接短手势
- 说明：[docs/choreography.md](docs/choreography.md)

## 媒体探测与跟拍

| 平台 | 后端 | 说明 |
|------|------|------|
| macOS | **MediaRemote adapter** | `src/main/media/mediaremote/`（perl + framework）；或 Homebrew `media-control`；启动时 `test` 自检 |
| macOS 降级 | **AppleScript** | Music / Spotify / VLC / IINA / Podcasts |
| Windows | **SMTC** | PowerShell + `GlobalSystemMediaTransportControlsSessionManager` |
| 音频特征 | **AudioWorklet** | `feature-processor.worklet.ts` 内 spectral flux；主线程 `BeatTracker`（onset + comb BPM） |

- 门控：`playing` 启环回强分析，停播约 3s 停采集；**idle↔跳舞由编舞迟滞（约 5s）决定**，见 [docs/choreography.md](docs/choreography.md)
- 开发机无 framework 时：`brew tap ungive/media-control && brew install media-control`，或设置 `PET_MEDIAREMOTE_DIR`
- 状态栏示例：`▶ Music | loopback | mediaremote`

## 已知限制

| 项目 | 状态 |
|------|------|
| macOS MediaRemote | 依赖 bundled / Homebrew adapter；macOS 大版本更新可能需重装 `media-control` 或更新 framework |
| macOS 全屏检测 | 启发式，部分全屏 Space 可能漏检 |
| Windows 全屏检测 | 依赖 PowerShell + 主屏 bounds，多屏边缘情况需手测 |
| publish URL | 占位 `https://releases.example.com/dance-pet/`，发布前必改 |
| Mixamo 动捕 | 首发样本来自开源 demo 仓库；未覆盖 id 仍用程序化占位，见 manifest.json |
