# 鲜品荟 OA｜C-B5A / D-B2 / S-B2 下一轮并行开发契约（冻结草案）

- 日期：2027-01-02（北京时间）
- 仓库：`gg453775658-lgtm/xianpinhui-oa`；唯一基线 `main@e27e543acf7145a9da1f8bc342ea0c7b5842d506`（已合并 PR #35，SQLite/PG 迁移均至 02500）。
- 建议入库路径：`docs/three-line-next-freeze.md`。本文为待唯一集成人确认的本地架构草案，不是已实现接口、数据库升级、PR、验收或上线的证明。
- 执行优先级：核心业务先排，三线同步编写各自候选。依据用户最新指令，中间不为各开发包单独跑正式 CI、独立审查或独立验收；完整成品再统一实测并处理安全、资金、数据正确性问题。不得用候选 UI 或历史测试代替成品证明。

## 1. 现有事实与职责

| 区域 | e27e543a 已有 | 本轮普通候选（不写账） |
|---|---|---|
| core / C-B5A | 02000 实际拒收返仓隔离、02100 已签退货红冲、采购到货的原质量处置、返仓库存只读查询；02200 核销、02300 发票/项目账 | 隔离返仓队列、批次与原单追溯、待复检资料清单、放行条件提示；不注册放行命令 |
| delivery / D-B2 | 02400 四层价格规则、非同人价格审批、代客预览及普通草稿生成 | 结构化文件预览、映射差异、格式/行号证据和候选去重；未接正式草稿前不保存正式导入单 |
| smart / S-B2 | 02500 文字录单、受权别名、人工逐行确认生成普通草稿 | 本地图片/手写/表格拍照候选、识别结果与原件并排、不可识别项与人工替代；不自动确认或下单 |

已合并的采购、入库、出库、签收、拒退与财务事实均沿用现有服务，不另建影子账、另算资产或重复写历史。网页与小程序使用同一后端事实和授权；按角色展示，不依据客户端自己猜测角色授予能力。三分区仍以 `core`、`delivery`、`smart` 分别标注，供应链 OA 与浔味系统的共享只留契约，不在当前候选建立跨仓写入或第二套存货帐。

## 2. C-B5A：隔离待复检与追溯

**已经存在的接口（可读，不是新的库存动作）：**

- 所有仓路径公共前缀：`/api/v1/core/projects/:projectId/warehouses/:warehouseId`。
- `GET /return-quarantine-layers`、`GET /return-quarantine-layers/:id`：同仓、项目，分页或详情。拒收返仓投影含 `returnedLayerId`、`originalLayerId`、`goodsReceiptId`、`dispatchId`、`refusalId`、`returnRequestId`、`transitLineId`、`lotId`、`skuId`、`baseUnitId`、`returnedBaseQtyE3`、`onHandBaseQtyE3`、`actualReturnDate`、`qualityState`、`bucket`、`isSellable`；已签退货另有其真实来源投影，不能将其当未签拒收。金额字段遵现有财务授权。
- `GET /inventory-positions`：真实采购合格桶、采购隔离桶、返仓隔离桶与实际在仓量；`currentEligibilityEvaluated:false` 表示库存汇总并未复算当下销售资格，禁止页面把汇总中的合格桶数量直接等同可出库量。
- `GET /receipt-dispositions/sources/:receiptId`；`GET /receipt-dispositions/sources/:receiptId/splits/:splitId/evidence-options?contentVersion=…`：已有采购到货原处分事实及资料选择接口，仅用于它们自己的正确来源。新返仓复检不能直接用采购到货审核充当返仓放行。原证据候选含 `slot, recordId, version, type, documentNo, reviewState, dateState`，且明确不代表食品安全已经核准、物理检查尚未完成。
- 对来源由后端按实际组织、项目、仓库和批次身份识别；按既有可读 DTO 裁切字段。空、断网、待检、缺资料、报告已过期分别显示；不把“未获得证据”显示为“合格”。

普通候选应只组织上述可读事实或明确标注 `[示例]` 的隔离数据。页面沿既有 `design/v2/web-12-stock-alert-count.html`、`mini-06-trace-scan.html`、`mini-16-sign-reject.html` 的术语与 tokens；它们不是完整的复检设计。建议另交 Muse 字段：隔离层身份/原批号、来源（采购隔离/未签拒收返仓/已签退货返仓）、仓库、数量、生产日/效期、证据/审核状态、检查时间与待办角色、可售性。缺稿用可辨识骨架，不声称视觉验收完成。

**后续正式 C-B5A（非本轮普通候选）**：以真实隔离层身份、剩余量、批次版本及当下许可证/批次报告作为复检依据；保存独立的现场复检、独立审批、真实的合格/继续隔离/退回待处置决定。证据已批准不等同现场质量合格。仅当授权、批次、日期、质量及数量全部满足时，专门的合格转移事件才可影响 FEFO；不修改原收货/发运/返仓已封存事实，不重复入库或新增应付，不重新估值。同一物理批次的数量与原成本只在隔离和合格分类之间守恒。正式放行和追溯投影的变更必须一起整合；未集成前维持原隔离层不可售。

## 3. D-B2：结构化导入候选

**沿用 02400 真正契约：**

`GET /api/v1/delivery/projects/:projectId/capabilities?warehouseId=…` 当前返回 `managePrices,proxyDraft,manageAliases,textDraft,imageIntake,cloudIntake`。
`POST /api/v1/delivery/projects/:projectId/draft-intents` 输入 `customerId,warehouseId,deliveryDate,picks[{lineRef,skuId,unitId,qtyE3}]`，其后 `POST …/draft-intents/:intentId/confirm` 输入 `fingerprint`；这是代客入口及其来源，不能当作文件来源冒用。
正式统一订单池仍是 `GET /api/v1/core/projects/:projectId/sales-orders[/:id]`，不新增另一套销售单。

本轮设计参照 `docs/design/v1/web-04-import-delivery.html`。先只做受控 `[示例]` 表格预览：保留文件/工作表/原行序号、来源订单编号（缺失时标明缺失）、客户、原商品/单位、请求数量、送达日、候选映射及重复提示。建议复用正式项目、客户、SKU、单位版本和价格只读查询；来源金额仅用于差额提醒。数量统一字符串 `qtyE3`，不能用二进制浮点代替正式换算；价格万分之一元，金额整数分，由现有服务重新计算。

未匹配及多义客户/SKU/单位必须待人工；不自动丢弃行、不按文件名或金额合并正式订单，与真实观麦文件格式未验证时不可声明兼容。真实导入文件不得放入公开仓库或演示库。正式新入口待统一来源能力完成后，生成一个真实普通销售 DRAFT，禁止附带审批、预占、出库、应收或付款。

## 4. S-B2：本地媒体录单候选

已有 `POST /api/v1/smart/projects/:projectId/text-intake` 接收 `customerId,warehouseId,sourceText`、建立文字任务；`GET …/text-intake/:taskId/:version` 读取原文及当前受权候选；`POST …/:taskId/review` 使用 `version,deliveryDate,decisions,picks`（逐行决定 KEEP/DROP/NOTE）；`POST …/:taskId/confirm` 加入 `confirmation{reviewFingerprint,taskVersion,reviewedLineRefs,totalsChecked}`，由正式服务复核后形成普通 DRAFT。这只是真正的文字入口。

媒体候选复用同样的业务术语、人工复核和价格显示规则，UI 沿 `v2/web-18-ai-intake.html`、`web-19-intake-stats.html`、`mini-12-ai-entry.html`、`mini-13-ai-confirm.html`；不篡改已批准原稿。建议候选模型包含原件引用（本轮仅本地示例）、原始行/区域、提取文字、可用时的置信度、候选客户/SKU/单位及待人工原因。用本地 Provider 抽象保留 OCR 错误、未识别和不支持状态；无本地可用 PaddleOCR 不伪造提取结果/置信度，不把人工输入伪称模型识别。不得把图片转成文字再从旧入口冒充 `SMART_TEXT` 来源。真实图片仅走已获授权的安全原件服务，既有文字服务继续按原规定独立运行。

默认不接云、更不绑卡、启用计费、开 API 免费层账号；后续如有非敏感资料的免费云方案，也须先依原规划与用户成本/隐私约束处理。本轮没有媒体上传正式接口，未提供本地 OCR 实际运行证据前，只能称图片录单候选与手工降级。

## 5. 后续共享契约（统一集成人实施）

### 5.1 业务来源及唯一凭据

当前来源为 `MANUAL`、`INTERNAL_PROXY`、`SMART_TEXT`。提议先冻结两个新增业务类型名称 `DELIVERY_FILE`、`SMART_IMAGE`，尚未写进现有枚举或迁移。现有三类及历史回执解释不变。来源由真实后端的对应业务确认入口生成，客户端只提交业务输入和它获准引用的对象，不指定操作者、价格、确认状态或业务来源。

统一概念（命名与约束由最终连续迁移落地）：组织 + 项目 + 来源类型 + 服务端创建的 sourceId + sourceVersion 对应源对象/版本；确认时保存不可变原始依据、每个确认行指向原始行/区域与正式商品单位版本、采用的价格版本、人工确认事实及唯一草稿引用。稳定外来源订单编号及来源命名空间需验证，真实来源缺编号时分配内部独立身份并保留人工判重理由，不允许用内容哈希当所有合法订单的唯一业务身份。相同来源版本重试保留同一回执；真实修订建立新候选及差异，不覆盖已提交或已过账单。相同内容真正独立的订单不能被错误归并。

保留规范 `Idempotency-Key` UUID、内容/版本确认回执和真实服务端授权，Web 沿用原同源登录及 CSRF、Mini 独立 Bearer。继续通过原草稿服务重算价格、税额、换算与审批依据；同项目 scope 下，来源引用、复核和普通草稿原子落地。没有原始依据和人工确认就保持候选态，不产生订单。

### 5.2 独立开关与职责

现主干实际可配置能力仅 `delivery.prices`、`delivery.orders`、`smart.aiIntake`，`imageIntake=false`、`cloudIntake=false`。提议新增相互独立的 `delivery.fileImport` 和 `smart.imageIntake`，尚未注册、不得宣称已启用。两者均依赖已就绪且对当前角色允许的正式价格/普通草稿；图片还依赖智能录单的人工复核和安全原件能力。配置依旧由不同且授权的 OWNER 独立申请、审批；正式读写入口仍依据实际项目、仓、身份与角色，不因开关自动授予权限。关闭新增功能不影响原手工销售和原合法历史的必要查询。

不能只改规划目录/前端按钮就当功能已实现。运行时开关、正式来源、迁移实际就绪、受权 API、对应客户端能力字段及旧历史兼容应在同一集成方案统一处理。候选阶段只做明确标注的局部页面/解析模块；不变更全局 capability 开启默认值。

### 5.3 迁移与文件所有权

两套实际历史迁移截至 02500。冻结包号 C-B5A/D-B2/S-B2，不为普通候选创建空迁移。待确实需要持久化时由唯一集成人基于实际最新父树分配连续未占用号（暂从 02600 起，不预设其他线占用旧号）；SQLite、PostgreSQL 对应，保留历史 ID、历史行与审计，不改旧迁移脚本。

三线只改自区候选；共享 `apps/api/src/app.ts`、角色目录/授权、feature 目录与运行时、`packages/db/src/{index,fixture}.ts`、sales-order/schema/订单来源/账/迁移、前端顶层导航或共享契约由唯一集成人串行整合。新角色能力沿原六角色；core 的实际复检权限须单独定义窄动作，不把已有 OWNER 或 WAREHOUSE 角色标签本身等同完成审批或真实现场确认。避免无关逻辑混入通用路径。

## 6. 真正依赖、验收及后续

| 包 | 现在可继续 | 最终完整验收（待实跑，不是既有通过记录） |
|---|---|---|
| C-B5A | 已合并真实查询、原证据选项及已返仓来源 | 隔离前/后追踪实物、精确原成本、独立质量审核与有效证据、完整合格转移/历史、FEFO 资格、重复/并行同批次处理、角色/项目隔离；无意外新采购应付或重复成本。 |
| D-B2 | 使用 `[示例]` 表进行候选解析与映射 | 真正脱敏观麦样表（普通/退货/部分交付）到达后，用明确来源识别、未匹配行待核、重复识别、合法独立同内容订单、人工确认后仅有一个普通草稿，系统精确重算且不占货/记账。 |
| S-B2 | 本地图片入口 UI、手工降级、Provider 协议 | 真实本地 OCR 安装及受控样例运行证据，手写/模糊/表格/失败降级、逐行人工复核、来源正确且仅一个普通草稿、无云传输/计费；无设备或模型条件时明确记录“待实测”。 |

已批准设计稿以仓内原字节为准；实际页面完成后交截图给 Muse 对稿。实际观麦样表、经营规则、真实期初及物理打印/微信真机只阻塞相应实际适配或最终上线验收，不阻塞普通候选。

下一序列：C-B5A 完整闭环 → C-B5B 盘点差异、损耗、跨仓移转（真实货权及成本不重复记账）→ C-B6 期初库存/AR/AP、期间关闭与独立恢复；D-B3 需求采购/RFQ → D-B4 拣配配送 → D-B5 只读经营指标；S-B3 去重/复购提示等。行政按 OA M2 分开普通请假审批与报销费用，继续使用现有权威财务事实；提成、信用、正式期初、真实经营政策待用户输入，正式上线前实测，不缩减原测试或把候选当成品。

始终保持：不接真实支付/真实税控、不生产部署/正式发布、不花钱、不硬编码密钥、不使用真实资料做公开示例。金额整数分/价格万分之一元、已过账单据不删改走红冲、project_id 贯穿业务与账目、过期/缺报告隔离批禁止出库。

## 7. 基线证据索引

以下均为固定 `e27e543acf7145a9da1f8bc342ea0c7b5842d506` 版本仓内路径；未提交的三线候选代码不列为证据。

| 事实 | 原路径（行范围） |
|---|---|
| C-B5A/C-B5B/C-B6、D-B2、S-B2 既定路线与验收 | `docs/roadmap-business-bundles.md:23–32,41–47,56–60` |
| 当前核心交付/延期边界 | `docs/sprint-72h-parallel-freeze.md:74,84` |
| 返仓隔离真实来源、成本、只读读口和边界 | `docs/contract-change-OA-CB1-reject-return-quarantine.md:9,30–57,75–81` |
| 返仓/库存真实 GET | `apps/api/src/modules/core/delivery-outcome-routes.ts:7,13–28` |
| 返回层/库存投影及财务授权 | `packages/db/src/core/return-inventory.ts:16–25,34–46,59–78` |
| 原采购处置、质量任务、资料选择及证据语义 | `apps/api/src/modules/core/receipt-disposition-routes.ts:7–34`；`packages/db/src/core/receipt-report-options.ts:17–39` |
| 024/025 草稿真实入口、原始来源身份/审批约束、前端能力 | `docs/delivery/oa-02400-02500-draft-integration.md`；`apps/api/src/modules/delivery/order-draft-routes.ts:22–27,42–64`；`apps/api/src/modules/core/sales-order-routes.ts:25` |
| 真实授权及开关、当前关闭图片/云 | `packages/db/src/delivery/order-draft/front-contract.ts:10–16`；`packages/db/src/delivery/order-draft/capability.ts:7–38`；`packages/domain/src/core/feature-configuration-core.ts:23–39`；`packages/domain/src/core/feature-planning.ts:5–21,39–56` |
| 文字复核与实际草稿事实 | `packages/db/src/smart/intake-confirm/text-confirm.ts:18,44–85`；`docs/spec-ai-intake.md` |
| 三区与跨项目复用 | `docs/roadmap-zones-and-references.md`、`docs/three-line-freeze.md`、`docs/roadmap-cross-project-reuse.md` |
| 视觉稿 | `docs/design/v1/web-04-import-delivery.html`；`docs/design/v2/README.md`、`p1-wireframes.md` 与上文所列页面 |
