# D-B3a 销售需求与备货覆盖 · 仅隔离夹具候选

- 基准 main e27e543a；总框架师冻结 WEB-09 的第一阶段严格只读范围。无迁移、无任务写路径；不将待核的实际供应承诺写成已确认到货。现有唯一业务事实不变。
- 请求：`GET /api/v1/delivery/projects/:projectId/warehouses/:warehouseId/demand-board?skuId=UUID&throughDay=YYYY-MM-DD`（含当期截止日、此前逾期尚未完全发运的已批准行）。同一事务中交集核验 `stock.reservation.read` 与 `inventory.read`，仅共同获权的 OWNER/WAREHOUSE/FINANCE；现采购、业务员不扩权。只允许实际业务项目的合法仓/SKU基础单位。返回固定无价税、成本、个人客户、供应商、原件、操作者数据的 DTO。
- 同一已验证事务读取既有 approved/current 订单行、正式 held/sent 库存台账、实际收货与历史证明核验、客户效期条款、当下库存候选资格与实际已拒/退返仓隔离。原件核验沿已有 FEFO 两次有权快照＋真实文件校验（两次业务前沿一致才出结果），不把不同路由/时间的前端数据拼成净缺口。复用当前 approved frontier 的只读同源过滤，既有无过滤路径的业务语义不变。
- `remaining=approved−held−sent` 一次形成，分配只占已核库存未锁量的内存候选，按交期/稳定行号排序、批次 FEFO 到期日/入库日/层ID逐一消耗，不能重复覆盖。逾期、当前无政策/未满足客户保质期等明确区分；无法验证库存资格的物理量不抵扣，单列待核；隔离量（含返仓）永不抵扣。200行/200层上限，完整性不可证则 INCOMPLETE、所有合计 null、无部分假结果；同一候选 API 不改变任何业务表。已核未覆盖量仅当前已核库存视角，不是净采购缺口。PO 日期不是供应承诺，到货与采购净缺口恒为 null；不承诺未来食安可用。
- Web 组件 `apps/web/src/modules/delivery/DemandBoardCandidate.vue` 使用已批准 WEB-09 的分仓/SKU/交期、汇总水位及行追溯表；只接受上层实际获权 scope，不自行扩展权限。现组件与显式fixture路由都未注册到原 App/导航，未打开 delivery.demand、不触发实际外部渠道。正式发布需供应承诺证据与独立能力门禁。无法通过本候选接正式采购单或生成任务。
- 最终验收入口：`tests/delivery/demand-board.test.mjs` 调实际采购、质量审批/入库、已批销售、预占及真实发运后，发起真实 fixture-only GET，以真实合成[示例]物料、客户和订单检查已核/待核、同SKU不能二次占用候选库存、仅规划采购不算准点供给、权限与业务表无变化。SQLite 测试已编写未运行；PostgreSQL 最终用同一 `runDemandBoard(t,await createPostgresFixture())` 入口在已授权隔离PG运行，并补满200行/层断点、原件无法校验、报告失效/逾期、政策变化、实返隔离及浏览器页面实测；本轮不声称完整验收。所有真实经营数据不得进入此测试夹具。

## 最终 PostgreSQL 注册交接
- 新增 `tests/delivery/demand-board-postgres.mjs`，直接使用现有 `createPostgresFixture()`（完整当前迁移、真实隔离PG）和原 `runDemandBoard` 同一真实业务场景。无环境条件跳过、无 SQLite 回退、不复制或削弱原断言。SQLite 入口保持原样。
- 唯一集成人在 `tests/postgres.dbtest.mjs` 顶层仅追加一行：`import './delivery/demand-board-postgres.mjs';`（避免与029/C-B6a并行改同一注册文件）。此后现有 `pnpm run test:db:postgres` 自动包含同一场景的真实PG执行；不得把独立模块存在当已挂全量。若独立排查该用例，仅在最终验收阶段按现有隔离PG配置先构建，再执行 `node --test tests/delivery/demand-board-postgres.mjs`；它不是普通SQLite全量自动发现的 `*.test.mjs`，不应错误运行双份数据库用例。
- 两库同一真实金样校验 14000 已批、3000 实发、2000 held、9000 未预留、3000 候选覆盖、2000 已核未覆盖、4000 待核、2000 隔离，且已批准但无供货承诺的 PO 不计入确认到货。未知确认到货与净采购缺口必须为 null；按同一场景复验多行共享库存不重复抵扣、权限隔离及反复查询业务表快照值完全不变。
- 本交付只增加最终成品PG可执行入口和唯一集成人注册说明；未挂公共注册文件、未运行SQLite/PG或CI，未验证合成金样实际通过，未替代最终成品验收。

- 最终验收入口合成更新：在09929c6的本地验收候选，所述唯一import已登记在主PG文件；保留D-B3a SQLite和原全部PG入口。实际测试尚未执行。
