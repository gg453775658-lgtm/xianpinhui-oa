# C-B5A-01｜隔离实存整层复检（core，开发候选）
基线：main e27e543acf7145a9da1f8bc342ea0c7b5842d506，已读 docs/README、009证照登记、013证据策略、014原始层/FEFO、020未签返仓、021已签实退；框架决定：在本包分配 20261230002600_core_quarantine_recheck。未入库的旧「02600录单来源」为规划，不能占用本号。目录内既有参考稿不被修改。

## 事实、动作与不可售界限
- 仅三种已实际过账的实物层：采购原始 QUARANTINE 成本层，未签拒收完成实际返仓的隔离层，已签后有实物退回并已过账的隔离层。未返仓拒收、无实物价差红冲、普通可售在库、异项目仓层均非来源。
- 仓库按授权组织/项目/仓登记整层现场检查。来源头、原始层、SKU、批、单位版、实时应存数量来自服务器，实点允许零或多/少，不自动补事实。日期用上海业务日，不得早于实际到货/返仓或晚于当日。
- 登记→独立 ADMIN 复核；原登记人可撤回待审。OWNER 只读；管理员不因角色名获得库操作。每个物理来源只有一个待审轮次。只追加历史，新轮次不覆盖旧证据。新的窄权限在迁移中添加，仅原有 OWNER/ADMIN/WAREHOUSE 人员按既有 auth_version 方式刷新会话。老版本迁移文件不动。
- 仅当检查正常、数量一致、来源和批次可核、今日批准政策有效且有足够余效、政策要求的当期供应商/实际厂家/确切批次资料齐全时，独立人工可选“复检通过待独立放行”。按 009/013 当前真实审核版本、有效日、原件归属、原件字节读取；文件核对在事务外，写时第二次确认授权和事实快照。证据不可读不能收“待放行”；非放行记录保留未核状态。没有政策不从示例猜允许期限。
- 两种复核终态均为 QUARANTINE、isSellable=false；业务服务没有释放、分拆层或财务写入口。库存、成本/原账、原AP、FEFO、既有隔离标志原样。C‑B5A‑02 统一质态转移是另一包，不能从此待放行状态直接发货。

## HTTP 与调用方
沿用原 WEB Cookie+CSRF / MINI bearer 机制；无运行配置时仍然只有 health。scope = /api/v1/core/projects/:projectId/warehouses/:warehouseId/quarantine-rechecks
- GET /api/v1/core/my/quarantine-recheck-scopes：真实同角色项目仓组合，游标分页，只提供范围/名称。
- GET scope/sources/:kind（PROCUREMENT、REFUSED_RETURN、SIGNED_RETURN）：来源选取、按 id 分页；敲定数量时重查真实来源。
- GET scope[/:id]：清单或逐轮详情、冻结数量和证据历史，以及当前证据选项。详情的 current 是材料元数据，正式决定才核原件字节。
- POST scope：sourceKind、sourceLayerId、actualInspectionDate、observedQtyE3（非负规范整数串）、physicalResult、reasonCode。
- POST scope/:id/review：expectedVersion、decision、evidenceRefs[{slot,recordId,version}]、reasonCode。继续隔离可明确提交 []，不冒称已核证。
- POST scope/:id/cancel：expectedVersion、reasonCode=ENTRY_WITHDRAWN，仅本人待审。
- 所有变更沿用 Idempotency-Key，主体/项目/仓+相同输入返回原回执，不同输入不覆写旧命令。无自动释放键；无财务字段。对外展示元数据有显式白名单，不暴露文件路径/密钥或原供应商价格。
- Web 工作台「隔离实物复检」+native 同名入口；沿既有 web12/31、mini06/16 视觉和字段骨架，未做视觉定稿/真机验收。支持授权范围/源层分页、实点（不带默认值）、已核证据、分人操作和回执；Web 原件复用原档案下载的独立权限。

## 迁移与最终成品验收（未实跑）
- 02600 双库新增 case/event/evidence 三张表（不复制库存或账），实际源+同仓+原层约束、每轮提交封口、复核态序、证据不可变。兼容既有 25 及更早的精确前缀、新库识别和附件恢复摘要（旧前缀的旧摘要不改变）。
- 原库 fresh/latest 断言：以下每条原先精确25并核对第25步的用例，现精确26并在保留全部第25步及更早断言的同时断言02600的完整名称。路径在 tests/core/：
  cash-allocation/http-suite.mjs、customer-grade-suite.mjs、evidence-attachment-suite.mjs、evidence-register-suite.mjs、fefo-suite.mjs、goods-receipt-posting-suite.mjs、invoice-reconcile/http-suite.mjs、purchase-order-suite.mjs、receipt-arrival-suite.mjs、receipt-disposition-suite.mjs、supplier-manufacturer-suite.mjs、warehouse-master-suite.mjs。
- tests/core/reservation-permissions.mjs 仅新增精确的三个026业务动作，旧版本角色/项目/仓测试只排除这三个新增动作，并非扩大授权。tests/delivery/private-leaf-db.mjs 检查连续001–026、末两项精确名称；private-leaf-schema.test.mjs 同步标题。tests/delivery/historical-draft-upgrade-suite.mjs 明确升级到第25个真实迁移，保持25的既有断言及旧单据验证（不改为宽松阈值）。
- 最终验收新增 tests/core/quarantine-recheck-suite.mjs，用原 HTTP 夹具从 *非空* 25 升 26；保持原25校验和、账、三分角色。运行入口 tests/core/quarantine-recheck.test.mjs、tests/postgres.dbtest.mjs。逐项验收采购隔离、两个返仓来源、跨项目/多角色异人、历次记录，差数、缺证、证照撤回、政策停用、过期、幂等、原 FEFO 不可售、实存/成本/账未变，以及复制后的复检史。
- 以上是程序与验收定义，不是测试结果。等全量集成产品时执行完整 SQLite/PG 工作流、原件核查、Web及开发者工具页面/截图，核对真实操作回执。不连接正式库，不进行真实经营决定、真实实物放行、支付、提审、生产部署或付费。
