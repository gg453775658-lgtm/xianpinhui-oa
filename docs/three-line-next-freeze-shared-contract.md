# 下一轮三线共享来源和开关｜02600 实施冻结

> **历史提案，已被取代**：本文中的拟号 02600 从未登记给录单；实际 02600 为隔离复检，02700 为盲盘。文件与图像录单以 [02800 实施契约](./delivery/intake-02800.md) 为准。历史草稿保留作溯源。

基线：GitHub main `e27e543acf7145a9da1f8bc342ea0c7b5842d506`，树 `7182987eb141fb2fd9341fb9e5ee846aaedd5139`。配合总框架师《下一轮并行开发契约》阅读。本文只登记架构师冻结的候选身份、目录及依赖，不是已注册数据库迁移、正式 API、功能启用或验收证明。

## 1. 本包边界

- 现有正式来源 MANUAL、INTERNAL_PROXY、SMART_TEXT、原来源回执、状态、价格、财务事实照旧。统一订单服务不增加影子销售表。
- 新来源名称 DELIVERY_FILE、SMART_IMAGE 目前属于未发布的候选身份，不能调用现有普通销售来源服务冒充文字或代客来源。
- 原 feature_catalog、现有角色权限、正式销售来源表及财务账完全不修改。现有 capability imageIntake/cloudIntake 均保持 false。
- 当前已有文件和图片候选为示例／本地预览，未挂正式受控候选写入 API，也没有实际使用本候选持久化的服务。本轮只有契约冻结；不得创建空迁移、声称运行时已经存储候选或启用功能。

## 2. 独立规划目录

| 候选来源类型 | 对应规划键 | 规划状态 | 启用 | 未来前置能力 |
|---|---|---|---|---|
| DELIVERY_FILE | delivery.fileImport | NOT_IMPLEMENTED | false | delivery.orders/prices、普通草稿服务、受控文件原件与格式证据、人工确认 |
| SMART_IMAGE | smart.imageIntake | NOT_IMPLEMENTED | false | smart.aiIntake、delivery.orders/prices、安全原件、本地真实识别或人工降级、逐行复核 |

以上不是正式 feature_config 键登记或新增授权。后续独立纯目录不得注入运行时注册表，不增加配置操作或开启能力。没有实际受控入口消费候选存储前，仅保留此规划规范。

## 3. 双库候选身份模型

拟定连续迁移名 **20261230002600_planned_intake_sources**（两库同名；目前尚未创建）。字段按已冻结的独立候选身份，不保存正式订单、原件文件、价格或确认业务。

### intake_candidate_source

| 字段 | 存储口径 |
|---|---|
| org_id, project_id | 现有组织、授权项目标识 |
| source_kind | DELIVERY_FILE 或 SMART_IMAGE |
| source_object_id | 服务端分配 UUID，同原规范 |
| warehouse_id, customer_id | 已有授权项目仓库、项目客户引用 |
| created_by, created_ms | 服务端真实经办人及正整数 UTC 毫秒 |
| external_namespace, external_order_ref | 可空；仅 DELIVERY_FILE 可同时保存来源名称空间和真实稳定外订单号 |

主键 (org_id, project_id, source_kind, source_object_id)。稳定外订单身份在真实、同一 source_kind 及 project_id 范围内登记，唯一 (org_id, project_id, source_kind, external_namespace, external_order_ref)；名称空间/外部单号同时存在或同时为空，缺号不编造；无外号者允许多个独立 source_object_id。真实组织、项目仓和项目客户、经办人外键保持原范围语义。原有正式销售来源表不变。

### intake_candidate_revision

| 字段 | 存储口径 |
|---|---|
| org_id, project_id, source_kind, source_object_id | 复合父来源身份 |
| source_version | 正整数 BIGINT，接口十进制字符串 |
| capture_request_id | 服务端捕获凭据 UUID |
| content_digest | 可空内容摘要，仅辅助证据和重复提示 |
| created_by, created_ms | 服务端真实经办人及 UTC 毫秒 |

主键 (org_id, project_id, source_kind, source_object_id, source_version)，外键对应候选源全部四字段；唯一 (org_id, project_id, source_kind, capture_request_id)。捕获凭据重试对应原版次，不把不同合法订单因相同内容摘要合并。真实修订新增版本，不覆盖旧版，保留来源身份和历史。候选仅有上述字段，不保存 header_id、不持有正式价格/账目/确认信息，不存原文件与图片字节。

## 4. 实施与后续正式来源范围

1. 当前已开发的示例预览、图片本地降级候选仍保持独立。当前无真正的候选持久化使用者，故此轮仅文档冻结，不注册 02600，不制造空迁移。
2. 一旦真实受控候选存储服务具备消费条件，由集成人补齐 SQLite+PostgreSQL 02600、实际候选读存服务、真实 schema 兼容清单与最终验收用例。同一个正式开发包须维持既有 02500 业务完整运行，不回改旧迁移或重录历史。
3. 真正人工确认与普通草稿来源关联属于后续单独集成包。另行冻结受控证据、原始行/区域、逐行决定、商品单位版本、精确数量、正式价版本与既有来源回执；现阶段无新确认接口，无持久化正式订单、自动审批、预占、出库、应收或账款。
4. core 复检包继续独立规划；待架构师和集成人基于最新父树分配后续连续迁移号，禁止提前抢号或创建空迁移。
5. 最终成品才实跑：两库由原 02500 升级后旧业务完全保留；真实来源缺号、重复捕获、候选版次、合法独立同内容、真实组织/项目/仓/客户关联；默认关闭未启用功能；没有正式订单、存货/应付/真实资金改变。后续正式导入适配还须真实脱敏样表、源文件引用、媒体识别器和受控原件契约。当前未跑中间测试，未生成验收证据。

## 5. 当前代码证据

- `packages/db/prisma/sqlite/migrations/20261230002400_delivery_price_and_order_draft/migration.sql` 与对应 PostgreSQL：现正式来源类型约束、来源关联主键。
- `packages/db/prisma/sqlite/migrations/20261230001100_core_feature_configuration/migration.sql` 与对应 PostgreSQL：现存固定功能目录、既有历史。
- `packages/domain/src/delivery/order-draft/plan.ts`：当前普通草稿来源。
- `packages/db/src/core/feature-configuration.ts` 与 `packages/domain/src/core/feature-planning.ts`：现目录完整一致性要求。
- `packages/db/src/core/delivery-stack-schema.ts` 等既有读服务及迁移登记：真实后续 schema 必须兼容既有业务。
