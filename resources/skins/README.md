# 皮肤目录

将可再分发的 `.vrm` 模型放在此目录，托盘「换肤」菜单会自动列出。

## 随包皮肤

| 文件 | 显示名 | 许可 |
|------|--------|------|
| `cryptovoxels.vrm` | cryptovoxels | CC0（VRoid 示例，见 [LICENSE](LICENSE)） |

## 路径优先级

1. **默认模型**：`resources/models/default.vrm`（启动时首选，托盘显示为「默认模型」）
2. **随包皮肤**：`resources/skins/*.vrm`（本目录）
3. **用户导入**：`~/Library/Application Support/dance-pet/skins/`（macOS）或 `%APPDATA%/dance-pet/skins/`（Windows）

## 获取模型

```bash
npm run fetch:vrm
```

请使用 VRoid Studio 自制或已获授权的可再分发模型；第三方版权模型请仅本地导入，勿随应用分发。
