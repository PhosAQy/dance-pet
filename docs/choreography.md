# 编舞设计：完整舞蹈动捕 + 按节拍选曲

桌宠使用 **整段 Mixamo 舞蹈动捕**，并按 **音乐 BPM（节奏）** 选择最合适的一支舞。

## 设计原则

1. **完整动捕**：一支舞 = 一整段 `AnimationClip`，循环整段，不拼接短手势。  
2. **节拍优先**：选曲以 song BPM 匹配为主，能量为辅。  
3. **进出场迟滞约 1 秒**。  
4. **换舞时机**：整段循环结束后，BPM/能量不匹配则换；否则约 40% 概率随机换一支（同档优先）。

## 节拍分档（tempoBand）

各舞 BPM 窗口已扩为约 **2×**，档位大幅重叠，任意常见节奏下候选池都很大；`refBPM` 仍决定加权偏好。

| 档位 | 舞蹈 | BPM 窗口（约） |
|------|------|----------------|
| slow | Rumba / Belly | 60–130 |
| mid | Twist / Silly / YMCA / Thriller / Party / Jazz | 88–155 |
| up | Hip Hop 系 / Capoeira / Arms·Snake·Step·Tut·Wave | 95–165 |
| fast | Samba / Breakdance 1990 / Uprock | 108–180 |

选曲打分：

```
score ≈ 0.65 * bpmMatch + 0.35 * energyMatch + tempoBandBonus
```

短名单取高分候选后加权随机，保证同节奏下也能换到大量不同舞。

## 内置完整舞（`npm run dances:build`）

共 **19 支舞 + 2 idle**（FBX / GLB 均可）。

| ID | 名称 | 节拍档 |
|----|------|--------|
| `dance_rumba` | Rumba | slow |
| `dance_belly` | Belly Dance | slow |
| `dance_twist` | Twist | mid |
| `dance_silly` | Silly Dancing | mid |
| `dance_ymca` | YMCA | mid |
| `dance_thriller` | Thriller Part 3 | mid |
| `dance_party` | Party Dancing | mid |
| `dance_jazz` | Jazz | mid |
| `dance_booty_hiphop` | Booty Hip Hop | up |
| `dance_hiphop` | Hip Hop | up |
| `dance_capoeira` | Capoeira | up |
| `dance_arms_hiphop` | Arms Hip Hop | up |
| `dance_snake_hiphop` | Snake Hip Hop | up |
| `dance_step_hiphop` | Step Hip Hop | up |
| `dance_tut_hiphop` | Tut Hip Hop | up |
| `dance_wave_hiphop` | Wave Hip Hop | up |
| `dance_samba` | Samba | fast |
| `dance_breakdance_1990` | Breakdance 1990 | fast |
| `dance_breakdance_uprock` | Breakdance Uprock | fast |
| `idle_breathe_01` / `idle_stand_02` | Idle | — |

## 追加更多完整舞

1. 从 [Mixamo](https://www.mixamo.com/) 下载完整舞蹈 FBX（Without Skin），或准备 Mixamo 骨骼的 GLB  
2. 在 `scripts/dance-source-map.json` 登记，填好 `tempoBand` / `bpmMin` / `bpmMax` / `refBPM`  
3. 运行：

```bash
npm run dances:build
```

## 相关文件

- `scripts/dance-source-map.json`
- `src/renderer/src/runtime/dances.ts` — BPM 打分选曲  
- `src/renderer/src/runtime/ChoreoEngine.ts` — 整段循环 + 循环后换舞  
- `src/renderer/src/runtime/clipLibrary.ts` — 生成结果  
