# 完整舞蹈动捕（宽 BPM + 随机）

各舞 `bpmMin`/`bpmMax` 约为原先 **2 倍宽度**，档位重叠，任意常见节奏下都有大量可选素材。当前内置 **19 支完整舞**。

```bash
npm run dances:build
```

| 档位 | 舞蹈 | BPM 约 |
|------|------|--------|
| slow | Rumba / Belly | 60–130 |
| mid | Twist / Silly / YMCA / Thriller / Party / Jazz | 88–155 |
| up | Hip Hop 系 / Capoeira / Arms·Snake·Step·Tut·Wave | 95–165 |
| fast | Samba / Breakdance | 108–180 |

选曲：宽窗口内按接近 `refBPM` 加权，再随机；整段循环后常换下一支。
