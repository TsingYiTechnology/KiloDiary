# KiloDiary 体脂估算算法 v2

状态：已于 2026-12-29 作为 [v1.2.0](https://github.com/TsingYiTechnology/KiloDiary/releases/tag/v1.2.0) 正式发布（versionName 1.2.0 / versionCode 4）。算法版本为 kilo-bodyfat-2.0.0，公式族版本为 kilo-bf-formulas-2.0.0，参数集版本为 kilo-bf-params-2026-12-29-a（参数指纹见运行时 PARAM_HASH）。旧三公式函数原样保留以兼容旧 API；旧四线曲线已从趋势页移除，新版只显示 v2 曲线。本版同时收紧了可信度口径并移除各指标卡下方小字。

注意：本文所有阈值和权重是工程初值，用于回测与进一步研究，不是医学标准或已获临床验证的个人预测规则。

## 1. 先做现状审查

- 应用是离线 WebView，页面共用一个 window.Kilo 命名空间；数据在 localStorage 的 v2 紧凑结构，备份为 schema 2 JSON。
- 原 state.records 是「每天一条、同日覆盖、编辑可变」的日记录；bodyFat、BMI、身高、腰围混在同一条里。它不能满足独立指标时间戳、同日多测、原始记录不可变。
- 原体脂实现只有 K.bodyFatFromValues 的三种 v1 公式：BMI 换算法、腰围法、腰围瘦身公式。原仓库和分支中没有需求列出的 rfmp_12_14 / rfm_15_17 / transition_17 / adult_male / adult_female 标识或实现，因此本轮将其作为新的公式族实现，未冒称它们是旧代码。
- 原趋势页用全部记录做双向插值补点，没有未来数据边界、个体校准、可信度或算法版本。
- 原「体脂率曲线与估算」卡（bodyFatEstimateCard）与旧三公式/手动四条曲线已从趋势页删除。页面只保留「体脂率估算」卡（`#bodyFatV2Card`），不再显示「新版体脂估算」「异步时序 v2」、身高/腰围/体重输入 source pills、legend 与底部小字。`#bodyFatV2Chart` 显示连续 v2 曲线：逐点优先采用实际因果 estimate 结果；某日期实际输入不足时，为与身高/BMI/腰围曲线保持同样的连续视觉，使用这三项指标的插值输入（与其他曲线相同的 interpolatedValue）调用同一公式/评估逻辑补点。补点事件仅在临时数组中，不写入 K.measurements，不用于当前摘要的 confidence 或 backtest；返回点的 confidence 仍取实际因果评估（无实际评估则 insufficient），inputState=interpolated_display。API estimate/backtest 仍禁止未来泄漏。旧 bodyfatInputSeries / bodyFatEstimateSeries / bodyFatCombinedCard 已删除。

## 2. 三层数据

### 原始测量层

原始测量不塞进 state.records，而是保存在独立 localStorage key kilodiary.measurements.v1：

    { v: 1, token: stateToken, events: [...] }

事件只追加，不原地改。支持四类事件：

- measurement：{ id, kind:'measurement', metric, value, date, time, measuredAt, source, method, quality, note, recordId, createdAt }
- correction：引用 supersedes 指向被更正事件；旧事件仍在 events 中，只是不再出现在 active 视图。
- retraction：引用 targetId 撤销一条测量；旧事件仍在 events 中。
- flag：引用 targetId 追加质量状态；不改旧事件。

metric 仅允许 height / waist / weight；value 验证：体重 30–300 kg、腰围 30–300 cm、身高 80–250 cm。date 是 YYYY-MM-DD，time 是 HH:mm 或 null（未知时间不伪造时刻）。每次追加都保留来源 source、录入方式 method、质量 quality。

旧 state.records 首次加载时自动迁移成逐指标 measurement（id 前缀 legacy-、source=legacy_daily_record、method=legacy_record_migration、quality=reported）；有 time 则保留，无 time 则 null。旧日记录、旧备份和旧三公式不改。state.records 现在是每日展示投影；删除/修改投影时向账本追加 retraction / correction，不覆盖账本原件。账本另存一个状态令牌，令牌不一致时由当前日记录重建，避免换状态后串用旧账本。

### 日常统计层

每个指标独立按日历日期聚合（dailyAggregates）：日期、次数、中位数（日代表值）、均值（仅辅助）、最小值、最大值、MAD、首次/末次测量时间、有效数、异常数、原始事件 id。默认中位数。若同一天至少 3 条，按 max(3×1.4826×MAD, 指标下限) 标出离群数，但保留全部原值且不用它们删数据。

同一天多测可在记录面板点「再测一次」：它为原日期打开空白追加表单，保存只追加账本测量，不改当天的旧记录投影。界面仍以每天一条日记录显示；引擎的输入日代表值改为同日中位数。备份含完整测量事件；旧备份没有 measurements 时按原 records 迁移。

### 长期趋势层

- 按指标独立序列，绝不要求同一天测量。
- 窗口 7 / 30 / 90 天：中位数、变化量、变化率、Theil–Sen 稳健斜率、MAD、有效日期数、原始次数、覆盖天数与 reliable 标记。
- 窗口不可靠条件：少于 3 个日期、跨度或覆盖不足；不可靠时报告 null / reliable=false，不强行给出可靠趋势。
- 派生特征：BMI、WHtR、腰围体重比、体重/腰围的变化率与联合变化模式（weight_up_waist_up、weight_down_waist_down、weight_up_waist_stable、weight_stable_waist_down、weight_waist_direction_mismatch 等）。这些只作质量/趋势描述，不转换为固定体脂增减值，也不推断肌肉或脂肪变化。

## 3. 时间对齐、缺失推算和防泄漏

每个目标日期都分别取身高、腰围、体重各自有效记录，记录 measured_at、age_days、来源、「是否趋势推算」和方法。

- 目标日有当日测量：使用当日中位数，source=measured，estimated=false。
- 目标日缺测：只用目标日之前的历史。默认用带时限的最近值（carried_forward）；若近 30 天内至少有 3 个日期且跨度 >=7 天，可用 Theil–Sen 斜率做阻尼趋势外推（trend_extrapolation）：指数阻尼、按指标限制日漂移上限和最大外推天数。所有推算都 estimated=true，标注 age_days 与方法，绝不标记 measured。
- 各指标的时效上限不同：体重 30 天；腰围 60 天；身高在 <25 岁 365 天；成年人只有最近身高稳定（最近两条差 <=1 cm）才允许延长到 1825 天。超过上限视为 unavailable，不猜。
- forwardValue 永远只使用日期 <= 目标日的记录。历史重建使用同一规则，因此目标日之后加入测量/参考点不会改变过去估计（纯测试逐字节比较通过）。
- interpolateValue 是明确的回顾性描述工具：有前后括号点且间隔在边界内才做线性插值，source=interpolated，并带 warning retrospective_interpolation_uses_future_bracketing_point。它不用于 estimate 或滚动回测。
- 目标日无任何当日实测但存在可用历史估算时，input_state=E；当日三项全实测为 A，身高+腰围实测而体重缺为 B，腰围缺为 C，其余为 D。这个状态只是可追溯的输入质量汇总，不改变公式条件。

## 4. 年龄与公式

年龄用 UTC 日历日期与生日精确计算：completedYears、age-year 内的 fraction、ageYears = completedYears + fraction。分段按 ageYears 阈值，不使用浮点相等判断；2 月 29 日生日在非闰年以该月最后一天为周年。年龄 <12 或 >120、未知生日或未知性别不给估算。

| formula_id | 年龄 | 性别 | 定义 | 必需输入 |
| --- | --- | --- | --- | --- |
| rfmp_12_14 | 12–14 | 男 / 女 | 74 − 22×height/waist + 5×sex（男0女1） | 年龄、性别、身高、腰围；不需要体重 |
| rfm_15_17 | 15–16 | 男 / 女 | 64 − 20×height/waist + 12×female | 年龄、性别、身高、腰围；不需要体重 |
| transition_17 | 17–<18 | 男 / 女 | (1−λ)×teenRFM + λ×adult；λ=0.5+0.5×(ageYears−17)；成人部分才加年龄修正 | 男：年龄/性别/身高/腰围；女：另需体重 |
| adult_male | ≥18 男 | 男 | 10.14 + 0.52×waist − 0.16×height + ageAdj | 年龄、性别、身高、腰围；不需要体重 |
| adult_female | ≥18 女 | 女 | 0.65×base1 + 0.35×base2 + ageAdj；base1=5.76+0.666×BMI+0.180×waist；base2=28.33+0.52×waist−0.19×height；BMI=weight/(height/100)^2 | 年龄、性别、身高、腰围、体重 |

成人年龄修正：18–29 −0.5；30–39 0；40–49 +0.3；50–59 +0.6；60+ +1.0。只用于 adult_male / adult_female 以及 transition 的成人部分，青少年 RFM 不套用。

女性成人缺体重时：formulaValue 返回 ok=false、missing=['weight']，estimate 返回 estimated=false、bf_percent=null、reason='formula_requires_missing_input:weight'，绝不拿 base2 当完整替代；transition 女性同样要求体重。transition 的 λ 是工程平滑，不是已证实的生理过渡规律。

公式原始输出/结果受 [3,75] 生理保护边界限制；超出时会 clamped=true / warnings，并保留 raw_bf_unrounded 供审计。身高完全无记录时可选 profile.height 作为 profile_baseline，明确标记 estimated=true、quality=profile_input，不算实测。

使用旧三公式（BMI 换算法、腰围法、腰围瘦身公式）的 K.bodyFatFromValues / K.estimateBodyFat 未改，只保留函数级 API 兼容；趋势页不再调用或渲染旧曲线。

## 5. 个体校准

参考点来自用户手工录入的 bodyFat 值；每个参考点仅按其上下文使用。默认 UI 上下文为 user_reported_body_fat；API 可用 context 或 device+method 区分设备/测量方法。全局、局部和公式族分开：仅当参考点日期的 formulaForAge 等于当前目标 formula_id 时该点才进入该公式的校准上下文；不会把青少年参考点拿去校准成人公式。

1. 同一 context、同一天多条参考取中位数，并计作一个日期单位；同日多条不按条数增加权重。没有独立参考日期的日期数 <3 则全局校准不启用。
2. 每个参考日重新计算未校准的 BF_raw（只用该日及之前的数据，年龄取该日年龄）；Δ=实测−BF_raw。
3. 权重 w=exp(−ln2×days/90)，即半衰期 90 天的指数衰减；days 从参考日到目标日。Δ_global=weighted_median(Δ_i,w_i)，不是简单平均。
4. 鲁棒启用条件：至少 3 个参考日；非零偏差方向多数一致比例 >=0.75；normalized MAD =1.4826×MAD(Δ) <=3 个百分点。条件不满足则 global_enabled=false 并写入 reasons；不使用弱证据硬校准。
5. 全局偏差限幅 ±5 个百分点；计算后按 context 记录 reference_count、reference_ids、consistency（direction_agreement、normalized_mad、weighted_median_before_clamp）。
6. 局部残差在全局校准后重新计算：Δ_local_i=实测_i−(BF_raw_i+Δ_global)。若有至少 2 个参考日期且全局已启用，用 PCHIP（Fritsch–Carlson 单调三次 Hermite）在参考日期之间插值。范围外按 Δ_boundary×exp(−d/35) 衰减（τ=35 天）。PCHIP 限制局部不超出相邻节点范围；不使用高阶多项式。
7. 实测点硬约束：目标日期存在有效实测 reference 时，返回 reference 原值（同 context 优先，多于一个 context 给出 warning），is_reference_point=true，不拿模型值覆盖。若 |BF_raw−reference|>10 个百分点，只追加 reference_conflict_gt_10pp_review_measurement_conditions 警告；不删除参考点、不改原始测量。普通估算仍用 [3,75] 边界保护并记录警告。
8. 目标参考点自身不参与自己那一天的全局或局部校准；校准只用目标日期之前的参考点。不把随后日期的参考点泄漏回过去。

## 6. 可信度与质量

estimate 返回 confidence：level、data_completeness、data_freshness、data_quality、formula_applicability、calibration_quality、sampling_quality、uncertainty_notes、improvement_hints；不生成个人 CI，不用公式 RMSE 冒充个体预测区间。没有足够统计依据时只给定性等级和 notes。

总体 level 是严格合成，不是宣传性评分。先取 completeness、freshness、quality、applicability、sampling_quality 的最低档；未启用全局校准时总体最高只到 moderate-lower cap（cap moderate）；启用全局校准后还会同时受 calibration_quality 限制；存在 carried_forward 推算时最高只到 low；任何输入缺失或 formula 不适用时 insufficient。**身高仍是公式必需输入，缺失或不可用时不给出估算，但不参加可信度评分**：completeness、freshness、quality、sampling_quality 和 improvement_hints 只看当前公式除身高外的必需指标（成年男性仅腰围；成年女性腰围+体重；12–18 岁看腰围，女性过渡年龄另看体重）。身高旧、采样少、来自补全或带质量标记都不再拉低总体 level；相关质量标记仍保留在 quality_flags/warnings。

- completeness：除身高外的必需输入均为实测为 high；其中存在补全/推算为 moderate；必需项缺失为 insufficient。身高来源不计入这一项。
- freshness：取当前公式除身高外必需指标的时效等级最低档；身高不计入。
- quality：有涉及非身高必需指标的质量 flags 为 low；这些输入的 quality 为 outlier_flagged/suspect 为 moderate；无相关异常为 high。身高质量 flags 不进入 confidence（仍在原始 quality_flags/warnings 中）。
- sampling_quality：只看当前公式除身高外的必需指标，在目标日前最近 30 天至少有 8 个不同测量日为 high、4–7 个为 moderate、更少为 low。成年男性仅腰围参与；成年女性为腰围和体重；12–18 岁为腰围。身高与成男不需要的体重记录再多，也不能抬高采样质量。
- calibration_quality：只有 global 启用才有意义；normalized MAD≤1.5 个百分点为 high，否则 moderate；未启用为 insufficient。
- formula_applicability：成人公式 high，青少年及过渡年龄公式 moderate（无论数据多少都不能通过这条提高，需外部验证）。

当前 `improvement_hints` 给界面/API 的代码包括：complete_missing_required_inputs、measure_required_inputs_on_target_day、add_more_recent_measurements、measure_the_required_metrics_more_often_in_the_last_30_days、review_quality_flags_and_measurement_conditions、add_at_least_three_reference_dates_in_same_formula_and_context、use_consistent_references_same_conditions_and_formula、reduce_reference_bias_variation_for_better_calibration_confidence、add_more_reference_dates_for_local_adjustment、youth_or_transition_formula_needs_external_validation。按用户最新要求，这些提示不在卡片下方显示，只作为引擎与后续 UI 可用的数据。

实际把可信度提高到 high 的路径：当天实测公式除身高外的必需指标；按指标时效维护近期记录（不把过期实测当当天）；近 30 天每个参与评分的必需指标至少 8 个测量日；在同一公式年龄阶段、同一测量方式下至少有 3 个不同日期的体脂参考点，偏差方向≥75% 一致、归一化 MAD≤3、全局偏差在±5以内；如有至少2个局部参考点则局部也可用，且参考偏差归一化 MAD≤1.5 才能得到 high 的 calibration_quality；同时避免质量 flags。同日多测只算一个日期单位，不能靠同一天重复读数拉高 sampling 或校准。青少年/过渡公式的公式适用性仍只能是 moderate。

指标质量检测 detectQuality 只标记不删除：同日离散（within_day_dispersion）、短时体重/腰围大变化、身高短时不合理变化、疑似重复录入、用户 suspect 标记。检测基于中位数/MAD/变化率/时间间隔，阈值是工程启发式，不应理解为原记录一定错误；真实波动、测量条件变化与录入错误不能仅凭偏离趋势区分。flags 包含 issue 与对应原始事件 ids。

## 7. 回放、回测和版本

- estimate 的返回包含 algorithm_version、formula_version、parameter_version、parameter_hash、formula_id、raw_bf_percent、bf_percent、calibration 状态、inputs 的原始 source/time/age_days/ids、time_series、confidence、warnings、used_record_ids、quality_flags。目标时间用 estimated_at 标注。
- backtest({events, profile, references}) 是按日期排序的滚动起点验证：每个后续参考点仅拿它之前的参考点做校准，重新调用 estimate；不随机拆分。输出 all、before_calibration、after_calibration（MAE、RMSE、mean_bias、n）、calibration_delta、按 formula/input_state/age_band/freshness/sampling 的分组误差，以及每行 actual/predicted/raw/error。空样本返回 null，不伪造零误差。
- 同一批历史数据可用 backtest 或 estimate 比较未校准 vs 校准；旧三公式只在函数层可做数值对照，旧曲线不再显示，不是与 v2 同屏。没有旧版本落盘预测记录（旧版本没有此功能），本轮不宣称有临床回测改善，只有回测工具与工程测试夹具。

## 8. API 与运行入口

浏览器全局：window.KiloBodyFat（core 中另有 K.BodyFat 引用）；纯 Node 通过 require js/bodyfat-engine.js 可运行。主要接口：

- ageInfo(birthDate, atDate)、formulaForAge(ageInfo, sex)、formulaValue(formulaId, {sex, ageYears, height, waist, weight})
- normalizeLedger(events)、resolveLedger(events)、appendMeasurement / appendCorrection / appendRetraction / appendFlag
- dailyAggregates(activeOrEvents, metric)、trendFeatures(activeOrEvents, atDate)、windowStats(daily, atDate, days)、derivedFeatures(activeOrEvents, profile, atDate)
- forwardValue(daily, atDate, metric, ageInfo, activeOrEvents)、interpolateValue(...)（仅回顾性）
- estimate({events, profile, at, references, options})，options 可含 calibrate:false、calibrationContext
- backtest({events, profile, references})、compareBacktests(a,b)、detectQuality(...)

应用接入：K.measurements 是账本事件数组；K.bodyFatReferences() 从日记录的 manual bodyFat 生成 reported 参考点；K.bodyFatAssessment(atDate) 调用严格因果 estimate；K.appendRecordMeasurements(record) / K.syncRecordMeasurements(record,before) / K.retractRecordMeasurements(id) 负责任人日记录到账本的追加修订。trend.js 的 `#bodyFatV2Card` 显示体脂率估算：当天的严格评估、可信度、校准参考数与连续 `#bodyFatV2Chart`；趋势顶部身体指标体脂卡和 today 首页身体数据体脂率都优先用 K.bodyFatAssessment(today) 的估算（`data-fat-source="estimate"` / `[data-bodyfat-source="estimate"]`），没有可用估算时才回退手动体脂（manual）。曲线逐点优先采用实际因果评估，缺失日期以 `bodyFatV2DisplayEvents` 用现有 interpolatedValue 补点（只用于展示，不写回账本）。没有足够数据时显示拒绝估算，不显示假数字。所有指标卡的小字、fat-note、bmi-note、legend 与输入来源 pills 已移除；无障碍 aria 保留。

## 9. 验证与复现

- node scripts/bodyfat-engine-test.mjs：**137 项**，公式边界/年龄修正/17–18 过渡、账本不可变、三指标异步、同日中位数/离群、独立时效、受控外推、7/30/90 窗口、派生特征、校准条件/高频权重/局部 PCHIP/衰减、参考点硬约束/上下文隔离、防未来泄漏、滚动回测、质量与版本契约；以及采样只计公式除身高外必需指标、旧/少/可疑身高不拖低可信度、可疑腰围仍降低可信度、缺身高仍拒绝估算、单日 low 不虚高、无校准封顶 moderate、采样+校准一致才 high、hints 完整、global_clamped 不因浮点误报。
- node scripts/bodyfat-integration-e2e.mjs：**42 项**，真实浏览器：旧记录迁移、独立存储备份、记录面板保存/编辑写入账本修订、同日再测 UI、旧卡消失、无卡片小字/legend/pills/新版异步时序推算标签、纯标题为「体脂率估算」、顶部体脂卡与首页体脂率显示 v2 的 23.7、数据点结构固定、15日连续曲线与4参考点、可信度从 low→moderate→high 的证据链、持久化、备份校验、英文 UI 无中文、状态令牌隔离、无 console 异常。
- 原有七组浏览器 E2E 全部回归：e2e 251、clean 41、双语 108、新功能 97、精度 33、多指标 **47**（新断言：37 个历史体重日+单个腰围/身高输入形成 21 点/1线连续 v2 曲线；顶部摘要改用估算；可见标签/小字消失）、反馈 64 = **641**；加 137 纯算法 + 42 集成 = **820 项**通过。无未捕获异常/console error。
- 运行环境：Node 26；浏览器 Edge headless CDP :9222，本地 service 8765。Android 模拟器 E2E 本轮未重跑。
- v1.2.0 正式发布：官方 clean `KiloDiary.apk` 为 124,370 字节，SHA-256 4B3A97AAA079B0889F70BAFF03E0B6A8E153B7B6C28585ACDD5D3FE98821EF02（v2 签名 / v3 签名校验通过，aapt2 核对 1.2.0 / versionCode 4）；已上传至 [GitHub Release](https://github.com/TsingYiTechnology/KiloDiary/releases/tag/v1.2.0)，同时提供 `SHA256SUMS-v1.2.0.txt`；`dist/KiloDiary.apk` 为同一官方安装包。

## 10. 科学局限与已知边界

1. 身高、腰围、体重是间接指标，不能直接测真实体脂率。
2. 给定公式有适用人群与测量条件限制，跨人群（尤其青少年）需独立验证；原始输出不做医学诊断。
3. 个体校准不保证提高真实准确度；启用条件和验证数都是工程初值，尚未用外部数据做临床验证。没有外部验证时应保守看待校准后结果。
4. 高频测量不等于独立证据；同日重复只作一个日期权重，同一天读数可能来自相同条件不是独立样本。
5. 腰围/体重变化不能直接解释为脂肪或肌肉变化；联合变化模式不作为固定 BF 增减值。
6. 统计关联不是因果；派生特征只辅助质量/趋势。
7. 青少年 RFMp/RFM 15–17 的跨人群适用性需独立验证。
8. transition_17 的连续权重是工程平滑，不是已验证的生理规律，也已写入注释/输出 uncertainty notes。
9. 缺少适用公式时拒绝或给 insufficient；女性成人缺体重不启用 base2-only 替代，不通过 BMI 反推腰围。
10. 不确定性信息不足以支持精确区间时只给定性等级/notes，不输出虚假 CI。
11. 当前质量阈值、时效上限、衰减常数、漂移上限是集中配置的工程初值（PARAMS），后续应通过真实回测校准，不能视为医学标准。
12. 旧 v1 四线卡与旧曲线已从界面删除，旧三公式只保留函数层 API 兼容。API estimate/backtest 逐日严格因果、不读取目标日之后的数据；图表为与其他曲线一致而使用的插值补点仅用于展示（不写回账本、不作为校准可信度证据）。顶部/首页展示可用实际估算时优先该值，否则回退手动记录。用户实际设备数据没有完整验证集，不能声称已提升真实准确度。
13. 参考点来自手工体脂记录（reported），并非所有都是实验室 / DEXA 级别的「可靠实测」；用户可以自行用 context 区隔多种设备/方法，目前 UI 默认单一上下文。
14. 应用版本号已按所有者确认从 1.1.0 / versionCode 3 调整为 1.2.0 / versionCode 4，并于 2026-12-29 正式发布为 [v1.2.0](https://github.com/TsingYiTechnology/KiloDiary/releases/tag/v1.2.0)。
15. 可信度等级高不等于医学诊断或个人准确度保证；它只表示当前工程规则下数据较完整、较新、较密且校准证据一致。仍未产生有统计依据的个人预测区间。

## 11. 参数集中配置（摘要）

PARAMS.calibration：halfLifeDays=90、minimumReferenceDates=3、minimumDirectionAgreement=0.75、maximumNormalizedMad=3、globalClamp=5、localTauDays=35、minimumLocalReferences=2、referenceConflictPp=10。PARAMS.maxStalenessDays：weight=30、waist=60、heightYouth=365、heightAdult=1825。PARAMS.maxTrendExtrapolationDays：weight=14、waist=30、height=365。PARAMS.maxInterpolationGapDays：weight=14、waist=30、height=365。PARAMS.maxDailyDrift：weight=0.25、waist=0.25、height=0.2。PARAMS.windows=[7,30,90]。其余离群阈值见源码常量与 PARAM_HASH。
