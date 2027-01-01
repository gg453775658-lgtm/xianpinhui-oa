# OA-013-D2（01300）暂收后实际货权与质量处理决定

**总框架师批准契约，基线 3f7179adfcf928fbd272713b744853c2f04fd9b8；仅内部隔离 fixture。** 本模块分为显式项目+SKU准入政策、以及针对已独立核实的D1实到split的实际处理申请两部分。它不是通用审批引擎、会计/税务规则、真实付款、质监监管认证、库存/AP过账、配送、智能录单或界面实现。未配置真实公司策略时，系统默认无合格规则，仍暂收或独立记录实际拒收。所有测试数据标记[示例]，不自动初始化正式库。

## 政策与独立审批
- `compliance_rule` 仅真实同公司BUSINESS/COMMON_POOL项目+SKU关系。唯一当前指针；请求、独立决定、连续正int64批准修订、事件及命令只追加。未配置版0，无默认批准。两个不同、当前真实OWNER，审批原请求人仍真实OWNER，CAS严格；过期/关闭/未配置不回落历史。陈旧可拒绝不覆盖。ACTIVE立即自实际批准日开始、必须显式未来exclusive截止；DISABLED无其他参数。
- ACTIVE只接受固定材料种类：供应商主体BUSINESS_LICENSE至少该项、厂家BUSINESS_LICENSE/SC_LICENSE至少一项、批次INSPECTION_REPORT/CONFORMITY_CERTIFICATE至少一项；明确0..3660剩余民用日门槛、allowOwnedQuarantine布尔、GROSS_CENTS/NET_CENTS成本依据。不推定真实税法、证件法律要求或成本抵扣。策略决定拒因STALE_VERSION/POLICY_NOT_ACCEPTABLE/REQUEST_NOT_NEEDED。
- 新六权限严格现行目录：compliance.policy.read/request/review OWNER PROJECT（review独立人）；receipt.disposition.read OWNER/FINANCE/ADMIN/WAREHOUSE/PURCHASER PROJECT_WAREHOUSE；receipt.disposition.quality.review ADMIN、finance.review FINANCE 同范围REVIEW。原receipt.record/approve保持。迁移只对真实持有OWNER/FINANCE/ADMIN/WAREHOUSE/PURCHASER任一者authVersion+1一次，纯SALESPERSON/无角色不误撤。

## D1真实事实与历史决定
- 不可变 `receipt_disposition` 明确指向实际同项目/仓、已APPROVED D1 fact(真实receiptId/contentVersion/splitId)及原不可变行。一次申请一种target与正qtyE3，不编辑；SUBMITTED、QUALITY_REVIEWED、FINANCE_REVIEWED、APPROVED或REJECTED连续事件/命令，终态不改删/替换。全部精确复合FK、事件与命令CAS、同源同事务幂等，双方言维护误操作防护（PG 13表statement guard，SQLite row guard）。技术source guard只generation，不是业务余额；已APPROVED各target合计不得超过原temporaryCustodyBaseQtyE3，真实剩余从不可变事实计算。pending、申请被拒绝不占量，D1立即拒数量绝不可重复处理。PG普通Serializable/SQLite immediate transaction真实同源竞争。
- 目标REJECTED表示实际后段拒收，非退款/发运；固定物理原因QUALITY_FAILED/TITLE_NOT_CONFIRMED/SOURCE_OR_POLICY_NOT_ACCEPTABLE/OTHER_REJECTION；当前真实WAREHOUSE申请、不同独立OWNER批准，仅该事实不需要假造质量/财务。独立Owner安全拒申请不占量，与批准目标REJECTED严格区分。
- READY_OWNED_QUARANTINE或READY_OWNED_QUALIFIED是历史明确确权/质量准备决定，**未入库、未过账、非当前可售或自动posting许可**。历史批准量不因之后政策/证件撤销或过期自动退回TEMP/重用；后续正式入库重核，补证与质量重评/红冲另批准。实际公司唯一lot IDENTIFIED且实际厂/渠道/项目仓SKU当前有效、实际批未过期，不能越过LOT_CONFLICT或UNKNOWN。真WAREHOUSE本人申请、不同真实ADMIN人工无阻断实检、不同真实FINANCE明确产权成本核对、第四不同真实OWNER最后独立复核；最终四人均须当前实际同角色project+warehouse权限，不继承D1离职事实确认例外。

## 真实原件与当前材料
- 申请显式准确当前expectedPolicyVersion；selected refs至多5固定slot，仅政策要求，实际同项目、供方、厂家及批次SC/SKU/精确批号/生产日与09具体非DRAFT版本精确匹配。缺项可以保实际暂收；错误/不可见doc返回私有404，不借隐私绕过。当前实际指定版本必须真实身份最新版、最新事件APPROVED且签发与有效起止当日合法，不能因隐藏新版DRAFT回退旧批准；通用失败不暴露隐藏版本或其他项目。
- QUALIFIED全主体及批次要求齐全、实际原件完整、当前实际未过期且剩余天数达到显式门槛。QUARANTINE只在明确允许且同样合法主体/实际原件/公司lot/人工无阻断缺陷/产权成本真实确认时，且至少一个server派生BATCH_REPORT_MISSING_OR_NOT_CURRENT_APPROVED或BELOW_REQUIRED_REMAINING_DAYS。不同target不自动降级。缺失主体、过期实物/不明确身份、未核实策略均不能READY。实际读取丢件/篡改或I/O故障503，不当作许可隔离条件。每次质量和最终批准冻结实际slot结果、实际版本/最后事件及原件复合引用；缺项无虚构记录。最终实际重新验证一致，不凭旧审核缓存。
- FINANCE人工明确titleAndCostConfirmed=true，真实source的冻结PO单价与价税依据、公司策略成本口径、无未决成本差异；proofKind PURCHASE_CONTRACT_TITLE_TRANSFER或SIGNED_DELIVERY_ACCEPTANCE、规范有限ASCII内部业务引用（不放个人数据/备注）、真实曾上传同org/project attachmentId与实际uploader，不能用09报告原件冒充确权凭证。不得从采购或实到自动推定产权、真实税费、AP。财务和质控次序独立；最终Owner真实再次核当前报告和title原件。
- 每个文件阶段短事务当前会话/作用域/策略/指定version和真实不可变descriptor，锁外现008锚定FD实际readVerified查SHA/length，再短事务重新授权、重新取得当前日期/策略/绑定/角色/额度、确认计划一致后原子写事件及回执；外部读取失败不写历史。精确历史重放重新鉴权同scope+actor+operation/path+内容hash，仅回原历史回执，不重新验已发生后的文件或伪当前状态、不重复量。异体409。附件路径/原件/证号/发行者/原文/金额绝不入D2 DTO；仅同范围OWNER有另行实际evidence.attachment.read才返回opaque titleAttachmentId去旧原件接口。普通读取固定字段无成本金额，明确currentReadinessNotEvaluated/notInventory/notPosted/notFoodSafetyCertification。无新原件下载授权或原件写入口。

## 接口与共享边界
固定 `/api/v1/core/projects/:projectId/compliance-rules[/:skuId]` 及 `.../:skuId/requests[/:rid]`；真实Owner POST requests、requests/:rid/approve|reject。固定 `/api/v1/core/projects/:projectId/warehouses/:warehouseId/receipt-dispositions` GET/POST、`/sources/:receiptId`（实际approved D1逐split分开，不混单位）、`/:did`、`/:did/quality-review|finance-review|approve|reject`。严格JSON字段、limit≤200、UUID after、详情无多余query、过滤后count、requestId/no-store、Web Origin/CSRF+JSON、Mini独占Bearer，默认health-only；仅真实fixture AuthSessions与绑定EvidenceFixtureStore、schema01300方可处理，历史旧库404。真授权拒绝/不存在统一404，401/403、CAS/异体409，非法400、业务422、实际原件失败503。
- 单独SQLite/PostgreSQL 01300迁移，原001–012两方言SQL不动、两个原D1精确复合unique索引仅FK用途，新增13表完整约束。授权、文件适配器、原会话连接/交易/配置和业务历史不改；两新隔离服务、routes、正向投影与最少注册，所有新行为未接生产。
- `throughReceiptArrival`精确001–012；throughFeatureConfiguration重复止12，throughReceiptArrival升13；之前历史不漂。附件参考清单精确识别本地实际完成未rollback的8..13 SQL名及SHA：8 V1、9..12 V2水位字节算法不改，13 V3新增最多2048实际产权finance event/attachment/uploader复合绑定 `titleProofBindings` 排序及水位。只相同schema/完整准确reference与真实物理bytes恢复，V1/V2/V3不混、跨12→13拒；不是完整数据库恢复。现root FD/隔离文件界限不动。
- 测试以真实SQLite与PG17.9 synthetic fixture、实际Web/Mini回环、真实原件和真实事务/门禁结果为准；不声称真实身份证明、监管审核、真实金融成本或设备效果。后续OA014-A正式入库/实际成本/AP原子记账另立合同；OA014-B FEFO、真实证件公司政策、期初、人工流程及部署/界面尚待批准。

## R2 定点时序闭环（独立审查P1）
在 R1 f257fa4c3b212d9e2a536c1f5942e6ec121d9c46 双工程275/275、双真实PG185/185基础上，独审实际发现可信时钟回拨可能使审批先于策略和D1事实。只补未合并013两个方言触发器、两服务与专项。每次新命令同一可信server时点（真实毫秒及Shanghai民用日）：当前政策真实head批准、真实D1 fact复合FK的APPROVE事件、selected材料指定版非草稿最后事件与真正所读材料上传、真实财务产权原件，都必须已发生；同日未来毫秒也不算当前。策略请求及批准顺序不早于实际现头，安全拒绝仍按原申请独立时界；历史策略读可显示未来有效起点但policyCurrent=false，不回退旧版。新D2申请含实际拒收不早于D1批准，质量/最终不得把未来证据或原件当作已验或伪缺批报告；财务/最终不接受未来title。双言event封口按真实父事件毫秒硬核，既有checked_day无重复ms列。锁外重新计划即使同日，final moment.ms<first也拒继续提交；跨日原拒保持。同scope真实鉴权的合法历史精确重放与历史只读不受新时间下界误重分类。测试只在实际隔离双方言用真实会话和受权服务内部可信fixture clock，非HTTP传入/机器时钟；实际资料完整性503原样；新增同日1ms、跨日、实际材料/上传/源/策略/中途时间回拨及历史原回执不变等回归。无新DDL编号/字段、旧001–012/08–09历史/连接/store/设计不变。

### 行政本人质量待办发现接口（不扩仓主档权）

GET /api/v1/core/my/receipt-quality-tasks，仅既有绑定D2真实测试会话注册；沿D2_PAGING（default 50、1..200、after UUID）；真实本人ADMIN同时拥有 read 和独立 quality.review，并覆盖该项目与仓。先按同一ADMIN角色交集、真实项目/仓、原SUBMITTED合格/隔离申请、当前未质审/未终态、非本人制单或财务先审过滤，再COUNT、游标分页；逐页返回记录重新调用原grant与真实原单/事件校验。未知已登录角色403，真实行政没有获权任务200空；会话失效401；实际已获权来源不能可靠验证503。无新增任何角色、主档权限、数据表或投影余额。

响应只含 items（dispositionId, projectId, warehouseId, version, target, createdAt, taskKind=RECEIPT_QUALITY_REVIEW, status=PENDING_REVIEW, currentReadinessNotEvaluated=true）、total字符串、requestId，不显示成本、员工、原件或仓资料。不是已审核、不承诺食安/材料/余量/策略当前有效，不执行预审批或任何写入。UI使用该真实ID进入现存 /receipt-dispositions/:did 详情，现场/凭据人工确认后依旧POST /:did/quality-review 带实际expectedVersion和physicalCheck、幂等与真实会话。旧审批链不变，成功刷新；409重读，401结束会话。
