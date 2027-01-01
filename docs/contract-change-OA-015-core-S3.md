# 鲜品荟 OA｜OA-015-core-S3 正式出库与在途库存（core）

**架构冻结，可交开发；不是实现、测试或上线报告。** 基线：`main@ea67ce3face687afbce1b864e4f1ef3a78e710a7`，树 `f07175f4616d242c7d69cdeae68dbb7f673c2e43`。[PR #31](https://github.com/gg453775658-lgtm/xianpinhui-oa/pull/31) 合并后[正式 FULL_POST](https://github.com/gg453775658-lgtm/xianpinhui-oa/actions/runs/53048864384)已通过。总框架师 gpt-6.2-astra · Ultra。

**唯一分配**：业务包 OA-015-core-S3，候选独立分支 `core/oa-015-s3-stock-dispatch`，SQLite/PG 同名追加迁移 `20261230001800_core_stock_dispatch_transit`。已查 32 个远端分支各自完整树、0 个开放 PR；两方言 main 末号均 01700，分支未见 01800 或更后迁移。三线登记账 `docs/three-line-freeze.md` 末登记亦为 01700。不得改写 001–017 历史字节。开工及发布前复核真实 main/预约账；变化即重新校准，不与其他线并领号。01800 是**迁移序号，不是 OA-018 发票业务**。请随同一正式业务 PR 放入本文件，更新 docs/README、three-line-freeze 及必要源代码/测试；不单独开 docs PR 或为此触发 CI。架构冻结并不表示已建立分支、完成远端登记或合并。

## 1. 基线校准与本次取舍

|实际读取的来源|与正式实现有关的事实/冻结取舍|
|---|---|
|docs/02-data-model.md:8–16、03-workflows.md:3,8–10、05-delivery-acceptance.md、three-line-freeze.md:22,28,38|出库转在途；实际签收才确认 AR、收入与销售成本。只在已授权 BUSINESS 项目和原仓扣库存，公共池跨项目货权后置。原金样若在公共池须另做项目转移，S3 用同项目货验证，不擅自跨池。|
|SQLite/PG 01400 迁移（SQLite:96–149,189–193,271–349）；packages/db/src/core/goods-receipt-posting.ts|014 的 stock_move 是仅 IN、每层唯一、必绑原 GR，原 AP/成本/原件不能动。加类型化 OUT 流水，通过统一只读账本合看，不改旧 IN 为通用表。|
|双方言 01700 迁移（SQLite:81–187,230–276）；packages/db/src/core/reservation-ledger.ts:19–末；stock-reservation.ts:35–66,67–86,93–122,129–末|已有逐范围真实历史和每批200历史策略、命令/回执精确勾稽、confirm两阶段。旧活动锁和来源额度按原确认全量计算；新增已发与余锁时必须同步所有旧读写口，不能仅加一组新出库 API。|
|packages/db/src/core/fefo-candidate.ts:63–105,112–162、receipt-disposition.ts:254–401、evidence-storage.ts:208–230|沿真实层的现行质量评估、实际材料与锁外原件核验；不从前端缓存、只读候选 DTO 或旧“确认”推断可发。|
|packages/db/src/role-catalog.ts:64、authorization.ts:115,127–185；foundation 00100（SQLite:35–92）；apps/api/src/app.ts:24–60；fixture.ts:20–41,78–84|已有 warehouse 项目+仓 stock.dispatch、通用 DELIVERY 投影含销售价格，不应复用；通用过账要求正金额 journal。真实 fixture 明确绑定，旧 schema 入口要显式识别，不可把查表异常当版本回退。|

此前 R4 的 S3 预研不是定稿。此次以 #31 正式 R6 树重定：①保留 matchedReceipt / authorize 后的同键旧回执验证与同域整本历史政策批核；②新读权命名和销售可见范围写死在下文；③批准有限的零成本封口例外及 guard 扩展；④第四菜单/UI/跨线任务均不增加；⑤真实成本基础、门店/企业经营政策和批准销售条款均不由软件创造。

## 2. 输入、权限与状态

- **唯一来源**：一个经独立批准的真实 MANUAL 销售行，经真实预约申请及确认形成的同 org/project/warehouse、customer/SKU/baseUnitVersion=1 的不可变 allocation 列表。一次发运只处理一个预约；可分多次实际出库。不是一车多单、也不是自动分拣或配送签收。
- **写**：既有 stock.dispatch，仅独立 WAREHOUSE，项目与仓权限必须来自同一获权角色。发运人不是原预约申请人、确认人、销售经办或原销售批准人；可重叠的历史身份无需虚构五个人，仓库过账者必须真正独立。现有员工停任不否定历史审批，当前发运人必须当前在职获权。无法满足时不发、不能让老板代过。
- **读**：新增唯一权限 stock.dispatch.read（PROJECT_WAREHOUSE、NONE，OWNER/FINANCE/WAREHOUSE/SALESPERSON），单列 STOCK_DISPATCH 正向 DTO，不用 DELIVERY。仅有业务员身份时，**只可读原预约 requester_id=当前本人**的发运来源/明细/列表数量，沿用当前 stock-reservation.ts:67 的限定，不按仅“曾制这张销售单”额外获得他人预约信息。其它角色须同份 scope 获权。谁都不能通过新发运接口读真实价格、成本、税额、原件、凭据、私人联系方式或跨项目资料。唯一新读权应按已有迁移习惯更新受影响用户 authVersion：含上述角色者一次、纯ADMIN/PURCHASER零次，不复活撤销会话。
- **状态**：原预约事件序列/版本不可变：v1 请求；v2 确认或取消/拒绝；已确认仅可 v3 释放/到期。有独立 dispatchVersion 从0按真实过账头逐次+1。未发仍为 HELD；部分发给出原确认量、当前 held、已发、实际释放数量和 PARTIALLY_DISPATCHED；全发为派生 CONSUMED/FULLY_DISPATCHED，held=0，不伪造预约v3。已终止仍保留实发历史。旧确认/旧终态幂等回执表示当时的动作，不能改成今日状态。新 dispatch 只消费已确认且未终止、未过期的真实余锁；now==expires 即不发。释放/到期只释放尚未实际发出的正余锁，不能让在途货回到实存，全发后再释放拒绝。过期未显式收尾的余锁仍占用。
- 按原确认 allocation.position 的剩余前缀核发；当前前层不合格，不能跳过它取后层、自动换批或截短本次请求。原分配已全部耗掉的层可跳过。重新选货需显式释放剩余后重新正当预占。原封口层1..200个；普通候选扫描201层的 INCOMPLETE 不改变已持有分层，可按精确原层证明消费；缺任何所需历史/原件则整次不发，不把“已持有”当售出资格。
- 同可信上海民用日及 UTC 毫秒读当前项目仓、SKU、项目适用、客户关系、原冻结换算、独立批准且仍唯一当前的同版客户效期政策、原计划日与有效期间、013/09/08 的适用真实材料和原件。原批次须今天合格且 expiryExclusive>计划交付日、足够当前批准剩余天数；明确批准0天也不能用过期货。政策/证照/身份变化后保留既成在途或旧锁历史，禁止新的不合格发货。不编造真实经营天数、配送时间或未来签收事实。

## 3. 单一事实与成本

1. stock_dispatch 唯一实际发运头、服务器生成正式内部 DO-UUID 送货单号；技术 doc_header/doc_line 类型 STOCK_DISPATCH，直接引用真实预约申请/确认及已批销售行，不“自动批准”新经营事实。范围、计划日、原销售批准/内容版、冻结政策、UTC/业务日、真实post actor、dispatchVersion、真实总量、成本分、posting_id、请求指纹存为不可变事实。
2. stock_out_move：一笔实际发运×一个原分层一行，唯一(dispatch,position)及(layer,layer_seq)。记真实原 IN、lot、layer、reservation allocation 位置、正qty、原层累计数量/成本前后值。本表是 OUT 的唯一数量/成本真相。transit_line 与每条 OUT 一一双向真实绑定，保存未来可签/拒的义务身份，不另维护可写状态余额。发运封口验证分层总量、顺序、源和在途一一对应；每条的项目仓、单位和lot与原件一致。资格证据按 move+slot 冻结当次原 GR/D1/D2、013/09 版本、实际版08附件标识及校验元数据等必要引用，不复制证件原文，仅 hash 不算可溯源。
3. 复用 posting_event(kind=STOCK_DISPATCH_POSTED, occurrence=发运ID, source=本次类型化源行)、idempotency、outbox(既有内部POSTING_RECORDED)，不接外部消费者。正成本 c 时借 INVENTORY_IN_TRANSIT c、贷 INVENTORY_ASSET c；只移动公司内部资产。**不新增 AP/AR/收款/收入/销售成本/销项税/发票**。全量/分次均不可回改原 GR、购价、销售单、预占 allocation 或 AP。累计数量为 e3，金额为分，JSON整数十进制字符串，基础数量仍按原冻结版本，不重新用现价估算。
4. 每层真实 Q 原入量、C 原入成本、D 原层所有已封出库累计；本次 q，F(x)=round_half_up(C×x/Q)，c=F(D+q)−F(D)，按实际整层累计（不按单、预约或本包重启舍入）。最后一段补齐 C。SQLite/PG均须 DB 核实精确整数关系，宽中间乘积，不用 REAL/JS Number；超出单笔 int64 的确实合计拒绝且不写半笔。
5. **零值例外已冻结**：正数量而本次准确总c=0，仍有完整文档、OUT、在途、命令/outbox 和 typed posting，但不造0分或虚增1分的分录。只对这个同时具备真实完整typed来源及全部零值精确证明的 STOCK_DISPATCH_POSTED 放行无 journal；其它类型、正成本发运依旧强制正额平账；严禁封口后回补 journal。默认不可入账、库存正量也不可被遗漏。有共享表兼容取舍无把握必须反馈架构师，不得先泛化所有过账。
6. 每层实存=Q−D、在库价值=C−F(D)；活动余锁H=所有仍确认未终止的(原分配−实发)，0≤H≤实存；可用=实存−H。每个实际审批销售行，已发+活动余锁≤批准量。出库q时实存−q/余锁−q/在途+q，可用不变；释放余锁才增加可用。FEFO候选还要再过食品安全规则，算术可用≠可发。不可新增可写库存或价格缓存作第二真相。

## 4. API、事务与旧路径

前缀 /api/v1/core/projects/:projectId/warehouses/:warehouseId：
- GET /dispatch-sources[/:reservationId] 按授权先过滤再计数/游标分页；返回双版本、原计划日期、已确认/已发/仍锁量、状态、真实原lot/layer/位置、效期和当前待复核条件，绝不承诺之后可发。
- POST /reservations/:reservationId/dispatch，必填 expectedReservationVersion、expectedDispatchVersion、requestedBaseQtyE3、pickedAllocations（position 为顺序整数，layerId/lotId/正 baseQtyE3）。幂等键沿 d2key 原字符/长度规范。人工点验与服务器按原封口独立重建的前缀必须完全相符。拒额外字段、重复/空/错层、越额、过期、非原版、客户发送时间/成本/actor/审核标记。读写均据会话决定主体；Web同源JSON+cookie/CSRF、Mini独占Bearer、requestId/no-store。错误语义：400格式、401会话、404无权或异范围、409版本/时钟/重放冲突、422真实未满足条件、503历史/原件无法完整核验。
- GET /dispatches[/:dispatchId] 只读实际已封发运/在途；显示服务器单号、源行/预约、分层/在途ID、时间、数量、未签收未确认收入/应收；不允许这个 GET 补状态、发通知或自动打印。未来签收的数据接口与实际打印不要在此假实现。
- 仅显式隔离 fixtureAuth+同库 fixtureEvidence+精确01800 模式可用。default health-only、旧17不开放新口，018缺结构应明确不可用，不静默回退17。未启用delivery/smart仍不可达。不改依赖、环境变量、端口、原测试入口或CI策略。

**写入顺序**：短真会话事务核 scope+POST 独立性，先查原已封命令及真实历史；同键同体精确回放真实旧回执仅1次授权事务/0文件/0写，异体409、坏历史503；无原命令则核所有依赖范围的已封原始源、全历史预约/发运/guard、当前出库资格、目标层与指纹。锁外去重读取真正的同库原件。最终短事务再次核身份/同日单调时钟/到期、完整同一指纹、层余量/成本前序、原证照与引用、最新版本，同键若已真实完成只返原回执。SQLite BEGIN IMMEDIATE、PG沿既有SERIALIZABLE及有界重试，发运/确认/释放/到期争用同org/project/warehouse/SKU的真实guard，guard不能存业务余额；同 scope 真入库等影响应纳入两阶段基线指纹。收据/所有OUT/在途/资格引用/资产分录/命令/outbox/真实posting终封及guard单次更新在**同一事务**，任何失败整笔回滚。禁止后台补账或弱化原事务级别。实际点验只证明员工录入，非自动证明货物真的离场。

**旧路径一起改**：heldLedgers、matchedReceipt 及旧源/读/confirm/release/expire 使用同一批量完整账本；含页外及终态，不把旧受保护的层或政策锚点丢掉，不对每个订单重查全库。guard历史=确认/释放/到期真实事件数+真实dispatch头数，处理真因果和同毫秒，不用时间覆盖数量版本。FEFO当前实存计算减去真实OUT后再扣剩余H；原quantityE3等保持原始IN的历史含义，新增 onHandBaseQtyE3/dispatchedBaseQtyE3/reservedBaseQtyE3/availableBaseQtyE3；销售来源 remaining=批准−已发−活动余锁。旧销售DTO notReserved:true 仍描述销售制审动作，非当前履约状态。原幂等回执逐字段校验，不因后续出库或政策失效重写。真实历史损坏不按“正常缺货”处理；时钟早于该范围已写事实不许将未来余额当现态。双库 SQL 已有事件/归属/独立性/终封约束必须保留，历史禁止改删、替换，半截和封口后补行不可提交。

## 5. 验收卡：均为待开发及实跑的要求

|卡|独立 SQLite 与真实 PG 必须给出的证据|
|---|---|
|A 迁移与隔离恢复|全新至18、非空17→18；原1..17校验和一一相同；真实GR/AP、已批单、持有/已终止预约、原件、旧幂等不变。throughStockReservation精确17→18，不改变旧版单步默认升级目标。核18同schema备份与原件恢复、错版本双向拒绝；V3原历史归属保留，新增实际引用纳入清单；这不是生产灾备验收。|
|B 金样分发|[示例] 同项目A10×2元、B10×3元、C隔离5×1元，AP=5500分、批准12×5元，真实持有A10+B2。先发A4：实存21、余锁8、在途4/800分、仓资产4700。再发A6+B2：实存B8+C5、余锁0、在途12/2600分、仓资产2900；AP一直5500，AR/收入/销售成本均0。另路发4后终止只释8、仍只能再预约未发8，不能重领12；出完不能重复释放。|
|C 尾差与零元|1分/3个同量片段，跨预约返回0/1/0，各有真实OUT/在途，两笔0分均无伪凭证。混合层含0分片、半分和int64极值用独立整数参考；正值发运/原入库必须真实平账，零值特例不可被其它单据使用。|
|D 权限与食品安全|六角色分别走真实Web/Mini授权流程；验证当前独立仓库人员、同人兼岗禁自发、项目/仓分隔、销售本人预约、行和总数均不出范围。到期瞬间、日切、回拨、计划日、真实资格/依附关系改版、原件缺失、历史批准人员离任、过期及隔离货，发不出时余锁/在途/账均不变。|
|E 原子与并发守恒|两个独立DB连接，多个同层售单/预约并发、与确认/释放/到期竞态，同键/异键、提交后丢回包；同键并发仅一份真实业务结果。真实层序号及总额守恒，终封前每阶段受控故障整笔回滚。首次双事务并实际核文件，重放1事务0写0外部IO。|
|F 规模与历史|保留原200/201层及双库原完整入口。第201层进入后，普通FEFO仍INCOMPLETE，已锁精确层资料完整可发，不选第201替代层；真实依赖坏则整次失败。原预约数据200行、limit=1/50/200、至少两SKU/多客户及页外历史保留，原查询≤40且Q200≤Q1+8，GET零写；记录SQL往返/返回行/耗时，不新增N+1。重型并发不缩轮次。|
|G 回归与证据|既有单测、旧捕获/销售/预占/PG覆盖完整保留，新增套件进入原SQLite/JS与PG完整测试入口；真实持久单据+API+档案夹具而非mock证明资产守恒。报告逐项分清“已发生发运”与“已签收获AR”；没有设备不声称真机/打印。CI FULL及合并后 FULL_POST、独立实际测试和Thermos安全/质量0/0/0，对同最终 SHA，CI或旧SHA不能替代独测。|

## 6. 实施范围与交接

core 可改新发运域/持久化/路由、有限扩展017 ledger/plan/FEFO以及其路由DTO、双库 schema+018迁移/fixture和证据manifest、role-catalog/authorization新窄只读权限、必要 exports、tests 与 docs 索引。不得重写旧迁移、绕开旧角色或另造前端；事务写序列不能并行外发，独立读可批量。大文件优先拆小模块；单文件若由本PR推过1000行须独立给出强理由，否则拆分。无新第三方依赖、端口、环境变量或账务余额表。若任一共享路径需扩大范围或临时打破历史兼容性，先交总架构复核，缺门禁不合并。

**三份参照清单**：U09、U11、U16吸收“批次可追溯、实际发运与在途、从客户单追原料层”的公共核心，不复制品牌/界面。U01/U05/U07 继续沿用已有先行采购/销售关系，不新增代客、价格或采购任务；U02/U03/U04 仍只许独立可关的智能草稿/匹配，不可自己发货；U06/U08/U10/U12/U13/U14/U15/U17 保持路线，实重、签拒联动、费用/应收、看板与开关各自另包；U18–20 的硬件/GPS/BOM/外部门户等后置，U21 商城、充值、真实支付/税控排除。本包不做视觉变更，无正当UI截图。Muse 可用 web-29 / mini-03 原型补“原预占剩余、拣选批次、分次发运、在途未签”提示，mini-06追溯、mini-16签拒及delivery页面维持各自阶段，不修改设计包原字节。

**下一包不是本次放行**：实际配送签收按已发 transit_line 的剩余真实量记账，签量一次确认 AR、收入与批次成本；拒收转隔离，红冲精确引用原事件，禁止直接回可售。正式发运录错不可在本包直接改/删。正式试点应等可审计逆向处理、签收及经营政策齐备；未接真实客户、真支付、税控、生产或正式发布。
