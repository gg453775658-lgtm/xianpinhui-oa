# OA-012-core-B｜SKU、基础单位与不可变换算版本（总框架师定点批准）

总框架师 gpt-6.2-astra · Ultra 预批准，dot 项目经理转达，开发师A gpt-6.2-astra · Ultra 执行。读取主干 `dd9ab62dfc7694083f5a14d6d1f5dcc5b8d634b7` 的 [数据模型](02-data-model.md)、[冻结单](three-line-freeze.md)、[角色权限](09-core-role-permissions.md)、[现有安全会话](10-core-safe-session.md)、[限流补强](contract-change-OA-011B-rate-hardening.md)、[项目客户主档](contract-change-OA-012-core-A.md)、[delivery 价格候选](delivery/oa-012a-price-candidate.md)、[smart 人工核对](smart/oa-015c-b-human-review.md)、[设计 v1/v2](design/README.md) 及其余 docs/；核对最大已合并迁移 `20261230000400_core_project_customer`，本包两方言固定追加 `20261230000500_core_sku_unit`。不窥探其他区数据或执行真实采购、报价、库存、税控、生产、资金或UI。001–004SQL、旧主档账/权限、#14 会话、根依赖/锁/CI/原设计和其他区代码不改。旧 OA-011B 两项P2待正式接入。

## 数据与事务不变量

- `sku`：org/id UUID、org+code 唯一，code/ID/org/baseUnitId/baseVersion 不可变，name/spec/status、正 int64 version CAS 更新；spec 必填，可为空字符串表示无额外规格。baseVersion 固定1。数据库延迟**同org/sku/baseUnitId/version1**复合FK指向 `sku_unit_version` 的真实记录，无base或跨SKU/组织不能提交。单命令同事务同时创建SKU、ACTIVE基础单位、首版1及1/1比率；基础身份不允许停用或改名/编码/ID/版本/比率，只可停SKU。无影子 SKU 或单位猜测。
- `sku_unit`：稳定UUID及 org+sku+code 唯一、name/code/ID/org/sku不可变，替代单位ACTIVE/INACTIVE仅 `identityVersion` CAS 变更，禁止物理删除。审批补充的技术锚 `initial_version` 固定1，NOT NULL CHECK、不可改、延迟复合FK精确指向本单位首版1，不暴露API、不作为另一事实源，杜绝无首版的独立提交。替代单位创建首版原子提交、不能早于基础单位生效日。`sku_unit_version` 全复合键 `(org,sku,unit,version)`，同一单位effectiveFrom唯一，版本初1随后正int64连续追加，生效日严格增加、只追加，无UPDATE/DELETE/REPLACE；有效日期是可信服务端 Asia/Shanghai 当前业务日的最新 `effectiveFrom<=date`，前版在下一版日开始时结束。追加日必须晚于最新计划且晚于当前业务日（下一民用业务日或之后），DB保证合法日期/严格顺序，可信服务施加未来日条件，不依赖数据库机器时区。不启用未来版本、不篡改历史、不假造提前撤销；停替代单位保留全部版本历史；维护可查停止的SKU/替代单位及最新计划。
- n/d 均正 canonical int64 最简整数比（GCD=1，DB双方言与API拒绝非最简；不是浮点），直属SKU自己的基础单位不递归、不跨SKU。正 qtyE3 为千分量 canonical decimal string；`qtyE3*numerator` BigInt 中间值不限，必须整除 denominator，最终值正并在 signed int64 上限内。**[示例] 1箱=12千克，2.500箱=30.000千克：2500×12/1=30000**；1000×1/3 不可整除，或最终溢出直接422；不舍入、不截断、不自动1:1。精确取当前单位版本，客户端预期与实际不同409。本包不允许客户端指派业务日，历史单据真实冻结原SKU/单位/版本/n/d/基础数量、源版本并按后续获批业务流程验证；不由当前换算改历史。
- `project_sku`：org/project/sku 同公司复合FK、唯一关系、status、ISO 左闭右开日期、正版本 CAS。BUSINESS可关联；COMMON_POOL仅公共备货；OVERHEAD及未配置项目不能关联。新绑定（任意状态）及最终 ACTIVE 要求双母档 ACTIVE；父档后来停用不会删除、改写、级联历史关系，仍可显式停用、自身恢复时双母 ACTIVE 才可启用；不从关系自动授员工scope。普通选择仅活跃且当日有效项目、SKU、链接、当日基础版及当前有效活动单位。DB直接约束非法日期、最简比、初版顺序、身份和关系不可变；名称/规格最低双方言 C0 U+0000–001F 与 DEL 拒绝、PG另保原 control 类，API NFC、Cc/Cs、严格长度与 trim。
- 00500迁移只增 `master.sku.read` PROJECT（六角色）和 `master.sku.maintain` ORG（仅OWNER）；恢复原迁移专用catalog guard 并同事务升受影响员工 authVersion；旧会话不可复活。维护关联全视图/写分别在同交易要求 `master.project.maintain` AND `master.sku.maintain`。普通业务项目读按真正同角色项目范围；总框架师明确批准 COMMON_POOL 只读平面备货SKU/单位/换算需要同一真实 eligible grant 中 OWNER/WAREHOUSE/PURCHASER/FINANCE/ADMIN，纯业务员或仅业务员覆盖该池而另一内岗覆盖别项目404，不能拼角色范围；同项目实覆盖的兼岗可读，OWNER也限本公司及真实池，不形成销售授权。后续销售永远须BUSINESS+正式客户关联与真实销售许可，功能未实现。无成本、采购价、销售价、合同、联系人、其他区数据。

## 隔离 HTTP 契约（全部在 `/api/v1/core/master`）

仅现有 fixtureAuth 显式隔离配置注册，默认 health-only。Web 同源 Origin、JSON、会话绑定CSRF；Mini独占Bearer、不混 Cookie；现有真实身份和权限同一事务。不信客户端 org/role/actor/price/cost/businessDay。响应统一 requestId/no-store；无效输入400、未登录401、维护权限403、无权私有对象/异公司/未配置/不可选404、版本/唯一/幂等409、日期与比例/精度/量超界等业务约束422。列表 `limit` 1–200/default20、UUID `after`，总数按授权过滤后、不被游标改变；版本列表正整数 `afterVersion`（缺省0）、详情拒绝额外查询参数。

| 方法/路径 | 明确输入和最小响应 |
|---|---|
| GET /skus[/:id] | OWNER公司维护含停用。固定 id/skuId/orgId/code/name/spec/status/version/baseUnitId/baseUnitVersion，缺档404。 |
| POST /skus | code/name/spec/status/baseUnitCode/baseUnitName/baseUnitEffectiveFrom（均必填），原子建SKU、基础单位及1/1首版。 |
| PATCH /skus/:id | expectedVersion + name/spec/status 可改字段；无实际修改422，基准陈旧409。 |
| GET /skus/:id/units[/:unitId] | OWNER全身份及最新（包括未来）版本，固定 id/skuId/unitId/orgId/code/name/status/identityVersion/isBaseUnit/baseUnitId/baseUnitVersion/unitVersion/effectiveFrom/numerator/denominator。 |
| POST /skus/:id/units | code/name/status/effectiveFrom/numerator/denominator，稳定单位及首版。 |
| PATCH /skus/:id/units/:unitId | expectedIdentityVersion/status，只能改非基础单位启停。 |
| GET /skus/:id/units/:unitId/versions[/:version] | OWNER所有不可变版本，固定 orgId/skuId/unitId/unitVersion/effectiveFrom/numerator/denominator。 |
| POST /skus/:id/units/:unitId/versions | expectedLatestVersion/effectiveFrom/numerator/denominator，严格追加未来日，旧预期409。 |
| GET /projects/:id/sku-links[/:skuId] | OWNER双动作维护，含SKU/父项目/关联停用和未来/过期关系，真实历史linkVersion，SKU白名单+projectId/projectKind/linkStatus/linkVersion/linkValidFrom/linkValidUntilExclusive。不可关联系统/未配置/外公司统一404。 |
| POST /projects/:id/sku-links | skuId/status/validFrom/validUntilExclusive，严格双ACTIVE。 |
| PATCH /projects/:id/sku-links/:skuId | expectedVersion/status/validFrom/validUntilExclusive，复用已有唯一关系；停用/恢复CAS。 |
| GET /projects/:projectId/skus[/:skuId] | 普通受权有效选择，固定SKU白名单+projectId/projectKind/linkStatus/linkVersion/linkValidFrom/linkValidUntilExclusive。 |
| GET /projects/:projectId/skus/:skuId/units[/:unitId] | 仅当前有效活动单位，单位白名单+projectId/projectKind，拒未来/停用。 |
| GET /projects/:projectId/skus/:skuId/units/:unitId/conversion | 必填 qtyE3/expectedUnitVersion，固定 unitId/unitVersion/baseUnitId/baseUnitVersion/numerator/denominator/qtyE3/baseQtyE3，旧版409，精度/超界422，无权404。不写任何账或审计，不接受客户端业务日。 |

所有写入强制 ASCII `Idempotency-Key` 1–128字符，规范哈希绑定 org/actor/op/路径/字段（日期与规范比例）；真实授权先复验，同key同载荷原回执，无二写/审计，异载荷409。响应正向 `{id,skuId,unitId或null,projectId或null,version,versionType,replayed,requestId}`，versionType 区分 SKU、UNIT_IDENTITY、CONVERSION、PROJECT_LINK；SKU创建回执 unitId 为基础ID。审计 `sku_master_audit_event` / `sku_master_command` 独立只追加，固定动作/关联真实FK/版本/状态/非PII位mask/org/actor/requestId/UTC，不存名称/规格/联系人/任意文本或真实价税账；旧00400审计未扩展。CAS、审计和回执原子，真实数据库/审计失败全回滚。GET不写主档审计或账。无通用审计/导出入口。

## 验收、归属与分期

实际双方言 fresh、非空四号旧库含已有项目/客户/关联、主档审计与完整过账样例升级00500、原历史校验和不变、重迁；六角色双通道分别登录与迁移旧会话吊销、新会话权限、两公司/真实项目/公共池隔离&混角拒绝、OWNER双权缺一的回滚隔离负例、维护GET真实version恢复、分页/白名单/拒额外字段、Web/CSRF/Mini、CAS双handle一胜一冲、同key重放；初版/基础FK没有首版/跨SKU或组织/基础修改、序号/日期/比例不规范、替代停用历史、无权限与COMMON_POOL销售范围、双ACTIVE与历史停启、双方言C0/DEL和中文正例；实际有效期边界（隔离测试的服务端时钟）、极值中间BigInt、不可整除/溢出、审计泄露/重复/回滚、旧账不变。保留既有132测试及20+2限流回归；`fixture` 显式 throughMaster 仅供新专项四→五迁移，原 throughSession 默认升级四号行为保持，不改原验收。真实 PG17.9 不能环境缺失默默跳过。CI+独审+独测同最终SHA三门禁，不用示例结果冒充真实业务。

仅共享白名单：双 schema+00500、迁移隔离夹具目标、role-catalog/authorization 两动作+正向投影、db/index/独立 core SKU 服务与 web fixture routes 最小注册、测试入口、本合同与索引。U01–16补共享SKU/单位先决条件，不做实际价格/采购/库存/厂家/仓库/观麦/AI录单/报价审批/销售；U17另包、U18–20后置、U21排除。不实施UI、不触及正式系统或账户。下游 delivery/smart 只能引用未来批准的受权、指定权威业务日期 resolver；本包无 dispatch 接口，无任意日客户端读，不能由纯候选价自动过账。
