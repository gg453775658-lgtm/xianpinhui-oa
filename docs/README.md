# 鲜品荟 OA｜工程决策入口
**架构师定稿 v1.1｜2026-12-30｜广西鲜品荟供应链服务有限公司**。内部管理系统，不是商城，不是法定会计总账或税务申报工具。本文是架构决定，不是软件、测试通过记录或上线许可。本文及同包文件经门禁入库后，以仓库受保护基线 docs/ 为唯一事实。未入库时本包仅为待入库交接件，不存在另一个生效版本。每个子代理先读取目标版本 docs/，在 PR 注明阅读的文档基线 SHA；冲突先改 ADR、复审再改实现。首仓若无 docs/，唯一引导例外是本包的独立 docs PR；只能用空初始说明建立基线，不得借此直入业务功能。
 
| 阅读顺序 | 用途 |
|---|---|
| [01-architecture.md](01-architecture.md) | 初稿审查、责任、技术决策 |
| [02-data-model.md](02-data-model.md) | 表组、外键、精度、状态与事务 |
| [03-workflows.md](03-workflows.md) | 过账事件和追溯、观麦导入、异常分录 |
| [04-security-operations.md](04-security-operations.md) | 六角色权限、隔离、日志与备份 |
| [05-delivery-acceptance.md](05-delivery-acceptance.md) | 分期 PR、真实验收脚本与证据 |
| [review-thermos.md](review-thermos.md) | Thermos：PR安全与代码质量双量表、问题分级及审查证据 |
| [contract-change-OA-CI-EFFICIENCY.md](contract-change-OA-CI-EFFICIENCY.md) | CI免费额度去重、真实版本证明、稳定汇总门禁 |
| [06-muse-handoff.md](06-muse-handoff.md) | 视觉包/资料一次性交接、红线 |
| [07-engineering-foundation.md](07-engineering-foundation.md) | 工程骨架、API 存活与工具链 |
| [08-database-foundation.md](08-database-foundation.md) | 双方言迁移、隔离夹具及过账基础 |
| [09-core-role-permissions.md](09-core-role-permissions.md) | core：六角色、作用域、默认拒绝及字段投影 |
| [10-core-safe-session.md](10-core-safe-session.md) | core：隔离安全会话与认证地基 |
| [contract-change-OA-011B.md](contract-change-OA-011B.md) | 总框架师批准的 OA-011B 共享接口及第三迁移 |
| [contract-change-OA-011B-rate-hardening.md](contract-change-OA-011B-rate-hardening.md) | core 登录限流专用事务、真实并发门禁补强（无迁移） |
| [contract-change-OA-012-core-A.md](contract-change-OA-012-core-A.md) | core 项目/客户主档、归属及第四迁移批准契约 |
| [contract-change-OA-012-core-B.md](contract-change-OA-012-core-B.md) | core SKU、基础单位、不可变换算版本与项目SKU第五迁移 |
| [contract-change-OA-012-core-C1.md](contract-change-OA-012-core-C1.md) | core 供应商、实际厂家、采购合法渠道第六迁移及后续资质口径 |
| [contract-change-OA-012-core-C2.md](contract-change-OA-012-core-C2.md) | core 唯一原仓锚、仓profile与项目双范围第七迁移 |
| [contract-change-OA-013-A.md](contract-change-OA-013-A.md) | core 私有原件、受权读取、不可变记录和隔离附件恢复第八迁移 |
| [contract-change-OA-013-B.md](contract-change-OA-013-B.md) | core 资质主体/批次登记、不可变原件版本、独立审核撤销第九迁移 |
| [contract-change-OA-013-C.md](contract-change-OA-013-C.md) | core 采购计划、不可变内容版本、独立审批第十迁移；不产生验收、货权、库存/AP/资金或食安合格 |
| [contract-change-OA-013-D1.md](contract-change-OA-013-D1.md) | core 实到物理事实、统一生产批次、报告引用与独立核实第十二迁移；不确权、食安、库存/AP或资金 |
| [contract-change-OA-013-D2.md](contract-change-OA-013-D2.md) | core 显式准入策略、实际暂收的独立质控/货权处理与产权原件V3第十三迁移；未入库、未过账、非食安放行 |
| [contract-change-OA-014-A.md](contract-change-OA-014-A.md) | core 正式入库、成本层、IN库存、AP与原账原子封口第十四迁移；历史桶非当前可售 |
| [contract-change-OA-014-B.md](contract-change-OA-014-B.md) | core 当前资格复核与稳定FEFO候选，只读无DDL、非预留/出库/可售保证 |
| [contract-change-OA-011-feature-configuration.md](contract-change-OA-011-feature-configuration.md) | core共享持久化禁用预配置、固定36目录与双OWNER独立审核第十一迁移；不启用扩展 |
| [roadmap-zones-and-references.md](roadmap-zones-and-references.md) | 三区独立排期、统一三源处置矩阵与开启门禁（最新指令） |
| [three-line-freeze.md](three-line-freeze.md) | 三线归属、共享接口/事件、迁移编号与单点门禁冻结 |
| [roadmap-delivery-reference.md](roadmap-delivery-reference.md) | 配送功能细则、归属和 GM 验收 |
| [spec-competitor-enhancements.md](spec-competitor-enhancements.md) | 智能增强功能、模型预留、CMP 验收 |
| [spec-ai-intake.md](spec-ai-intake.md) | AI 本地优先图片/文字入件、仅草稿、免费通道门禁 |
| [muse-design-addendum.md](muse-design-addendum.md) | Muse/agy 新增与导航差分（非已批准设计稿） |
| [design/README.md](design/README.md) | 设计基线：Muse 已批准 v1；含十页原型、默认决定与实现后对稿规约 |

**首条交付路径**：采购登记 → 质检验收 → 入库与应付 → 销售 → FEFO 出库 → 送货/签收 → 应收与成本 → 收款核销 → 发票勾稽 → 项目账。采购付款同理，仅内账登记。无真实资金、无税控、无部署/发布。开发用独立 [示例] 数据，真实开账、外部账号、生产环境禁止默认初始化。

- [OA-012-G1｜客户分级唯一主档与真实独立审批](contract-change-OA-012-G1.md)：01500 Core客户分级；配送价格/真实启用仍独立未实现。

- [core｜人工销售单与独立审批（S1）](contract-change-OA-015-core-S1.md)：人工条款、价税快照、无库存/应收副作用。

- [core｜客户余效政策与正式库存预占/释放](contract-change-OA-014-C.md)：01700 独立审批，显式终态才解锁；不动实存或财务。

- [core｜正式出库与在途库存](contract-change-OA-015-core-S3.md)：01800 按实际批次部分或全量出库；签收前不确认应收、收入或销售成本。[隔离验收与恢复边界](qa-OA-015-core-S3-fixture.md)。

- [core｜正向签收、在途核销及项目应收（S4A）](contract-change-OA-015-core-S4A.md)：01900 独立登记/审核/财务确认，拒收、返仓、红冲和现金核销另包。[验收与旧幂等兼容](qa-OA-015-core-S4A.md)。

- [core｜C-B1 未签拒收、实际返仓与隔离库存](contract-change-OA-CB1-reject-return-quarantine.md)：02000 已冻结，候选范围；仅实际独立过账返仓转隔离资产，原019正向已签应收保留。
- [业务闭环大包路线](roadmap-business-bundles.md)、[两线可复用架构路线](roadmap-cross-project-reuse.md)：正式路线原件，不代表已实现跨项目互联。

- [三日核心并行冲刺冻结](sprint-72h-parallel-freeze.md)：受控本地021–025叠加、连续真实门禁，不代表上线。

- [core｜C-B3 内部资金登记与实际核销](contract-change-OA-CB3-cash-registration-allocation.md)：02200，真实隔离业务，不执行实际资金。

- [delivery/smart｜真实价格与代客/智能文字普通草稿](delivery/oa-02400-02500-draft-integration.md)：024/025受控连续真实数据库和能力 gate，确认只生成普通DRAFT，不自动审批/锁货/出库/入账；云/OCR未实现。

- [core｜成品正常材料选择与中性软件发运预览](contract-change-OA-core-closure-read-projections.md)：无DDL，真实原业务授权，不声称食安放行、正式票据或设备打印。

- [core｜C-B5A-01 隔离实存的现场复检和独立复核](contract-change-OA-CB5A01-quarantine-recheck.md)：02600，待独立放行≠可售，不改库存或账。

- [C-B5B-01 基础库存盲盘冻结契约与后续质量边界](contract-change-OA-CB5B01-inventory-count-and-CB5A02-boundary.md)；[02700 开发候选实施与成品验收手册](inventory-count-02700.md)。

- [core｜OA-021 / C-B6a 隔离备份恢复演练运行手册](qa-OA-021-isolated-recovery-drill.md)：仅新合成隔离夹具，实际独立 DB+原件快照和恢复，最终执行；不涉正式期初、生产数据或生产恢复。
- [02800 受控文件与本地图片录单 → 统一草稿](./delivery/intake-02800.md)
- [D-B4 人工实拣与内部配送任务](delivery/d-b4-picking-internal-trips.md)（开发候选，待最终验收）。
