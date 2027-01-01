# 鲜品荟 OA｜C-B1 未签拒收、实际返仓与隔离库存闭环（正式冻结）

**架构正式冻结，可交开发；项目经理单点发令后方可开工。不是已实现、已测试、上线或财务/税务认定报告。** 总框架师 gpt-6.2-astra · Ultra。基线真实 `main@c2c396795b77f515f7261f2e5ef9f624e2365cf8`，tree `c4f631b102e1ac4b8793da75d077b9a83790ac57`，291 个 blob；[#33](https://github.com/gg453775658-lgtm/xianpinhui-oa/pull/33) merged=true，head `f6ab55e18d07b89395a6621df575c8233f717e3a`，01900 S4A 同树已正式合并。官方主干 [FULL_POST 53110415178 attempt2](https://github.com/gg453775658-lgtm/xianpinhui-oa/actions/runs/53110415178/attempts/2) 最终结论 success，完成于 2027-01-01 09:28:19 UTC；真实 JS/SQLite 409/409、PostgreSQL原完整304/304、CI判定器22/22，全部真实完成、无失败/取消/跳过/todo；四个必需作业均为同次同SHA/tree首末收据。实际重新读取34个远端分支完整树、0开放PR，SQLite和PG各19份同名历史迁移00100–01900；无任何02000或更后迁移占用。三线冻结实际末号01900。

**唯一正式分配**：`20261230002000_core_delivery_reject_return_quarantine` 两方言同名追加；工作包 C-B1，分支 `core/oa-cb1-reject-return-quarantine`，允许的施工范围仅本合同。开工和正式提交前复核最新main、迁移编号及PM预约；如main或共享代码漂移先重新冻结，不与B/C重复领号；001–019历史SQL及锁保持原字节。此合同随唯一正式业务PR入 `docs/contract-change-OA-CB1-reject-return-quarantine.md`；路线原件 `roadmap-business-bundles.md`（34766B，SHA256 7832f4e48281a89e3eff461737e94b79eef78723f67f4afa9248062ccb1c7972）与 `roadmap-cross-project-reuse.md`（35301B，SHA256 00fef293fa3b556e8eca75a38965d037e3e3e27ae4a54b05e324700263f2e510）原样入库，更新必要索引/门禁。遵用户13:34授权（后续独审批0P0/P1、质量抽查P2记录，原真实CI/独立覆盖不减）。**禁止添加XW接口/数据/映射实现或已签退货，不对#33旧范围追溯改动。** 此次只读冻结和文档交接，未创建仓库分支、修改远端、CI或实际测试。

## 1. 一个闭环大包的边界与真实依据

大包含三个独立且相邻的子模块：①针对未签交付的真实客户拒收事实登记、独立确认；②针对其真实已确认拒收余量，实际返原仓后的到货登记、独立验收确认；③受权实际隔离入仓过账、类型化返仓库存与在途状态/成本、反查原批/单据和只读台账。在一个最终PR一次完整门禁，不把三个业务时点、角色、原纸件或不同物理操作强行合成一个按钮。旧019只认实签正量；本包需要联动其剩余量及并发。**不处理已签货物的退货、已签确认纠错、AR/收入红冲、资金核销/票据、报损/费用、隔离复检转合格、调拨、重新发货、自动重新分配订单、客户在线身份或实际部署**。实际已签的退货/红冲下期 C-B2；返回货质量与处置由后续 C-B5A/B，不能靠返仓自动合格。所有案例均 [示例]、无实际公司/客户经营数据，不代用户决定真实账期、签署、赔付或税务政策。

实际已读正常业务源：
- docs/02-data-model.md:10–18、03-workflows.md:3,9–12、05-delivery-acceptance.md：部分签拒≤真实发，未签不产生收入，返仓实际先隔离，已过账事实不删改。
- 新主干 packages/db/src/core/signature-facts.ts:13–20,35–67,80–末：`SignatureSource`、`Transit`、`Sale` 已有原dispatch/每transit、冻结价/税、当前signed/signedCost/version；现 calcPlan 仅扣 signed。signature-history.ts:10–30,58–103 在真正StockBook后读取实际正向签收、分录/AR及原19 guard，按原认定序号计算金额。signature-write.ts:81–末 现父版/原凭证/审批与幂等写真，仍未支持拒收余额。signature-read.ts:27–43、dispatch-read.ts:24–34 目前从实签推待签、在途和签收状态；新增业务须明确拒收待返与已返、签收预览实际可签余量，不沿用“发量−签量=可签”。
- 新主干 SQLite/PG 01900 迁移（SQLite:19,64,77,104,216–242,280–318）：原正向签收request/event/command/posting/line、AR、真实 posting_event、signature_guard（仅财务认定代际），每dispatch settlement_version只认正向已封签收数、sale recognition_version跨原销售行；既有历史签名与价税依赖此顺序，**不重编号、不改已过账记录、旧hash和回执**。后续拒收/实际返仓不得向真实认定计数塞假签收，也不得并发让正向认可超额。
- 新主干 packages/db/src/core/dispatch-posting.ts:13–38、dispatch-history.ts:8–57 与01800 SQL冻结原 OUT/原成本/唯一transit；仓库存已扣、资产在途。01400 SQL:86–168、goods-receipt-posting.ts:100–113,176–185 现 cost_layer/stock_move均真实采购GR/IN与AP唯一，禁止用原IN入库函数做实际退运并造第二AP或第二成本。fefo-candidate.ts 已经只读取真实 original receipt layer并扣已发/实际余锁；返仓隔离新增类型绝不进入候选货源。
- 新主干 packages/db/src/role-catalog.ts 真实六角色及delivery.signature.*、stock.dispatch/stock.receive；前者仅原正向签收管理，后两者分别独立发运及采购入库；本包不要以现有广义角色/OWNER身份默认授权拒收或返仓过账，新增窄动作由正式契约确认。既有文档 v2 mini-16/web-29 含“拒收退隔离”示意；视觉语义需修正为**拒收确认→待实返→实际验收过账→隔离待复检**，用户看不到未实际返仓被系统说成“已回库存”。现批准原设计字节不改，由Muse安排接口状态补充。

## 2. 生命周期：拒收不是返仓，返仓不是食品安全认证

每一实际源 transit line 是同org/project/customer/sale approved line/原计划发货仓/SKU/原基础单位/原lot/原OUT 的唯一已发义务。一个真实拒收请求仅限一个已封dispatch（S3单头仍一个销售行），1..200唯一正确的transitLineId和每实际拒收正量；允许其中一部分，各原层按实际确认，不要求前缀，未选择的仍有真实待核义务。当前签收预览及拒收可选择量共同从实际已发扣掉所有已封实签和已确认拒收；没有实际签/拒这些分别不代表已到货。实际拒收确认后，尚未返仓的商品仍作为**拒收待返的在途义务/资产**，不能因某客户线上按钮、物流任务或审批自动产生在仓资产。

### 2.1 拒收事实（非过账）

- 人工登记现有实际客户纸件/合法离线拒收凭据，固定 `MANUAL_CUSTOMER_REFUSAL` 与 `POD-MAN-20YY-NNNNNN` 内部索引（和019既定纸件编号制度一致，可由同一实物纸件同时确认已签/拒收的不同真实部分，不能为混合实签拒收虚构新凭证；对同一dispatch/同一事实类型索引只允许一次确认）。真实 actualRefusalDate 不早于原dispatch业务日、不晚于当前服务器录入日，以及真实分层实际拒量和固定 reason 例如 QUANTITY_DISAGREEMENT / PACKAGE_DAMAGE / QUALITY_EXCEPTION / EXPIRY_EXCEEDED / CUSTOMER_REFUSES / OTHER_REVIEW；不传客户个人姓名、联系方式、证件、原签章图片、自由秘密备注或外部合同号。原因是人工据实登记，非程序鉴定；**实际拒收到期/质量不符是业务事实，不因批次当前不合格而遮掉真实拒收**。不得借拒收将已实签商品取消；已实签的退货走下一包。
- 状态 v1 REQUESTED（PENDING，创建不占实签/拒收额度、不改库存/账）、v2 CONFIRMED（独立OWNER验真实凭据后确认、实际消费“可签/可拒”额度）、v2 REJECTED（证据不真实/量不符/错源等独立驳回）或同一原记录人 CANCELLED（尚未确认）；确认终态不可撤回/改量/删除。若后来确认错误/客户改接受，不能在本包取消真实既有拒收、自带客户接受标记或调回待签；后续明确的更正/重新接受契约决定并逆向保留现有历史。
- 拒收没有 posting_event 财务入账；新增独立 typed 拒收实际确认事实（`delivery_refusal_event` 的 CONFIRMED，非退款），独立确认事件/命令及共享履约序列。不写 journal/open_item/现金、不增加仓库库存/不记收入、不解锁原已消费预约或恢复可再发销售额度。仍须实际scope/身份、历史源、并发保护、幂等和真实开始/审核时间。

### 2.2 真实返仓登记、验收与过账

- 一个返仓请求仅引用一个已经确认的真实 refusal 及其一条或多条原拒收分层，原同一dispatch及原始仓/项目/SKU/lot。按实际回到原发货仓的实物登记实际 returnDate、实际可辨原 transitLineId/lotId（原标识必须真的一致）和正数量、固定手工内部返仓凭据索引 `RTR-MAN-20YY-NNNNNN`（末段非000000），例如 [示例] RTR-MAN-2027-000001。返仓事实 day 不得早于真实拒收日、原发运日或晚于登记当日；过账时仍用真实服务器日期。真实回到了其他仓或不同项目、无法识别原lot、实到数量更大/小于某预计单时，不伪造原货或转移：实际可辨合法部分另正确请求，未知货/异仓需后续合法保管/转仓处理，明确人工待核。外观破损/过期原货真实到原仓可以进入隔离（不意味着可售、无质量认证/价值减损结论），未真正到仓则不可登记成“实返已验收”。不创建退回待收自动到库；只有真实在途义务可记返仓。
- 独立复核数量及原层身份、现场手工凭据。请求可部分回仓、多次回仓（不同实际凭据）。v1 REQUESTED；v2 OWNER APPROVED 或独立 REJECTED/原maker CANCELLED；批准只承认真实已收到的隔离方案待独立入账，尚未过账时显示“实返已登记/待验收或待入账”，不宣称仍物理在路上；会计上不加在仓库存、不转成本、不减少在途义务，避免混淆实物暂存与已入账库存。v3 独立受权 WAREHOUSE POSTED 或未过账由独立OWNER VOIDED，原版本及真实序列/原因保留；不修改历史或自动补过账。实际财务库存转移只在POST同一事务完成。
- 正向签收与已确认拒收互斥，返仓量只消费所属真实拒收明细剩余额度、不消费签收或其它过账来源。返仓后只产生 typed 隔离库存余额来源（新唯一真实returned layer/return-move line）；相同原lot、原OUT、原dispatch、原采购GR、真实项目/仓、基础单位和实际入仓凭据全可追溯，**不把商品当新的采购GR，不自动恢复旧IN层的已出 quantity，不新建虚拟批号或虚假AP**。以后复检要引用该真实新returned-layer身份，当前任何角色没有该隔离层成为候选的业务入口。
- 正式出库/退运总览要区分“已发、实签、拒收已确认、待实际返仓、已返仓隔离、仍未确认”这些状态及待审核。它们不是可直接相加的独立总量（已拒包含已返）。每一实际数量以原批次清单为准；**未签+拒收事实≠销售退货、财务确认的“在途”不承诺实时物流位置**。不接客户电子签、真实物流/打印/外部支付；后续售后的经办人不可由API冒充客户。

## 3. 数量/成本统一法（保持019所有已记金额不变）

设每一不可变原 transit_line：真实发量 Q>0，原OUT成本 C≥0；现真实正向实签总量 S（包含已确认过账，不计待审批）、真实已确认拒收总量 J、真实已过账实返 R。基本约束：
- 0≤S，0≤R≤J，S+J≤Q；每条 confirmed refusal 分层返回累计不超其原拒收正量。待确认拒收的实际人工记录不是已确认，不抢占额度；在独立审核时重核。待过账返仓也不自动改变R。
- 尚未确认签/拒 = Q−S−J（此即还能正向签/拒的真实上限）；拒收待返 = J−R；实际在途账余额量 = Q−S−R = (Q−S−J)+(J−R)。在库实返隔离增加R（不增加可售/不增加原预约已消费量）；此期实际签量仍是原正向历史终态，没有“净签量回滚”。
- 已确认拒收时，J增加、仍待确认量下降，但原在途账总数量与成本、仓库库存、AR/AP仍不变；实际返仓时R增加，隔离仓+q/在途−q，保持公司仓+在途实物总量守恒（除了已经正向确认客户接受的S）。没有原物理事实时不清零在途。

**关键成本口径——共用原OUT一条累计差分，已签从前、实际返仓从后**。F(x)=ROUND_HALF_UP(C×x/Q)，使用原018已经封存的该具体OUT的C,Q，不能重按采购层总值或当前价格重算：
- 019现实际认可成本保持 signedCost=F(S)，下一次接受 q 的成本仍 F(S+q)−F(S)。
- 实际返仓累计成本 returnCost=C−F(Q−R)。当前 R0、实返 q、R1=R0+q，返仓本次金额 c=F(Q−R0)−F(Q−R1)；原货权仍留公司内部，此为原资产从在途转隔离，不是新的采购成本。
- 在途仍有原成本 C−signedCost−returnCost=F(Q−R)−F(S)。因 S+J≤Q、R≤J，S+R≤Q，两边从不重叠或重复舍入；到 S+R=Q 时原C完全闭合。实际拒收未返时不提前划订单拒收成本。**不能同时用两套从0开始的 C×qty 四舍五入累积**，即使小数尾差也会导致原资产多计，不能因此改动019过去的已签成本。前后分配是稳定算术基准而非虚构真实物理序位，原具体lot由真实收退凭据指定。不同原OUT（即使同原成本层/lot）各自按该OUT冻结成本计算，多个refusal共用同一原transit按真实R累计顺序，不能每次重启R=0。
- 例 Q=2、C=1分：一片正常签收分得1分，另一片实际返仓0分，先返或先签都正好守恒；Q=3、C=1分若S=1、R=2，则已签0分、实返1分。MVP不把0分正实物事件拒绝或虚构1分。
- qty_e3、整数分；原Int64/BigInt输入与中间宽乘积（PG精确整数/NUMERIC、SQLite真实不退化REAL的整数等价），reuse halfUp/dispatchLayerCost等已有意义相同的helper；合计越合法int64明确失败整笔回滚，不截尾/负值。签收价税仍按原已批销售行正向累计签量S_sale，拒收/实返从不等同签收或扣已签价税、未签余额不生成应收、原售单已出量不减，不重新安排货/另建销售事实。

**实际返仓入账（同事务）**：新型 `DELIVERY_REJECT_RETURN_POSTED` 必须有真实独立受权的typed单据、实际返仓事件、原明细、隔离层、命令、outbox及posting_event。若本次总c>0，借 INVENTORY_ASSET c、贷 INVENTORY_IN_TRANSIT c，CNY同公司同项目，库存质量桶是隔离而非合格。若总c=0且是真实正量已封返仓，新增严格此类型无journal的边界，保留018/019两类已批准零分规则；正金额仍有两条正式平账，绝不为隔离存货重估或做减值。实际拒收、仓库验收未过账均不转资产，不生成AR/AP/收入/成本费用/税清算/现金/发票。已签商品返仓涉及C2的原收入成本/AR逆向，**本包不执行、不预建错误负应收**。

## 4. 类型化数据和唯一来源（主干校准，本节以下规范性细化为准）

- `delivery_refusal_request`、`delivery_refusal_request_line`、`delivery_refusal_event`、`delivery_refusal_command`：实际dispatch历史、客户/SKU/仓与售单批准行从真实原源决定；按每个实际原transit与拒量，独立核纸件和reason，时间/版本/actor/trace/原事件与命令幂等双向对应，明确CONFIRMED终态。无需另建可写J余额；J来自该实际已确认拒收明细。确认事件本身为拒收事实，非posting事件。
- `rejected_return_request` 与1..200 `rejected_return_request_line`；真实确认refusal与其具体行、对应原transit、原OUT、lot、实际返量及日期/纸件；事件与命令含真正独立审批，正式唯一requestId对应一个新 typed return header + 实际posting_id，原始业务字段不可修改。POST后 `rejected_return_posting`、`rejected_return_post_line`（一实际返回分层一行）：本次实际qty/cost、原Rbefore/Rafter及原返仓成本前后值、对应原拒收行和原OUT/原原料层、真实新隔离 returnedLayerId，真实原source/master SKU/lot/仓/项目。每条posted line 即新型 `IN_RETURN_QUARANTINE` 权威实返流水与独立隔离层唯一身份，可用只读投影输出返回层的具体事实，不要再建可写qty/cost第二副本。不得将原采购层强改、创建无原采购的通用 cost_layer 或复用AP逻辑。以后C2已签返仓用同一“返仓隔离层”统一读合同、仍从自己原签收事实建唯一来源，不能用本包未签拒收行充当其依据。
- 真实源复合约束、请求与事件双向封口、实际允许状态/范围、同原refusal分层累返不超、同dispatch未定量额度、实际已签与拒收守恒、成本精确前后差、真实当前独立角色、唯一typed posting。正式入账记录与明细均不可修改或删除，禁止封口后增加假分层；DB及服务同一实际事务，不依赖浏览器防重复。1..200真实行的合法报文一次支持，不为配合大量样例削弱任何旧守卫。
- 原014 `open_item` AP、019 `receivable_open_item` AR及已封分录不动；正常账务读取仍能验证原AR金额，返仓只有资产移动。原发运已扣的实存及预约仍是原事实（returned layer 是一个新的真实隔离资产身份，非把原IN量增加或将旧OUT冲销）。现有物理 stock history / FEFO 查询保持原真实候选源，返仓隔离不能作为当前可预占库存或候选。真实当前仓库余额需要计入新typed-return层，否则少报实存；不能只做业务回执而没有库存可见路径。
- 正式读口同真实库存授权的 `return-quarantine-layers[/:returnedLayerId]`（原批次/发运/拒收/实返凭据索引对应链、qty、状态=QUARANTINE/NOT_SELLABLE，不泄露真实客户联系方式；OWNER/FINANCE真授权才有cost），和 `inventory-positions` 按真实scope/SKU只读派生物理仓当前数量/在库成本（原采购层真实IN−OUT + 实返隔离、新隔离与原隔离分别列明），及在途待核状态。旧 `inventory-layers` 仅原始采购层历史，原 quantityE3 历史语义不变，必须明确“当前实存查新汇总”；倘若直接统一列表，保留原类型字段和精确cursor兼容，固定来源类型，不能把返回层当作原采购层记录。新汇总使用同源完整历史、无缓存二次余额；FEFO仍只给经过真资格的原可用层，拒收待返/已返隔离永远不作为FEFO候选，原200/201实际候选上限不通过插入新隔离层偷换含义。独立 returned layer detail 可明确 QUARANTINE_RETURNED_INELIGIBLE，未知/他scope拒绝。准确名称与字段见§9。

## 5. 与019签收的兼容顺序、时钟与并发（高优先架构决策，原历史不改）

当前019每dispatch的 settlementVersion 是正向已封签收数，跨sale recognitionVersion 是正向认定数，原 signature_guard 就验证二者的相关认定，过去已过账请求/命令hash、余额重构和版本不可重写。**不把拒收/返仓变成假签收或假财务确认来增加这两个旧计数。** 本包采用以下最小追加方案，规范性细化见§9：

1. 新 typed outcome order/fence：同一真实dispatch 的 `transit_outcome_order` 只保存实际事件因果序列（唯一 dispatch+seq，type=真实已封正向 SIGN、已确认REFUSAL、已过账RETURN、及各自唯一事实引用/真实时间/trace），无qty、金额或余额，引用原始唯一业务事实。已有合法019历史按**其实际正向settlement顺序**由一次受检迁移建立纯技术引用（若未来有并行其它源先复核，不伪造反向历史）；不存在历史拒收/返仓事实时0，新dispatch的技术guard初值0在真实出库发生时同事务初始化（已发存在才有guard）。`transit_outcome_guard` 每真实dispatch单调序号和最新事实水位是实际共用并发协调点，不存第二份业务数量；要求历史正向/拒收/返仓一一对应且与实际顺序相符，不由客户端发号。历史回执和真实原业务分录全部未动；该纯技术迁移不可写假签/假拒/假库存或修改历史事件。空/未知/不完整事实不能冒充0。
2. 三类当前动作共享真实dispatch guard进行一致的原资格、剩余及实际已封前序核验，PG实际同一可串行化事务/技术fence和有界重试、SQLite真实既有短写事务。签收另用原sale recognition guard跨多个dispatch累计原价税；统一协调真实dispatch outcome guard，再遵原sale recognition guard的稳定次序，未来多源动作采用稳定顺序不互相等待交叉升级。拒收确认/实际返仓均不推进原signature_guard销售累计，不改变warehouse stock reservation_guard物理余额代际（只隔离新typed层）。任何同一实际qty争议不能双成功让S+J>Q或R>J；候选刷新/保守冲突是允许的，绝不自动减少另一签/拒的量。
3. API 保留旧正向两个版本及原每步canonical回执/hash（19之前真实历史签收仍按当时原参数核对）；新增非签履约修订 `resolutionVersion` = 本真实dispatch已确认拒收次数+实际返仓post次数（初0），`outcomeVersion` = 全部真实结果数。既有签收新请求需同时冻结实际旧 settlementVersion 与已知 resolutionVersion；签收 REQUESTED 与 POSTED 增加可选 `expectedResolutionVersion` canonical非负字符串，详见 §9 的精确兼容条款；APPROVED 重核既有请求内已封版本。旧019调用没有此字段，仅在实际非签版本0时 canonical按0继续兼容；一旦本dispatch任何拒/返真实发生，新签请求与POST必须按实际新版刷新并携带正确双版本，审批重核已封双版本，财务预览显示正式最新版本，老客户端不可默默跳过真实拒收账。两版本同样绑定真实原request事实，在追加schema中固定不可变（新增数据库默认0且非负的 `expected_resolution_version` 列用于19历史记录；不得 UPDATE 旧已批业务内容）；对于原/零版本，原canonical hash格式保持，从早先历史事件/回执读；新非零版本的命令规范明确包含该经核条件。审批和POST继续重验该原请求绑定，当拒/返改变版本，旧待审核/已批准未记账的请求可按原合法驳回/取消/VOID收尾，不自动修改证明或数量；所有已成功历史回执取真实原结果，不由新状态重算。拒收/返仓新命令也须绑定真实sign settlementVersion、resolutionVersion、原refusal/return请求版本及实际proof/明细，版本冲突返回409。该保守重读策可能令互不重叠的同dispatch签/返须刷新，是有限可靠的设计，不能为减少点击让不同物理事实竞相超耗。
4. 保留019正向金额计算和签收事件校验；扩展同scope verified StockBook+SignatureBook，在同真实事务批量核完整typed outcome/refusal/return历史，读取真实所有前序（含页外和已终止）、真实命令、纯技术序列、在途关系、返回层、实际成本及对应posting分录。可拆成“正向历史验证 → 新履约历史合并/顺序核对 → 当前决策”三个小职责，历史019成本仍独立F(S)，当前签收限额使用 Q−S−J；不能把全部当前J直接套给过去已发生的签收来错误否认其真实过账。按统一 outcome序列逐事实证明发生时合法，反向历史不依时间字符串猜先后。同一scope真实时间UTC/Asia/Shanghai日，源发运日≤实际拒收日≤实际返仓日≤录入当日；实际记账时间另存真实当前业务日，零精度人造时间禁。当前服务器时钟不得早于同源真实已经写入数量事实，时钟回拨保守拒当前写，历史真回执不逆转、同毫秒以真实因果序列处理。
5. 019当前 `signature-facts.ts hasSignatureSchema` 精确19与11表/视图，018精确18/19与7表/视图，新增正式真实版本时一起明确纳入已批准支持清单；新结构缺件/未知未来版本拒绝，不把部分坏库说成“旧模式”。新schema读、写和原签收前置不因新增类型默默失效。fixture旧18→19与更早各明确前缀原义不变，新增固定 throughDeliverySignature表示19→本包；默认fresh最新。V4附件及原dispatchProofBindings完整保留，新增无客户签章文件，仅人工索引，不能为了拒收/返仓补建假附件；双方言同schema真实新库恢复仍核原件及新增返仓事实，错schema拒。已执行迁移源码/锁和checksum永不改。

正常业务正式入账幂等使用现有 true project+actor+operation+key（已批准S4A兼容：跨仓重用同key通用409且先真实权限）；非过账操作按合同真实org/project/warehouse/actor/op/key唯一、规范完整请求。合法同体必须重验当前实际授权/历史完整性后回原结果，不重做拒收/实返。不同body或过时版本整次失败；已经提交但返回丢失时仅取原回执、所有量与分录只写一次。原状态不伪更正。如果共享proof/现有工作流必须扩大范围，提前由架构师定专门契约，不自行重写老迁移或引入影子账。

## 6. 权限与API（无产品UI，以下 §9 细化规范为准）

采用原真实六角色、同org/project/warehouse逐动作授权，同一合法角色的项目及仓权限不能拼，OWNER仅本公司实际资源。只注册新窄权限，原采购/正向签收/库存和财务动作保留，实际映射以以下 §9 明确动作名为准：
- 拒收读 `delivery.refusal.read` PROJECT_WAREHOUSE OWNER/FINANCE/WAREHOUSE/SALESPERSON，业务员本人原预约requester来源。拒收记录 `delivery.refusal.request` 同范围 WAREHOUSE/SALESPERSON；实际确认/驳回 `delivery.refusal.review` OWNER且非maker，正向终态确认实际拒收。本人未确认撤回可复用本次request专用action内明确own条件；无已确认改删。
- 返仓读 `stock.rejectedReturn.read` 同scope OWNER/FINANCE/WAREHOUSE/SALESPERSON仅源本人原则；返仓记录 `stock.rejectedReturn.record` WAREHOUSE；独立验收 `stock.rejectedReturn.review` OWNER非返仓maker；正式入隔离过账 `stock.rejectedReturn.post` WAREHOUSE POST，真实返仓maker、真实审核人、当前过账人彼此不同。原拒收记录人和返仓记录人跨事实可重叠，不因此省去返仓独立审核/过账；没有实际第二仓库人员必须保留待办，不授老板/财务伪过账权；首签当前参与者有效性按019现方法，历史完成离职不否定过去真来源。
- 权限新映射按实际涉及用户角色精确 auth_version+1（混角一次、纯ADMIN/PURCHASER不变），注销/撤销会话不复活，旧目录其他动作不改。成本仅真实获权OWNER/FINANCE在指定财务/库存投影；仓库/业务员不能因签/拒/返记录角色读取他仓、采购价、成本、税、私人凭据或财务账。不复用带无关价税的通用DELIVERY DTO。
- 显式隔离fixtureAuth同库fixtureEvidence、实际新schema；默认health-only，缺真实来源、角色或scope保持既有统一隐私404/401；400结构、409版本/幂等/时钟冲突、422实际数量日期/业务不符、503历史不可可靠核验。Web同源cookie/CSRF、Mini独占Bearer、requestId/no-store、规范整数串/固定枚举，不信客户端actor、成本、源项目状态。读不改库存/资金，仅依据合法范围分页/统计，不让未启用delivery/smart进入核心。
- 统一仓路径 `/api/v1/core/projects/:projectId/warehouses/:warehouseId`：GET `/refusal-sources[/:dispatchId]`、GET `/refusals[/:id]`、POST `/dispatches/:dispatchId/refusals` (actualRefusalDate,proofKind,proofReference,expectedSettlementVersion,expectedResolutionVersion,rejectedAllocations[{transitLineId,rejectedBaseQtyE3,reason}])、POST `/refusals/:id/{confirm,reject,cancel}` (expectedVersion,必要固定凭据确认/原因；确认重核原申请双源版本，精确字段见§9)。GET返回各实际分层已发/已签/已拒/尚待确认/实际已返/待返与真实时间和版本，非财务DTO不返成本。
- 同仓 GET `/rejected-return-sources[/:refusalId]`、GET `/rejected-returns[/:id]`、POST `/refusals/:refusalId/returns` (actualReturnDate, returnProofReference, expectedResolutionVersion, expectedSettlementVersion, receivedAllocations[{refusalLineId,lotId,returnedBaseQtyE3}])；POST `/rejected-returns/:id/{approve,reject,cancel,void,post}` (各固定 expectedVersion；POST明确双版本，审核重核原请求绑定、固定现场凭据确认/理由，精确字段见§9)，返回实际独立审核状态和真实posted结果、returnedLayerId；无自助改货款或返回合格库存。返回真实来源类型/角色权限，分页1..200和同scope授权后total。
- 修改原019当前 `signature-sources`、签收详情/财务预览和018 `dispatches` 当前状态，显式展示 signedBaseQtyE3/rejectedBaseQtyE3/returnedBaseQtyE3/rejectedPendingReturnBaseQtyE3/unresolvedBaseQtyE3/remainingInTransitBaseQtyE3、原positive版本及新增resolution/outcome版本，未签为S=0，不以“notRevenueOrReceivable”暗示已有退款或税票。当前完整 status 拆两个独立轴：deliveryOutcomeStatus=UNRESOLVED/PARTIALLY_RESOLVED/FULLY_RESOLVED（S+J与Q），returnStatus=NONE/REJECTED_PENDING_RETURN/PARTIALLY_RETURNED/ALL_REJECTED_RETURNED（J、R）；仍保留正向fullySigned当S=Q。签收财务预览真正使用 Q−S−J（不是在途总量）。旧已封POST签/出库回执保持发生当时的状态与金额，当前读取另算，不改历史。
- 暂未实现客户真实签名/照片与支付，从 v2 mini-16/web-29 仅提字段差异给Muse；无页面源码/界面截图伪造。库存及隔离返回层可做真源 trace，不泄漏其它客户或私人证据；新“待返仓/验收待过账/隔离待复检”提示需要批准UI，不在本包擅改设计。

## 7. 双库真实验收卡（拟正式验收，尚未执行；不得弱化旧测试）

**A 非空升级/恢复**：实际已合并19含真实已发未签、部分实签/全签及0成本、原件V4、AR/AP、真实各角色会话，升新schema后只新增必要目录/纯技术顺序与新空的业务实体；所有旧量、价税、账户、凭据及已发生回执未变，原001..019 checksum不变；合法新角色版本精确步进。普通旧scope历史在新schema仍可读，未知schema与缺源拒绝。真实同schema新隔离库恢复源账、实返新层/拒收/签收链、V4原件、AR/AP、各动态余额，错版本或缺件处理不作真生产恢复承诺。

**B 金样整段**：同项目[A10×2元、B10×3元、C隔离5×1元]，原仓入25/5500分、AP5500；批准12×5元，真实原发运A10+B2，仓13/2900、在途12/2600、AR0。客户实签A10+B1，真019签收过账AR5500、成本2300，在途1/300、仓13/2900。记录B余1的真实拒收并独立确认：J1、R0、待返1，在途仍1/300；原已签/原AR金额未动，业务待办明确外部拒收待返。实际原仓登记回1，经独立验收再独立过账：R1、待返0，在途0；仓B8+C5+新B隔离1=14/3200（当前合格可售仍B8，C5和B1隔离不可用）、AR/收入5500、成本2300、AP5500不变，借库存300贷在途300。反向执行先确认拒收后签剩余、先返仓再签其余均守恒，不重复认钱、不回已发订单额度。

**C 尾差/分段/未知异常**：实际OUT Q2 C1，签1和拒返1两种提交顺序均 signed1/return0，零值正量有真实typed隔离返仓/账事件但无虚假分录；Q3 C1跨多次拒收/返1+1与余签1合计1分，真实原前缀+末端无重叠。覆盖实际极值整数、正量成本0、多原层共同选择、返仓小于已拒量/同lot部分回仓、实际损坏或过期只进隔离、异lot/异仓/不明原量不计假库存；审批拒绝/cancel/void不动量或账，客户改主张待后续纠错。

**D 真实权限、证明与时间**：真实六角色登录，正/负两端命令，原送货人真实记录拒收、独立OWNER确认；实际仓到货登记与另一个真实Warehouse过账、OWNER审核，兼岗不能减独立人数。本人/非本人业务员、父scope、异项目仓/真实源证明、正向与拒收权限独立。真实拒收日期/返仓日期/服务器记账日跨日边界、原过期实返允许隔离，未来输入/实际未返不得入账；无披露其他客户/账号/成本。人工索引固定，混合签拒同纸件不能重复计算同事实，草稿不计量，无真实签章伪证。

**E 原子并发、幂等与旧接口**：真实两DB连接实际签/拒竞争最后一未定层，先确认拒收后旧待签审批或POST需真实版本; 正常签剩余真实可签量；多refusal对同transit，部分返仓跨两项同源成本按末端序，重复相同key/不同key过量拒，真实售单多发运并发认价原S4A保持。实际事务中断时新增所有型事件/命令/隔离层/回执/资产分录/技术序列整笔回滚；同key回可靠已封历史，不自动复活旧PENDING。所有原019真实签收历史/原hash/零分事实/旧授权及已封AR不因新增字段变假；旧版本客户端在该源无拒返时可照常，在真实非签版本改变时需更新，不能默默签拒冲突。原 202真实AR、513实际出库、200/201及所有真实并发测试原内部完整，主干原PG/SQLite/JS入口、独立测试按真实最终source，原静态/安全资金门禁不降。

**F 查询/性能/原件/恢复**：现原出库、签收预览、AR、FEFO、预占及仓库存、真实返回层与在途状态交叉真实核账；任何源历史坏不当作空/零，不将返回层选进候选；合法同源页外历史完整，用户授权后分页/total、仓库及销售无成本，原例200条分页/零写/原 query门禁（原预约≤40且Q200≤Q1+8；既有签收202真实页实测基准在前包日志）保留。新增页可批读同一验证结果，不 per-line重复全范围验证、无真实数量截断；记录实际查询/结果行数及耗时而非猜DB吞吐。原V4连续引用和真实附件hash恢复、新库真实回环查询分录/库存/在途/拒返/原签量/AR/AP总量完全对应。

**G 放行与不适用**：同最终HEAD真实 CI原完整入口 FULL、独立审查 Thermos A安全/资金/正确性+ B质量抽查 0P0/0P1，无真实测试失败/漏覆盖，独测真实完成；同最终合并后必要FULL_POST真实验收，所有P2记录责任人后续。真实测试证据按每条场景实际命令/退出/用例名/数量、SQLite及真实隔离PG、没有真实业务数据/钱/生产。不可称“销售所有逆向完整/账务已全部完善”，C2、C5及现金/税控、实体真机、实际客户纸件尚未交付。

## 8. 对后续C-B2及分区、契约入库

- C-B2 已签退/纯记账纠错须直接引用019已签原posting/原实际分层及对应AR、价税与成本快照；C-B1只管理原未签拒货，不增AR/收入，不能用已确认拒量冲正向AR。拆出的统一数量模型保留正向终身S、原拒J、返R和今后单独已签反向量；原签历史不因退货回写，原分配金额以真实原签片段累计反向另计，禁止基于净签重新从0累计价税制造重复认可。纯账务纠错不等实际物理退仓；真实已签退回也须原lot、实际收到/独立审批及隔离。未来正式已签反向若有下游核销/发票，先合法解依赖（后续现金/发票包结合新版guard）或有据独立贷项处理；绝不自动退款。不为未来模型提前占号/造空表，C2正式前重新冻结。
- 共享返仓隔离层只读统一合同允许下一已签类型加入，原C1入账源永不改，C5独立质检/放行/损失再消费实际returned layer，不自动过期删库。Delivery 的分拣/路线/客户任务只复用新真实拒返/签收状态和原事件，不随任务status动库存；Smart只做例外候选、内部联系和溯源，不改实际认定或拒返量。U09批次、U11签拒及U12退换逆向按实际本包吸收一段，U14项目账只在途资产转移，U16原链追踪；未签拒收、售后红冲、复检放行要明确区分后置事项。设计补充先回Muse，禁止研发视图自创及名称复制竞品。
- 代码归属 Core 独立拒收/返仓域及只读outcome辅助，有限共享019来源读取/当前签收写与read、018当前dispatch DTO、库存typed汇总、真实coreRBAC/fixture/manifest适配、双方言新迁移和正式tests/doc。跨区、旧执行SQL、正式价格、AI/外购、真实支付/税控、CI证明/其他不相干入口不改；如因大包测试时间过长，先以相同原真实压力测试和安全业务边界评估，不能降测试或耗时证明。开发和独审遵用户新大包/三证要求；不擅自定经营、真实票价、真实客户证明或实际设备。
- 本正式冻结合同与两份路线原件在同一正式业务PR（#33已合并且主干 FULL_POST 通过）整包落地，需记录最新base、实际最终编号及approved contract。本正式冻结合同没有创建新远端分支、迁移、PR、CI或重型测试；不得将其当已实现、已授权开发或已允许改#33。

## 9. 主干校准后的规范性细化（适用实际02000；优先于前文示意命名）

以下不新增业务范围，仅将§1–8的预案名称、语义与当前真实019实现对齐。以此作为正式冻结的开发契约，在PM发令后执行。

### 9.1 唯一新增实体与版本

**十张真实业务表＋两张技术表（共12张）**，采用既有仓项目作用域、正式来源链、历史封口与两方言迁移约定。表名与关键键如下，不另造空的未来表；详细技术列可按既有准确ID、FK、版本、UTC、真实requestId及审计字段命名风格，须仍满足这些语义。新DL只在020追加。
   
|表|唯一真实作用、保存内容|
|---|---|
|`delivery_refusal_request`|server mint id UUID，真实原dispatchId与现有 reservation、saleId/line、customer、sku/baseUnitVersion、org/project/warehouse，来源当前双版本、maker/actualRefusalDate、manual proof/line count/qty、UTC/trace、不可变请求。|
|`delivery_refusal_request_line`|稳定真实 `refusalLineId`（UUID），每真实请求每原transitLineId唯一，原position、正qty、固定reason，真实lot/OUT来源由FK或原源解析；各分层数量之和等于头。确认后该行成为唯一真实已拒事实的量来源。|
|`delivery_refusal_event`|实际每请求 version(1/2)唯一、实际 operation、actor、trustedUTC/Shanghai day、trace、固定 reason、manual proof review 标志；确认是其唯一业务生效事件，非财务posting。|
|`delivery_refusal_command`|真实同scope/actor/op/idem key唯一绑定规范hash与事件；无额外影子拒收表。|
|`rejected_return_request`|唯一UUID、真实已confirmed refusalId、该dispatch与原业务scope/sku/单位、实际收到日、独立返仓凭据、正qty/行数、maker、来源双版本、真实UTC/trace。|
|`rejected_return_request_line`|每returnRequestId+refusalLineId唯一；真实 refusing layer/transit、实际lotId、正qty，原元数据只引用源事实。|
|`rejected_return_event`、`rejected_return_command`|分别是实际1/2/3版本、operation、真实角色、proof review/原因、时间/trace，以及规范命令唯一绑定；不产生可售余额，只有真实POST事件转入下两张正式表。|
|`rejected_return_posting`|唯一 requestId，真实统一 doc_header+doc_line+posting_event、仓/项目、refusal、dispatch、正总qty、精确cost、actor/trace/hash/current postingDate；对同dispatch的同返仓纸件索引唯一封口，关联唯一真实已过账事件。|
|`rejected_return_post_line`|每requestId+refusalLineId唯一，每条全局唯一 `returnedLayerId`（UUID）就是本次真实新隔离层身份，也是 return movement 的唯一行；真实原transit/OUT/lot/原IN层/GR关联，实际整数qty、本transit全历史Rbefore/Rafter、returnCostBefore/After和本次cost；实际桶常量QUARANTINE/NOT_SELLABLE。无新可写余额，原采购IN记录不动，不另生成收货/AP。|
|`transit_outcome_order`|每实际dispatch+seq唯一、真实eventType=SIGN/REFUSAL/RETURN、分别只存在一个已真实封口的原签收posting request、拒收confirm或返仓posting source引用、唯一实际fact和trace/UTC；纯技术顺序，不存qty/cost。三类真实事件与该顺序记录须逐一对应，无孤儿或编造事实。|
|`transit_outcome_guard`|每已正式posted dispatch唯一；org/project/warehouse/dispatch、generation/lastMs/lastTrace；仅保存当前已封事实序号和水位，不存第二份库存或金额。新发运时只在实际STOCK_DISPATCH_POSTED封口同事务初始化0，已有发运迁移初值按真实历史事实派生；随后每个实际生效outcome一次推进。|

上表十个业务实体（请求、行、事件、命令4＋4及return posting/post line2），另两张纯技术实体，合计12张新表；不是为未来已签售退预留空结构。唯一性、真实父事实与当次事件的对应由同一真实事务和现有两方言关系/封口约束保护；所有原typed历史完整校验、无第二写入源。原019 `delivery_signature_request` 仅追加 `expected_resolution_version` 非负整数默认0，旧实际行不UPDATE，不改变过去批准/命令或证明。库版本检查同时确认020新增必要结构完整，只有真实019支持旧prefix；不能把未知未来版识别成当前版本。

迁移建立原已真实发运的技术guard及已真实正向posting的引用顺序，历史019签收按照对应dispatch的正向settlement_version形成准确order seq；初始非签版本0，真实旧事件数量/金额、结算版、原价税、旧AR/AP、原发运和原证据保持完全一致。新019兼容守卫历史语义保持，020追加必要的真实现态联合约束及本类型精确零分返仓封口支持；旧触发器若必须由020替换，必须逐项保留原全体约束与旧拒绝行为，不改原SQL。新模式中原正向签收、原发运post与新拒/返业务同源顺序协调，双方言任何实际写都以正确所属scope、新版来源和真实分层数量重验，**非签事实不能暗中扩大旧口额度**。

### 9.2 读写DTO、旧合同绑定与严格当前/历史区分

统一仓前缀 `/api/v1/core/projects/:projectId/warehouses/:warehouseId`；真实现有019/018/014所有入口不重命名、不移除。以下新API采用既有 `D2_*、page、d2session、requestId、规范整数、正向字段投影` 之合同；请求体须接受合法200条分层、新拒收/返仓登记体沿当前 signature create 64 KiB 明确上限，接受真实合法200条，不能将合法 body 当超额。回执只返本事实原 version、status/operation、真实ID和原来源，幂等历史回执不改为当前状态。以下词汇是本业务正式来源，不是产品界面。无全局管理端路由或XW桥。

|动作|准确API相对仓前缀与必要载荷|
|---|---|
|拒收源/请求查询|GET `/refusal-sources[/:dispatchId]`、`/refusals[/:id]`，现有UUID cursor、limit 1..200；按授权后来源返回总数。|
|拒收登记|POST `/dispatches/:dispatchId/refusals`；`actualRefusalDate,proofKind=MANUAL_CUSTOMER_REFUSAL,proofReference,expectedSettlementVersion,expectedResolutionVersion,rejectedAllocations:[{transitLineId,rejectedBaseQtyE3,reason}]`；1–200唯一原transit、qty正int64串、source版本非负串，规范排序依原dispatch position。|
|拒收决定|POST `/refusals/:id/confirm` 的 `expectedVersion,manualProofReviewed:true`；同时按申请中实际双版本与真实当前源、角色重验。POST `/refusals/:id/{reject,cancel}` 为 `expectedVersion,reason`（可对过期旧请求合法结束，不伪造来源版重确认）。|
|返仓源/请求查询|GET `/rejected-return-sources[/:refusalId]`、`/rejected-returns[/:id]`，真实refusal source已确认，明细实际已返/可返余量独立。|
|真实回仓登记|POST `/refusals/:refusalId/returns`，`actualReturnDate,returnProofReference,expectedSettlementVersion,expectedResolutionVersion,receivedAllocations:[{refusalLineId,lotId,returnedBaseQtyE3}]`。父事实已确认，原lot须与实物手工核同，1–200唯一拒收行，按真实原position规范化，不能填另一仓/项目或客户端改成本。返仓纸件kind固定 MANUAL_WAREHOUSE_RETURN，服务器决定。|
|返仓独立审核|POST `/rejected-returns/:id/approve` 带 `expectedVersion,manualProofReviewed:true`，重核申请已封的真实双版本与role资格；`/{reject,cancel,void}` 带 `expectedVersion,reason`，独立批准待记账失效时允许不同真实OWNER void；原真实maker仅未批准自撤。|
|实返隔离资产过账|POST `/rejected-returns/:id/post` 带 `expectedVersion,expectedSettlementVersion,expectedResolutionVersion,manualProofReviewed:true`；真实已实返/独立审核/当前真实三人、同源余量/累计成本，在原唯一事务内形成实际回执，返回本次posted返回层 IDs、qty、真实posting ID/date/state，仓库不返cost。本期不归还正向认可或可售库存。|

拒收各行原因仅固定 `QUANTITY_DISAGREEMENT,PACKAGE_DAMAGE,QUALITY_EXCEPTION,EXPIRY_EXCEEDED,CUSTOMER_REFUSES,OTHER_REVIEW`；驳回/撤/VOID 共同固定 `PROOF_NOT_CONFIRMED,QUANTITY_DISAGREEMENT,QUALITY_EXCEPTION,STALE_SOURCE,OTHER_REVIEW`，不收私有自由文本；合法纸件索引为原签收 POD-MAN 与新 RTR-MAN，末段非000000。所有写有真实幂等键、HTTP 结构/版本/授权/业务异常语义沿原合同，不声称这些人工声明证明外部真实客户电子签名。已确认拒收和已真实入账返仓不删改；未确认拒收或未正式返仓请求合法终结不产生库存/金额。并发多个待处理记录不代表多个实际事实，正式终态只认唯一纸件和真实累计可用量。

**原019精确兼容**（实际文件 signature-facts.ts 第23–42行；signature-write.ts 第108–128行；signature-history.ts 第45–76行；signature-read.ts 第27–58行）：维持 requestCommand 既有字段、decisionCommand 既有 APPROVED/REJECTED/CANCELLED/VOIDED/POSTED 语义，新增以下最小扩展：
- 原 `POST /dispatches/:dispatchId/signatures` 的真实REQUESTED和原signature POSTED命令可另带 canonical 非负 `expectedResolutionVersion`。缺字段等同0仅在真正本dispatch非签版本=0且是新有效命令；显式0与省略0的规范hash完全等价于旧原args（不是把null/0新键塞进过去hash）。真实非签版本已有变化的**新**命令缺字段必须版本冲突而非通过。历史幂等重放先在当时真实回执的绑定/旧hash上核验当前真实权限，不能拿当下非签数改写或拒绝一条曾成功的旧原事实。非零值进入新版规范args/hash；请求固定保存在 `expected_resolution_version`。 
- 原 APPROVED 使用既有 `expectedVersion/manualProofReviewed`，无需增加客户端参数（真实requestId已绑定当时双源版本）；APPROVED/POSTED真实核验 request 保存的两个版本等于当前源，以及POST显式参数/原全局sale recognition version和真实资格。旧申请若出现拒返先行变陈旧，不能自动续批或偷偷改绑定；取消、驳回、void 正常合法各自历史事实。原历史POST哈希按封存的双版本（真旧0仍原格式）复建，不把后来的当前拒收量应用回旧已签成本。
- 正向旧 settlementVersion/saleRecognitionVersion 永远只计真实正向posted sign。当前输出 `outcomeVersion`（实际全部 SIGN/REFUSAL/RETURN 的seq数）、`resolutionVersion`（非签确认拒收+实返post数）。pending、approval、取消、驳回、void均不增加实际履约数。在新schema版本0时旧回调完整兼容；原已封outbox/receipt/version不暗改。当前版本真实 source 与 preview 必须显示 `expectedResolutionVersion`（财务POST当前可行条件），拒/返先发生则 `STALE_SOURCE`，真实可签Q−S−J及共享原源检查；原正向sale认可仍基于真实寿命S，不减退回值。
- 真正历史两层：既有signatureHistory的正向金额/原全局recognition sequence验证完整保留；随后针对scope的真实outcome顺序批量复核每个SIGN/REFUSAL/RETURN发生时各自前序S/J/R及其原请求双版本、实际cost、真实终态，确认历史已发生事实互相一致。当前signature write/calcPlan/read/dispatch read用融合后的新当前状态；**历史的calcPlan语义须保留为只计当时正向S**，不能让后续J污染旧已签记录。可分离正向历史计划与现态资格计划，复用精确金额helper。实际 PG与SQLite用原事务一致性语义，对共同真实dispatch稳定协调三类生效，正向同时遵既有全局sale确认次序；无额外跨系统事务。新请求/决定对实际相关事件水位检查可信单次时间，已发生晚于当前则保守暂停该源新写；历史回执不被时钟改写。原回执字段的“历史状态”保持原义。

**读口精确状态**：
- 所有新源、当前019签收源和当前018已发货视图，头与分层增加非负 `rejectedBaseQtyE3,returnedBaseQtyE3,rejectedPendingReturnBaseQtyE3,unresolvedBaseQtyE3,remainingInTransitBaseQtyE3`，按§3公式；保留 `signedBaseQtyE3` 及原正向版本/旧status字段，不新增“已签”假释。新增 `deliveryOutcomeStatus=UNRESOLVED/PARTIALLY_RESOLVED/FULLY_RESOLVED` 和 `returnStatus=NONE/REJECTED_PENDING_RETURN/PARTIALLY_RETURNED/ALL_REJECTED_RETURNED`，独立pending记录数/批准待入账提示；已记录实物可能在仓待验收/入账，不称其物理仍在途中；状态面向用户应标“会计在途余额”并说明不代表实时GPS。原status IN_TRANSIT/PARTIALLY_SIGNED/FULLY_SIGNED 是仅正向签收兼容字段，当前完整物理/拒返展示用新增轴；不能以旧IN_TRANSIT遮住已拒已返。正向财务的认定状态仍仅由真实正向已签及该金额决定。
- **隔离层查询** GET `/return-quarantine-layers[/:returnedLayerId]`：真实inventory.read授权同一仓/项目，仅posted真实隔离层，列真实来源、lotId、原dispatch/OUT/拒收/return、SKU/基础单位、qty、实际回仓日与过账时点、`qualityState=QUARANTINE_RETURNED_INELIGIBLE,isSellable:false`；只在真实同角色财务/owner与项目账授权交集时返本层成本（仓库无）；非业务备注/客户联系/底价不出。业务员仅获权拒返业务回执不因它取得当前库存明细权限。
- **仓库存实体汇总** GET `/inventory-positions[/:skuId]`，同inventory.read、UUID cursor分页、从真实原IN−已posted OUT + 真posted return层推，按实际出现已封仓存SKU列范围；单明细按真实授权存在源。响应 `originalQualifiedBucketOnHandBaseQtyE3,originalQuarantineBucketOnHandBaseQtyE3,returnedQuarantineOnHandBaseQtyE3,onHandBaseQtyE3,heldBaseQtyE3`，仅owner/finance同范围项目账权给各桶/总成本，其他只读量。原receipt冻结的历史bucket**不是当前质量合格断言**（可能已过期/证照撤失），held不是可售承诺；显式 `currentEligibilityEvaluated:false`，实时资格仍以同scope原FEFO正常重验为准，不能以此汇总作为发货/候选。保留原 `/inventory-layers` 的真实历史采购层IN数量、源/价格字段和授权，增加明确的文档告知当前实存取新汇总；不将原历史quantity字段悄悄改为余额，不让返层伪装原采购层。 
- 读按实际可见scope/源授权、实际记录集合分页，对所涉SKU批量完整核历史，不用N+1，现有原019分页/查询次数准则、真实出库513及原202AR极值保持；新增拒/返真实 >200 源跨页样例，1/50/200分页、全源义务完整聚合、真实零写和新增读口受权断言。报告实际查次、耗时和原入口真实通过，不仅算法样例。若期限内发生原官方PG45外层不足，先保留原失败证据，由框架师按真实官方数据另提有限预算而非偷偷降低/拆改官方测试。本包不改CI工作流。

### 9.3 独立角色最终动作与唯一白名单

新增：
- `delivery.refusal.read`：PROJECT_WAREHOUSE、OWNER/FINANCE/WAREHOUSE/SALESPERSON，专用正向投影 `DELIVERY_REFUSAL`。仅SALESPERSON时真实原预约requester本人；拒收经办历史保持真实来源，不泛化销售读取。
- `delivery.refusal.request`：WAREHOUSE/SALESPERSON 同scope；只有原maker未确认可cancel，同动作下额外真实own核验。
- `delivery.refusal.review`：OWNER REVIEW 非maker，确认必须真实当前原maker仍有效符合其范围和来源，实际确认前真余量/日期/版本/证据均重核；独立驳回仍可关闭陈旧或失权申请，不生事实。
- `stock.rejectedReturn.read`：同上述scope与四角色，SALESPERSON仅实际原预约requester；窄 REJECTED_RETURN 投影无成本。
- `stock.rejectedReturn.record`：WAREHOUSE 同scope、本人未批准可cancel。
- `stock.rejectedReturn.review`：OWNER REVIEW、非maker；approve 授权原warehouse maker仍真实有效；reject 可关闭陈旧或失权请求；VOID 只为已独立批准未过账，独立真实OWNER且非maker，审批人自身可作为VOID者而非POST。
- `stock.rejectedReturn.post`：WAREHOUSE POST，真实记录人、真实批准OWNER、当前post仓库人三人不同且各自在当次仍真实有效对应scope/动作，不能用兼任减少。返仓金额只是原资产转移，不是现金/价税/退款，FINANCE/ADMIN 不代仓库过账。本期无外部付款。库存新读口沿原inventory.read及同角色项目账成本授权，不增广权。
- 审计只使用原真角色/源/版本/事件/trace/固定原因，不存任何私人凭证内容；涉及OWNER/FINANCE/WAREHOUSE/SALESPERSON的权限扩展在新迁移真实逐人 authVersion+1，兼角一次，纯ADMIN/PURCHASER不变，旧实际动作及历史不改。所有候选/当前可执行标志真正同真实写路径当前授权/复核条件一致。无实际第二仓库人员则真实保留待办，不让假角色顶替。

### 9.4 项目文件、迁移测试入口与文档

Ownership：Core A（该库存/成本/共享契约包开发实际 Ultra），限正常业务新 domain helper/拒收/返仓/outcome读写与真实 API routes；现有 signature-facts/history/write/read、delivery-signature-routes 和相关正向字段投影/schema、dispatch-read/posting/history、实际app注册、DB依赖出口/角色目录/关键授权投影、库存汇总、fixture & evidence恢复版本适配；新的真实 schema migration 和关联工程测试/docs。明确不写现有历史 SQL、真实支付/税控、生产/外部数据、XW映射或任何跨区服务、已签售退及重新销售/报损/放行。避免超长大文件，按事实/计划/历史/命令/读分职责，不复制大段019的原价格/成本/权限 helper。

真实现有 fixture.ts 第35–39及117–126、159–162行在19有 `throughStockDispatch` 精确18；追加 `throughDeliverySignature` 为准确19，并维持所有历史选择对应版本。如实际 `cloneDatabaseForDispatchRestore` 用来完成18→18或19→19证据卡，扩展其受控本地隔离prefix识别20时不能破坏原旧能力；仅使用现有正常测试fixture内部隔离 clone/backup/restore，真实同schema20→20（有实际拒/返/正向签收、原V4 dispatchProofBindings/字节、库存/账）并保留18/19恢复卡及老验收。迁移 history校验准确旧前缀checksum、fresh20/upgrade真实非空19→20、同schema恢复，原校验/同绑定原件不删、不复制实际客户证明。现在不启动重型环境。

原主干真实完整基线：该019候选开发/独立真实入口或完整不重叠恢复分组的门禁 409 JS/SQLite、304 PG、原CI静态22；正式主干此次 FULL_POST attempt2 已核同SHA全部实际完成，409/304/22；失败的attempt1保留原历史，不计通过。新增正式用例计数由实际实现/测试清单确定，不把预测当过。测试A-G及原入口全部保留：至少一真实相同父dispatch签拒竞争、同父多次拒返、合法200分层、多个真实同源/相邻成本极值、原尾差、真实19非空旧绑定和20恢复、原当前权限/非签版兼容、实际查询分页>200、原已签AR/正向成本/原事件与原各类测试。新增JS/domain、SQLite真实套件、PG原完整 `tests/postgres.dbtest.mjs` 正常入口真实注册；旧真实202/513、200/201及并发压力保持原内部不拆、无skip/伪成功。本包从实际CI日志再决定分组独测方法，现有官方原完整入口不改。质量抽查P2可登记而非阻断，但所有安全/资金/库存/角色/食品安全/实质正确性 P0/P1 必须0。

**随合法 C-B1 正式PR同包入库（无独立文档CI）**：
- 本合同入 `docs/contract-change-OA-CB1-reject-return-quarantine.md`，已追加真实 FULL_POST 激活证据（§10）；工程施工由PM发令，在当前唯一编号下进行。此次只读交接，未改仓。
- 逐字原样加 `docs/roadmap-business-bundles.md` 与 `docs/roadmap-cross-project-reuse.md`（上列两个Library原件，逐字验SHA）；**没有互操作开发**。本次C1只是OA自身公司内仓项目和原B2B实发/拒/返源，严禁借复用路线添另一组织或XW字段、桥表、桥路由或真实数据。
- `docs/README.md` 新索引及019现状、C-B1和两路线链接；`03-workflows.md` 第10行的“拒收走在途回隔离”细化为确认拒收仅扣待签/仍在途资产，真实收到+独立审核+独立过账才转回原仓隔离；019真实正向AR不动，已签售退及账务纠错仍C2。不要重写历史原已过账单或计划。
- `05-delivery-acceptance.md` 追加C1真实示例/测试卡及宏包门禁指向、统一进度M/F/P/N；原公共池总体经营金样保留，当前本测试同合法实际项目仓，未实现公共池调拨不冒称。实际新合并后证据另填，不根据计划宣布完成。更新文末“所有实际子代理统一Ultra”历史语境，注明当前真实档位：框架、独立审查、独立QA固定 Ultra；常规开发 High，难点 Ultra；本C1为库存/成本/并发难点由 Ultra。
- `three-line-freeze.md` 追加唯一实际020登记（主干绿并再次核查后），独立业务闭环大包与共享串行目录/权责、当前无跨项目接口；追加本次用户新分档与后续门禁指向，保留001–019历史冻结事实。
- `review-thermos.md` 仅必要新门禁说明：**此包起** Thermos A 安全/正确性主体深审及跨路径0 P0/P1；B质量抽查，P2建议如实列责任/下包，不阻塞，但有实质风险仍P1不得降；官方CI/真实独测均全部原和新增测试，同最终SHA/真实主干FULL_POST。已完成#33旧门禁事实保持。所有 docs 索引/旧历史计划指向新现况，而非重新格式化全仓。

## 10. 正式激活及真实基线证据（2027-01-01）

**冻结条件通过，唯一编号正式预约给 Core/C-B1；待项目经理明确发令启工。** 本轮实际从公开 GitHub API 重新核验，实际根 `main` 和 #33 合并对象一致、真实 tree 与候选相同，未有开放 PR 或其他已登记候选争用下一号。所有34个实际分支树均完整（truncated=false），无02000或更后迁移路径；精确双方言已有00100–01900同名19份，三线冻结末号01900。已核主干真正的完整成功attempt，而非拼接旧成功job：

|官方证据|实际结果（同run 53110415178 attempt2、checkout c2c39679、tree c4f631b1、FULL_POST）|
|---|---|
|[plan-main / 164479953057](https://github.com/gg453775658-lgtm/xianpinhui-oa/actions/runs/53110415178/job/164479953057)|success；架构/v1/v2及CI判定器22/22，与真实开始/封口 receipts一致。|
|[verify / 164480042482](https://github.com/gg453775658-lgtm/xianpinhui-oa/actions/runs/53110415178/job/164480042482)|success；真实全量 JS/SQLite 409/409，0 fail/skip/cancel/todo，469214.896467ms，build/typecheck/lint成功，与实际首末 receipts 一致。|
|[postgres-equivalence / 164480042485](https://github.com/gg453775658-lgtm/xianpinhui-oa/actions/runs/53110415178/job/164480042485)|success；原完整 PostgreSQL 304/304，0 fail/skip/cancel/todo，1909937.192073ms（31m49.94s），实际首末receipts一致。|
|[OA CI Gate / 164490734400](https://github.com/gg453775658-lgtm/xianpinhui-oa/actions/runs/53110415178/job/164490734400)|success；真实 Check exact results：FULL_POST、exact tree c4f631b1，真实同attempt首末receipt。|

互斥且不适用的 plan-pr、post-smoke、post-proof 官方 job 按 FULL_POST 正常 skipped；**没有测试用例被跳过**，全部原完整入口实际通过。相同SHA attempt1 的PG45分钟外层取消仍如实记录；其36/38原顶层进度未计通过。经过一次同SHA全部job重跑，attempt2通过；本期不改45分钟工作流预算/测试/判定器，不开额外CI更改PR。不能将这一旧基线全绿冒充新020候选的三门禁通过。

正式预约：`20261230002000_core_delivery_reject_return_quarantine`，唯一分支 `core/oa-cb1-reject-return-quarantine`，目标 `main`。根确认发令后实际开发必须以此 SHA/tree 为基线；若新main、共享文件授权或迁移号出现变化，先停相关工作、重新校准和门禁。无生产、真实资金、税控、正式数据/小程序、外部客户/供应商操作或跨项目互联。本轮未改远端、未启动CI/测试、未查看XW候选。


## 11. 开发师交接任务单（当前唯一本包，一组最终PR）

开发师实际 gpt-6.2-astra · Ultra 自收到PM正式指令才动手。先以真实GitHub main为唯一事实读取已合并 README、03-workflows、05-delivery-acceptance、three-line-freeze、review-thermos、contract-change-OA-015-core-S4A 等 docs/ 文件及019真实业务源；读取三份本轮正式架构文件并核各原件 SHA256，保留 docs/design/ 已批准文件字节。禁止先新建远端未完成业务或单独触发 docs PR。开发可在自身隔离工作区依序完成以下相邻子任务，保持同包最终集成：

|子任务|施工见证与最低验收|
|---|---|
|C-B1-1 统一履约事实与未签拒收|新增双方言020、真实十二表及两维序列、旧正向19兼容扩展；非空19→20与原receipt/hash/角色版本、真实历史引用迁移，登记/OWNER独立确认或驳回撤回、只消费未签可定J，不动仓账；实际同源正向签/拒正常竞争与历史/当前不混。|
|C-B1-2 实际返仓与独立验收|真实confirmed refusal source、原批/原层/项目/仓同源、实际回仓及日期凭据，独立OWNER审核、合法pending/拒/撤/void，未approved/未post不动实际账。真实跨批部分返回、已拒余量、未知实物待核和过期破损只准隔离，不提供第二条采购GR或假签收。|
|C-B1-3 隔离资产入账/读侧闭环|独立第三人WAREHOUSE真实post、原OUT累计成本后缀差分、正确typed零成本实返、库存资产与在途同事务、原AR/AP及正向收入成本不变；实际returnedLayer ID与可追溯来源、当前在仓/在途状态、只读库存及拒返查询、原FEFO/预占/原件读取语义。|
|C-B1-4 双库证据与集成|A–G所有真实验收卡，实际合法200分层、>200拒/返真源读、原真实202/513/200/201及真实并发全保留；真实19→20／20→20隔离恢复含实际拒、返、签、原V4附件和库存账。新增实际JS/SQLite与PG套件名称/计数据完成记录；正式完整CI原命令不改。只在最终整包候选完整后送独审/独测/一次正式CI，实质问题修复复测后才可能合并，PM收到封存的commit/tree/bundle bytes+hash及真实日志/新增测试证据。|
|C-B1-5 文档同包入库|本正式合同 → `docs/contract-change-OA-CB1-reject-return-quarantine.md`；两个原始宏/复用路线字节核对入 `docs/roadmap-business-bundles.md` 与 `docs/roadmap-cross-project-reuse.md`；仅必要README/03/05/three-line/review-thermos追加当前编号、实况、正常业务语义与新门禁指向；不执行互联计划，不自行造UI。提交给Muse的增量仅“拒收/待实际返仓/实返已登记/独立待入账/隔离待复检、正向兼容/现态数量图区分、仓库存汇总”。|

退出条件：本包在现有真实范围内完整闭环，原有测试不弱化、正式库所有过账事实守恒，开发真实完整入口、同最终头独立审查0 P0/P1（Thermos A深审、B抽查如实P2）和独立全覆盖实跑、最终官方CI及合并主干真实后置全量。任何冲突或范围欠缺按正常上报架构，不为加速跨过审批、改变成本或访问别项目。非实质P2如实记录，不要求每项都达到0，但实质风险不能改名为P2。真正已签退/合法红冲、票据、收款核销、复检放行、仓调拨、XW复用实施均另包另号。用户资料不足只用[示例]，真实时间与权限由现有服务事实决定，不伪造资料/证据。

对于新020测试总增量，禁止预计/伪造数字；开发师提交实际脚本、完整用例清单、运行终态与基线差异，独立QA仍需审查实际覆盖方案。若云完整版真实中断，只在架构师另行针对实际最终测试入口批准完整不重叠组并复核名字总集、独立exit0后可作为本地分组实跑；官方完整入口必须保持，非签拒返压力与既有原测试内部不可拆减。45分钟官方PG预算保持当前基线，若未来真实官方超时按真实日志另评估有限预算/性能工期，禁止以缺最终证明算PASS。
