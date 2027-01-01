# 鲜品荟 OA｜OA-015-core-S4A 正向签收、在途核销及项目应收（core）

**架构冻结，可交开发；不是实现、实跑、上线或财务/税务认定报告。** 总框架师 gpt-6.2-astra Ultra。基线 `main@5a25b408b121090119db4678f565a25a13706747`，tree `eb73c771bafbed97851078ff411aaf9c2ee6910e`。已核实际 GitHub 主干及全部 277 个 blob 路径，33 个远端分支树均无 01900 及以后迁移，0 个开放 PR；#32 S3 已合并且主干 FULL_POST 实跑 392/288/22 均过（项目经理已验）。唯一分配 `20261230001900_core_delivery_signature_receivable`，SQLite、PG 同名追加，工作包 S4A、候选分支 `core/oa-015-s4a-signature-receivable`。冻结契约入 `docs/contract-change-OA-015-core-S4A.md`，随同一正式业务 PR 更新 docs/README 与 three-line-freeze，不另开 docs PR 或触发额外 CI；领号前如 main/迁移队列漂移，先重新校准。01900 是迁移序号，不是业务 OA-019 前端。001–018 历史 SQL 一字节不改。

## 1. 为什么如此分包；源真相

1. S3 已实际完成：一个正式出库头对应已确认预约的原 OUT 分层；`stock_out_move` 固定物理批次与成本，`transit_line(id,move_id)` 每个 OUT 恰一条在途义务。出库已减少仓库实存/余锁并将原账成本转在途资产，未记收入/应收。
2. S4A 完成正向已签实际数量的独立凭据登记、审核、独立财务过账，在**同一事务**结清相应在途数量/成本并确认该实际签量的项目 AR/价税/收入/成本。签收先过账再另包补 AR 会留下两套互相不一致真相，故不分开。审核事实、收入确认与原始应收一个闭环；本包没有真实资金到账、收款登记/核销或发票。
3. S4B 再做拒收事实登记、实际返仓/拒收在途、隔离桶、待复检/退供、错误过账红冲与依赖规则。不能把现场拒收直接当作实物已回仓；S4A 不登记假拒收、不将未签余额当自动拒收或自动恢复可售。正向收货证据含客户确实接受的批次和数量即可，允许其余未签继续待办；本期非完整签拒闭环，S4B 完成及真实经营政策决定前不准生产放行。已拒物理货、已知质量争议等不支持的事实不走正向认定；可保留独立人工待核记录或用未过账请求留痕，绝不假签、伪造出库回退或用临时字段影响账。
4. OA-017 财务：后续按真实原始 AR/AP 做收款/付款**登记**、项目拆分、核销/反核销、账龄、预收预付、期间/项目管理报表；OA-018 发票仅登记勾稽。不同合同货权确认时点、税制、账期、结账日、业务实体、真正纸质签收证明保存制度等都要公司决定，本包不设默认生产条款。一切演示均标 [示例]，不预埋真实客户、员工、手机号、实际价格或余额。

### 主干真实接口行证据

- docs/02-data-model.md:8–18；03-workflows.md:3,9–12；05-delivery-acceptance.md：实签唯一触发 AR、收入和真实批次成本；拒收返隔离须独立事实，不能算第二次销售。
- 01800 SQLite migration.sql:5–35,46–88,99–后、双方言对应结构；packages/db/src/core/dispatch-posting.ts:13–38、dispatch-history.ts:8–20,27–57、dispatch-read.ts:14–32：真实发运每头仅一销售行/预约、每 OUT 唯一 transit_line、真实资产分录；旧读取当前固定显示 IN_TRANSIT/notSigned，新增19必须区分当前与当时回执，不能将签后还显示一律未签。
- 01600 SQLite migration.sql:15–40；packages/db/src/core/sales-order.ts；01700 原合同与 reservation-ledger.ts:26–77：真实 MANUAL 独立批准 header/version/content/line、冻结原 gross/net/tax 及 base_qty_e3；不能取当前价格/SKU包装换算或未批草稿。真实旧发运结构按 heldLedgers + addDispatchHistory 校验；当前历史校验基础仍有效。
- 01400 SQLite migration.sql:150–167、195–199，PG 同约束：现 open_item **仅AP**, 必绑原 receipt_id/supplier_id、direction=AP 且已过账不可改。此处不拆旧表硬填虚假供应商或改旧GR约束。
- 00100 SQLite migration.sql:35–92，01800 SQLite:197–207,259，双方言：有独立制审过账源、必有 idempotency/outbox 和真实平账；018仅严格允许成本0的真实发运无金额journal。S4A新增的真实零金额签收必须同等严格地作类型化正向兼容。
- packages/db/src/role-catalog.ts:70–82；authorization.ts:108–119,127–185；docs/09-core-role-permissions.md:9–24：原 delivery.sign 仅员工资料登记权限、现有通用 DELIVERY 投影会包含金额，不直接借作仓库新接口；POST 需三个真实独立主体。
- dispatch-history.ts:8–16 当前 schema 严格识别18；fixture.ts 的已执行迁移前缀、evidence-attachment.ts:151–223 当前 8=V1、9..12=V2、13..17=V3、18=V4分页证据；019要明确支持，不得让旧18能力在19盲失效或省略V4原件引用。

## 2. 业务输入、权责和签收状态

**唯一正向来源**：既成真实 typed STOCK_DISPATCH_POSTED、精确 dispatchId/原 OUT 与 transitLineId、真实 sales_order 审批事件/稳定原批准行和原项目客户/SKU/计划仓/基础单位；以实际在途量为依据，不相信客户端给出的“已发数量、价税、项目客户、批次、货权转移时刻或付款状态”。历史 SALESMAN/仓库离职不擦掉已批源；真实项目已有 BUSINESS 与实际项目仓、客户和源关系；已停用的历史关联必须仍真实存在，不因今日改名、停用或较新价格抹掉合法售单旧事实。新操作人员须当前真实权限和可核实际项目仓/客户历史关系，失去权限由真实受权人员处理；正向核销是历史真实交付的认定，不用今天商业主数据已停用、今日证照过期来否定已发生事实，也不因此授予改档、新出库、跨期补记权限。客户变更、换货、改价、异常货权及不支持事实留人工处置，不换来源不借客户、不重选 FEFO。

- 单个签收请求只涉及一个 dispatch（因此一条实际批准销售行、一个SKU、一个仓），选择已发的一个或多个真实 transit_line，1..200 唯一行、每行实际接受正基础量，允许小于剩余量，未选择的仍待处理；按原发运 position 稳定排序，不允许从另一批自动填满、不要求接受数量一定等于总发量（多次签收）。本期仅正向接受，没有拒收数量或退仓入口。
- **人工凭证路径是本包明确限定**（设计 v2 mini-16 已支持手工录）：员工据真实客户签章纸质/现有离线收货确认资料，登记固定 `proofKind=MANUAL_CUSTOMER_ACK`、内部凭据索引 `POD-MAN-20YY-NNNNNN`（NNNNNN非000000）、实签民用日 actualReceiptDate、当次具体分层数量。禁止自由备注、真实外部合同号、手机号、签章图、签收人姓名/证件、URL、身份证或原文件内容进入接口字段/日志；真实纸质凭证另按公司既有制度保管。本系统只有员工对书面已签事实的记录及独立审核，**不是客户在线身份或数字电子签、不是监管/票据认证、也不证明源纸件实际真伪**。未提供真实纸件、客户未确认、存在质量或数量争议的，不能凭仓库发运状态擅自录成已签。禁止虚构/自动生成凭据索引后宣称客户已签。演示验收用 [示例] 固定受控凭据和真实独立角色。
- 凭据索引以 org/project/dispatch 内已过账 proofReference 唯一；同一纸件覆盖同一发运的多层须同请求写入，不可用同一索引另记一次；独立不同 dispatch 可有本公司同一批真实外部凭据，需分别独立验证来源。放弃/拒绝未过账请求不占用正式索引，允许重新建真实请求；不编造索引尾号拆同一签量。照片上传/原件独立授权绑定、客户自助确认/微信电子签和凭据存储UI后置，不给普通 purchase 权限扩张；S4A不复制真实签章原件。
- 时间分开：人工签收民用日 actualReceiptDate 从真实纸件输入，只记录日期（不声称分钟精度），不得早于原dispatch业务日、不得晚于录入上海业务日。每一请求/审核/过账事件发生毫秒和业务日均用可信服务器时钟，不接受客户端回填UTC。原批准日/实际发运日/签认日/入账时间依序保留；过账归当前服务器上海业务日，历史实际日只是事实，不倒签入账、不自动重开历史账期。迟到补录/跨期仍须记录实际纸件日且人工承认，正式财政跨期政策待OA-017，不能用系统回填绕过关账。原批次实际签收日须严格早于原 expiryExclusive、满足原独立批准客户效期最小天数；不能靠填更早日期降门槛。签收已是过去交付事实，不要求此日之外今天的报告/客户价格仍同当时有效，也不把新政策套回历史。已有真实证明不完整、客户收货日期不符合冻结政策或实际已知存在召回/拒收/争议等情况下，不作正常正向过账；OWNER拒绝或留待后续异常处理，保留未被确认的在途义务，不将财务在途余额谎称实时物理定位。S4A不做召回自动判断或客户临期政策变更审批。
- 状态与权限：
  * `delivery.signature.read` 新，PROJECT_WAREHOUSE，NONE，OWNER/FINANCE/SALESPERSON/WAREHOUSE，窄 DELIVERY_SIGNATURE profile；仅有 SALESPERSON 身份时源 reservation.requester_id 为本人，沿 S3 规则；他人仓库拣货/发运/签收数据不是全员共享。其它角色按其真实所获项目+仓同scope。读取批准、签收详情也不授予采购成本/证照权限；非财务专用投影无单价、税额、采购成本或毛利。
  * `delivery.sign` 现有 WAREHOUSE/SALESPERSON 用于 PENDING（v1 REQUESTED）；业务员只能本人原预约来源，仓库须真实同项目+仓范围；原记录人可取消 v2 CANCELLED（未批准），不消耗在途或账。
  * `delivery.signature.review` 新，PROJECT_WAREHOUSE，REVIEW，只 OWNER，非原 sign maker，写 v2 APPROVED 或 REJECTED，采用固定枚举如 PROOF_NOT_CONFIRMED/QUANTITY_DISAGREEMENT/QUALITY_EXCEPTION/STALE_SOURCE/OTHER_REVIEW（无自由备注）；APPROVE须明确核过纸件事实/日期/真实分层量，服务器重新核数量仅预检。审批不是过账、无锁货或实际账、不得把已批准显示为“已确认应收”。已批准未过账的过时/撤回请求只允许当前独立 OWNER v3 VOIDED（固定理由），不能覆盖原审批，不能用于已过账红冲。
  * `delivery.signature.post` 新，PROJECT_WAREHOUSE，POST，只 FINANCE，真实 maker、OWNER approver、finance actor 三人两两不同；原送货司机/仓库可以是录签人、原销售批准 Owner 可以审核签收，禁止唯身份重叠即推断伪审批，关键是本签收的实际三人独立。财务须据已核凭据确认真实认定，不能由自己兼岗代前两角色；真实原审批人历史离职不擦除封口，首次过账核现在实际授权、对失效请求先独立处理。POST v3 POSTED唯一发生业务流水。所有已批准未过账请求不冻结库存/应收、不阻塞其他合法物理签收；审批/过账时同一发运结算版本若变更，409；过时已准请求 VOID 后重录、重新审核，不静默调整数量。
  * `receivable.read` 现有 PROJECT OWNER/FINANCE/SALESPERSON，仅该授权项目真实 AR；仓库/采购/行政不通过此口查看财务金额。SALESPERSON 以获权项目为限可看项目应收进度（不授利润、发票、成本、账务操作或其他项目）。`project.ledger.read` 现有角色仅在另包开放综合台账，本包不提前宣称完整项目总账。
  * 权限目录只新增以上三个固定动作及真正映射；迁移按真实涉及四角色 OWNER/FINANCE/WAREHOUSE/SALESPERSON 的授权版本一次增加，混岗一次、纯ADMIN/PURCHASER不变，已撤会话不复活。保持所有旧动作。基于真实 AuthSessions 同角色项目仓授权；POST/REVIEW的maker/approver从已存事件，不信客户端输入。同 scope 实际资源存在，OWNER仍不能跨公司或自己制审。

## 3. 量价成本与原始 AR 唯一事实

### 3.1 最小数据与状态模型

- `delivery_signature_request`、`delivery_signature_request_line` 不可变：实际 dispatch+预约/批准销售版本/原客户/项目/仓/SKU与真实 transit_line；系统固定新 requestId、原 received date/manual proof reference、规范化有序明细及原 capture person，期望 dispatch 的实际 settlementVersion，来源未签数量/审核不可改。单据申请不是货权确认。固定事件表 `delivery_signature_event` (request_id/version) 和小命令表（scope+actor+operation+idem key 唯一）将每一步请求/拒绝/取消/批准/废止/过账与正确定义的版本、源、actor、业务日/真时间和 hash 绑定；v1和每个后续事件有且只有对应命令，source及审批链不能断。原命令回放是历史事实，当前状态另查。已批准未过账仍保留真实数量和证据，不算进签量。
- `delivery_signature_posting` 唯一(request_id) 及新正式 typed doc_header/doc_line（类型 DELIVERY_SIGNATURE，技术号 SIGN-UUID；maker/approver来自真实请求与 OWNER批准，不造审批），唯一 posting_id、签收序号、scope、签收总量、sales line 累计 before/after 量及金额、当次 gross/net/tax/cost、实际时钟和命令；一个实际签收事件可有1..200 typed `delivery_signature_post_line`：真实 request line、transit_line+原 OUT move、批次、实际本次 q、该 transit 已接受累计 before/after 量和成本、当次成本。真实层仍来自唯一原 OUT 的固定实际成本（不是现库存层余额），每条 transit 的签量+未来拒退量最大允许为真实原发量；本期只有真实 POSITIVE_ACCEPTED。未选不消耗。不重建IN/OUT或改 stock_reservation、stock_dispatch、transit_line、原售单、GR/AP或原发运分录。
- 对每真实 transit_line：Q_t为原OUT量、C_t为原OUT成本分、s_t为所有已封实签累计，原始 signedCost=H_t(s_t)=round_half_up(C_t×s_t/Q_t)。当次实签q成本为H_t(s_t+q)−H_t(s_t)，该原在途尚未核销量Q_t−s_t、在途成本C_t−H_t(s_t)，不因签收批次关联顺序不同丢尾差；全接受时恰好原C_t。只取实际原货，不像出库按前缀：客户可据实接受后面的某层、其余仍待签；不发生虚拟换批。真实0分OUT可签，不能自己补1分。
- 对真实已批销售行，Q、G、N、T=G−N为原批准基础量和含税/未税/税分（现016 G≥1，N,T≥0）。跨同一销售行所有原预约和多个dispatch的真实已封累计接受量S。令 Fg(S)=half_up(G*S/Q)，Fn(S)=half_up(N*Fg(S)/G)，Ft=Fg−Fn，本次价税由累计差分 g/n/t；税始终不负，g=n+t，全签完恰 G/N/T。禁止每次按数量乘当前单价重新四舍五入、按发运片段单独分摊或按当前税率、销售顺序、当前客户级别重算。成本和售价采用各自真正的累积前序，订单未全部签完仅确认实际累计比例，余下不是自动损耗或折扣。纯整数BigInt，PG精确整数/NUMERIC，SQLite无浮点降级，适用已有halfUp/累计差分算法；中间乘积允宽，持久和API量/分为规范int64十进制字符串。单笔汇总gross+cost如超过journal存储范围，拒整个事务并明确待合法实际分次处理，不截尾或伪造小量。实际数量可为最小单位，不能以金额舍入0否定实际已签。
- 守恒：每 transit 0≤签量≤发量；每原批准行累计 signed ≤ 已发≤批准，原已发+持有也不超过批准。签收从公司在途核减真实签量/成本，不再减仓库实存、不恢复库存、不增加可预约额度。已发事实/原未发需求不因签或后来拒收自动修改。真实出库成本=已签成本+尚在途成本（此包尚无退货）；原在库不变，AP不变。

### 3.2 正向项目应收与借贷

新 `receivable_open_item`（或等价单一typed AR实体）只在 g>0 时创建一条，实际 org/project/customer + signature_posting/source, direction=AR/CNY、original_gross_cents=g、dueDate=NULL/dueDateState=UNCONFIRMED、唯一 posting_id、原签收人事实可回溯。此表是 AR唯一来源；旧 `open_item` 仍是AP唯一来源，不重构014旧表、不建虚假供应商/虚假GR，未来统一项目开口账视图读两类typed事实而不复制，OA-017按实际统一方向模型实现核销。没有到期条款就不计算逾期、不猜7/30天，不设期初充值；单次原始AR非余额缓存，在尚未开启已收/退款/抵扣功能时 outstanding=original（明确“未提供核销能力”，不表示线下真的一分未付）。零gross签收有真实事件与qty，不造零AR；读状态要明确 ZERO_VALUE_NO_RECEIVABLE 而不是丢掉该签单。
 
复用原 `posting_event` event_kind=DELIVERY_SIGNATURE_POSTED、source_line=本次技术单行、occurrence=真实签收ID、idempotency、outbox(内部 POSTING_RECORDED)，本次确认同公司同项目同币。只插实际正数分录：
  - g>0 借 ACCOUNTS_RECEIVABLE g；
  - n>0 贷 SALES_REVENUE n；
  - t>0 贷 SALES_TAX_CLEARING t（内部待核价税管理科目，不宣称法定应纳税或自动发票）；
  - c>0 借 COST_OF_GOODS_SOLD c、贷 INVENTORY_IN_TRANSIT c。
真实两边总额均 g+c，行号顺序固定、没有借贷同为0，若 G或C一方0只写另一方；n=0或t=0不写虚行。g=0且c=0时正量签收依旧有完整证明、typed头/子事件、命令/outbox、在途量核减和唯一posting_event，但**没有AR及金额journal**。限定此严格已封真实签收0/0例外，保留018的dispatch零成本特例、其它原类型必须真实平账；最终封口后不允许补错journal或金额、变更已签单据；新类型/普通过账不可伪借零值。本项目内部管理报表可解释净收入n、销售成本c、毛利n−c，但本包只源事实/原AR读，不声称法定总账/税控或已收资金。

## 4. 并发、历史验证、迁移共用边界

- 原 warehouse stock book 继续负责017预占/018真实OUT，不把签收事件挤进 stock_reservation_guard 的物理库存代际（本次不改仓存）。新增按真实 org/project/批准sale line 的 `signature_guard` 单调序列/水位，只协调同源所有已封签收，非业务余额；历史同源逐一从真实之前签收头/行、原全部dispatch与transit、事件/命令及财务封口推导累计。PG沿正式串行化事务及同sale唯一guard，SQLite真实短写事务；同一 dispatch settlementVersion 仅按该真实已封签收头连续+1，各 transit 的累计金额前序只从该原行推导。两条不同预约/发运同源并发避免双重配价或超量；两不同来源保持独立。唯一序列、稳定归属与数据库业务约束共同守恒；不要只在前端限制。
- 审核/过账会真实核原发运、销售审批/单位快照、已封历史/凭据命令、当次分层和实际时间。当前可信时间至少不早于源发运、申请、审批及同源已记量/价前序；实际业务日按服务器，回拨拒执行，已批准事实不逆转。申请和审核均不写quantity或金额；最终财务要求 expectedVersion=2、expectedSettlementVersion及expectedSaleRecognitionVersion 与可见真实当前源版本一致，对同发运已另签导致旧版冲突不给自动修改；不同 dispatch 同源累计价变动须在财务刷新实算后显式再次提交（原同发运事实不变，无需让Owner为纯尾差重复审批）。数据库一次真实事务重新读取可用在途和原冻结金额、原实际审批、当前独立角色与期望版本→计算并写已封实际签收、预定确切子行、AR(条件)、真实借贷(条件)、事件/命令、outbox、源guard，最后提交；任何写失败整笔回滚。
- 幂等：每步 action+实际actor+真实scope+key唯一，规范化完整请求（包括真实dispatch/请求ID、各期望版本、原收货日、proofReference及固定确认、稳定原行选择、理由），同体先重新验权、核历史再回原准确回执，不再耗量/金额；异体409，即使改当前签收状态也不覆原回执。成功回执须在 commit 后返回；网络断开以同key重取。已过账请求绝不能以 void/reject 或重复签收使成本/AR消失；错录须后续红冲，不开放旧通用录账入口。
- 保留既有019前各方言迁移、复合源约束、不可变原单据、禁止修改/删除、重复或孤立子事实、终封后补行；逐个真实新型封口严格核对应来源、财务/数量等式及确定的版本/身份，正常支持零值，并保证后续合并与恢复真实账准确。DB级约束与服务同一事务，SQLite安全整数、PG精确运算；不使用模糊来源或缓存“余额”作为唯一事实，也不能让不完整依赖被当成零余额。用权限授权后构建的 StockBook 同事务同实际scope单份复用，金额核验新签收历史基于同scope的真源，不每条明细N+1。
- 19 必须明确适配旧 `hasDispatchSchema`（18、精确新支持19且既有7表/视图实际存在，未知/缺件拒绝；不单纯 latest>=18）、原 migration guard/clear profile、fixture 的 `throughStockDispatch:true` 固定18、旧 throughStockReservation 的默认升级仍17→18，最新fresh19；其它旧前缀如15→16、16→17保持原路径。升级不自动产生签单/收入/应收。签收子表/金额必须按实际新增版本严格检查，不能把019结构缺失当旧模式。
- 019 本包没有上传新的凭据文件，原附件 V4 格式/schema checksum 与全部历史 dispatchProofBindings 继续真实读取；19沿V4并纳入精确19迁移，18原manifest语义/格式不可降回V3，8..17原算法、边界保持。手工索引是签收业务事件不是附件，此处不伪造 evidence_version、签章图片或附件链接。真实19→19隔离恢复使用上一包已批准的同源静止 fixture 克隆和真实原件恢复，独立新库核实际源/签单/在途/AR/凭据索引、账与授权；不能扩为生产、开放路径/DSN或外部服务。同历史真实18→19迁移及错版本双向拒绝仍保留。

## 5. 接口及读端当前状态

仅真实显式隔离 fixtureAuth + 同库 fixtureEvidence + 实际019可注册新命令（default app健康API不变），实际应用双端共享服务；通过同一真实会话鉴权、Web同源JSON与cookie/CSRF、Mini独占Bearer，requestId/no-store；服务端统一规范scope、拒额外字段。所有写独立 Idempotency-Key，沿d2key现规范，数量十进制字符串；最大200真实行的合法报文能完整提交，不因默认过小bodyLimit而无法提交合法分层。
- 前缀 `/api/v1/core/projects/:projectId/warehouses/:warehouseId`，GET `/signature-sources[/:dispatchId]`：授权来源、实际 dispatch/原销售行/原预约、发生日与计划日、dispatchSettlementVersion(0初始)、saleRecognitionVersion(0初始)、原 transitLineId+outMoveId/lotId/position、原发量/已签/实际剩余、未过账待办状态，金额对仓库不返。分页1..200、真实scope筛选后才计数；只读。
- POST `/dispatches/:dispatchId/signatures`：{expectedSettlementVersion, actualReceiptDate, proofKind, proofReference, acceptedAllocations:[{transitLineId,acceptedBaseQtyE3}]}；传入的是员工实际确认的原发运物理行及接受量，不是客户端可发/可收建议；服务器核唯一、正量、真实层和剩余，原 position 顺序规范，拒混用或自动补量。
- GET `/signatures[/:signatureId]`：实际原凭据请求及审核/事件状态，已过账原发生结果、是否生成AR（不返其它项目数据或无权金额/个人证件信息）。POST `/signatures/:id/{approve,reject,cancel,void,post}`：固定 expectedVersion，approve带固定 true 的 manualProofReviewed；post带 expectedSettlementVersion、expectedSaleRecognitionVersion、manualProofReviewed=true，依据现有批准及真实当前事实；reject/cancel/void固定枚举reason。审批及过账权限不同；同key重放原状态和原结果，当前查询不可回来算作旧回执。403/404 旧契约一致用于拒绝未授权/异scope；400结构、401会话、409版本/时钟/同键异体/重复凭据、422真实数量/日期/常规业务不满足、503实际历史不可验证。既有404隐私一致性保持，勿使用示例原型的错误码覆盖正式契约。
- GET `/signatures/:signatureId/financial-preview`：需同时通过真实双scope `delivery.signature.read` 给 OWNER/FINANCE 和该实际项目的 `project.ledger.read`，仅本签单范围。已批准待过账时展示当前真实可认定计划 g/n/t/c、expectedVersion、两实际当前量/金额序号与冲突状态；作为只读计算供财务确认，不是过账许可或应收；已过账时只展示冻结实际金额，不重算历史，不向仓库、业务员或无相关仓授权角色返成本。不得从同一授权其他无关项目授财务字段。
- 项目前缀 `/api/v1/core/projects/:projectId/receivables[/:id]`：已封真实 g>0 AR 原始项、customerId/来源签收ID及源业务日/实际签日、originalGrossCents/outstandingCents/CNY/OPEN、dueDate=null/UNCONFIRMED、settlementCapability=false。逐项授权项目，本AR端点只给应收字段，不返采购成本、完整利润或其他仓的凭据；价税及成本仅走上面的独立财务限定端点；不增综合大报表、不假装已核销或已经发票。0 gross签收在签单历史仍可查而不创建假应收项。不开放任何付款/税控/真实收入申报。
- 原 `GET /dispatches` 当前状态在019加实际 signedBaseQtyE3/remainingInTransitBaseQtyE3/settlementVersion，状态 IN_TRANSIT/PARTIALLY_SIGNED/FULLY_SIGNED 以实际已过账签量为准，notSigned=true 只有签量0；若已有签但金额0也不能标为未签。notRevenueOrReceivable 按实际历史事件是否确认金额准确；可以新增 fulfilled/recognitionState 及明确 zeroValue，避免旧存在性字段歧义。旧 POST dispatch的当时历史回执 `notSigned=true` 仍保持原事实，且不被后续签收改写。原 sales_order `notReserved/notDispatched/notPosted` 是审批当时行为，绝非当前履约；当前状态从来源/签收读取。既有FEFO、库存层、预占读写保持在仓数量不受签收二次扣减。授权 GET 不写业务、不同scope总数不泄漏。

## 6. 双库验收卡（未执行；开发、审查和独测必须拿真实日志）

A. **迁移、角色、恢复**：fresh19；18非空含真实销售审批、已发未签、0成本发运、原件、真实会话、历史IN/AP与全部角色数据升19，旧业务原始快照/迁移 checksum 001–018不变，仅应受影响auth_version增1；新签收路由旧18不可用但旧出库/FEFO/预占运作；19仍正确读取原V4引用，19→19隔离真实形态恢复核签单、全部源及原件哈希、应收/仓存/在途/分录各自查询，错schema拒绝，不是实际生产迁移或灾备验收。
B. **金样**：真实同项目 [示例] A合格10×2元、B合格10×3元、C隔离5×1元。批准12×5元（0税示例），S3已发4（A4）+8（A6+B2）、仓13/2900分、在途12/2600分、AP5500、AR0。第一张签收请求针对首发A3，只有独立 WAREHOUSE/SALESPERSON登记、OWNER审核，完成FINANCE过账才AR1500、收入1500、成本600、在途9/2000，仓13/2900。第二张签第二个dispatch的 A4+B1（5）→累计AR/收入4000、成本1700，在途4/900；第三、四张针对剩余两 dispatch 各自实际签A1 与 A2+B1，最终AR6000、收入6000、成本2600、税0、毛利3400，原AP5500、仓B8+C5/2900不变，在途0；仓库不能再扣或补量。若尚有未签，保持正确“待核在途”，不能自动生成应收。各角色真实双渠道 API 实走并核每一张台账及原整链；非真客户/真实纸件。
C. **精度**：实际不可变销售行 Q=3片 G=5分 N=3分 T=2，按1、1、1签（跨多个原出库也可）gross=2/1/2、net=1/1/1、tax=1/0/1，末次严格补齐原批准价税。Q=3 G1 N1 的三片g=0/1/0，以真实原OUT C1同理分0/1/0，零gross不创AR；覆盖g0/c>0、g>0/c0、二者0 的真实typed事件及严格正确分录，不给其他业务特殊放宽。真实 int64 极值、宽乘积合计超界整体拒绝，无小分遗漏。半分、含税冻结、后改价/单位版本均不重算。
D. **完整来源/人工独立性/日期**：真实六角色不同人；同scope双角色不自制自审、财务actor不同 maker/approver；真实异项目下原单不可联动；同一仓的非本人业务员拒；已停用历史来源可查但当前停职人员不能再发命令；取消/拒绝/VOID均无账，未审核或仅审批无AR；正常纸件索引必填且实际唯一、真实签收日晚到/回录的事实与服务器当前过账日区分、未来日期/发运前日期不认可、原效期不足与已知异常不进入正向过账。跨版本真实授权/源已封状态核对、旧真实回执不被当前变化重写。
E. **并发、分批与故障**：两独立真数据库连接/真实会话同dispatch不同请求、不同发运同sale line竞争、同key/异体和丢回包、先批准两笔后竞争、实际陈旧发运结算版本或sale recognition版本显式重读；支持不同批真实接受，只有合法量才对应财务流水一次；受控事务中断无半条in-transit/AR/分录/guard；连续源事件次序守恒；已过账不可void，纸件冲突不重复确权。对真实在途同一层1..200部分签收，单笔正数，累计永不超过原出库。
F. **性能及共享回归**：原有392 SQLite/JS、288 PG、22 CI判定和513/200/201/20轮等原正式内部分组压力及全部旧原用例保留（以实际源现计数为准，不虚报执行数；新测试进正式入口）。正常两端列表1/50/200实际授权过滤及同域页外历史、真实读SQL数量，保留原预约≤40且Q200≤Q1+8、只读零写、老库未签/零成本事件有效；新签收/应收页使用历史批读，不以 per-line额外全域查询或截断让坏余额假成功。具体日志为实际耗时，不设未经实测生产SLA。原备份所有V4分页历史、旧证据校验和未弱化；对账真实数量/金额零差。
G. **门禁与边界**：实际 pg 真方言、原 JS/SQLite、独立QA实跑完整覆盖；官方CI在同最终SHA原完整入口 FULL，合并后新功能 FULL_POST；独立只读 Thermos A安全/正确性、B质量分别0/0/0才合并。只审本PR改动及跨依赖，不伪称安全/实机结果；完整 tests 仍按原方式，云重连需保存退出记录，分组只能经总框架师批准完整覆盖且公开区分，与官方原入口独立。源数据均 [示例]，没有真实钱/税控/客户签章、UI或生产部署。每个账额、实际入库与原项目应收可勾稽才是真闭环。

## 7. 归属、参照与下期

开发只改 core 签收领域与辅助历史/读服务、最小现有 dispatch状态/版本检查、typed财务AR及具体 routes、唯一019双库schema/迁移、已批准的 role-catalog/authorization投影、fixture与V4历史兼容、index/export及正式测试入口/doc。保持锁、原CI配置、环境、端口、依赖；共享改动超此allowlist先回总框架师。不得把单文件推过1000行而无强理由，少量小模块、复用现有精确 helper，避免通用接口无关特殊路径、收入写两处或手工双写。不要顺手改delivery/smart模块，不提供正式生产账户。
 
观麦与竞品只借鉴业务功能：U09/U11/U16 原批次溯源及真实签收链；U10 部分实际确认、价税累计保留（估重差价、称重设备另包）；U14 正式项目AR与内部管理收入/成本本包落地，实收/核销、发票、费用分摊后续；U12 拒收/退换/红冲紧邻S4B，不能因签收正向提前声称完成；U13财务对账、客户在线确认另做，U01/U05/U07 等价格代客/采购任务不改已批销售；U02–U04 AI仍只能草稿、绝不签收或入账；U06/U08/U15/U17 等开关、智能订单、指标和看板后置按原路线，U18–20 GPS/硬件/BOM/外部门户待授权，U21 营销商城、真实资金/税控不做。无观麦品牌、界面复制。

Muse/agy 后续视觉验收：web-29、mini-16为整个签拒阶段的批准原型，本包只签收/人工凭证、待审核、已审核待财务、已过账AR状态字段；需在正式视觉稿明确正向部分签收和未签余额，不自动把未签当拒收。拒收按钮和退隔离实物检查在S4B真完成前不启；设计原字节不改、不自行新增视觉；实体送货联/扫码/客户手签照片尚未实证。web-05可用项目 AR 原始待核金额/期限未知提示和“尚无现金核销”字段、后续对账组件另验。S4A通过后，S4B应优先处理真实拒收及隔离、错录红冲依赖，不先领迁移号或自动回仓；再进财务核销/发票/项目报表及实机完整验收，需真实公司业务政策、资料与授权另批。
