# 鲜品荟 OA｜三日核心冲刺：全量并行开发与受控 Stack 冻结单

**正式开发组织冻结，2027-01-01 18:24用户最新授权：先全量并行开发，再集中逐项独审、修复、三门禁合并。不是已实现、三日必上线或允许生产。** 总框架师 gpt-6.2-astra Ultra。实际OA main c2c396795b77f515f7261f2e5ef9f624e2365cf8 / tree c4f631b102e1ac4b8793da75d077b9a83790ac57，#33合并且主干FULL_POST 53110415178 attempt2实际409/304/22通过；#34目前open，head edea84510cbb57fbec6490650b75d69a98f2319b / tree 362a0640d6bd2448baada25caaeff9c6007e17a9，官方53125386561已启动，正式独测已启，未合并。其本地C1 R3固定3da713cab8d7d1e3cffccb1dd28627de39f285b8同tree，既有合同/宏包/复用稿不改变，不挪候选。已只读核实XW已合并XCXxunwei d36d530afe88cc9716c1ff96164644ac226a3b13；本轮不访问、替代或解决尚停B03，不做506C实测。本文未修改Git仓、触发CI、实际测试或生产/支付。

## 1. 并行施工、独立预约、共享整合

开发不再等待上个包三绿。各线独立checkout/workspace、独立隔离SQLite/PG、原件目录。都从上述真实main起步，按已固定本地上游commit/tree接**完整真实DB/API**：无需等其正式PR门禁。尚无固定上游时先完整自域实现、类型/只读接口、受控测试夹具；真实上游可用立即接线，不能造假运行入口或把样例当数据。共享迁移严格连续，单点整合；正式远端和合并仍按真实最新main顺序重验。

|包与本地独立分支|本地唯一预约迁移（双方言同名）|真实依赖|
|---|---|---|
|C-B1当前#34|02000 已正式冻结，继续原范围门禁|R3固定，不修改或加别包。|
|C-B2 core/sprint-cb2-signed-return|20261230002100_core_signed_return_and_red_correction|现在可在C1 R3精确同树真实隔离stack上完整施工；最终父C1实际合并main。|
|C-B3 core/sprint-cb3-cash-allocation|20261230002200_core_cash_registration_allocation|独立自域及现014/019真实源立即做完整实现；C2真实净额合同和本地固定候选出来即接实际022 DB/API，无需等正式门禁。|
|C-B4 core/sprint-cb4-invoice-ledger|20261230002300_core_invoice_matching_project_ledger|立即做票据与项目账；完整连续真实迁移父为实际本地C3候选，引用其真实接口。|
|D-B1 delivery/sprint-db1-price-draft|20261230002400_delivery_price_and_order_draft|现主档/grade015/人工订单016及011配置，立即独立完成真实价格草稿服务；正式迁移连续父023，按固定共享接口整合。|
|S-B1 smart/sprint-sb1-text-intake|20261230002500_smart_text_intake|真实本地文字/别名/人审立即实现；唯一普通草稿适配真实D-B1，完整stack父024。|
|UI ui/core-mvp-workspace|无迁移|实际已获设计与main接口立即实现，未来真实本地stack接通后联调；未接业务保持未接入。|

021–025**仅受控本地唯一预约**，正式迁移必须以较低号实际已合并且核编号无冲突、对应唯一完整业务PR为准，禁止跳号/插旧DDL/改001–020字节。若需额外迁移或主干变化，先让架构师冻结变更并协调后续stack，不重复领位。真实本地父/子SHA/tree、候选bundle哈希、迁移路径和变更清单逐包交接；最终正式head必须基于最新实际main，内容/父变化须重跑正式证据。同tree不同SHA要分别标注，不能从本地候选绿推断主干已通过。用户批准并行是先完整开发再逐包集中审查，不是先合后审。

单点共享组织：
- C2/C3/C4各自独占新增 packages/domain/src/core/{signed-return,cash-allocation,invoice-reconcile}/、packages/contracts/src/core/对应子区、packages/db/src/core/同区、apps/api/src/modules/core/同区、tests/core/同名专用文件/目录；D-B1 的 delivery/price-draft，复用现price-preview；S-B1 的 smart/text-intake-service，保留现例纯域。UI由唯一壳owner整合根/路由，叶组件各自路径别碰共享。
- 各线可在自己独立隔离候选里完成所需真实共享改动的**明确草稿补丁**。实际唯一integrator由PM指定，按021→025次序真正整合双方言schema/DDL、version识别、fixture/manifest、DB/domain/contracts index、role-catalog/authorization/字段投影、app.ts路由注册、旧读侧联动、PG原入口及根脚本/锁。任何共同文件不多人同时写同一checkout；冲突按正式接口单点处理。各线不发中间修复CI、不批改历史已过账。每个最终整包一正式PR；前一包门禁运行可继续后一包施工。
- 一套权威事实：014真实采购AP、016手工销售、017预占、018实际OUT、019正向签收AR、020未签拒返隔离；后续追加真正typed事实、同事务过账及只读投影，无第二套订单/库存/账本。int64规范字符串、qty_e3/price_e4/整数分/taxRateBps、UTC事件与上海业务日；不使用真实客户、证件、账户、合同、经营数据，全部[示例]，无真实银行/税控/支付/生产。

## 2. C-B2（021）已签售退、原额红冲

上游019实际delivery_signature_posting/post_line、typed receivable_open_item、020隔离返回层；本包只消费已签**原实际片段**，不把未签拒收当退售，不用净量重算原正向。实体：signed_return_request（PHYSICAL_RETURN / VALUE_CORRECTION，原签收request/posting、真实org/project/warehouse/往来及原SKU/单位、预期correction版、真实手工凭据和日、maker），signed_return_request_line（物理每真实原signature_post_line及原transit/lot正qty唯一，纯价值更正无物理行），signed_return_event/command（REQUESTED→APPROVED/REJECTED/CANCELLED→POSTED/VOIDED），signed_return_posting/post_line（唯一实际请求+真实正式事件、原量价税成本及实际returnedLayerId）、receivable_adjustment（非零AR反向额精确原typedAR）、signed_return_guard（每真实原签水位，无影子余额）。固定手工索引SRET-MAN / COR-MAN-20YY-NNNNNN，末段非000000；不录私人自由文本。物退真实WAREHOUSE实际收到原仓同原lot记录；纯更正实际FINANCE登记；OWNER非maker独立审；另一实际FINANCE最终post，三人不同且当前真实范围有效。付款/退款不发生。真实SIGNED_RETURN_POSTED、SIGNATURE_VALUE_CORRECTION_POSTED正当事件，0分物退typed例外不造journal，纯金额无变化拒。

数学：原每笔不可变实际签收片段Q,G,N,T。累计实际反向物退数量x，Grev(x)=halfUp(G*x/Q)，Nrev(x)=G=0?0:halfUp(N*Grev(x)/G)，Trev=Grev−Nrev，本次累计差分，非负、末次恰原值。每实际原签分层Q_i,C_i以halfUp(C_i*actualReturned_i/Q_i)累计差分算原成本，0成本合法。**不从整销售全行全局before/after重算或倒拨S。** 物退同事务：借库存隔离INVENTORY_ASSET c贷COGS c、借SALES_REVENUE n和SALES_TAX_CLEARING t贷AR g；原签/原AR与020历史不改，新增真实反向源，原销售可发额不恢复。隔离不可售，不进入FEFO。未真实实返不产库存。
- 纯价值更正限定真实独立据实凭证的原签**整笔剩余未冲货款及价税**，不任意折让/改单，不变物理S/COGS/资产位置；g=0拒no-op。原已部分真实退货时冲其剩余价税；后续确实实返已完全货款更正的货物，仅按其原剩余实际成本转隔离，引用已有更正、0额外重复冲AR。真实误签货权/量、需要恢复某物理位置而没有实际证明，人工待核，另包真实纠错/物理处置，不凭红冲假造在途/库存。真实有效现金核销或票匹配未合法解除、状态不明不得正常冲该原项。021真实无下游功能时明确NOT_IMPLEMENTED（不是已查无）；022/023加真实读与写守卫。
- 仓前缀 /api/v1/core/projects/:projectId/warehouses/:warehouseId：GET /signed-return-sources[/:signatureId]、/signed-returns[/:id]；POST /signatures/:signatureId/signed-returns(kind,actualDate,proofReference,expectedCorrectionVersion,物理原片段列表或纯更正无线)；/signed-returns/:id/{approve,reject,cancel,void,post} 真实expectedVersion、源版、人工复核与固定原因。独立 delivery.signedReturn.read/request/review/post，真实角色及scope；业务员仅原本人、仓库无成本。现019/020schema识别与真实fixture/恢复明确定义021，原历史hash/回执完保。
- 统一AR只读originalGrossCents、physicalReturnGrossCents、valueCorrectionGrossCents、netRecognizedGrossCents、真实cashAllocatedCents（021未实现）与outstandingCents；020统一实际隔离层读取新增SIGNED_RETURN真实类型。双库验收原认定/分层/价税、部分/0分、重复源、真实退货与仅价值更正/后续实返、旧原S/AR/I/O，独立角色和事务守恒、隔离恢复及现所有测试。

## 3. C-B3（022）内部现金登记、拆款、核销与反核销

不是银行接口或真实资金交易。实际014 AP及019 AR、021真业务调整是唯一源。全部合成示例，真实回单/银行账户/经营财务政策未提供，不能假设真实银行余额。
- cash_record_request/part/event/command/posting：真实单次CNY纸回单索引CASH-MAN-20YY-NNNNNN、方向RECEIPT/PAYMENT、同org/真实往来、实际凭据日期与当前记账日、正整数分总额。多个project part精确加总原回单且同角色覆盖全部项目，同主体/往来有效映射；项目只查本part，不能把全额重复到每项目。正常FINANCE maker→独立OWNER审→实际另一FINANCE post，真实来源唯一、状态与历史不可改。未真实确认不得宣称实际银行到账；无外部资金执行。
- cash_allocation_request/line/event/command/posting/post_line和cash_allocation_reversal（或同typed request的独立反向类型）：真实cash part与真实typed item AR(019 receivable_open_item净021调整)/AP(014 open_item)明确ID，必须同org/project/往来/currency/direction；两端有效余量同事务核验，支持部分核销/反核销。反向精确引用原实际allocation line，累计反向≤原额，原记录不可改；三独立人员正常审批/过账，重复同真实源不多做。有误原现金登记只在所有核销合法解除后独立真依据完整纠正，不产生银行退款指令，复杂对账/真实多账户后置。
- 内部管理分录（技术科目非真实企业科目表）：收款登记借CASH_REGISTERED_ASSET贷CUSTOMER_ADVANCE；付款登记借SUPPLIER_PREPAYMENT贷CASH_REGISTERED_ASSET；收核借CUSTOMER_ADVANCE贷AR；付核借AP贷SUPPLIER_PREPAYMENT。按实际part保持同项目平衡；反核销按原行精确相反。未核款是管理预收预付，不是收入成本。不得跨项目借贷使用他方余额。
- 统一真实openItemBalance = originalGross−021有效业务冲减−validNetCashAllocation；真实cash part剩余=原part−有效净核销，未知来源不可默认0。必须修改C2新红冲正常入口同事务重核active cash=0，真实已核必须先合法反核销，后续C4还有独立发票额度。已有已封历史原项不更新；所有金额以posted typed事实派生，无影子余额。
- 窄权限cash.registration.read/request/review/post、cash.allocation.read/request/review/post及reverse独立request/review/post；收付和项目授权真实FINANCE/OWNER三人。组织级 /api/v1/core/cash-records（集合/详情/request/approve/reject/cancel/void/post，真实覆盖全部parts），项目 /api/v1/core/projects/:projectId/cash-parts、/cash-allocations 及原allocation reverse真实命令；scope、预期版本、实际纸证据和权限每次核。项目端只返回其实际part与合法回执。
- 验收：AR6000先收2000+4000、合法核销后0，预收先登记不生收入；AP5500真实付登记、部分核销/反核销、原现金保全；单一凭据多个项目精确拆款、双端余量、重复/多次核销不超过真实项；021红冲不跳过新active消费；恢复和并发实际业务一致。双库所有原测试保留。

## 4. C-B4（023）发票登记、勾稽、反匹配与项目账

不接税控、不自动开蓝红票、不造真实税率政策。真实纸票未提供全用[示例]；现金核销和票据有**独立额度**。
- invoice_record_request/line/event/command/record：同org、实际方向PURCHASE/SALES、真实开票方/收票方关联实际本主体和往来，票种/号码/代码（缺失明确归一化）、真实issueDate、每行实际project/party/税率来源、整数含税未税税额，逐行合计=票头。唯一(org,实际issuer,票种,规范号码/代码)，多项目实际授权覆盖全部；真实票面差异待核，不自动改税。FINANCE提交→独立OWNER审→另一实际FINANCE封存。已登记不等已实际税控。真实红票/更正追加关联red_invoice_ref，不覆盖原票。
- invoice_match_request/line/event/command/post_line+invoice_match_reversal：每实际票行匹配真实同org/project/往来/方向/税率的AR或AP及实际整数额，原有效认定额度和票剩金额双端有界；需真实expectedSourceVersion与原票/原项引用，税额真实分摊不猜；独立已授权批准和唯一事件。已核销的AR仍按有效原认定总额可开票，现金支付不减少发票可匹配额；发票匹配不产生现金或第二份AR/AP。反匹配精确原line及剩余额度，实际登记红票是另真实依据，不模拟税控出具。021 C2红冲需查当前active matching，未合法解除不能冲原业务；复杂下游贷项另包，不绕。
- 项目账 read-only：沿真实JournalEvent/Line、014 AP、019正向AR/021红冲、022登记现金/核销、023票据匹配派生；按真实org/project/日期与授权列原收入、退货后净收入、实际COGS、净AR/AP、已录收付/未核、已登记票/已匹配/未匹配，分列不相加，不造新账/重复确认。成本/详细账只实际OWNER/FINANCE项目账获权，业务员按现本人范围读取普通回执。
- 项目 /api/v1/core/projects/:projectId/{invoices,invoice-matches,ledger-summary}（实际授权分页/过滤/只读）及 /invoice-matches/:id/reversals；实际多项目票据org级 /api/v1/core/invoice-records 收据/独立审批/封存，项目不透传他项数据。权限invoice.register.read/request/review/post、invoice.match.read/request/review/post及reverse独立动作。
- 验收：6000原有效额分两票各3000，未匹配0而AR仍由实际核销决定；多项目票据及合计/相对方税率，合法重复去重与反匹配红票，原已核/已匹配源合法先处理依赖；完整采购、销售、退售、现金、票据和项目分录真源一次对账、两库实际恢复。无实际发票/税控、跨期真实账期政策或真实支付。

## 5. D-B1与S-B1（024、025）真价格、唯一普通草稿、人工文字确认

D：实际015 grade、004–007主档、016 CHECK(source=MANUAL)与011全部扩展仅禁用预配置，已存在delivery price-preview纯候选。新delivery_price_rule/version/request/decision/event/command等唯一实际时态批准规则，合同固定价CONTRACT > CUSTOMER_GUIDANCE > CUSTOMER_GRADE > PROJECT_BASE；同scope org/project/sku/customer/grade、真实批准单位/税率/版本/有效日，独立两OWNER审批，原价不可覆盖；同层冲突/失效待核，不暗降价，不允许client填任意价/actor/高权状态。SALESPERSON只能获权报价，其他财务/owner适当读权。服务端复用真实现有纯报价helper，正式读取/草稿/送审时真实当前价格单位版本重验。

唯一Core普通DRAFT；024正式增加INTERNAL_PROXY来源，保留旧MANUAL行/原API/旧事实，不允许直接使用core写入口的客户端自报source，绝不建影子商业订单。actual source identity唯一(org,project,sourceKind,sourceObjectId,sourceVersion)，真实服务端稳定入口绑定、实际source line唯一，幂等同源同体一draft，不把合法独立业务误合并。SMART_TEXT只在025实际资格接通后允许。004/016所有审批/真实订单权限继续，普通草稿不审批、不购物款、不预占、不发运、不入账。路由 /api/v1/delivery/projects/:projectId/warehouses/:warehouseId/{price-rules,quote-preview,order-drafts} + 真实price规则request/approve/reject；单一内部createOrdinaryDraft(authenticatedContext, verifiedSource, verifiedRows, expectedVersions, idemKey)仅经真实业务服务调用，输出核心draftId/version/DRAFT。正式024共享DDL兼容扩016旧CHECK及core受控writer、011添加实际具备资格的delivery.prices和delivery.orders双OWNER启用/历史收尾，默认DISABLED并当前权限依赖重验。其余键仍DISABLED-only。D开发师在独立worktree准备精确共享补丁，由唯一integrator串行应用；双方言历史SQL不改、旧MANUAL历史/FK/命令及不可变性保留，不能直接删旧约束冒充通过。实际016 sales_order_revision当前basis_reference仅认SO-MAN-20xx-xxxxxx且读投影MANUAL_ORDER_TERMS固定，024必须另明确普通代客真实获批价格依据与其真实来源类型的物理约束/投影；绝不伪造手工编号或把新源冒MANUAL，025新源复用该正确逻辑。

S：新ai_intake_job/line、sku_alias/customer_alias的真实获权版本、必要源原文/行位置/来源指纹、匹配歧义/低置信待核，别名独立真实审批；只用户显式粘贴本地文字，不读聊天历史或泄漏原文于日志。现EXAMPLE_ONLY text-intake/human-review候选不能伪装真实草稿；真实服务逐行人工检查改删补、来源/当前任务版/主数据/价/量单位和实际角色复验，系统金额只作重算勾稽。任务状态DRAFT_INPUT→NEEDS_REVIEW→READY_CONFIRM→CONFIRMED_DRAFT（或合法取消），确认只调用D-B1唯一普通draft服务（来源SMART_TEXT及稳定jobId/version，毫不扩角色），同真实事务建一个DRAFT及实际审计；不直接审批/采购/锁货/出库/入账。API /api/v1/smart/projects/:projectId/warehouses/:warehouseId/text-intake-jobs + review/confirm/cancel/获权aliases真实维护与独立审批。依赖真实delivery.prices、delivery.orders、smart.aiIntake权限/功能状态。025只TEXT真实能力，图片/OCR/云仍未实现，所以启用aiIntake不等启用图像或smart.aiCloudFree；UI图像禁用或明确待开发，云默认关，不收费、不密钥、不外发私密。D/S真两库、来源版本冲突、实际价格/单位漂移、汉字文字歧义、合法重复/新单、业务开关与角色、历史不被启停抹掉、一个真实普通草稿且账存0。 

## 6. UI立即并行实现，按批准稿与真实接口

实际main只有apps/api，无apps/web、apps/miniapp；真实docs/design/v1十页、v2 21高保真及17线框全部标APPROVED_PROTOTYPE/WIREFRAME、NOT_IMPLEMENTED（v2 INTAKE）。UI唯一壳责任人创建apps/web（Vue3+Vite，实际兼容依赖精确pin、最少新增）、apps/miniapp（原生TS，不加外部付费SDK）；现Node24.24.0、pnpm11.25.0/原测试完整不改。壳owner在独立候选准备必要root lock/tsconfig/build脚本纯增量，唯一integrator以真实最新main串行接；明确真实双端build/typecheck/测试加入UI完整门禁，不能替换任何原后端测试/PG。叶组件独占各自apps/web/src/modules/core|delivery|smart与apps/miniapp/pages/core|delivery|smart目录，测试tests/ui/。 

|真实获稿|当前合并API、可立刻工作|未接项与额外Muse差分|
|---|---|---|
|v2 web30/mini05 login，web00/mini00角色导航继承v1 dashboard/home，v2 web20|/api/v1/auth/web/login,me,logout；/api/v1/auth/mini/login,me,logout,rotate；主档/授权单头、011仅DISABLED配置信息|Web同源cookie+CSRF、Mini独立Bearer，实际role和feature决定导航，不角色自选/假登录；默认backend health-only，业务仅实际显式隔离fixtureAuth/Evidence。扩展未实现隐藏或待接入。|
|v1 web02采购验收、mini02验收拍报告|实际purchase-orders、receipt-arrival/disposition、goods-receipt/凭证/合规接口|真实隔离合成原件；真机拍照/实体设备另验，不造食安放行。|
|v1 web03库存、mini03扫码出库，v2 mini06查批|inventory-layers历史采购层、FEFO、017 reservations/dispatch、018 dispatches真实接口|020当前inventory-positions/返回隔离层待正式合并；不能把历史采购层显示可售/当前量，完整跨批trace无真实端点则待接。|
|v2 web29、mini16，v1 web04中性送货打印|016 sales-orders、017/018出库、019 signature-sources/signatures/financial-preview及receivables|当前正向签收可接；020真实拒收→待返→实返→隔离待复检必须分状态；021已签退/纯价值更正须细化审核UI。真实软件送货快照/印机未验不得显示成功。|
|v1 web05财务发票、web06项目账、mini04项目|014 payables、019 receivables真实只读|021净额、022现金凭证/核销、023票据/项目对账等未合并，叶组件立即按稿，真实未接操作禁用；实际审批、项目拆款/反核销、反匹配/红票细化送Muse。|
|v2 web07/08、mini09、web18/mini12/13|视觉已批准，delivery/smart纯域已合并但无正式HTTP|D/S本地真实stack候选联调，未合并的功能默认关；图片/OCR/云关闭，确认只DRAFT，不将示例伪造正式数据。|
|v2 web09–12、mini07/08、web19及P1线框|已获设计参考|需求/分拣/路线/盘点/智能统计等后置。|

批准HTML/tokens原件哈希不改；页面用已批准真样式，现接口精确字段以actual route源码为准。新返仓独立验收/售退与价值更正/财务跨项目拆账、原有效额度与待核等视觉差分，Muse批准后才完整实现相应新交互，不阻碍现获稿页面和后端代码。测试允许隔离[示例]局部fixture渲染而正式操作不能假API、假菜单权、默认种真实数据；未来未接入的按钮/feature明确禁用，真实正式上线仍须审批。UI弱网仅保存合法源意图和真回执/版本，不重交多扣；实际截图与Muse/agy对稿、真机/实体打印分别标未验。 

## 7. 三日执行、集中审查与真正退出条件

D1 0–24h：C1门禁照旧；C2–4、D/S从同独立基线及已固定本地父立即完整开发、真实局部测试，UI壳与叶页/已合并接口并行；权限、食品安全、不可变账先锁。D2 24–48h：按真实连续本地stack 021→025集成，正常角色/库存/批次/财务/草稿真实隔离联调、旧全量回归，UI逐项接真实已就绪接口；完成的包可进入集中审查队列，另一包继续施工，拒绝假ready。D3 48–72h：核心C2/C3/C4和实际双端关键流优先集中审查/修复/各包最终真实同SHA全门禁及串行合并；D/S若真正前置齐全接入，否则保留候选。真实截图、材料补充、独立角色验收、净账/库存实际结果汇报。三日是冲刺目标，未有真实门禁/真机/数据/业务全链不宣称项目完成或生产。 

现官方PG65分钟有限预算，全部原命令保持；未来真实超时先看实际日志和测试性能，不自动继续加时。集中逐项门禁仍每最终HEAD、最新base、独审Ultra Thermos A完整核心安全/正确性和跨路径0 P0/P1、B质量抽样真实记录P2、独立QA actual双库原全量+新增（保留原409/304/22与C1实际426/319，202/513/200/201及20轮压力，不能跳过或弱化）、官方实际原完整CI以及合并后主干验证，缺一不合。云环境受限本地分组须架构师核实每实际完整声明/源文件不重叠、exit0和名字等值，官方原单入口绝不变化。普通开发High，资金、并发、架构、会话难点Ultra；框架、独审、独测固定Ultra。PM根实际并发受限排队，core最优先，不能夸大并行或将开发自报当独立。 

此三日后置C5真实复检放行/盘点损耗/调拨复杂、C6期初/期间与真实经营准备、行政深化、D-B2文件/报价需求/高级配送、硬件温控GPS、统计提成、AI图像OCR/云、竞品高级功能/BOM/央厨等；不削已真实核心食品安全、权限、审计、FEFO、批次、隔离、原账/并发/备份。缺真实开账/实际用户经营政策仍用[示例]，不因为施工提速发布真实资金、真实税控、小程序正式发布或生产。 

## 8. 浔味正常专属并行（只用B02已合并基线）

基于实际XCXxunwei d36d530...的正常公开产品路线，独立于OA工作区/DB/CI。不访问、改动、替代或迁移B03内容，不开始506C实测/合并、不处理未解决安全依赖或真实资金/生产；统一OA复用的库存/采购/配送/财务不重复开发。允许静态/正常产品独立本地分支：
- feat/xw-core-ui-menu：已合并catalog/Banner正常读取、顾客品牌菜单/规格/浏览、既有标色不变；不改支付、会话写链，不造真实价格或品牌重绘。
- feat/xw-kds-display：已合并真实正常订单制作状态的只读/受权门店厨房显示、独立模拟制作任务合同；不碰实际支付、打印设备安全、审计恢复写链，未真实接口不称接单/制作服务已实现。
- feat/xw-membership-product-contract：会员/优惠券发行主体适店资格、普通权益生命周期与合成整数金额纯域/产品设计；不接真实用户、储值、真实支付/退款、正式优惠核销或需暂停安全依赖。若发现实质依赖则停相关交界；不把安全隔离工作搬到另库规避。
资源有余才让XW开上述独立叶工作；根并发满则排队，不抢OA独立QA/数据库。没有实际集成不称完成，不强推main/archive、不发B03或506C相关CI/PR，不借普通页面掩盖原阻塞。

## 9. 交接与事实来源

本文件供PM立即调度各实际模型分档的本地开发师，随下一合法OA业务PR文档追加新冲刺组织指向，不插进现#34或覆盖两份宏包/复用原件。实际读取main的docs/README、02-data-model、03-workflows、05-delivery-acceptance、three-line-freeze、019 S4A合同、020冻结及真实auth/core routes、app.ts、root scripts、price-preview与smart两纯域、feature-planning真实key、v1/v2 INTAKE/README和17线框；实际main仅隔离fixture API而非生产，UI真实新增应有验证而不能冒已有产品；XW只用已合并正常路线。PM持续记录各真实stack父与新迁移占位、PR/CI/独审/独测终态。新架构方案不等实测、正式合并或上线。真实资金、生产、税控、经营主体/价格合同、真机正式发布须用户单独许可。
