# [core] OA-013-D1 实到观察与公司生产批次事实｜01200 冻结契约

批准人：总框架师（gpt-6.2-astra Ultra）与项目经理。基线为已完成三门禁的 main `d83fd11343581eb3be83aa2c009d887f325cc0ea`，001–011 历史原样不动；新编号 `20261230001200_core_receipt_arrival`。本 PR 只确认实际物理到货、即时拒收与暂时保管观察，**没有货权、食安合格、库存、成本、AP/过账/付款、新政策、真实证件上传、界面或部署**。009 审证不是食安，010 PO 是计划；所有设施及数据均隔离 [示例]。工程分区与 011 扩展开关不改，Core 不受扩展开关控制。

## 1. 实际来源、物理观察及不可变事实

- 只引用真实 typed `purchase_order` + 当前 APPROVED `purchase_order_event` 的准确 contentVersion，`purchase_order_revision`/行复合键冻结供方、真实目标仓、SKU、基础单位及版本。仅新 `receipt_arrival` 1:1 新技术 `doc_header`（`PURCHASE_RECEIPT`、RCP-UUID）及稳定 `doc_line` split 锚；不得认领旧无 typed 记录的技术头。一个 receipt 固定一个已批准 PO、项目仓与供应方、真实经办及首次服务器 Asia/Shanghai 捕获日/UTC；不接受客户来货日期或身份权威。主管确认当天不改原捕获时点。
- `receipt_arrival_revision` 为完整不可变版本，`receipt_arrival_revision_line` 为逐 split 精确真实批准源行、冻结基础单位、原观察数据。1–200 个 split；当前有效行 ID 才能复用，移除不物理删、不得复活或改既有源 SKU/基础单位。新锚单调编号、显示 position 与锚独立，封口前所有行和引用齐备。原源、项目、供方、仓、捕获时点不可改。跨日只可用固定 `OBSERVATION_CORRECTION` 理由更正同一已发生 split 的观察/真实数量，不能增删、换来源/单位/捕获日；新的跨日实到必须新单。可信服务器时间不可倒退到原捕获或前事件之前。测试服务构造的隔离可信 clock 是测试专用；正常 API 只默认 Date.now，不接受任何客户端 clock 或配置。
- 首次明确实录的供方和 SKU、冻结基础单位 ID/版本必须与批准来源真实一致。未知/错供方、错 SKU/冻单位或源行 422，现场安全人工隔离及后续异常到货/补单独立登记，不占原 PO 额度、不假装已收到。实到厂家同公司真实档案或显式未知；计划厂家差异、当前合法渠道无法证明允许按**真实同来源**记录安全观察（不代表当前合法厂家），不能顺手改计划。已批准原项目/母档后来停用仍可当前真实范围记录安全观察，不当作合格依据。
- 数量一律规范十进制 int64 字符串，arrived>0、reject>=0、temporary>=0，`arrived=reject+temporary`（减法避免溢出）。实际拒收 >0 必固定 `DAMAGED_PACKAGING|TEMPERATURE_OR_CONDITION|EXPIRED|LABEL_OR_EVIDENCE_MISSING|MANUFACTURER_VARIATION|OTHER_REJECTION`，否则原因 null。拒收和暂收都消耗同源累计 approved arrival 计划额度，短交保留余量；实际超额 422 整交易无新确认或批次，不自动补货、不改 PO、不另建余额。不同 SKU/单位不混加头合计。非即时拒量始终 TEMP_CUSTODY，不是可售库存或已确权。
- `receipt_arrival_event` 连续正 int32 headerVersion，contentVersion 仅新内容 +1，状态 CREATE→DRAFT，REVISED DRAFT→DRAFT，SUBMIT DRAFT→SUBMITTED，独立 APPROVE→APPROVED 或 `REVIEW_RETURN`→DRAFT。退回理由固定 `SOURCE_OR_QUANTITY|IDENTITY_OR_DATE|DUPLICATE_OR_WRONG_OBSERVATION|OTHER_REVIEW`，不是物理拒收数量。APPROVED 不撤改删；修订、事件、命令真实复合延迟FK及封存、禁止物理改删/替换，防孤儿/部分变更。
- `receipt_arrival_fact` 只在独立确认时逐当前已封 split 产生唯一真实事实，精确FK回已批准内容行和真实 APPROVE 事件。数量仅引用原不可变行，不复制余额；每个事实记录实际物理 lot 关联或 null、身份状态及到货时效期状态。相同真实源按稳定行顺序写 `receipt_source_guard.generation` 技术争用锚（无金额或数量），PG普通 SERIALIZABLE 真实写写争用+既有有界重试，SQLite 原 BEGIN IMMEDIATE；**所有真实累计只 SUM 不可变事实原行**，数据库新事实触发器以 approved-previous 比较避免越额度/溢出，不能直接 SQL 凭空确认/绕过、替换/删 guard。独立批准全量事实、真实来源技术锚、真实批次与事件/command/head 同事务，任何失败全回滚。正式D1来源禁止写任何 posting_event，原其他 foundation 和 PO 不动。

## 2. 物理批次唯一身份与资料引用

- `production_lot` 公司唯一 (org,manufacturer_id,sku_id,manufacturerBatchNo)，不以项目、供应渠道、报告种类、生产日拼接；同 org 真实 manufacturer/SKU 精确FK。原观察批号 trim+NFC，保大小写和字面，不猜；≤128 Unicode codepoints、拒 Cc/Cs；双方言真实 BINARY/等效确定性比较、底层 C0/DEL/实际固定出生来源约束，PG UTF8 额外 `normalize(...,NFC)=...`；SQLite 无原生 Unicode NFC 函数，API 规范化与 BINARY 语义是实际产品约束，不宣称任意 direct SQL 自动做 Unicode NFC。
- 原标签生产日/endDate/endBoundary 可明确未知 null，只合法 ISO 真实民用日；INCLUSIVE_DATE 含尾 +1（闰年精确及溢出拒）、EXCLUSIVE_DATE 排尾原日，保留原观察，不猜有效期或永久。真实生产晚于捕获日、exclusive≤生产日为不一致、不能 canonical；已过期但完整合法身份可 canonical 追溯，**绝不食品合格**。到货效期独立 UNKNOWN/INVALID/CURRENT_AT_ARRIVAL/EXPIRED_AT_ARRIVAL，以原捕获日判，非审核现在日期。
- 独立确认实际当前 Shanghai 审核日，实际同 org supplier/manufacturer ACTIVE、真实渠道有效期、project_supplier/project_sku/project 有效，真实计划明确厂家不可替换；计划厂为空则只认可实录真实有证链的厂家。身份优先：MANUFACTURER_UNKNOWN→VARIATION_REQUIRED→CHANNEL_UNVERIFIED→BATCH_UNKNOWN→DATE_UNKNOWN→DATE_INCONSISTENT→LOT_CONFLICT→IDENTIFIED。已有统一 lot 同真实键同生产日及规范截止唯一复用；不同日期或截止保本次观察 generic LOT_CONFLICT/null，不公开既有异项目原日期/项目/供方/数量、不新造批号/改旧。首 canonical 真实独立确认 fact 的准确延迟复合FK，无孤岛。处理实际 lot 唯一竞争只针对真实 PostgreSQL 指定同键唯一约束重新同交易规划、不吞其他错误或假409。
- `receipt_arrival_report_ref` 每版每 split 0–2 个明确 009 批次报告 type（INSPECTION_REPORT、CONFORMITY_CERTIFICATE，各最多1）。真实同 org/project/实际供方/厂家/SKU/NFC 批号/观察生产日/type 的实际指定 evidence_record/version 以及真实当时该指定版本最新非 DRAFT 事件 revision/state，错误/隐藏 DRAFT、非同范围一律404，不泄其他版本或证号。提交/独审重新查真实指定绑定及该版本实际最新非草稿状态、原绑定事件完整；后续撤销/过期仍保真实到货，**不是合格凭证、原记录不回写**。回传仅 recordId/version/type/recordedReviewState/physicalIntegrityNotRechecked:true/notFoodSafetyApproval:true；不是当前批准或文件完整性结论。无证号、issuer、附件 ID/hash/path、原件、另一项目数据，不增 008/009 下载或 evidence.read 权限；实际主体和批次政策、原件完整性/真实性及独立质量审核为 D2，未知不判合格。

## 3. 真实路由、权限、幂等及读模型

所有接口固定 `/api/v1/core/projects/:projectId/warehouses/:warehouseId`，默认 health-only；仅显式隔离真实 AuthSessions 且同库 01200 完成的服务。严格 query/body 白名单、UUID、分页默认20最大200、详情不可增 query；requestId/no-store、Web Origin/CSRF/JSON、Mini 独占 Bearer。401/403/私有404/409/422，服务器实际故障不伪成功。源和目标仓通过真实 typed 关系确认，不信 body/URL 自述角色/公司/价格/日期。无权限目录、authVersion 或会话代码变更。 总框架师定点批准本 D1 路线只有当前真实动作/项目仓已授权且已解析实际批准源后的两种固定 HTTP422：SOURCE_MISMATCH（来源与已批准计划不符，请先隔离待核；本次未登记）、ALLOWANCE_EXCEEDED（超出批准剩余到货额度，请隔离超量待核；本次未登记）。其余422通用；真实源缺失/越权/猜测/错误范围统一404，不返读取或数量细节，服务器真实DB故障不改码。此文案不是自动隔离或已经登记。

| 接口 | 行为 |
|---|---|
| GET /receipt-sources[/:poId] | 真实批准最新 PO 列表／具体源行；同项目仓真实授权过滤后 count/paging，0余量仍可查历史但不可新增。逐行真实 allowed/confirmedArrival/custody/rejected/remaining qtyE3、冻结 SKU/单位、供方/计划厂家/目标仓；无价。 |
| GET /receipts[/:receiptId] | 仅本已获权项目仓 typed receipt、原捕获、观察、审核/身份及实际已批准版本确认事实；各历史状态与当前状态分列。 |
| POST /receipts | poId、expectedApprovedContentVersion、observedSupplierId（可显式未知但不可记到错误源）与1–200 splits。 |
| GET /receipts/:receiptId/revisions[/:contentVersion] | 稳定 afterVersion 分页或指定不可变内容，当前审批信息明确 current...，非历史版事实。 |
| POST /receipts/:receiptId/revisions | expectedVersion、observedSupplierId、完整 splits、跨日必 OBSERVATION_CORRECTION。 |
| POST /receipts/:receiptId/submit、/approve、/review-return | expectedVersion，approve 仅资格变化时真实确认 acknowledgeRecorderEligibilityChanged:true，review-return 固定 reason。 |

split 白名单：sourceLineId、observedSkuId、baseUnitId/baseUnitVersion、arrivedBaseQtyE3、temporaryCustodyBaseQtyE3、immediateRejectedBaseQtyE3、rejectionReason、actualManufacturerId、batchNo、productionDate、endDate/endBoundary、reports[{type,recordId,version}]；修订可有当前稳定 splitId。原数据不复制价格。严格正向投影所有 D1 角色一律无金额、采购价、成本、毛利、财务或证件原件，即使 OWNER/FINANCE；原通用 legacy RECEIPT profile 不变，D1仅新增必需非价字段。

- `receipt.read` PROJECT_WAREHOUSE OWNER/FINANCE/PURCHASER/WAREHOUSE 固定真实同一 eligible role 的项目与仓授权（OWNER 同公司实际范围），不拼不同角色范围；OWNER 不能跨公司/凭空范围。WAREHOUSE `receipt.record` 本人真权限才可创建/修订/提交。独立异人 OWNER `receipt.approve` REVIEW；兼岗同人仍拒。经办目前失权仅**已经真实权限提交并封存**的历史观察，当前独立有权 OWNER 明示 acknowledgeRecorderEligibilityChanged 并再次由服务及DB核当前资格后安全确认原暂收/拒收，不变经办身份，事件存实际资格变化标识。失权本人无新写，未提交草稿不得由他人代提交/接管，不能核实时安全退回，例外不传给 D2/实际入账。
- `receipt_arrival_command` 命令同组织项目actor/operation/key，真实 scope、仓、操作/路径、规范原body/expectedVersion hash，精确历史回执只在当前真实授权范围重验后返原结果，不能因后来经办或母档变化使已实际决定失实或越权；异体409、CAS 单胜、固定事件与真实command互为约束。无孤儿、重复扣额度、直接过账，审计失败整事务回滚。

## 4. 兼容和真实验收

双方言 migration 精确 1–12 前缀；`throughFeatureConfiguration` 只到 01100，原 `throughPurchase` 默认 migrate 到精确011，重复不漂；新 throughFeatureConfiguration 默认 012。真实附件同schema恢复只接受完整精确 8/9/10/11/12 名称与 SQL checksum；8 原 V1、9–12 V2 同真实证据版本/附件 binding 与 FD 安全机制，不添加第二附件事实源。D1报告通过真实DB FK间接绑定 009 资料版。恢复仅对原件副本的完整性验证、非全数据库恢复；11→12拒schema差，12→12真实被报告引用原件校验。前11迁移原件、011固定36目录及三个已批准权限、旧会话/数据/金额/设计保持。

验收用真实 SQLite、CI专用 PostgreSQL 17.9 同专项（非模拟PG）：六角色 Web/Mini、同角色双范围/异公司、真实批准计划来源/无价、报告真实版本与隐藏拒、退回/实物拒收、同PO10→8(6暂2拒)→2、跨 handle 竞态及两来源公司 lot 竞态、日期/跨日可信时钟同实际 service、状态/失权例外、直接不可变/REPLACE/越额度/错误审批/误posting、审计故障回滚，再实际非空10→11旧OWNER失效及11→12精确升级与12→12带D1报告引用的原件恢复。纯候选单测只是域验收，不计作真实接口。原工作流/门禁不减：[示例] 数据无真实设备、公司政策、资金、生产或界面对稿。

**R2 定点（独审 P1）：** PostgreSQL 行级 UPDATE/DELETE 保护不足以覆盖 table-level 维护语义。仅未合并012 PG迁移增加固定拒绝函数和全部九张新表的 BEFORE TRUNCATE FOR EACH STATEMENT 保护（含报告引用叶表及技术generation），不改既有001–011、字段键/角色、资金/业务逻辑或 SQLite 迁移。真实非空隔离回归逐表确认维护误清操作拒绝，SQLite 核既有批量删除拒绝，逐行保留实际历史、原report引用、lot、来源累计及旧账。绝不在真实库执行维护试验。

D2另独立批准真实主体/批次材料合规政策、真实货权和独立质控，随后 OA-014-A 实际获权库存/成本/AP 一次性过账，之后 FEFO。不得用本 D1 的物理暂收或 009 的资料审核冒充实际合格或库存。
