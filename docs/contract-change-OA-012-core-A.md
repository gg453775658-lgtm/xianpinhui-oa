# OA-012-core-A｜项目与客户主档共享契约（已定点批准）

总框架师 gpt-6.2-astra · Ultra 定点预批准、dot 项目经理转达，开发师A gpt-6.2-astra · Ultra 执行。基线 `e41a6b0da77350c0b627bdaa79395155e7cf421f`，已读 [三线冻结](three-line-freeze.md)、[角色权限](09-core-role-permissions.md)、[安全会话](10-core-safe-session.md)、[已批准 v2 第一批](design/v2/INTAKE.md)。双方言预约第四笔 `20261230000400_core_project_customer`。仅项目、客户及同公司归属映射，不做SKU、厂家、仓库、采购、批次、报价、库存/账务、真实数据与UI；前三历史SQL、设计原件/递归CI/他区代码不改。此前会话P2（实例级并发描述、无效UTF8参数HTTP状态）仍为正式接入前待办，不在本包修改会话服务。

## 数据、安全和兼容
- project 旧技术锚点不回填、不猜测启用；一对一 project_profile(org_id,project_id)，项目名、明示 BUSINESS/COMMON_POOL/OVERHEAD、ACTIVE/INACTIVE、ISO日 validFrom / validUntilExclusive（可为null表示无截止）、int64正version。系统两类各 org 最多一。project id/org/code 与已配置kind不可变，不能物理删除/替换。旧锚点专由 OWNER 以预期版本"0"显式配置全部字段，既有单头历史查询不改变。
- customer(org_id,id,code,name,status,version)，org+code唯一，id/org/code不可变。project_customer(org_id,project_id,customer_id,validFrom,validUntilExclusive,status,version)，同公司复合 FK 至已配置项目与客户、只一条映射，不自动授项目角色范围。系统项目禁止绑定；停用再启用/日期修改须 PATCH 原关系、CAS，不另建重复映射。新绑定/启用要求双方 ACTIVE，查询当天（服务端 Asia/Shanghai 民用日）项目、客户、映射均有效/ACTIVE 才显示；两个日期区间取交集，保留历史、不自动改/删链接。
- 四固定动作 master.project.read PROJECT（六角色，获权同角色项目）、master.customer.read PROJECT（OWNER/FINANCE/SALESPERSON），master.project.maintain/master.customer.maintain ORG 仅 OWNER。维护项目列表/详情独立ORG投影，含停用/未配置；普通项目列表先SQL按同角色scope、有效性过滤再分页统计，每行以实际scope授权，客户只能在已授权有效BUSINESS项目读取。未知、跨公司/项目、无权或未生效私有对象统一404，角色无维护权403。旧账历史不因停用被抹除。目录迁移只追加四动作、重建保护并同事务提升受影响员工 authVersion（旧会话永久无效），不新增角色、人员或权限范围。
- 命令同事务真实主体、白名单、CAS expectedVersion（canonical decimal int64 string）、同作用域 Idempotency-Key（1–128 ASCII，org+actor+operation+key），绑定规范化载荷哈希含路径对象ID。重复同key同载荷须重新校验当前权限，复用原命令小回执（实体ID/version，不返回旧名称等PII），无二写二审计；不同载荷409。无变更PATCH拒绝422。并发版本冲突409，重放不产生新实体。专用主档审计只追加固定字面 action/状态/kind/版本、实体和关联ID、org/actor/requestId、UTC，字段变化用非PII位掩码；不存名称、电话、任意JSON或账务事实。审计与命令结果、主档修改原子提交；禁止删、替换。无 posting_event、journal、outbox、库存/AR/AP 侧写。

## 共享 fixture HTTP 合同
所有 /api/v1 下。仅已授权显式隔离 fixtureAuth 注册，新旧默认 health-only。复用 Web Secure Cookie + Origin、JSON、CSRF绑定，Mini独占Bearer、拒绝混通道，session和业务授权同交易；所有响应 requestId/no-store（通用错误无个人明细）。列表 limit 1–200/default20，after UUID 游标，total 规范整数字符串，查询视图按授权后计数。无 UI。

| 方法/路径 | 请求/返回 |
|---|---|
| GET core/master/projects[/:id] | 列表 limit/after；详情项目ID。OWNER独立ORG维护投影含 UNCONFIGURED(version"0",profile其他字段null)、停用、系统维度；其他六角色按有效授权项目裁剪。 |
| GET core/master/projects/:projectId/customers[/:customerId] | 列表 limit/after；仅有效获权BUSINESS项目、有效映射及客户；返回客户固定字段与连接状态/日期/版本，无价格、银行、联系人。 |
| POST core/master/projects | code/name/kind/status/validFrom/validUntilExclusive 必填；原子建锚点+profile，server UUID/version1。 |
| PATCH core/master/projects/:id | expectedVersion 必填，name/status/validFrom/validUntilExclusive 可修改；version0 时必须补齐全部profile字段及kind，已有版本禁止改kind/code/id/org。 |
| GET/POST core/master/customers | GET OWNER公司维护清单（含停用）；POST code/name/status，server UUID/version1。 |
| PATCH core/master/customers/:id | expectedVersion + name/status，不能改身份编码。 |
| POST core/master/projects/:id/customer-links | customerId+status+validFrom+validUntilExclusive，双方维护权限，同公司已有客户，系统维度禁绑，新唯一映射version1。 |
| PATCH core/master/projects/:id/customer-links/:customerId | expectedVersion+status/validFrom/validUntilExclusive；停用再启用同一映射，不能换客户或项目。 |

写入均强制 Idempotency-Key；回执 {id,projectId或null,customerId或null,version,replayed,requestId}，重放复用原版本，详细现态另有上列GET（命令不回显PII）。无效模式/参数400、业务约束422、重复编码/版本/幂等冲突409。严格日期、UUID、名字长度和编号，拒绝未知字段包括 org/actor/role/price。不公开审计写/读泛接口。未实现功能保持关闭。

验收：双方言 fresh、实际前三Prisma非空库升级、历史SHA不变、重复迁移、六角色Web/Mini、两组织及业务/系统项目隔离、有效期/停用/撤权/旧会话、未配置版本0、同key丢响应、异体冲突、并发单胜、跨公司/系统绑定/错误日期、白名单/分页、审计及回滚、已有历史账不变。所有数据随机隔离[示例]；CI+独审+独测同SHA三门禁。U01–U16仅补共享主数据先决门、不实施具体功能；U17另包，U18–20后置、U21排除。无真实登录、正式环境、外部服务或设备验收。
