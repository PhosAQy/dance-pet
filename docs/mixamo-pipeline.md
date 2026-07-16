# Mixamo → VRM 舞步管线

构建期将 Mixamo FBX 重定向为 VRM 人形骨骼 `AnimationClip`，运行时零重定向开销；缺失资产自动回退程序化占位动画。

## 目录约定

```
resources/
  models/
    reference.vrm              # 重定向参考 VRM（pixiv/three-vrm 示例，MIT）
  clips/
    source/fbx/                # 下载的原始 Mixamo FBX（git 可选忽略大文件）
    source-manifest.json       # FBX 来源与许可证
    retargeted/*.json          # 构建期产物：THREE.AnimationClip JSON
    retargeted/manifest.json   # 重定向统计与元数据
    library.json               # 与 manifest 同构（可选导出）
scripts/
  clip-source-map.json         # 42 段 clip id → FBX URL 映射
  download-mixamo-samples.mjs  # 拉取公开 FBX + reference VRM
  retarget-mixamo.mjs          # 批量重定向
  lib/mixamoRetarget.mjs       # three-vrm humanoidAnimation 重定向逻辑
src/renderer/src/runtime/
  clipLibrary.ts               # 42 条 ClipMeta + RETARGETED_CLIP_IDS
  clipLoader.ts                # 优先加载 retargeted，失败回退 procedural
  proceduralClips.ts           # 程序化 fallback
```

## 快速开始

```bash
# 1. 下载公开样本 FBX（无需 Mixamo 登录）+ 参考 VRM
npm run clips:download

# 2. 重定向为 VRM 骨骼动画 JSON，并更新 clipLibrary.ts 中的 RETARGETED_CLIP_IDS
npm run clips:retarget

# 或一步完成
npm run clips:build
```

单段重定向：

```bash
node scripts/retarget-mixamo.mjs --id groove_sway_01
```

## 资产来源（首发样本）

| 仓库 | 许可说明 |
|------|----------|
| [nirholas/three.ws](https://github.com/nirholas/three.ws) | 开源 demo 内嵌 Mixamo FBX |
| [saori-eth/vrm-animation-example](https://github.com/saori-eth/vrm-animation-example) | MIT 示例 |
| [mrdoob/three.js examples](https://github.com/mrdoob/three.js/tree/dev/examples/models/fbx) | three.js 示例资产 |
| [brunoimbrizi/tutorial-threejs-mixamo](https://github.com/brunoimbrizi/tutorial-threejs-mixamo) | MIT 教程 |
| [Gibson-Joseph/demo-avatar](https://github.com/Gibson-Joseph/demo-avatar) | demo 项目内嵌 FBX |
| [pixiv/three-vrm](https://github.com/pixiv/three-vrm) | 参考 VRM 模型（MIT） |

动画内容本身来自 **Adobe Mixamo**，按 [Mixamo 条款](https://www.mixamo.com/faq) 在应用内使用。完整映射见 `scripts/clip-source-map.json` 与 `resources/clips/source-manifest.json`。

## 接入自有 Mixamo 动画

1. 登录 [Mixamo](https://www.mixamo.com/)，下载舞蹈 FBX（**Without Skin**，T-Pose 一致）。
2. 放入 `resources/clips/source/fbx/`，命名 `{clipId}__YourAnim.fbx`。
3. 在 `scripts/clip-source-map.json` 增加 `{ clipId, file, source, license }`。
4. 运行 `npm run clips:retarget`。

## 重定向原理

沿用 `@pixiv/three-vrm` [humanoidAnimation 示例](https://github.com/pixiv/three-vrm/tree/dev/packages/three-vrm/examples/humanoidAnimation)：

- `mixamoVRMRigMap`：Mixamo 骨骼名 → VRM Humanoid 名
- 四元数轨道按 rest pose 变换到 VRM `normalized` 骨骼
- 位移轨道按髋部高度比例缩放

也可换用 [`vrm-mixamo-retarget`](https://github.com/saori-eth/vrm-mixamo-retargeter) 等库，产物格式保持一致（`AnimationClip.toJSON()`）。

## 元数据标注

每段舞在 `ClipMeta` 中标注：

| 字段 | 说明 |
|------|------|
| `tags` | idle / groove / hype / accent / transition |
| `energyMin/Max` | 编舞引擎选池能量区间 |
| `refBPM` | 动作设计参考 BPM，用于 `timeScale` 限幅 |
| `durationBeats` | 小节内拍数，用于小节边界换段 |
| `styles` | hiphop / house / silly 等风格标签 |
| `assetKey` | `retargeted:{id}` 或 `proc:{tag}:{variant}` |

首发目标 **40+ 段**：`clipLibrary.ts` 生成 **42** 条元数据；`RETARGETED_CLIP_IDS` 列出已有真实资产的 id。

## 运行时

```typescript
import { CLIP_LIBRARY } from './runtime/clipLibrary'
import { registerClipLibrary } from './runtime/clipLoader'

const stats = registerClipLibrary(player, CLIP_LIBRARY)
// retargeted JSON 经 Vite import.meta.glob 打入 renderer 包
```

`clipLoader` 逻辑：

1. `import.meta.glob('resources/clips/retargeted/*.json')` 解析为 `THREE.AnimationClip`
2. 命中 `meta.id` → 使用重定向资产
3. 缺失 → `createProceduralClip()` fallback

## 许可证

- **Mixamo 动画**：按 Adobe 条款在应用内使用；首发样本来自上述开源 demo 仓库。
- **参考 VRM**：pixiv/three-vrm 示例模型（MIT）；随包默认皮肤请用 VRoid Studio **自制**。
- **用户导入 VRM**：由用户自行承担授权；应用不随包分发第三方模型。
