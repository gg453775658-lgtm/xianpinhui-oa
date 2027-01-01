# 三开发线协作冻结单｜core / delivery / smart

依据当前主干 21dbab80c5f9ba2b0bc894160bf0e220ad2a6361（OA-010B / OA-011A 已合并），已读 [09-core-role-permissions.md](09-core-role-permissions.md)，以及 [三区统一路线](roadmap-zones-and-references.md)。**待本 docs PR 三门禁合并才生效**，OA-011A core 已合并授权底座，OA-011B 后续凭据及安全会话正常推进；B/C 可先读文档、列任务及准备隔离样本，冻结生效前不得依据候选接口写代码。不得改已批准设计 v1、已合并迁移或别区文件。用户最新决定覆盖旧稿的模型分档：架构师、开发师A/B/C、只读审查员、独立测试员，**每一次调用均 gpt-6.2-astra · Ultra，不降档**；dot 只协调，Muse→agy负责视觉，不由软件开发线自创。

## 1. 所有者与首包工作授权

| 线 | 独占待新增目录（目录名是工程约定，不代表现在存在） | 首包与先决门 |
|---|---|---|
| A / core | apps/api/src/modules/core/、packages/domain/src/core/、packages/contracts/src/core/；Web/小程序对应 src/modules/core/ 或本端独立 core 子区，tests/core/ 与所属文档。 | OA-011A 角色/范围/RBAC 后端授权底座已合并，OA-011B 先按 docs/09 补凭据与服务端安全会话/撤销/认证及独立六角色实登；开关/导航 contracts 再经独立子PR，OA-012主数据及各底层事实按既定依赖。先完成 core 合并/验收队列；领域/API 可独立工程验收，不等待视觉稿或智能/配送功能；完整双端 core 验收须批准并实跑自身必要补稿，仅不等待 delivery/smart 扩展。|
| B / delivery | apps/api/src/modules/delivery/、packages/domain/src/delivery/、packages/contracts/src/delivery/、双端各 delivery 子区、tests/delivery/、所属独立文档。 | OA-012A 客户价格策略与候选报价纯域规则（按批准价税整数/优先级）为首包。冻结合并后可写仅自区纯函数与测试，不写共享DB/真实业务路由；其RBAC/数据落表/审批必须等 A 的 core 凭据会话/认证（OA-011A 仅授权底座）、获权客户项目、SKU单位、合同/规则基础接口完成、架构师批准共享迁移。OA-015A 真实草稿/API等按依赖。|
| C / smart | apps/api/src/modules/smart/、packages/domain/src/smart/、packages/contracts/src/smart/、双端各 smart 子区、tests/smart/、本区文档。 | OA-015C 首包先写无IO确定性文本规则/结构候选、脱敏样例及纯域校验；合并冻结后才编码，禁止直接调用云/API/真实附件、模型联网或核心DB。安全本地入件/OCR真正接入需 A 的凭据会话/认证（OA-011A 仅授权底座）及附件隔离、B 的普通草稿/价格与源契约完成；没有 delivery.orders 不得确认生成草稿。OA-015D 不影响首包。|

依赖 core→delivery→smart（只依赖必要已发布契约）；严禁 core 反向依赖 B/C。B/C 可以并行准备纯域代码、测试/需求映射，但任何可写服务必须等对应上游已合并、同SHA守卫可验证。UI 共用应用壳与真实 router、导航、token、组件注册需要共享评审和 Muse批准；各区已批准视觉包才实施自身页面，禁止为等视觉阻塞别区 API。三线各一独立分支/PR；按 core/delivery/smart 前缀标标题、变更目录、测试、门禁和状态。

## 2. 共享冻结契约（不声明现已实现）

已合并地基文件/目录真实为 apps/api/src/app.ts/config.ts/start.ts、packages/contracts/src/index.ts/decimal.ts、packages/domain/src/index.ts、packages/db/prisma/{sqlite,postgres}/schema.prisma 与各自 migrations、根工作区/锁/CI。现有 health route /api/v1/health 只证明存活，保持兼容；不得假装已有业务端点。现有 BigInt 传输 parseInt64/parseNonNegativeInt64/formatInt64、UUID、org_id/project_id、DocHeader/Line、PostingEvent、JournalEvent/Line、Idempotency/Outbox 及两方言约束只作 core 所有共享底座。不得另造金额类型、账本和订单库。

- **身份与上下文**：由 server 验证会话确定 actor_id、effective roles/scopes；业务项目/company/warehouse 必须服务端从授权范围与实体归属核验（UUID+复合FK）；来自 client/模型的 actor、scope、price、cost、role、状态或外部ID不可信。关闭功能∩RBAC∩项目/仓∩字段投影默认拒绝；401 未登录、403 权限、404 私有对象可统一、409 版本/状态/幂等冲突、422 业务不变量失败。拒绝响应不带对方身份或成本信息。HTTP 成功既有 health 形式保持；新业务响应和领域 schema 由共享契约PR确定且 requestId 必有。
- **已合并共享授权契约（OA-011A）**：真实代码 packages/db/src/role-catalog.ts、authorization.ts、authorized-documents.ts 属 core 共享底座；B/C 不复制或修改，新增动作/字段须按架构批准的共享目录迁移并同步吊销受影响会话。六固定代码 OWNER/FINANCE/ADMIN/WAREHOUSE/PURCHASER/SALESPERSON（老板/财务/行政/仓库/采购/业务员），非新增司机/录单员角色。真实认证后的 AuthenticatedSubject 为 orgId/userId/authVersion；loadEnabledSubject 不能代替凭据认证，当前尚无登录安全会话或业务 HTTP 路由（OA-011B 待做）。同一真实交易内用服务端从对象解析的 org/projectIds/warehouseIds/makerId/approverId 等调用 authorize / requireAccess；一个符合动作的角色须同时覆盖全部目标项目与仓，禁止跨角色拼接，OWNER 仍限本公司与真实存在归属及目录动作；审批需不同人，过账需 maker/approver/actor 三个不同有效主体及正式业务审批/食安/账额校验。scope grant 不缓存；projectAuthorizedRecord 正向投影、子对象另查范围，不透传 raw row；readAuthorizedHeader/listAuthorizedHeaders 仅已具备采购/销售单头内层读取，不冒充业务 API。员工停用、角色/范围增删等 authVersion 递增并使旧会话失效，实际会话仍由后段实现。详情见 [角色权限底座](09-core-role-permissions.md)。
- **数据所有权**：core 主数据/SKU及单位版本/客户项目，普通销售 doc/header/line、正式采购/库存/实际发运/签收、AR/AP和现金/发票、审计/附件/权限均唯一来源。delivery 只拥有其价格规则、采购建议任务/来源关系、分拣箱/路线和业务报表扩展，以及普通获权 SKU 检索快录与手工采购往来分类/报价记录。smart 独占客户常购/复购、供应商评分及指标分级（各自开关），delivery 仅只读引用已启用且获权结果，不另建表或实现；smart 也拥有候选识别/别名审批/扩展规则和任务投影、对账确认元数据、评分/分析投影，不能执行核心过账；用同一 draft service 创建普通销售DRAFT，唯一来源/行版本确认绑定，一次原子确认禁止隐式 submit。表示订单发布/批准由 core 正常业务服务唯一完成，AI 草稿归 delivery 页的同一订单ID池。采购/分拣/库存/签收/费用各模块引用正式事实，不用各自 shadow ledger。共同费用桥接及签收一次AR仍遵现规则。
- **候选事件目录（架构冻结，不是本轮扩展已有 FOUNDATION_TEST 入口）**：接单/AI确认事件 ORDER_DRAFT_CREATED 只草稿；ORDER_APPROVED 正常审批（非过账，可计入缺口/预留）；PICK_RECORDED、LOAD_CHECKED、DELIVERY_ASSIGNED 是任务记录，不动帐存；GOODS_RECEIPT_POSTED 唯一核准入库+AP、STOCK_DISPATCH_POSTED 唯一出库转在途、DELIVERY_SIGNATURE_POSTED 唯一实签+收入/AR/成本、DELIVERY_REJECTED 在途返隔离、RETURN_POSTED/REVERSAL_POSTED 按原事件有界逆向、PAYMENT_ALLOCATED/REVERSED 仅财务原流程核销、INVOICE_MATCHED/REVERSED 仅发票额度（非真实支付/税控）。各模块扩展 event_kind 需架构批准，必须分别明确来源行/occurrence/version、是否 posting_event 与相应守恒；纯任务/草稿不允许写入当前只为真实过账预设的 posting_event 表，不为凑封口随便生成 journal。已过账一次提交，不用异步事件补偿重复扣款；outbox 生效消费须另加投递去重状态，现 append-only outbox 不 UPDATE。事件只由 core 领域命令写入，B/C 引用正式结果（受权 DTO），不得直写其表/公共事务助手。消息重放按 event id、业务源行+kind+occurrence、scoped idempotency、防跨租户/项目代理重复入账。所有金额 int64 规范整数字符串（总分 cents、单价price_e4、量qty_e3、税率bps）及既有分摊精度，日期Asia/Shanghai，时间UTC，入账同一事务。
- **跨区最小 API契约冻结点**：core 将提供 auth/scoped lookup、SKU/客户项目/单位与有效规则读取、附件受权取、普通 sales draft.create/approve、采购/库存发运/签收/拒收/红冲及 AR/AP 查询等单一用例；具体 path/schema 写独立契约提案，经批准才接线。B 提供 quote preview（只返回许可结果/版本，不暴露原成本）、普通草稿来源引用、需求/配货与人工配送任务；C 的 prepare+confirm 仅使用前者的业务草稿契约，confirm 输入是 task_id+expected_version+已人工确认行+幂等键，server 重新验证数量单位、项目与价格，成功返回 draft_id（DRAFT），不能自动发布/调用过账。所有 API 改写语义、共享 DTO、跨区调用、授权动作/字段或事件须明确错误/重放/迁移与兼容测试；未实现接口在测试中只能明确 fake contract，不创建空路由返回假成功。
- **共享文件**：两方言 schema/migration、DB驱动事务、共享 index/barrel/route注册、权限矩阵/feature registry、实体共享关系、状态/事件枚举、API通用封装、根包/锁/CI、设计基线与业务路由外壳是共享；连 A 也不得在其领域 PR 默改契约。需求提案先写 docs/contract-change-<工作包>.md（为何、路径与字段、兼容影响、迁移回填、测试、归属），总框架师批准对应共享PR 后执行；审查及独立测试仍必须PASS。B/C 不自行改或复刻共享模块，纯域目录接入口如果需要公共 package export 由共享PR或架构师书面批准的最小变更完成。各区普通功能PR不得跨区夹带实现。

## 3. 迁移编号分配账与串行合并

真实既有双历史均含 20261230000100_foundation（#4）与 20261230000200_rbac（#6），已核实双方言同名。禁止更改其 SQL/校验或 migration_lock；两方言后续必须同期添加、同目录名、不同方言SQL但同业务约束。**全局一份追加编号账，由总框架师根据实际已合并最大号和当前预约状态在共享契约提案中分配**；不能让 B/C 按各自时钟自动生成迁移、预留巨型不连续区间或在较晚已合并号之前插迁移。优先顺序 core 身份及会话→core 主数据/正式交易依赖→具备条件的 delivery→smart。当前冻结预约表：20261230000100_foundation 已合并；20261230000200_rbac 已合并；**下一最小序号 20261230000300，预约 core OA-011B 安全会话/凭据（预计目录后缀 core_session，待实际提案确认，非已建迁移）**。如该包不需迁移，PM登记释放再分配；B/C 不占号。其后号码采用严格大于已合并最大/已登记在途号的有效 UTC 14位序号，附 zone+workpackage 易辨后缀，PM记录“预留号/归属PR/基础SHA/两方言/状态”。B 的 OA-012A 和 C 的 OA-015C 首纯域包**无迁移号**；只有批准且已排到共享合并队列时领当前下一个可用号，不能提前写碰撞 schema。若新 main 或并行高优先 PR 占号，尚未合并候选重放迁移/重新编号前要先收回原预约、不得重复应用；已合并迁移绝不改，修复用新追加号。校验既有SQL摘要不变，SQLite/PG fresh install + 同一旧库 upgrade（含数据/约束/rollback 覆盖、恢复副本）+ 重跑无重复、资金及租户不变量测试。业务未就绪时不建“未来空表”到生产。
 
## 4. 单点审查/测试与门禁队列

PM 同时接 A/B/C 日常任务、PR、阻塞情况，只设一个架构师、一个共享只读审查员、一个独立真实测试员，全部 gpt-6.2-astra · Ultra。三个线可以平行开发各自受权范围，但合并队列严格 core优先；共享DDL、根文件、API注册、跨区契约串行提案/合并。每轮需实际读最新 main docs 和 ownership，报告读到SHA；PR标 zone、依赖/变更清单、contract批准证据、迁移编号、真实运行命令/计数、CI URL、审查结论和测试证据。
 
门禁要针对同一最终 head 与目标 main：排队时先从最新 main 同步检查无覆盖/重复、schema/设计原件无误；任何新 head、共用依赖或 base 变动导致结果过时，重新 CI→只读审查→独立测试（可在不混淆 SHA 的前提下并行核对），全部三绿且无阻塞才允许 merge。未申请/未验证的新 API/共享迁移使 PR 返回开发线修订，不给“假成功”；未实现功能仍关闭。若 B/C 等共享工作，先做纯域样例/文档或等依赖，不占用 A 发布目标，不在其 PR 偷入空实现/未完成表。core 独立回归用 delivery/smart 都关闭的真实流程；再按每区单独启用和混合角色做兼容验证，确保关闭后的历史可查可核销、所有原不变量无倒退。生产、外部真实身份、付费、真实资金/税控、小程序正式发布均须遵循用户另行批准要求。

- [core] 预约 20261230001600_core_manual_sales_order（OA-015-core-S1），两方言紧随 01500，只有人工售单，不分配后续正式预占编号；见 [契约](contract-change-OA-015-core-S1.md)。

- [core] 预约并冻结 20261230001700_core_stock_reservation，基于 main cf56902b（最新01600），分支 core/oa-014-c-stock-reservation；预占/释放与客户余效政策同一 PR，另包另号办理物理出库。见[契约](contract-change-OA-014-C.md)。

- [core] 预约并冻结 20261230001800_core_stock_dispatch_transit（OA-015-core-S3），基线 main ea67ce3f，两方言追加，core/oa-015-s3-stock-dispatch。见[正式出库与在途库存](contract-change-OA-015-core-S3.md)。

- [core] 冻结 20261230001900_core_delivery_signature_receivable，基线 5a25b408，分支 core/oa-015-s4a-signature-receivable；见 [S4A](contract-change-OA-015-core-S4A.md)。

## 02000 Core C-B1 正式冻结
基准 main c2c396795b77f515f7261f2e5ef9f624e2365cf8、#33主干FULL_POST run53110415178 attempt2真实409/304/22。唯一 `20261230002000_core_delivery_reject_return_quarantine` 双方言，分支 `core/oa-cb1-reject-return-quarantine`。[C-B1冻结](contract-change-OA-CB1-reject-return-quarantine.md)、[闭环大包路线](roadmap-business-bundles.md)、[两线复用路线](roadmap-cross-project-reuse.md)；按相邻业务独立时点集成一次最终门禁，申请、审核、真实资产结转仍各自分离。禁止本包跨项目互联。架构、独立审查、独立QA Ultra；常规开发High，难点Ultra（本包Ultra）。001–019及原门禁不改；[Thermos现行规则](review-thermos.md)。

- 02200 C-B3：[内部现金登记及核销](contract-change-OA-CB3-cash-registration-allocation.md)，保留021已签业务红冲依赖，与023共用原项事务协调而不合并现金及发票额度。
