# OA-012-G1 [core/shared→delivery]｜客户分级主档与独立审批

框架师 gpt-6.2-astra Ultra 四段正式批准；PM在真实 `41a4c7004ac27b2f5cfff1b364ba63723432bb99` (#26) 主干全部CI通过后激活 `20261230001500_core_customer_grade`，开发师B gpt-6.2-astra Ultra 受托。实际读 004 客户与项目、005 SKU和单位、011实际禁用预配置、#9纯候选价格、013 D2、014正式入库/成本/库存/AP合同及三线冻结。三本地候选 G0/生命周期/004源快照均核原件；本轮不是合并旧演示状态机，而是按最终立即生效合同建立真实受权 Core 唯一字典和对应项目客户获批关系。不改任何已有客户项目字段、价规则、信用/余额/订单、采购/库存/AP/真实报价、功能启用或UI。没有默认等级、客户、实际业务数据或价格政策；全部测试[示例]。

## 数据与闭环

- `customer_grade(org_id,id,code,current_version)` 公司内 code唯一、全局真实 UUID唯一，身份 immutable，首次独立批准才存在，pending proposal仅在request且server mint UUID，无自动ABC/VIP。字典 `customer_grade_version` 1..递增正int64，不可变label(NFC及trim、最多120 unicode字符、拒控制/代理项)、ACTIVE/INACTIVE、approved UTC ms/Shanghai day、真正maker/reviewer、request/decision。新建 expectedVersion 0、code/label/status=ACTIVE 必填；修订已存在 gradeId+正expectedVersion+完整label/status；code/id/org保持；无变更422；同码pending可并存，仅首实际批准胜。INACTIVE后新ACTIVE版本不会恢复旧赋级。
- `project_customer_grade` 唯一三元组复合FK至真实004 project_customer，必须实际公司BUSINESS同客户映射，不可自动建/复制或跨公司/项目；`project_customer_grade_version` 真正独审连续版，冻结project/customer/link三父版本、ASSIGNED gradeId+精确当前已批ACTIVE gradeVersion，或UNASSIGNED 两引用null。无默认赋级。ASSIGNED允许明确null有效截止，仅在两个parent都无截止；有截止必须严格晚于当天，且不超过项目与链接有效窗交集。UNASSIGNED明确获批且有效截止null直到新的批准；仍必须实际当日父档有效及三版本一致。已存在同内容同父版本 no-op422；父档或字典变化可由新审批明确采用新版本。任何现有当前master_audit_event与三父当前版本对应但未来时点都拒绝新申请/批准或读待核。旧记录保留不回写、不伪造004审计。
- 统一 `customer_grade_request` kind CATALOG/ASSIGNMENT 固定、payload严格保有申请时预期版本与待批字段；申请经过真实Owner及对assignment的双管理权，同scope；允许多个pending。统一 `customer_grade_decision` 每真实request唯一，实际maker/reviewer不同，批准要求maker仍真实有权及head/CAS/parent/grade核准；reject不同当前owner可关闭陈旧或失权申请且不写任何版本，固定reason。数据库decision触发器原子插入精确不可变version并推进head，首版身份只由本批准版本产生；唯一约束、分别指向获批定义/赋级精确scope+version+request+decision的反向deferred复合FK、源数据有效性、角色、前序时点、版本、不变性、typed event/command及反向deferred FK在数据库同时核验，不依赖应用成功返回。每真实REQUESTED/APPROVED/REJECTED各唯一事件与命令，event明确org、真实request、actor、grade/project/customer、前后版本、状态、UTC/Shanghai day及固定reason，不记label/原始body/账号/联系方式/密钥/价。命令唯一org+实际actor+operation+idempotency-key；hash含company、actor、path/scope、expectedVersions、规范完整payload/reason；同体精确历史回执重验当前真实动作/历史对象，异体409；审批不得以历史回执当新版本。不可变表禁止删改替换，head不能平移/跳版、改身份/删；SQLite明确INSERT替换守卫；PG所有新增表拒维护TRUNCATE（两方言短固定约束命名）。两方言SQL对日期/版本/控制字符与关系有硬约束；SQLite 8新表58个既有ASCII UUID/code/幂等/哈希/严格日期格式字段显式要求存储text且完整值无NUL（合法nullable分支保留；PG原TEXT与格式约束不动），NFC规范化在真实应用入口统一，PG还原生校验NFC；SQLite没有内建Unicode NFC函数，不为此加依赖或改变原连接机制。既有应用格式边界拒任意控制字符/代理项和非trim输入。

## 服务端真实时间、读态
服务端单次UTC时点及Shanghai业务日；新请求/批准不能早于对应已批准head时点，approve不得早于真实申请；grade目标实际已批准时点≤当前，同一日/同毫秒以真实连续version确定已批顺序，不准客户端传effectiveFrom、未来排程或历史回填。版本立即采用新head，较老数据不重写；读时回拨不退到旧head。既有精确同体授权审计回执先重验历史对象及现有权限后按原值返回，不用新时钟重写。

普通当日有效真实父scope、真实 `customer.grade.assignment.read` 与同角色同项目 `master.customer.read` 两实际grant交集后：
- **NONE**：没有任何实际获批assignment（pending无效果），或明确UNASSIGNED获批且当前父三版本匹配；返回明确state及assignmentVersion（未建0），不是默认等级或价格；
- **VALID**：当前唯一获批ASSIGNED，时间/父三版本正确，未到exclusive截止，真实当前grade ACTIVE且精确批准版未变化；仅返回scope、明确grade ID/code/label/gradeVersion、assignmentVersion、有效日及三父版本；
- **REVIEW_REQUIRED**：已批head回拨/不明、父版本变化、过期、字典停用/改版、父当前出现future audit，不返回gradeId/价，不默认为空或回退旧值。父档当前缺失/未激活、项目非BUSINESS、无关联及异scope或拒权限普通私有404。管理历史独立真实Owner双维护+对应读动作，含停用/过期真实父三版和历史获批版，未赋级头0。只读不写主档或业务审计，不计算报价。

## 权限与API（仅隔离fixture）
仅新增六固定动作：catalog.read/request/review ORG OWNER；assignment.read PROJECT OWNER/FINANCE/SALESPERSON；assignment.request/review PROJECT OWNER，review真实maker分离；assignment普通读双真实grant角色交集 via narrowAccess，同事务按scope；assignment管理历史和全部写还需当下双真实master.project.maintain/master.customer.maintain。新增权限原目录保护恢复，迁移受影响真实拥有OWNER/FINANCE/SALESPERSON任一用户authVersion+1一次（混角仅一次；纯ADMIN/PURCHASER/WAREHOUSE不误撤），老已撤会话不复活。无新增权限用户模板。现有Core及011行为不因G1裁剪，全部27项仍NOT_IMPLEMENTED。

统一 /api/v1/core/master，真实 schema15完成及显式fixtureAuth才可访问，default health-only。Web写请求JSON/Origin/CSRF，Mini独占Bearer，严格字段/Query白名单，所有response requestId/no-store。无客户端org/actor/role/时间读取参数，401/403，私有404，409 CAS/同码/幂等异体，422非法状态/期限/时点/no-op。两列表limit 1..200 + UUID after；版本列表canonical afterVersion，详情拒多余query。授权后同org/实际项目过滤及count。统一顶层 requestId 仅为本次HTTP追踪；管理申请使用 gradeRequestId，获批定义/赋级版本使用 approvalRequestId 指向真实源业务申请，decisionId 独立；列表和详情字段语义相同，不与追踪号重名。普通三态不返上述管理引用。命令回执仍 id=业务申请、auditEventId=原审计事件。

| 路由（相对 /core/master） | 合同 |
|---|---|
| GET /customer-grades[/:gradeId] | 获批公司字典/当前版，非Owner拒；无pending伪身份 |
| GET /customer-grades/requests[/:requestId] | 真实公司申请与独审状态正向投影 |
| POST /customer-grades/requests | expectedVersion:"0",code,label,status:"ACTIVE"，server proposal ID |
| POST /customer-grades/:gradeId/requests | expectedVersion,label,status，真实字典当前完整修订 |
| POST /customer-grades/requests/:requestId/approve\|reject | expectedVersion=原申请值；reject额外固定reason |
| GET /customer-grades/:gradeId/versions[/:version] | 真实批准历史 |
| GET /projects/:projectId/customers/:customerId/grade | 普通授权明确三态，不可把非NONE作为默认 |
| GET /projects/:projectId/customers/:customerId/grade-versions[/:version] | Owner真实双管理权历史+frontier，含父档未生效/停用、未分级version0 |
| GET/POST /projects/:projectId/customers/:customerId/grade-requests[/:requestId] | GET Owner管理真实scope；POST集合 expectedVersion,expectedProjectVersion,expectedCustomerVersion,expectedLinkVersion,state,gradeId,expectedGradeVersion,validUntilExclusive（最后3键必传，明确null） |
| POST /projects/:projectId/customers/:customerId/grade-requests/:requestId/approve\|reject | 同真实scope和原expectedVersion，审批当下复验；reject reason=STALE_VERSION/DEFINITION_OR_ASSIGNMENT_NOT_ACCEPTABLE/REQUEST_NOT_NEEDED |

正式P1/P2报价及功能启用独立；原#9函数/四层、11固定目录不改，不开放实际quote/delivery/smart订单路由。设计稿三级不替代正式四层，任何本轮记录不是实际客户政策。

## 兼容与验收

白名单仅两schema、两方言015追加SQL、role-catalog六动作、新projection、真实service/路由/索引导出、fixture历史前缀、附件referenceSnapshot仅015真实SQL校验和追加、精确旧断言与新测试、本合同与docs索引。前14两方言SQL、根CI/依赖/连接/登录逻辑/设计/现有业务代码不改变。throughGoodsReceiptPosting=精确14，旧throughReceiptDisposition默认→14、重复14停保、throughGoodsReceiptPosting默认→15；附件8 V1、9–12 V2、13–15 V3原算法与可信原件不变，只有同schema完整ref和实际bytes恢复，跨14/15拒，非全库备份。
新专项验证fresh真实双方言6动作/三态/多租户/混角/多项目同客户/真双Owner/同码/审批CAS/历史/replay/时钟回拨/有效窗/直接DB完整性与故障回滚/隐私/HTTP；14→15真实原014入库+IN+cost/AP+journal/outbox/idempotency及原11/PO/证件/报告/产权文件保留，角色会话精确撤销，同15真实原件物理恢复与跨14/15拒绝；原全量、限流20+2与原设计检查不得弱化。最终同SHA CI、独审、独立真测皆通过才允许串行合并；真实跑测计数以CI和独立报告为准。不生产部署。
