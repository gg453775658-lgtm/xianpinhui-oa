# [delivery] OA-012A-A｜客户价格候选纯域规则

基线：已同步 main `2ec9edf9bf7bf73f95e9aff1ea6adb383e864be5`（共享测试发现 PR #7 已生效）；已阅读原冻结 main `e7d479a166e8ccddcb2431ae89e51d57b82319b9` 的 [三线冻结](../three-line-freeze.md)、[三区](../roadmap-zones-and-references.md)、[配送参照](../roadmap-delivery-reference.md)、[RBAC](../09-core-role-permissions.md)、[数据精度](../02-data-model.md)、[数据库](../08-database-foundation.md)、[Muse设计补稿](../muse-design-addendum.md) 与 design/v1。开发师 B gpt-6.2-astra · Ultra。仅第一纯域工作包，不改变任何共享契约、路由、索引导出、根配置或迁移；不领取迁移号。没有实际客户或资金数据、生产接入或实现 UI。

## 领域候选与不变量

- 内部调用 `previewPriceCandidate(context, rules)`（不是 HTTP/跨区 DTO），返回 `CANDIDATE_ONLY` 与正向字段投影，或 `REVIEW_REQUIRED` 与单一原因；不存在已审批订单、库存预留或记账副作用。只由未来受权应用层调用：同一事务验证登录及功能开关 delivery.prices、组织/项目/仓及动作、有效客户项目对应关系、非公共/共同费用项目、SKU/单位与客户分级的批准版本、价格条款与复核人有效身份；使用服务端授权记录，不把本内部参数暴露为客户端输入，更不视为授权证据。功能开关默认关闭，未接 core OA-011B/OA-012/共享动作与 API 契约之前不能产生真实报价、订单或财务事实。
- **[示例]** 按已审定候选排序：同项目、客户、SKU 的合同固定价 > 客户指导价 > 同项目有效客户分级价 > 项目基础价。隔离 org、project、SKU、customer、grade；分级由 core 有效成员关系提供。生效日用 Asia/Shanghai 业务日 ISO DATE（本函数不取机器时钟），有效区间左闭右开。DRAFT/尚未生效排除；同级多条生效批准记录即使价同也待核，绝不自动取第一条；同层已有唯一当前版允许忽略旧到期/撤销版本；高优先级匹配规则过期/撤销且没有该层有效替代则保守待核，不静默回落到便宜/贵的价格。无规则、错单位版本、坏日期、缺审批或自审不返回金额。
- 数量 qty_e3 以已获准 SKU 单位的正整数千分量输入；按整数比例转换为基础单位 qty_e3，若不可整除、超 int64、版本不一致或无有效换算直接待核。使用共享 `parseNonNegativeInt64`、`formatInt64` canonical string / BigInt；拒绝 Number、浮点、负数、非规范和溢出。在底层正式订单事务中须冻结完整换算参数及依据版本，重新验权与审批，不用此候选替代实际版本。
- 有效固定价或单一允许的售卖价比例公式（批准的 basePriceE4 × numerator / denominator，在 price_e4 精度 ROUND_HALF_UP），只接明确正整数参数，不执行表达式、不接成本基准、除零失败、结果 int64；合同价只固定价。候选首包仅支持明确定义为含税基础单位的价格，税率 0..100% 是输入支持边界、不代表企业税率政策。未税价换算、规则中非基础单位的报价及明确的零价业务须待业务/财务批准口径并扩充契约，不预设价税政策；报价与金额不得默认零。按照 docs/02：行含税分 = ROUND_HALF_UP(baseQtyE3 × priceE4/100000)；行未税分 = ROUND_HALF_UP(含税分×10000/(10000+taxRateBps))；税分 = 差额。税率、计量、单价和金额全部字符串传输；中间 BigInt 不截断。小额正价若结果为零分也待核，不自动生成免费订单。候选只返回价税/单位/规则版与金额，不返回公式原料、采购成本或他方信息。正式历史快照含价格策略参数的受权审计，后续批准后不得修改。
- 企业实际合同排序、税率、分级、协议报价、单位换算与特殊价、权限矩阵待 Muse 攒批向用户索取脱敏资料；先以 [示例] 演示，不灌库、不宣称真实企业政策。智能侧估重实重等开关尚未实现，不成为核心OA依赖。

## 运行与边界

构建后独立专项：`node --test tests/delivery/price-preview.test.mjs`。已合并共享发现 PR OA-SHARED-TEST-DISCOVERY；现 `pnpm test` 会真实运行本专项；最终 head 的 CI 日志中必须出现专项名称，否则不合并。在相同最终 SHA 与目标 main 下 CI全绿、独立只读审查PASS、独立测试实跑PASS，并串行 core 优先。用 [示例] 2.500 基础单位×4.0000元，含税1000分（示例税率1300bps，未税885分、税115分）等案例检查优先级、同级冲突、范围、版本、日期、整数价格/比率、极值、无副作用以及输出白名单。纯函数测试不是已登录的用户角色、正式报价审批、数据落表、订单接口、UI、生产渠道或实机验收。后续 delivery.orders、Smart 草稿正常入口/授权与价格重验须按冻结合同独立 PR。
