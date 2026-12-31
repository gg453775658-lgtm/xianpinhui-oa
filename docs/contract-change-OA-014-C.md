# [core] OA-014-C / OA-015-core-S2 正式预占与释放｜隔离预备合同
总框架师 gpt-6.2-astra · Ultra；基线 cf56902b / tree 12833274，247 个原始文件均逐 blob 校验；合并后 CI 已由 PM 核准。分支 core/oa-014-c-stock-reservation 登记 01700，内容为本包冻结的交付范围，不代表已通过验收或上线。实际读取 main cf56902b8fd6606e9c087bad283a2430e2875c4b（247个blob），两方言最新迁移 20261230001600_core_manual_sales_order；读取时无开放PR。#29已合并，合并后CI及最新main/预约账仍由PM核验。正式开工前复核这三个条件；后续若main漂移重新校准。下一可用迁移建议 20261230001700_core_stock_reservation，SQLite/PG同名同期；不是工作包OA-017财务编号，不占以后实际出库迁移，禁止改001–016既有SQL。预占及必需的客户效期签审属于一个闭环小包；其余价格、调拨、库存释放为可售、物理出库、送货签收、AP/AR、发票、模板、UI、scheduler均不入本PR。若开发量要求拆分，只能先单独批准客户策略迁移01700，实际锁货另领最新01800，重新冻结范围，不能预占schema提前占号。

## 1. 已读真实依赖与设计选择
- docs/03-workflows.md:3,8–10、02-data-model.md:9–12、05-delivery-acceptance.md:11–13、25–26：正式预留不扣实存、不记收入；须重验食安与客户临期策略；出库转在途、真实签收唯一生成AR与成本。
- docs/contract-change-OA-015-core-S1.md:7–19，packages/db/src/core/sales-order.ts:88–92,139–192,210–217，SQLite 01600 SQL:4–79：只认实际typed且真实APPROVE的售单、冻结内容版本，售单自身不可改；其源行非posting来源。不得以通用doc_header、旧草稿、价格候选、未提交AI或客户端选择批次作为预占依据。
- packages/db/prisma/{sqlite,postgres}/migrations/20261230001400_core_goods_receipt_posting/migration.sql（SQLite 86–149,179–193,267–269,337–348）：当前不可变cost_layer及IN stock_move有真GR事件，stock_move只允许IN且 UNIQUE(layer_id)，**预占不写stock_move也不重建成本层**。本阶段onhand是唯一本仓同项目真实封口IN量；如果有未支持的出库/move或原件结构异常，失败关闭503，不将负数/缺数据当缺货。未来引入真正OUT及实际余额需另包迁移和授权。
- packages/db/src/core/fefo-candidate.ts:28–102,109–136,145–157 与 receipt-disposition.ts:219–227,254–401：沿真实历史D1/D2/09/08产权、实际IN和当前完整资格/策略/证件、逆查断链、FD原件锁外检查，不能把候选DTO当凭证。原有 FEFO_MAX_LAYERS=200，纯函数 packages/domain/src/core/fefo-candidate.ts:66–101 已接受0可用并精确跳过；原读路由和无写不变量保留。013当前策略是入库和现行食安边界，G1是客群分级，都不是该客户最低余效批准。
- 现文档分区设计 docs/design/v2/INTAKE.md:26,29–30（web-29手工售单、mini-06追溯、mini-16签拒）；delivery web-10/mini-07拣配尚未实施，本包不拼成UI或启用delivery/smart。仅向Muse回报正式预占/释放/到期待收尾字段与按钮需求；不更改原设计文件。

## 2. 真正客户政策（独立签审，不默认）
### 身份与生命周期
每份政策唯一实际(org,project,customer,sku)，当前BUSINESS项目、已存在真实有效客户关系和SKU关系；与仓无直接价格含义，仅此项目客户的此SKU。历史政策请求、决定、获批版本连续且不可变，缺省version=0表示无任何批准，不是0天。建议最小3类表：stock_reservation_policy_request、stock_reservation_policy_decision（批准行本身为 immutable approvedVersion，含同scope/version唯一键及实际request；拒绝不占version）、stock_reservation_policy_command（精确事件/回执双向封口）。不另建影子客户档或缓存可写余额。当前版由实际唯一max approvedVersion取得，0无记录；包括DISABLED在内，永不回退过期旧版。多个待审批请求允许，基于同expectedVersion只可独立批准一个。两真实OWNER通过固定新动作申请/批准（不同人，批准时原申请者仍当前真实OWNER），异常旧申请可由另一Owner拒绝。历史管理只读保持权限，不读私有原因或其他项目姓名。
### 明确人工条款
输入完整固定字典：state=ACTIVE、minimumRemainingDays为显式0..3660 canonical整数（0必须独立批准且仍要求未过期）、maxHoldMinutes为显式1..10080 canonical整数（7日是技术保守上界，可另合同修改，不代表企业默认）、validUntilExclusive必填合法未来业务日，basisReference固定内部编号 RSV-POL-20YY-NNNNNN（NNNNNN非000000，不放合同明文/个人信息/URL）。ACTIVE登记的是经营方提供的内部履约要求，非软件自动核对外部合同。DISABLED只接明确空值，不保留伪当前条款；对真实历史scope允许当前双Owner安全批准停用（即使父档已停），不能把它转成实际可用。冻结实际项目、客户、项目客户关系、SKU及项目SKU关系的父版本和当前实际approved时点，生效为真实批准时点；不能未来排程/回填/凭旧申请改版。有效截止不得超过必要真实父有效窗；父版本变化、停用/未来事实、改版/到期/撤销均 REVIEW_REQUIRED；准确历史同体重放先重新验权只返旧回执。实际售单合法现态还需客户与仓及SKU有效范围；真实业务期初政策、效期及TTL未到不得编造、自动seed、猜测当前默认值；[示例]夹具由两实际Owner走真实API设定。
### 使用于锁货
请求所指PolicyVersion须是实际唯一当前批准ACTIVE，按真实服务器Asia/Shanghai日期且批准UTC不晚于本次，不得由客户端传具体最低天数或TTL。政策须覆盖本次锁货日和售单计划交付日。实际食安合格还须同每个真实层遵守013/D2/09现行核验；客户余效额外满足 expiryExclusive > plannedDeliveryDate 且 CivilDays(expiryExclusive,plannedDeliveryDate) >= minimumRemainingDays，值严格用民用日而不是毫秒/24小时或月份×30；已过计划日期的旧单不得擅改，要求后续另批准调整/重开售单（本包不做改单）。预占时检查当下状态及计划交付日的效期数字，不承诺未来证件、食安或真实交付可行。其他政策/父档变化必须新批准，不能转用更宽的另客户或另一SKU。

## 3. 权限、角色及最小接口
现 role-catalog.ts:54–60 中 inventory.read 是只读；stock.release/dispatch 是 separation=POST 的物理过账权限，**本包禁止借用**。新增固定动作仅：
- stock.reservation.policy.read/request/review PROJECT，只OWNER，review为REVIEW。政策管理不是普通warehouse浏览；申请者/审核者为真实同公司主体，不掺其他角色。
- stock.reservation.read PROJECT_WAREHOUSE，OWNER/FINANCE/WAREHOUSE/SALESPERSON；与实际供货项目+仓双scope绑定，另核实际BUSINESS、project_warehouse关系。没有向其他SALESPERSON公开客户联系/价税、向仓库开放sales.read。
- stock.reservation.request/cancel PROJECT_WAREHOUSE，SALESPERSON；cancel须本人实际请求者且PENDING，目录可标own=true。request须同一实际SALESPERSON兼有售单读取及当前该项目+仓真实授予；不拼不同角色。任何当前获权业务员都可对既有独立批准售单申请，不是假冒原制单人；已批准原销售的经办/审批人离职不擦掉事实。
- stock.reservation.confirm PROJECT_WAREHOUSE，只WAREHOUSE，REVIEW相对真实预占申请者，额外要求 confirmer 与原销售maker、销售approver均不同；授权后的REJECT也同此独审原则，拒绝可安全关闭失效PENDING而不占货。首次confirm复核真实当前requester的SALESPERSON项目仓授权（即使无持有的会话，也从真实user/role/members/permission查），已批准sales历史先验与独立身份仍完整，不要求历史销售人员当前任职。
- stock.reservation.release PROJECT_WAREHOUSE，只WAREHOUSE，separation=NONE（不是任何posting/食安放行）。任何当前真实同范围仓库人员可释放已有确认锁；允许对已停用/失效父档、客户政策撤销、资料失效或原申请人离职的实际历史锁做安全清理，但非授权范围、伪身份、其他仓仍拒。到期EXPIRE同release权限、服务端实际时钟判定，与手工理由区分。
- 不添加role、不授OWNER物理操作权；兼岗也不能自确认。迁移按现015模式仅追加上述固定权限目录及真映射，恢复原catalog guard，同事务只令真实拥有任一OWNER/FINANCE/SALESPERSON/WAREHOUSE的用户authVersion+1一次，纯ADMIN/PURCHASER无变化；混角色不重复增加，已撤session不复活，六角色原动作不删。
- 固定新profile RESERVATION 与 SHELF_POLICY 正向DTO，或经架构批准等效受权最小投影；不得把新动作伪装成INVENTORY授权，不允许Warehouse从售单返回价税、客户姓名/联系资料、成本、毛利、证件、raw payload、actor个人字段或跨范围锁身份。读业务员亦不要暴露其他客户锁订单，仅可见授权本scope的自己/合法来源及汇总占量；OWNER/FINANCE管理状态也不通过新路由取财务账。
### API建议（精确fixture，仅当前schema17）
复用AuthSessions真实 withRead/withWriteSession；Web同源+JSON+绑定cookie/CSRF；Mini独占Bearer，401会话、400schema、统一私有404；409版本/幂等/二次重验/并发状态、422明示业务不满足、503真实结构/证据/不可核完整性；所有requestId/no-store，主体由server推导，拒额外body/query和私有字段。实际 routes 保持 default health-only、旧schema16新路由404，显式fixtureAuth与同库fixtureEvidence 才注册。无需外网、真实员工资料、生产。
- /api/v1/core/projects/:projectId/customers/:customerId/skus/:skuId/reservation-policy：GET当前（管理Owner）；POST /requests {expectedVersion,state,minimumRemainingDays,maxHoldMinutes,validUntilExclusive,basisReference} active均明确，disable规则见上；GET /requests[/:requestId]、GET /versions[/:version]历史；POST /requests/:requestId/{approve,reject} {expectedVersion[,reason]}；固定reason STALE_VERSION/POLICY_NOT_ACCEPTABLE/REQUEST_NOT_NEEDED。
- /api/v1/core/projects/:projectId/warehouses/:warehouseId/reservation-sources[/:saleLineId]：真实已批来源只读选择，O/F/W/S同真实双scope，按授权过滤limit1–200/UUID after，总数授权后计算；返回 saleId、approvedHeaderVersion/contentVersion、lineId、skuId、baseUnitId/baseUnitVersion、获批baseQty、当前活动锁量、可申请余量；policyState/version与已批准有效的效期/hold值，未知明确状态；不读取价格。详细对应真实header、计划仓和源行，而非独立猜测UUID；普通查询返回只读、非出库资格。
- 上述仓路径 /reservations GET列表/GET/:reservationId真历史含source/client-safe IDs、状态/version、approvedBaseQty、requestedBaseQty、allocations（不泄其他客户信息），confirmedAt/expiresAt、fixed reason；读出历史释放/过期事实及新“已到期待回收”提示；不用当前维度改历史。
- POST /reservations {saleId,saleApprovalVersion,saleContentVersion,saleLineId,requestedBaseQtyE3,expectedPolicyVersion}，一单行一次请求，server派生实际客户/SKU/基础单位/计划仓和项目。禁止传layerId/lotId/价格/客户策略内容/日期/actor/id/状态/资格/任意数值版本。创建PENDING不占量，不保证供货；请求量正int64且≤售单源行批准基础量，当前真实政策有效（未知不可新请求），不查物理库存或触发采购。
- POST /reservations/:id/confirm {expectedVersion}，仓库独立审核、重新分配 exact 全请求量；不能一次只确认一部分或静默换批/降级。允许针对同一已批准行多个独立部分请求/确认；所有CONFIRMED未终止的量总和≤原批准量；Pending不计扣减。一次请求max200分层，按FEFO计划；若真实量不够422保持Pending，完整性不明409/503保持Pending，欠量另新请求，不自动购货。POST /:id/reject或/cancel {expectedVersion,reason} 从PENDING全量终止不锁；reason固定 OUT_OF_STOCK/REPLAN/CUSTOMER_CANCELLED/POLICY_REVIEW_REQUIRED/QUALITY_BLOCKED/OTHER_REVIEW（cancel只CUSTOMER_CANCELLED/REPLAN/OTHER_REVIEW）。POST /:id/release {expectedVersion,reason} 只已锁整单次预留（不是全销售单）释放全部剩余持有量，本阶段无部分消耗；reason 固定 CUSTOMER_CANCELLED/REPLAN/POLICY_REVIEW_REQUIRED/QUALITY_BLOCKED/OTHER_REVIEW。POST /:id/expire {expectedVersion} 同release权限，真实时钟达到该预占到期才能EXPIRED，无客户端输入日期/reason。
- 不加自动后台定时/真实cron，不向其他人发消息。到期后显示 HELD_EXPIRED_PENDING_RELEASE 且禁止任何未来发货；**只有真实持久化EXPIRED或RELEASED事件才解除库存占用**，消除同一锁被按时间多次释放、回拨复活。最小包用上述受权expire即可真实回收，不宣称定时回收已自动运行；未来独立受权worker可批量触发同一规则。若开发欲在确认前自动回收，仅允许同项目仓SKU、当前仓库真实release权，先记录显式调用回执或单个确认同事务原子附加已到期事件，不允许GET/失败confirm静默释放；本最小合同默认不含隐式/批量回收路径。

## 4. 真实来源校验及可用量守恒
- 读取真实sales_order、doc_header type SALES_ORDER 当前APPROVED及真实maker/approver，连接 sales_order_event 精确(org/project/header/approvalVersion/contentVersion/operation=APPROVE)，其命令与实际真实单据一致，确认历史独立审批事件下真实封口sales_order_revision与稳定doc_line/sales_order_revision_line，且计划仓与实际请求仓一致；禁止认领旧通用单头/已移除或非批准版本行；来源结构错误503，不是正常缺货。真实当前项目/客户/仓/项目链接、SKU、项目SKU关系ACTIVE且当日有效，计划日未过；任一明确父有效截止早于或等于计划交付日（尤其计划仓/项目仓关系未覆盖该日）亦拒绝。原冻结unit/parity/numerator/denominator/baseQty来自实际历史版及其真实immutable sku_unit_version，再核整数等价，**不得用后来生效的包装单位重新计算旧订单**。当前基础单位仍真相同ID/version1及1:1、当前SKU可用；后续包装改名或新版本不修改已批基量。客户策略版本必须绑定当前相关父档，变化先重批该策略，历史销售不被改价。已批销售不等当前食安或可售。
- 当前只有IN，onhand(layer)=actual sealed IN E3；activeReserved(layer) = SUM(真实CONFIRMED分配，且未有真实终态的全量锁)。每层 available = onhand - activeReserved，保证 0≤activeReserved≤onhand；不另加可写数量表/库存账。售单行 remainingForReservation = approvedBaseQty - SUM(activeReserved on exact approved sale line)。每次请求确认正量且≤remaining；分配按每层可用量 min(remaining,available)、不跨同source company/project/warehouse/SKU/base unit，禁止public COMMON_POOL向BUSINESS销售配货、跨项目拼货/授权借仓；原公共池只读不变，独立项目转拨另包。逐层和按源行SUM采用精确整数，SQLite溢出拒绝不能REAL，PG exact bigint/numeric边界核；业务sum不依赖客户端，不以所有层巨大聚合溢出。
- FEFO保留真实完整历史封口+当前资格和FD锁外实读。对全部已封口层，包括零可用、已锁、过期、隔离、资料撤销层，一律先验证历史结构及现有reservation封口完整性，不以JOIN漏掉异常。最大200层，+1识别不完整；>200或历史时钟无可行切点返回不可确认（409/503，不生成分配、不伪SHORTAGE）；对真正正常不合格的层可排除。客户余效按计划交付日进一步过滤，真实当前013/D2/09资格、实际原件缺/坏503，不能取尚未核实的低优先层补足。排序 expiryExclusive→实际D1 captureDay→layerId byte order，不传客户端候选，确认必须足额；不得从普通FEFO响应照单执行。
- #28原只读candidate现 shape:131使用原IN量；17必须沿同一真实reservation ledger扣除未终止锁量，仍是快照且不作客户/发货担保。旧schema15/16实现/历史测试原语义完整保持，不去查不存在表；17按新真实迁移和校验进入扣占，不能静默忽略严格schema下丢表/字段。detail.quantityE3仍原IN历史量，新增 reservedBaseQtyE3/availableBaseQtyE3（明确算术未锁余额，非可售资格）；candidate相同字段语义原计划数量用当前未锁量，0层仍核历史后不被分配。INCOMPLETE保持 allocations=[]、已分/短缺null；未来实际新增OUT必须再修改此派生，不准仍用原IN忽略扣减。隔离层及撤销证照的available算术余额不等 eligible。原LABEL snapshotOnly/notReservation/notDispatch/noNewPosting/customerShelfLifeNotEvaluated/notFoodSafetyCertification持续为true。 GET完全不写锁、审计或现金。

## 5. 事件模型/时间/并发/幂等
- 新表最小族：stock_reservation_request（不可变真实批准source、scope、requested qty、policy decision id/version、requester、真实创建时点；server mint UUID）；stock_reservation_event（version1 REQUESTED / PENDING；version2 CONFIRMED/HELD或REJECTED/CANCELLED；仅CONFIRMED后version3 RELEASED或EXPIRED，terminal不可反转）；stock_reservation_allocation（按确认事件绑定不可变实际layer/lot、同scope/base单位、正量、position，unique per reservation/layer及position，绑定actual 014层及确切source、event）；stock_reservation_command（作用域+实际actor+operation+规范key唯一的真实小回执绑定事件）；stock_reservation_guard（org/project/warehouse/sku唯一，只单调generation做串行栅栏，没有任何业务余额或第二真相）。
- 真实APPROVED源复合FK及精确审批状态/版本，layer同域真实FK+最小必要unique索引；request固定对应创建事件，event与命令双向deferred封口，allocation反向deferred只允许对应CONFIRMED事件，先插确切分配后封口、连续position且1..200、总量等于request正量、一层最多一次。终态不删分配、不能新插或换层。无法写入半截历史或空确认；数据库双方言实际状态前序、权限、上下文、时序、层及订单限额硬约束；供货桶限定历史QUALIFIED；无直接posting_event或stock_move接口。禁止UPDATE/DELETE/SQLite REPLACE绕触发器、PG TRUNCATE维护，禁止事务commit孤儿；已批准policy、旧销售和入库原表永不改变。FD真实文件校验为应用层任务，不能说SQL检查data path就已验真。
- SQLite现BEGIN IMMEDIATE串行；PG沿现普通SERIALIZABLE+有界retry，不放宽为login-rate READ COMMITTED，不改变5s锁/业务安全TTL。每次真实占货或终止在同一明确scope guard（按 canonical org/project/warehouse/sku 稳定顺序；单行请求只一scope）取得真实写冲突点，随后以最新事务快照核所有同层及同源行活动锁；最后事件封口数据库硬校验累计，不依赖前端预计算。PG直接提交并发也必须实际同guard串行更新/锁且核集合，两个竞争首插同key最多一胜，重试或409；无双成功/负库存。参考真实014 goods_receipt_source_guard，“generation”不成为数量，也不得按历史记录顺序绕过数据库约束。guard写、分配、事件、命令失败全部回滚。
- 首次confirm真实授权短事务只读source、申请、政策、全部真实层和活动锁、真实文件descriptor，后锁外用实际同库FD验证（去重、顺序、有界且不保留文件bytes），再一次短真实写事务重新授权scope、请求者、当前policy、全部源/层/锁、证件及同scope generation；同Shanghai日、final.ms≥first.ms、完整fingerprint一致才写，变化409请重读，不以老候选自动改批；不同请求并发若已对同scope锁/解锁，即使数量重新相等也不得信旧计划。审计只有真实IDs、version、UTC/Shanghai day、固定op/state/reason/实际actor和request trace，不写客户姓名、成本、金额、secret/原始证件。不需新业务outbox。
- 可信服务器时钟 d2moment/现销售事件范围2000+，无HTTP日期/模拟时钟参数，确认/终态时间不能早于实际原售单批准、当前policy批准、实际request及各层入库/历史证据或该scope/同来源最近锁事实；同毫秒可用真正事件version排序，不臆断跨表IE次序。实际 confirm_ms 计算 expires_ms=min(confirm_ms + 显式maxHoldMinutes×60000, 客户policy有效截止当地0时, 计划交付日次日当地0时, 所有分配层到期最早当地0时)，须严格>confirm且精确合法整数边界，用上海民用日规则、ISO UTC输出，勿浮点/任意截断。期限届满即禁止未来使用此锁出库，但非自动扣减实际占量；仅授权应用写真实EXPIRED（now>=expires、未终止、原锁无下游消耗）后恢复。clock rollback 若真实后续事件已发生，不得新锁/假过期/改历史；已真实终止永远不复活，读层需保守算占量或不完整，禁止当成零。后续策略/证件撤销或失效**不会令原锁转为合法可发**；仍保留该占用直至受权释放/到期终止，之后任何新锁仍须重新核现资格，不能把释放当隔离放行。
- 所有写 Idempotency-Key严格ASCII1..128，hash绑定真实org/project/warehouse/actor/op/路径、精确源/政策/请求/expectedVersion及payload、reason；同键同体重新核现真权限及历史同scope，返回原业务回执（状态是当时事件非当前），不再追加/释放/查新原件或恢复新资格；同键异体409；异键重复确认/release/expire只允许一终态，禁止用户因回包丢失再造第二锁。审批、释放均实际CAS，未知DB故障500/503不伪造冲突或成功。Policy申请/决定及confirm在失效、撤权、clock/文件变化下不得留下新锁；退回/取消/释放是安全终止不要求失效的源再变合格。没有实际货已发、签收、收入、应收的伪状态。

## 6. 预占之后的独立边界
后续实际出库另经批准迁移，必须引入真实immutable OUT/转在途模型（现014只IN layer唯一，不能BOGUS重用原stock_move行），将原占用与真实出库消费量挂唯一reserve/allocation，状态区分已用、释放剩余，单量≤原锁≤真实批准源行；现行客户政策（若锁版本不同先重审/重配）、计划或真实预计到达日与真实FD资格重验，当前未到期且未撤、角色真实stock.dispatch POST独立人与原制审身份。实际出库一次原子扣实存并解除等量锁转在途，不能静默换层/多次扣，同时无AR。签拒依据实际送货行和原层，实际签收生成唯一收入/AR/成本；拒收退隔离，FEFO无权复活；发票/打印/核销非此包。任何新OUT尚未实现前不得向生产借货、测试或部署，不绑定公共池到项目。

## 7. 代码路径白名单、维持旧历史及验收
- 建议仅双schema与新01700两言SQL、必要固定目录 packages/db/src/role-catalog.ts 和 authorization.ts（最小新profile与旧FEFO字段）、新 packages/db/src/core/reservation-policy.ts、stock-reservation.ts、共享内部真层/现态 helper 从 core/fefo-candidate.ts最小提取、必要的packages/db/src/index.ts、apps/api/src/modules/core/{reservation-policy-routes,stock-reservation-routes}.ts 与 app.ts 最小 fixture注册、测试/迁移fixture・evidence manifest以及本合同 docs/contract-change-OA-014-C.md + index。原delivery/smart、根CI预算、原SQL、业务凭据代码、设计原件不改。不要在静态profile中把库存或售价字段授给别角色。测试新使用同真实业务入口/真实fixture时钟，不能直接伪写合格层。
- fixture.ts:20–39,108,138（实际16后位置重查）：新增明确 throughManualSalesOrder=精确前16，保持 throughCustomerGrade等旧迁移目标/原14→15→16升级不漂移，老SQL所有SHA不变；evidence-attachment.ts:referenceSnapshot 8–16的旧V1/V2/V3及真实reference绑定算法不变，新017只间接引用，不假造原件绑定；同017同schema复核完整reference/bytes及实际恢复，16↔17拒；不冒充全库/异地。
- 真实双方言fresh17、非空16→17（先真实生成已批销售、GR/AP、历史D1/D2和FD原件、G1、旧scope/会话、技术旧SALES_ORDER，迁移后完整历史；目录变化精确撤销4角色混岗一次，纯ADMIN/PURCHASER继续；旧迁移升级及原20+2安全压力均实跑）。CI真实全部、独审0/0/0、独测全量+专项同最终SHA，postmerge CI；无需真实经营数据/生产、绕过或弱化任何旧测试。
- 专项卡 R1真实双端角色：两OWNER签客户政策且不可自己审；六真实Web/Mini角色走许可流程；跨公司、项目、仓、角色拼接、同人申请/确认/售单制审、旧通用单头、DRAFT/已移除line/错ApprovalVersion、假/失效policy、错误单位、换算日期滚动、实际权限撤销及replay均拒或保留历史。原SALESPERSON不凭旧会话确认；仓库不能读销售价格与别项目客户信息，财务/老板不能锁货/物理放行。
- R2真实[示例]入库A10×2、B10×3、C5×1缺批隔离，真实客户Policy批准显式余效及TTL后批售12件×5；申请12 PENDING库存锁/AR=0，独立仓确认FEFO A10+B2，onhand25、锁12、称量未锁13（合格候选仅B8；C5隔离不能给客户）；AP仍5500分、库存资产仍5500分、AR0/在途0/总账无新增。普通FEFO查询不能再给A，卖单或另同SKU同范围竞争只可取B8。保留售单原6000分只作计划，绝不建立AR。释放整次12后锁0、账不变、当前合格候选回A10+B10（若资格被撤则依新状态过滤）；customerMin更高时早点A不满足计划交付日，按真实B或不足，不虚假抢最早。
- R3真实并发：独立DB handles/真实用户争最后一层，同一售单行两部分请求跨多个批次/不同Request key、不同销售同SKU共享库存，确认/释放/到期竞态、幂等同体/异体/丢回执、授权变化+锁外原件变化和同scope新入库、guard ABA，绝不双成功导致负或超订单；两次不同请求可各取原限额内部分；复核时间回拨/跨午夜/同毫秒、UTC精确到期边界、policy版变、计划日已过和零值不能默认。真实证件撤销/坏文件时未确认失败，已锁仍保留直至显式释放/到期；释放后隔离货仍不能发。Expired held到点之前expire拒、到点及之后真实事件成功，终止后clock rollback永不复活，未清理到期锁不能重复分配。确认失败不释放其他单；GET无写。
- R4异常真实DB：直接scope错FK/伪approved源、allocation缺失/重复/多份累计超层和超行/错单位/孤立event/反向封口、已终止修改、非法早expire、版本/actor篡改、批量维护均拒（隔离夹具中仅防御性断言）；故意注入审计/分配/命令失败后真实业务、guard、历史和原账一致，重试一份；真实200/201已封口层和int64极值、不完整不分配，原FEFO与新后扣占保持准确；不篡改旧fixture SQL/原件。
- 测试证据只列真实测试命令/计数/日志，独立实际回环双端不是真机或UI、不宣称业务需求完全验证。schema17后才真正可以锁货，任何真实企业最低保质天数、合同文本、人员、试点、余额、税务等仍未提供，本包不编造；实际生产部署单独批准。


## 隔离纯参考算例（非产品测试）
独立Python整数及Asia/Shanghai日期参考校验10个断言通过（足额FEFO、锁后仅余B8、实存25、锁12、更严格客户余效不假优先、扫描不全及201截断、跨年上海午夜UTC、到期前与到期瞬间）。这不是正式数据库、HTTP或实际业务门禁。

## 对接解释：历史单据标志与当前预占不是同一事实
#29 销售单 DTO 的 `notReserved:true` 只说明**建单、提交或批准这一动作不锁货**，不表示该行至今没有预占。合并两份状态的 UI 不在本包。调用方从同项目/仓的 `reservation-sources/:saleLineId` 查询批准量、当前已锁量及余量；从 `reservations/:reservationId` 查询 HELD／到期待显式释放／已释放等状态。历史单据或旧快照不能代替这一查询，更不能据此出库。

若可信库存时钟早于同范围已写的数量事件，锁的真实历史不倒转：普通FEFO候选为INCOMPLETE且空分配；层资格明细和销售来源余量返回409，不把释放后的余额冒充之前时间点的可用量。详情/列表恢复须时钟追上最后事件。

## R2：权威读取及性能验收
未批准、过期及损坏是三种不同情况。以同项目客户/SKU真实最新决定为起点，核对冻结条款、原申请、独立审核、二者实际命令及规范化请求摘要。不因资料残缺回落到旧ACTIVE或UNCONFIGURED；同一授权页遇到真实依赖破损，整页503、无半页或私有值。预约历史和幂等重放也核封口，不能把单条孤立“已确认”当完整可用事实。实际账以全历史不可变事件和分层推导，不新建余额、不缓存权威状态。
列表同一有权事务内按真实(org,project,warehouse,sku)批量核验，效期策略多加customer维度；分页后保留全域真实锁的影响，不以页内小计代替在途占量。验收在两真实SQL后端用200条真实审批销售行、真实预约及政策申请走回环Web/Mini，对limit1/50/200实际SQL往返和取回记录计数，与全部业务、审计原记录逐行勾稽。当前门槛：200行不超过40次真实查询且比1行最多增加8次，执行写语句数为0，不放宽现有隔离、超时、历史扫描/存储校验。数据库自身索引扫描的行数与应用收到的结果行数不同；计量输出是后者，不将其冒充查询计划的实际扫描行数。
后续单独待办 **OA-014-C-R（全历史规模）**：1000/10000真实事件、混合读写/锁等待/原件校验的p95，若200行页p95>1s或高于小历史样本2倍、或写锁p95≥1s，上线前另包处理。这里是门槛和测试计划，不是声称已经达到生产吞吐指标；不得提前截掉旧终态或引入不受历史证明的物化余额。生产政策、设备与实机验收仍另行。

R3 冻结政策是全 SKU 历史封口的一部分：同一 org/project/warehouse/SKU 中所有真实预留（含页外、已拒绝、已取消、已释放及已终止）都要按原冻结客户、SKU、决定ID、版本，核对申请/独立审核决定/双命令。每200个不同历史决定一块、块数不限；不拿今天的ACTIVE替代历史真值，不重判或释放旧预留。任何归属/封口有缺，FEFO、来源与同域单据页整次503且无写；别的仓或SKU不参与本次核验。

### 幂等回执与原件校验的事务边界
首确认保留两阶段：同一真实授权会话检查策略、销售单及预占账，锁外验证原件，第二事务复核指纹、代际与权限后才写入。若同键操作先已完成，取回首次确认的历史回执，只需一次完整授权事务；仓库/角色权限或 CSRF 不符不可取回。若第二客户端恰在原件读取时完成同键确认，第二阶段同样只能返回既有回执，不增加锁量。已释放或到期不会把先前确认回执改成最新状态；当前状态另从详情读取。

每个涉及的仓库及 SKU 在同一事务校验所有关联单据、事件及冻结政策（包括页外历史），按同一份已核验结果逐字段比对回执来源、销售批准行、最后事件和命令；不另读第二份政策、不以当前有效政策否定历史、不存另一份余额。任一相关关联不完整时整次拒绝，不返回部分数据。
