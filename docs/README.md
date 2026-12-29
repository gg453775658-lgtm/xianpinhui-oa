# 鲜品荟 OA｜工程决策入口
**架构师定稿 v1.1｜2026-12-30｜广西鲜品荟供应链服务有限公司**。内部管理系统，不是商城，不是法定会计总账或税务申报工具。本文是架构决定，不是软件、测试通过记录或上线许可。本文及同包文件经门禁入库后，以仓库受保护基线 docs/ 为唯一事实。未入库时本包仅为待入库交接件，不存在另一个生效版本。每个子代理先读取目标版本 docs/，在 PR 注明阅读的文档基线 SHA；冲突先改 ADR、复审再改实现。首仓若无 docs/，唯一引导例外是本包的独立 docs PR；只能用空初始说明建立基线，不得借此直入业务功能。
 
| 阅读顺序 | 用途 |
|---|---|
| [01-architecture.md](01-architecture.md) | 初稿审查、责任、技术决策 |
| [02-data-model.md](02-data-model.md) | 表组、外键、精度、状态与事务 |
| [03-workflows.md](03-workflows.md) | 过账事件和追溯、观麦导入、异常分录 |
| [04-security-operations.md](04-security-operations.md) | 六角色权限、隔离、日志与备份 |
| [05-delivery-acceptance.md](05-delivery-acceptance.md) | 分期 PR、真实验收脚本与证据 |
| [06-muse-handoff.md](06-muse-handoff.md) | 视觉包/资料一次性交接、红线 |
| [07-engineering-foundation.md](07-engineering-foundation.md) | 工程底座 OA-010A 的已入库口径 |
| [08-guanmai-roadmap.md](08-guanmai-roadmap.md) | 观麦参照新增待办、数据预留、分期与验收（不改 OA-010B） |
| [09-muse-design-addendum.md](09-muse-design-addendum.md) | Muse/agy 双端设计补充任务（尚待批准视觉稿） |
| [10-ai-intake.md](10-ai-intake.md) | AI 图片/文字录单、草稿确认与零新增API账单门禁（不改 OA-010B） |
| [design/README.md](design/README.md) | 设计基线：Muse 已批准 v1；含十页原型、默认决定与实现后对稿规约 |

**首条交付路径**：采购登记 → 质检验收 → 入库与应付 → 销售 → FEFO 出库 → 送货/签收 → 应收与成本 → 收款核销 → 发票勾稽 → 项目账。采购付款同理，仅内账登记。无真实资金、无税控、无部署/发布。开发用独立 [示例] 数据，真实开账、外部账号、生产环境禁止默认初始化。
