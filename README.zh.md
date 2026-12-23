# Inspiratio

一份全球火点的逐月记录，从 2000 年 11 月到 2026 年 10 月，把两代 NASA 卫星传感器的数据统一到同一个尺度上。

[打开网站](https://qiuxue-yee.github.io/inspiratio/) · [下载数据](#下载数据) · [English](README.md)

[![宣传片片段：直接接起来的话，2011 到 2014 年火点数跳了近六倍](docs/images/film-loop.webp)](https://qiuxue-yee.github.io/inspiratio/film/inspiratio.mp4)

*把两份记录直接接起来，火点数会跳近六倍。地球没有着火，是相机变清楚了。[看宣传片](https://qiuxue-yee.github.io/inspiratio/film/inspiratio.mp4)（1 分钟，英文）。*

## 要解决的问题

NASA 从 2000 年开始在太空数火点。2012 年以前用的是 MODIS，一个像素宽 1 km。后来有了 VIIRS，像素是 375 m，能看到更多的小火。在非洲南部，同样的火，VIIRS 记下的火点数是 Aqua 卫星上 MODIS 的 [4.8 到 5.6 倍](reports/validation.md)。

如果直接把两段记录接起来，2012 年的火看上去就像突然爆发了一样，2005 年的火季也没法和 2020 年的比较。这个项目就是去掉这个假的跳变。

![非洲南部每月的火点数。把 MODIS 的记录直接接上 VIIRS，2012 年的数字会突然变成约五倍。](reports/figures/d1-1-problem.png)

*非洲南部，对数坐标。实线是把旧传感器直接接到新传感器上，没有任何修正。虚线是旧传感器在 2012 年以后的继续记录：火没有变，变的是传感器。*

## 怎么做到的

1. **清洗。** 四颗卫星一共 5.29 亿条火点记录，质量控制后剩 4.44 亿条（[清洗报告](reports/cleaning.md)）。
2. **分格。** 按月统计每个 0.25° 格子里的火点数，一格在赤道附近约 28 km 宽。
3. **学习两者的差别。** 2014 到 2021 年，两种传感器同时在天上。一个两段式的 LightGBM 模型根据 MODIS 数据、纬度和月份，学习 VIIRS 会数到多少。第一段判断 VIIRS 会不会看到火，第二段估计有多少。它是从[有记录的 37 次实验](harmonization/experiments.csv)里选出来的。
4. **重画早期的年份。** 2013 年及以前的每个月都由模型估计。2014 年以后用 VIIRS 的真实计数，只有三个测试地区例外，那里每个月都是估计值。第一颗 VIIRS 卫星有 12 个月数据不全，这些月份用第二颗卫星（NOAA-20）换算后的计数。每个数值都标明了来源。
5. **只考一次。** 训练任何模型之前，评分规则已经[写好并冻结](docs/preregistration.md)。测试年份和测试地区的 VIIRS 数据从来没有存在开发用的电脑上。一个云端任务下载这些数据，给封存的估计值打分，而且不能再跑第二次（[考试是怎么进行的](results/README.md)）。

## 结果

误差用 MALE 表示，也就是估计值和真实值在对数尺度上的平均差距，越低越好。对照方法是简单比例法：MODIS 的计数乘以每个格子、每个月份的固定倍数。

| 测试 | 本模型 | 简单比例法 | 差别 | 出处 |
|---|---:|---:|---:|---|
| 盲测，三个训练地区，2012–2013 | 0.258 | 0.332 | 低 22% | [final-test.md](reports/final-test.md) |
| 盲测，三个从未用于训练的地区，2012–2021 | 0.644 | 0.857 | 低 25% | [final-test.md](reports/final-test.md) |
| 全球模型，验证年份 2014–2017 | 0.534 | 0.619 | 低 14% | [global-scores.md](reports/global-scores.md) |

- 假的跳变没有了。全球总数在 2013 年是 1600 万（模型估计），2014 年是 1660 万（观测）（[global-review.md](reports/global-review.md)）。
- 独立的核对也对得上。非洲南部每平方公里过火面积对应的火点数，在 2012 年前后基本不变，之前是 2.77，之后是 2.92。不做修正的话会跳约五倍（[validation.md](reports/validation.md)）。

## 已知不足

- **发布的全球数据没有做过盲测。** 盲测打分的模型只用三个地区训练：加州、阿根廷 Córdoba 和非洲南部。发布全球数据时，同一个模型用全球数据重新训练过，只有验证成绩。
- **不是每个地方都更好。** 全球模型总体比简单比例法好 14%，在 14 个地区里赢了 10 个。中美洲（CEAM）、赤道亚洲（EQAS）、南美洲北部（NHSA）和南美洲南部（SHSA）更差（[各地区成绩](reports/global-scores.md)）。
- **没见过的地方更难。** 在模型从没见过的三个地区，盲测误差是训练地区的 2.5 倍。西伯利亚中部和印度恒河平原的年总数低了 14% 到 45%（[final-test.md](reports/final-test.md)）。
- **不确定范围很宽。** 为了覆盖 90% 的验证月份，范围放大了 16.75 倍，只能当作大致范围来看（[data-interface-global.md](docs/data-interface-global.md)）。
- **2012 和 2013 年在所有地方都是估计值，** 因为这两年的 VIIRS 数据留给了考试。
- **一个火点不等于一场火。** 一场火会产生很多火点。这些数字不表示过火面积、排放量或危险程度。

## 下载数据

主表是 [`dataset_global-v1.parquet`](https://github.com/qiuxue-yee/inspiratio/releases/download/global-v1/dataset_global-v1.parquet)（201 MB）：278,192 个格子 × 312 个月，共 8680 万行。

```python
import pandas as pd
df = pd.read_parquet("dataset_global-v1.parquet", columns=["month", "est"], filters=[("region", "==", "AUST")])
print(df.groupby("month")["est"].sum())
```

这段代码需要 `pandas` 和 `pyarrow`，会打印澳大利亚和新西兰每个月的总数，不包括澳大利亚北部的测试地区，那里有单独的代码。`est` 是统一尺度后的火点数。每一列的意思见[数据接口说明](docs/data-interface.md#2-basic-units-and-fields-dataset_v1parquet)，来源和适用范围见[数据卡](docs/data-card.md)。

[完整的数据包](https://github.com/qiuxue-yee/inspiratio/releases/tag/global-v1)（1.3 GB）还有 CSV 版、各地区总数、网站用的文件、重抽样的估计值和校验码。数据的许可证是 [CC BY 4.0](LICENSE-DATA)。

## 运行

**网站**（Node 22）：

```bash
npm ci
npm run dev       # http://localhost:5173
npm test          # 科学计算、地理和异常规则的测试
npm run build     # 静态网站，输出到 dist/
```

**数据流程**（Python 3.12，用 [uv](https://docs.astral.sh/uv/)）：

```bash
uv sync
uv run pytest
uv run python -X utf8 pipeline.py list     # 列出所有步骤
uv run python -X utf8 pipeline.py all      # 从 NASA 原始文件重新生成
uv run python -X utf8 pipeline.py global   # 然后生成全球版
```

完整重跑需要约 50 GB 硬盘空间和一个免费的 [FIRMS key](https://firms.modaps.eosdis.nasa.gov/api/map_key/)。把 `.env.example` 复制成 `.env` 再填好。快捷选项 `--from-release` 只有团队能用，因为它要下载一个不公开的文件。

| 文件夹 | 内容 |
|---|---|
| [`harmonization/`](harmonization/README.md) | 下载、清洗、模型和评分的代码 |
| [`reports/`](reports/README.md)、[`results/`](results/README.md) | 报告、图和盲测记录 |
| [`docs/`](docs/README.md) | 数据卡、字段说明、决定记录、AI 的使用 |
| `config/`、`tests/`、`tools/` | 冻结的设置、测试、仓库检查（`tools/*.mjs` 属于网站） |
| `src/`、`public/`、`prep/`、`test/` | 网站、网站的数据，以及准备这些数据的脚本 |

## 我做了什么

我负责项目的数据和算法部分：记录的下载和清洗、模型、盲测、全球版，还有这个网站。我批准了三个留出地区，在评分代码冻结前审看过代码，并决定了实验预算和数据发布（[决定记录](docs/decisions/)）。

本项目与 [Team Inspiratio](https://github.com/team-inspiratio/inspiratio-space-apps-2026-challenge) 一起完成，参加 NASA Space Apps Challenge 2026，题目是 *Harmonization of MODIS and VIIRS Hot Spots*。队友把很多文档翻译成了英文。完整的参赛作品在团队仓库里。

## 许可证和来源

代码：[MIT](LICENSE)。数据：[CC BY 4.0](LICENSE-DATA)。

火点数据来自 [NASA FIRMS](https://www.earthdata.nasa.gov/firms)，过火面积来自 GFED4.1s。地图轮廓来自 Natural Earth。夜晚地球和宣传片用了 NASA 的 Blue Marble、Worldview 和 GIBS 图像，旁白是合成语音（Kokoro-82M）。放大后的底图 © Esri, HERE, Garmin，© OpenStreetMap contributors。
