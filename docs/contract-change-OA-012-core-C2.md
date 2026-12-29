# OA-012-core-C2｜仓库主数据、原技术锚及项目仓显式双范围（总框架师定点批准）

用户批准 C2 优先、后续 delivery 静态目录 #16 排后。总框架师 gpt-6.2-astra · Ultra 正式预批准、dot 项目经理转达，开发师A gpt-6.2-astra · Ultra。基线 `4cf7daf11110aa574a079f7b5b8fa00a660800ba`，实际核对139个 Git blob 和全部 docs、双方言最新00600、00200 `warehouse(org,id,code)`、`warehouse_member(org,user,role,warehouse)` 原锚及角色作用域，依据 [数据模型](02-data-model.md)、[安全授权](09-core-role-permissions.md)、[安全会话](10-core-safe-session.md)、[限流补强](contract-change-OA-011B-rate-hardening.md)、[项目客户](contract-change-OA-012-core-A.md)、[SKU单位](contract-change-OA-012-core-B.md)、[供应商/实际厂家](contract-change-OA-012-core-C1.md)、[三线冻结](three-line-freeze.md)、[设计 v1/v2](design/README.md) 及 [采购履约](03-workflows.md)。双方言固定追加 `20261230000700_core_warehouse_master`，不重建仓锚，不改历史001–006/现有会话、旧账、客户、SKU、厂家、角色与成员实际范围，不写其他区/根依赖锁/CI/设计。仓库本包只是最小经营档案及显式项目关系，不开放物理温区/库位、库存/期初、采购/验收/资质、价格、支付或真实数据/账号/UI/生产。

## 数据不变量

- 原 `warehouse` 技术锚 `(org_id,id,code)` 是唯一仓身份，org/code 唯一；现有 UUID/code/org 不改、不删、不冲突替换。仅新增一对一 `warehouse_profile(org,warehouseId,name,status,validFrom,validUntilExclusive,version)` 同组织复合FK，name trim/NFC Unicode≤120、状态 ACTIVE/INACTIVE、正 signed int64 版本、Asia/Shanghai ISO 日期左闭右开。双方言最低拒 C0 U+0000–001F/DEL、PG另保 control 类，API NFC、Cc/Cs/严格长度。旧未配置锚不猜名称、日期或状态、不自动启用，OWNER维护视图显式 `UNCONFIGURED/version=0/name/date=null`，仅凭全部明确 `expectedVersion=0` + name/status/validFrom/validUntilExclusive 原子建版1；重复配置原请求幂等返回，其他陈旧0请求409。新增锚及profile同交易建、无第二仓表/自授仓权限；已配置名称/状态/日期修改正版本CAS、无实际变化422，无码变更或物理删档。原历史角色/仓/项目关联与业务账查询不做全局重写。
- `project_warehouse(org,projectId,warehouseId,status,validFrom,validUntilExclusive,version)` 同org复合FK至已配置项目profile与仓profile，唯一关系；BUSINESS/COMMON_POOL 可、OVERHEAD/未配置/异org拒。新绑定（任意关系状态）和更新后ACTIVE均须两母档ACTIVE；父停用保留全部既有关系和成员，不级联删除/改写；可显式停关系，父恢复后以实际读取的版本CAS启用。一一实际关联不授 `warehouse_member` / `project_member` / `user_role`，不凭仓锚自动生成项目或库存。普通选择要求真实项目、仓profile、关联均当前民用业务日有效，未来/过期/停用/未配置/无边不作为可选项。
- 00700新增 `master.warehouse.maintain` ORG 仅OWNER、`master.warehouse.read` PROJECT_WAREHOUSE 仅 OWNER/FINANCE/WAREHOUSE/PURCHASER/SALESPERSON。原目录guard迁移内恢复、实际持五个受影响角色之一员工（包括兼岗）authVersion+1一次；ADMIN-only/无角色不变、不得自动增任何scope/人员。OWNER项目仓维护另须**同一真实会话交易**通过 `master.project.maintain` AND `master.warehouse.maintain`。普通 BUSINESS 选择（含 SALESPERSON）必须同一真实角色同时覆盖实际项目与实际仓（OWNER同公司实际存在例外），COMMON_POOL 必须在真实双scope grant 中含 OWNER/FINANCE/WAREHOUSE/PURCHASER，纯业务员、兼岗只在销售角色具双scope、跨角色拼范围都不能使用公共备货池。普通选择不授予销售、库存、价格或实际发货许可；ADMIN不具此普通仓动作。普通列表 SQL 先在实际项目及主体、role_permission+user_role+同一role project_member 和 warehouse_member（OWNER例外）、当前有效链、公共池规则求候选集合，然后同集合分页与计数；非空 aggregate 以实际候选样本再次 `authorize` 双目标，每项也逐一 `authorize` 及正向投影；空授权项目若无合法候选返回0，无项目权限/无效项目404，普通详情无授权/不存在/链失效404。不可先分页后过滤或用全角色权限相拼，不能透传仓位属性/人员/数量/价税/地址联系人。
- 所有写入 ASCII Idempotency-Key 1–128字符，规范 hash 绑定真实org/actor/op/path/载荷，真实会话当前权限在同交易先复验，旧版本/重复编码/异体409，同key同载荷重放原回执、不二写二审计；详情另走GET。专用 `warehouse_master_audit_event` / `warehouse_master_command` 只追加，固定动作/状态/版本/非PII字段mask/org/actor/真实仓profile/可选实际项目关系复合FK/requestId UTC；不存名称/联系/地址/温度/自由文本/金额/订单/成本，实际审计/命令失败全回滚，历史账和成员零写。GET不写主档审计/账，不提供通用审计导出。

## 隔离 HTTP 契约

全部 `/api/v1/core/master`。只显式现有 fixtureAuth 注册，默认 health-only；真实同事务 `withReadSession/withWriteSession`，Web 同源 Origin/JSON/CSRF和Cookie、Mini独占Bearer拒混通道；客户端不得指定组织、操作者、角色、项目范围、仓范围、价格或业务日期。每响应 requestId/no-store；非法参数400、失效未认证401、维护无权403、普通私有对象/无权/无效404、版本/幂等/唯一冲突409、日期/范围/双母状态及无变更422。列表 `limit` 1–200/default20、UUID `after` 稳定排序；权限过滤后total不受游标影响；详情拒绝多余query。

| 方法与路径 | 输入与固定最小回传 |
|---|---|
| GET /warehouses[/:id] | OWNER同公司维护含未配置/停用/未来/过期，id/warehouseId/orgId/code/name/status/validFrom/validUntilExclusive/version（未配置字段null、状态UNCONFIGURED、version0）；不存在/异公司404。 |
| POST /warehouses | code/name/status/validFrom/validUntilExclusive 必填，原锚+profile同交易。 |
| PATCH /warehouses/:id | expectedVersion；name/status/日期可修改；0完整配置其余字段必填，已配置时不得再配置或改编码。 |
| GET /projects/:id/warehouse-links[/:warehouseId] | OWNER双权维护全部关系（含失效、停用母档），实际仓白名单+projectId/projectKind/linkStatus/linkVersion/linkValidFrom/linkValidUntilExclusive 供原版本CAS恢复；未配置/不允许的项目、未知/外公司/不存在关系404。 |
| POST /projects/:id/warehouse-links | warehouseId/status/validFrom/validUntilExclusive，双母ACTIVE、唯一关系。 |
| PATCH /projects/:id/warehouse-links/:warehouseId | expectedVersion/status?/validFrom?/validUntilExclusive?，原关系CAS可停用及恢复。 |
| GET /projects/:projectId/warehouses[/:warehouseId] | 真实双scope普通选择，固定仓/关系白名单且当前链有效，过滤后统计。OWNER公司内也必须真实有效链。公共池不授销售。 |

写回执严格 `{warehouseId,projectId或null,version,versionType,replayed,requestId}`，versionType=WAREHOUSE 或 PROJECT_LINK（实际编码 `WAREHOUSE`/`PROJECT_LINK`）。无库存/估价/库位/仓储实际运营数据，仅授权主档选择。旧技术 `warehouse_member` 原授权日后只由受控分配审批改变，本包不能自授权限。

## 实际验收及共享范围

- SQLite与真实PG17.9（不允许skip）fresh 1–7、新增两个动作与精确五角色映射、历史007前006非空实际库含原仓技术锚及warehouse_member/project_member、旧客户/SKU单位/真实厂家渠道和三主档审计、大整数过账；真实迁移→前六校验和与原历史/锚/成员不变、无默认profile；重复升级无增变更。受影响五角色旧token双端401、ADMIN-only/noRole旧session仍有效、兼岗版本+1一次，新的真实登录旧SKU单位精确换算及采购选实际厂家仍成功。
- 六角色实际Web/Mini、独立组织/真实项目&仓授权、OWNER维护独立双权（缺任一回滚隔离负例）、跨公司/未知/未配置/无link/失效日期、角色拼项目仓与纯业务员公共池拒绝、真实双scope列表计数与UUID cursor、无仓项目0、起步旧profile版本0明确配置、重复旧0冲突、维护GET实时版本另一客户端恢复、直接DB双ACTIVE/无效初版/日期/复合FK/C0 DEL/中文/不可删除与替换；CAS、幂等丢响应/异体、真实审计故障全回滚。成员scope与旧客户/SKU/party/账的变更仅明确既有父项目命令（测试独立记录）不得由仓模块生成。
- 保留旧154全部断言和固定20+2限流回归。隔离fixture新增 `throughParty:true` 精确六迁移前缀互斥，旧throughSku默认迁移到throughParty，然后重复停006，旧3→4、4→5、2→3历史目标保留，新throughParty→007重复停；C1 fresh第60行按框架师批准准确断言7迁移且[5]006、[6]007，现行 ACTION_CODES/role全精确、其他C1原断言保留（不固定旧fresh导致目录失配），旧005→006和005 SKU专项仍原样。所有样例 [示例]，冻结安装、真实PG、全量JS/SQLite、typecheck/lint/build、docs/v1/v2、独立审查及实测同SHA三门禁。
- 共享白名单：双方言schema/00700、fixture历史前缀、role-catalog/authorization两个动作及其正向投影、db/index最小出口、独立core服务与fixture路由注册、合同索引、仓库tests/真实PG入口及仅批准C1 fresh历史断言。旧001–006/根依赖CI/会话/账本/其他区/设计不改。U01–16补共享仓/项目范围先决条件；U17另包、U18–20条件后置、U21排除。真实仓位置/温区/库位/库存期初、采购/资质审核及外部数据待其他模块和批准，不触及正式环境。
