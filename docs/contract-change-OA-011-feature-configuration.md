# OA-011-feature-configuration [core/shared]｜持久化禁用预配置，不开放真实扩展

总框架师 gpt-6.2-astra · Ultra 三段正式批准 `20261230001100_core_feature_configuration`；PM在真实010合并及CI全绿后激活，开发师B同档受托。实际读取主干 `02d8382dc8b3cfb59a264bd58a8a8a620cecddb8` 的 [三线冻结](three-line-freeze.md)、[三区](roadmap-zones-and-references.md)、[权限](09-core-role-permissions.md)、[会话](10-core-safe-session.md)、[纯规划](oa-011-feature-planning.md)、[原件](contract-change-OA-013-A.md)、[审证](contract-change-OA-013-B.md)、[采购](contract-change-OA-013-C.md)、[Muse v2入库](design/v2/INTAKE.md)。核心业务不依赖本配置，没有真实扩展业务路由、部署、UI或外部资金/数据/设备。

## 目录与限定状态

唯一代码目录保留 [OA-011静态规划](oa-011-feature-planning.md) 原36 key（9 CORE_UNCONFIGURABLE、10 delivery +17 smart NOT_IMPLEMENTED）及仅已冻结四处依赖描述；未知依赖=null绝非ready。DB同一固定系统字典，完整代码/实际表字段/依赖字符串精确比对。仅系统目录与三个新权限元数据种子，没有任何组织、用户、配置、真实授权或业务数据默认初始化。真实 core 登录、采购/审证、其他正常业务永远不被此配置裁剪。任何core九项禁止配置；全部27扩展拒绝 ENABLED 与 DRAINING (422)，无配置/事件/命令写入或伪业务入口。没有实际存量对象，故不发进入、转移、历史收尾、恢复业务权限。真正实现资格/依赖/实际业务动作/启停历史收尾需未来各自正式契约与审测。

仅允许每 org/key 持久化 DISABLED 下 **0..6个**合法已有角色预配置。固定顺序 OWNER, FINANCE, ADMIN, WAREHOUSE, PURCHASER, SALESPERSON，拒绝重复/未知/额外数据；规范顺序与 canonical int64 字符串，0代表没有head，不是已存版本，缺配置默认DISABLED + 0 + []。显式首次空名单合法；批准后同配置 no-op拒绝，已有head不允许无审批修改或重置消除历史。这些名单不授员工角色/范围/字段，不控制Core和真实扩展，不建未来空业务表。视觉稿中的示意管理员、开/关PATCH、示意功能key及动作名不能替代真实目录和审批，也未实施管理界面。

## 最小真实持久数据与精确约束

新增八表：`feature_catalog`、`feature_flag`、`feature_flag_revision`、`feature_flag_request`、`feature_flag_request_role`、`feature_flag_decision`、`feature_config_event`、`feature_config_command`。双方言相同org/feature/request/actor对象与复合键：
- request唯一UUID，真实org、固定可配置key、请求者、expected positive/zero int64、DISABLED、角色数、可信UTC ms，绑定唯一实际REQUESTED事件。角色行先写、延迟父FK、原role FK、每请求去重，封存 request 后禁止任意追加/改删；request插入检查同org/key当前head版本和角色数，已有同配置拒绝。允许多个不同或同体不同幂等键的pending记录并存，不自动覆盖他人申请。
- decision唯一UUID且每真实请求唯一，真实maker及expected由同org/key/request复合FK确定，真实reviewer≠maker，当前新reviewer须enabled+OWNER且获review动作。批准还验证原maker当前enabled+OWNER+request动作、同key当前版本=原请求expected；拒绝仍可在maker离职/失权或版本陈旧时独立关闭，固定 reason=STALE_VERSION / POLICY_NOT_ACCEPTABLE / REQUEST_NOT_NEEDED，不写revision。拒绝不是模块状态变更。既有同体历史回执不被后来身份变化重写，只检查当前调用者获实际原动作及实际历史对象审核分离。
- 首次已独立批准原子产生不可变revision1；后续每key/org CAS+1，真实同org/key/decision/request FK及正int64版本；决定和revision之间双向精确引用防孤儿，允许拒绝无revision。revision指向获批request的不可变角色集，不复制角色名单；插入后数据库在同一事务推进head；head不可跳版/跨key/直接构造无revision、不可删除。并发同expected两个批准仅一胜，另可明示拒绝关闭；同人多角色也不能自审。
- typed event/command固定实际请求、决策、actor、动作、expected/result version、UTC、可信requestId、固定枚举。event有准确实际请求/决定与命令相互FK，批准/request/拒绝无孤儿；不可变历史、SQLite明确拒重复替换（不用依赖递归触发器），PG触发器和固定短命名约束。Idempotency-Key ASCII，唯一(org,实际actor,operation,idem_key)，hash绑定org/actor/key/path实际UUID/action/expected/规范roles/reason。新异体或CAS冲突409，同体重放原事件/版本和auditEventId，当前动作及历史对象核验，实际人区分仍有效；未知异常不伪409。全事务写入、失败回滚；审计不存自由文本、账号、姓名、密码、Token或原始body，GET不写配置/业务。

## 权限、服务接口

仅三个 ORG OWNER 动作 `feature.config.read`(FEATURE_CONFIG固定正向字段profile)、`feature.config.request`(NONE)、`feature.config.review`(REVIEW并从历史请求查真实maker)。新权限迁移恢复两目录原有不可改guard；同事务所有实际拥有OWNER角色员工 authVersion 精确+1（含停用），其他用户不变、既有安全会话与真实权限逻辑原样。停止/重新启用不能复活旧会话。所有私有对象/权限拒绝404，已认证后未知key404，CAS/幂等异体409，非法业务422，格式400、session401、Web同源/绑定CSRF403。只显式fixtureAuth和已完成011迁移的隔离数据库；默认health-only、旧1..10没有新功能(次序: 已认证后404)。API统一 `/api/v1/core/features`，所有响应可信requestId/no-store；Web write严格JSON+Origin+CSRF，Mini独占Bearer，所有路径/请求、查询分页严格白名单；服务器不信body actorId/orgId/role grant/scope/implemented/readiness/effectiveFrom。

| 接口 | 行为 |
|---|---|
| GET /me | 已认证当前会话仅固定目录状态、coreNotControlled、扩展NOT_IMPLEMENTED/DISABLED、新入口false、actualAccess=NOT_EVALUATED且完成/影响情况无真实对象。无preconfig名单、经办、授权/真实业务详情，非菜单权限。 |
| GET / 或 /:key | 仅OWNER read；36固定项或一项，明确 registryStatus/state/configVersion/显式配置与可配置性、不可启用、实际名单与固定依赖。总数为36，不泄其他org。 |
| GET /:key/requests 或 /:key/requests/:id | 仅本org OWNER read；limit 1..200 / after UUID；先授权，再同范围计数，固定平面字段及真实固定角色名单，固定枚举理由，无备注/凭据。 |
| POST /:key/requests | expectedVersion canonical nonnegative int64, state, allowedRoles；仅DISABLED。 |
| POST /:key/requests/:id/approve 或 /reject | expectedVersion=原请求预期；批准还核当前head；拒绝需另给固定reason。实际UTC由服务端记录。 |

独立批准的 `narrowAccess(tx,opaqueGrant,allowedRoles)` 仅收窄同事务由现有authorize签发的真实opaque grant，WeakMap/tx绑定、合法固定角色、eligible∩allowed不为空；重新计算fieldsFor(originalProfile,effective)再与原字段集相交、保留action/org/project/warehouse/ownMaker及同一tx、重新签发opaque。原grant/authorize/旧core无修改或扩权。它不是实际feature runtime授权，本包无任何生产/实际扩展业务调用者；未来真实业务需同事务真实模块资格+已批flag+角色scope及字段，不能用示例试算/客户端开关代替真实权限。

## 批准文件、迁移兼容及独立验收

共享白名单限定双方言011新增SQL和schema、原#16不动；Domain新增纯正常化、按总框架师额外定点批准 `packages/domain/src/index.ts` 仅两条命名重导出；DB新core服务、role-catalog仅3动作、authorization仅正向profile和shrink、DB index/fixture、原件referenceSnapshot仅追加真实011名和长度；API新core路由和唯一显式fixture注册、本文及索引、独立双方言真实测试、原fresh历史/manifest断言精准更新、实际历史前缀和旧原件恢复兼容。根CI/锁/依赖/连接/登录/旧业务/设计/其他区不动。两方言明确短名复合unique、PK、FK，先跑Prisma validate；前10迁移SQL逐字保留。throughRegister精确前9默认→10；throughPurchase前10默认→11，throughEvidence→9及更早升级不改；每个旧重复迁移仍停在相同前缀，最新fresh精确11。原件manifest支持8/9/10/11精确checksum和已完成未回滚历史；8=V1、9/10/11=V2真实version+attachment binding，来源和目标schema完全相同才可恢复；不据未知版本猜兼容，跨8/9/10/11均拒，非全库备份、不改实际原件字节与FD守卫。

验收双方言 fresh11+真实非空010→011：旧主档、附加PDF和独立审证/批准PO、精确大整数技术账、六角色双渠道登录，Owner/兼岗Owner旧会话精确失效、非Owner旧会话有效，重登旧业务真实查询；两真实Owner/异公司/同人/夺权隔离、所有core和27项开启或DRAIN非法、空/重复名单精确、同键重放、CAS竞争、陈旧拒绝、故障审计回滚、固定目录及历史不可改、物理混角真实grant字段收窄、cross-tx/非opaque拒绝；Web/小程序边界、分页计数真实；原全部测试与20+2并发、原件、v1/v2设计门禁保留。双方言实际执行的总数和版本须以最终同SHA真实CI、独立审查与独立测试报告为准，不以本说明或纯规范化测试冒充可用业务。均为 [示例] 隔离数据。未实现目录真实启用、真实销售/分拣/配送/智能/外部门户或云资质、UI、生产和真实支付；后续Core继续采购验收，客户分级/价格需另正式契约。
