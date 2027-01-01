# 02400 配送草稿和 02500 文字录单（本地候选，不是上线说明）

**本地基准**：c2c396795b77f515f7261f2e5ef9f624e2365cf8（01900）。024/025 为框架分配的候选编号；正式集成须在 020–023 的准确父树上复验并串行应用，不得直接在生产运行。本文件不改原设计包。

## 人员和实际权限

- 当前业务路径在与既有业务一致的、显式注入认证服务的隔离 Fastify 应用注册；未配置认证的普通应用不挂载。没有任何对外部署。
- 原 011 配置入口由两名不同的现有 OWNER 申请、批准。仅 024 已安装可启用 `delivery.prices`、`delivery.orders`，025 安装后增加 `smart.aiIntake` 的**文字**能力。其他功能、图片、OCR、付费云仍关闭。新入口每次检查正式配置头、批准人非申请人、相同角色、项目与仓库；关闭上游立即阻断新录入，旧单仍从原 Core 销售查询按原授权查看。
- OWNER 发起价格条款，由另一名 OWNER 审批；SALESPERSON 不能管理价格。只有有项目、仓库、客户与商品权限的 SALESPERSON 可以代客起草。顾客无前台、用户无自行购买入口。
- 价格使用实际四层优先级及精确单位转换和含税分摊。服务器重新核对项目、客户、015 等级、SKU和单位，跨范围的价不采用。出现相同优先级冲突、过期高优先级或价格变动要求重新确认，而不是绕过。
- 一份正常草稿只有一个权威记录：原 `sales_order` + `sales_order_revision` + 原事件；来源为 `MANUAL`（历史/旧接口原样）、`INTERNAL_PROXY`（代录）、`SMART_TEXT`（逐行确认）；非手工来源的依据为 `SO-SRC-<来源对象 UUID>`，绝不伪造手工报价单号。客户输入的金额与原始文字只用于显示差额，不用于结算。创建 DRAFT 不占库存、不产生应收、不出库/过账、不调用支付。
- 经原 Core 查询可查看 DRAFT，提交、审批仍由原有独立流程负责。原“手工修改单价”命令不可覆写来源报价。原料、库存、结算、税控、渠道不在本包。

## HTTP 契约

全部路径位于 `/api/v1`。既有 Web 登录 Cookie + 原站点及 CSRF、或 Mini Bearer 登录；禁止混合。请求 JSON 拒绝多余字段。价格/创建/确认写入口使用 `Idempotency-Key` UUID；不得传操作者、组织、状态、来源类别、计算价格/税金。

|入口|提交或返回|
|---|---|
|POST `/delivery/projects/:projectId/prices/proposals`|提交 `ruleId`（首次可为空）、`terms`；单位价用万分之一元、税率用基点，版本为十进制字符串；返回条款ID与版本|
|POST `/delivery/projects/:projectId/prices/:ruleId/approve` 或 `/reject`|不同 OWNER 决定一个指定版本|
|POST `/delivery/projects/:projectId/draft-intents`|customerId、warehouseId、deliveryDate，及 picks[{lineRef,skuId,unitId,qtyE3}]。系统保存来源对象，返回 intentId、fingerprint 与报价；没有生成订单|
|POST `/delivery/projects/:projectId/draft-intents/:intentId/confirm`|提交 fingerprint，服务器重算并将同一来源版本绑定到普通 DRAFT。重复点击返回同一原收据|
|POST `/smart/projects/:projectId/text-intake`|customerId、warehouseId、sourceText（32 KiB/500行）；只生成文字任务与原文行，不生成订单|
|GET `/smart/projects/:projectId/text-intake/:taskId/:version`|同一有权录入人员并排查看受保护原文、解析和受权别名；原文不进通用审计日志|
|POST `/smart/projects/:projectId/text-intake/:taskId/review`|version、deliveryDate、picks、decisions[{line,action,aliasId,aliasVersion,lineRef,reason}]。每条非空行必须人工确认，保留/删除/备注有据；返回各行/总价差额及 reviewFingerprint|
|POST `/smart/projects/:projectId/text-intake/:taskId/confirm`|同一复核输入，加 confirmation{reviewFingerprint,taskVersion,reviewedLineRefs,totalsChecked}；同一事务落逐行证明、原正常销售草稿与批准价格，不伪造成功|
|GET `/core/projects/:projectId/sales-orders` 与 `/:soId`|原共享普通订单池及详情；[示例]手工录单与已确认智能录单可按来源区分，不额外复制一套订单|

## 受控本地合成、后续门槛

1. `tests/delivery/live-draft-services.test.mjs` 使用显式隔离实际 Prisma 夹具、随机 [示例] 资料，不会向正式库播种；同一实际登录会话覆盖双 OWNER 授权、四层报价、弱网重试、两个来源的真实销售 DRAFT 及零过账。另有定向单元及 SQL 结构测试。检查点不是正式独立审查、完整 PostgreSQL 业务回归、CI 或合并证明。
2. 为运行不依赖上游主库的短反馈，本地 `isolatedDeliverySmartLeaves` 仅用于已知 019 + 024/025 的私有夹具。它不能替代 020–023 连续集成，不能带入正式方案绕过前序迁移。集成人应在冻结父树按真实顺序登记并运行 SQLite/PG 历史数据升级（含已有非空016手工单、已审批011配置的留存/原校验码）、真实同键双连接重放和完整原测试。
3. 所有共享文件由唯一集成人从本地变更清单串行整合：`apps/api/src/app.ts`、`packages/db/src/{index,fixture}.ts`、`packages/db/src/core/{sales-order,customer-grade,feature-configuration}.ts`、`packages/domain/src/{index,core/feature-configuration-core}.ts`；新领域/服务/路由/测试分别归024、025。
4. 未交付视觉截图、全套业务PG压力、正式根CI、线上入库或生产服务。商用资料不得用 [示例] 替代；图片识别、云 API、智能客服、模型自动下单等非核心项不在本次。

## R3 最小闭环与前端接入

- 入口按真实权限决定：`GET /api/v1/delivery/projects/:projectId/capabilities?warehouseId=…` 返回 `managePrices, proxyDraft, manageAliases, textDraft`；`imageIntake, cloudIntake` 固定 false。无目标仓库权限不开放代客或智能草稿，不用客户端推测角色。WEB 会话 + Origin/CSRF 或独立 MINI 会话，写操作携带新 UUID 作为 Idempotency-Key，重试用原键。
- 已批准价表：`GET …/delivery/projects/:projectId/prices/rules?skuId=…` 支持 limit/afterId/afterVersion，含不可改原期间与实际截止。变更未来生效期先发 `POST …/prices/:ruleId/end-requests {version,untilExclusive}`；不同 OWNER 通过 `…/prices/end-requests/:requestId/approve|reject {}`；审批才缩短，后续价格仍另提不可变版本，已存销售行不重定价。
- 待批列表：`GET …/delivery/projects/:projectId/approval-inbox?kind=PRICE|END|ALIAS&limit=30&after=UUID`，返回 `{kind,items:[{objectId,version,mayReview,details}],next}`；默认最多 30，显式最大片长 100。草拟者不能自审，审批前再次核其当前作用域。
- 受权别名建档/停用：`POST …/smart/projects/:projectId/aliases/requests {aliasId,expectedVersion,kind,customerId,alias,skuId,unitId,unitVersion,unitLabel,status}`；新建 aliasId=null/expectedVersion="0"，kind=CUSTOMER 时 SKU/单位相关字段均 null，SKU_UNIT 使用该客户、SKU、正式生效单位版。不同 OWNER `…/aliases/requests/:requestId/approve|reject {}` 后才能在订单选取，驳回不新增主记录。已有别名停用用相同 ID 和期望版本，旧复核页面提交会拒绝。
- 业务员选授权项目/仓/客户，粘贴文本，仅建立文字任务；并排核对原文，每行明确 KEEP/DROP/NOTE。客户提示未有别名时，人工明确绑定当前客户，decision 同时传 `manualCustomerId`，只选客户未复核不通过。商品行人工选择受权项目+SKU+单位，缺名/多义不能由模型自动决定。核对系统重算差额与勾选行后提交，返回正常销售草稿；不分配库存、不开应收、不开票。订单池读取原 Core API，绝不再造草稿表。
- 正式连续 C4 父提交就绪后，由唯一集成人分开落 02400/02500，重对实际新增的表、外键、触发器和迁移登记；当前隔离夹具的示例测试不是全链集成或生产验收。界面负责人接上述真实 API，不以示意图、接口模拟值代替真实页面截图。

## 连续核心栈当前规则复核

普通关联草稿保存真实源身份、每行规则及版本；在原手工销售的正式提交与独立批准入口，实际maker当前scope、相关功能状态、商品单位换算和当前获批规则重新解析，规则ID/版本/金额/量税与原冻结内容一致才可进下一状态。旧规则结束/优先级变化时保留原DRAFT/SUBMITTED及历史价格，普通409重新选择现价，不偷偷重定价；已批准历史不改，已合法同体历史回执保留。实际场景采用 [示例] 真实独立双OWNER批准高优先级合同价，验证老草稿送审/老已提交审批拒绝、新当前价普通草稿可正常送审批准、原已批准价格与资金/库存事实不改变。024/025正式只用完整连续真实迁移父，不跳020–023。
