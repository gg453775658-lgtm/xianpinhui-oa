# OA-014-A [core] 正式入库 / 成本层 / 应付原子封口
批准：总框架师 gpt-6.2-astra Ultra、PM 正式开工。基准 main `0959ddd8232f3c7de60896abe77e11d0c266a41c`，第14号 `20261230001400_core_goods_receipt_posting`，前13迁移、现有权限目录及已批准设计不变。此包只使用隔离fixture及标记[示例]的原单和政策；当前公司真实政策、合同成本、财务税口径、期限、入库设备仍待提供，不能默认。

## 1. 唯一来源与原子账
真实D2 APPROVED owned终态、精确approved eventVersion、真实D1 fact / approved PO source line / lot /项目仓 /供应方。只允许 `READY_OWNED_QUALIFIED` 或 `READY_OWNED_QUARANTINE`。D1暂收/立即拒收、D2未决/拒收均非货权入库。每次新GR真实唯一UUID及GR-UUID技术单号，对应新 `doc_header GOODS_RECEIPT` APPROVED v1和一真实 `doc_line`，真实D2 maker/Owner为原身份，不合成审批。POST只由实际当前 `stock.receive` PROJECT_WAREHOUSE的WAREHOUSE、同role同时覆盖真实项目和仓，且与D2 maker、final Owner不同；原WAREHOUSE/ADMIN/FINANCE/OWNER四人仍不同且真实当前有权。本包无隐含额外第五人约束，真实质控/财务另有同范围WAREHOUSE角色且符合独立性者可以入库。

请求带具体D2 approvalVersion、正qtyE3、当前该D2实际已postedQty的预期值。实际已封口的GR累积验证两级额度（D2 approved qty及同真实PO line批准baseQty）。`goods_receipt_source_guard`唯一同org/project/PO/contentVersion/line只是事务并发代际，无任何可写业务余额；PG普通Serializable写冲突可由现有重试重新规划，SQLite BEGIN IMMEDIATE。锁外I/O后若另一请求改变同PO累计起点，本次保守409，由调用方查真实余额再重试；不会读取旧金额入账。实际分次入库须新预期累计和新幂等键。同键同体真实同actor/同范围重授权后返回旧回执；异体409；当前权限撤销、资料缺失不得新入库。历史真结果不会因事后失效而重新扣量或消失。

一个真实发生同时写不可变 `goods_receipt`、`cost_layer`、`stock_move`（IN唯一）、`open_item`（AP唯一），同真实posting ID使用原 `journal_line`、`journal_event`、`idempotency`、`outbox`，最后插唯一 `posting_event GOODS_RECEIPT_POSTED` 全部封口，失败整个交易回滚。无第二journal、命令或余额；现有foundation函数仍只 FOUNDATION_TEST，不在本包调用。不准技术头/旧PO/D1绕成正式入账，数据库双言真实复合FK、约束、额度SUM、时序和同源完整封口验证保证一致性。新增历史表禁改删替换/PG清表；仅有typed GR时PG共享的doc_header/doc_line/posting_event/journal_event/journal_line/idempotency/outbox拒维护TRUNCATE，保持无GR的原技术夹具行为。只测试隔离合成库，不对真实库做维护操作。

## 2. 实时证据、资格与时间边界
完整真实D2同版明确批准策略仍当前，原D1独立确认、真实approved PO、actual project/warehouse/supplier/manufacturer channel/SKU/canonical lot仍合法、当前产品有效期、真实主体与批次最新有效材料/原任职/D2 quality及final真实slot结果、真实产权证明与成本明确；D2历史例外不自动继承，审批不代验食安。复用D2包内只读helper，实际短受权事务→锁外同库安全EvidenceFixtureStore FD逐件验证真实原件→短受权事务完整重验，要求同Shanghai民用日且最终ms>=首次ms，真实上游审批/文件事件不晚于当前可信server moment。实际文件丢损503、资格/当前策略/凭据变化为对应422/409等安全拒绝，绝不自动放行、降级或提升。原D2 QUARANTINE按原隔离决策入层（不自动转合格）；QUALIFIED也只是入库时批准桶，不是当前可售。真实公司政策和真证照没有就不能新过账。API和用户不可传自定义时钟；仅有效同库合成测试内部注入可信时钟。完整性检查不是鉴伪或监管认证。

## 3. 精确整数同源成本
冻结原批准行Q=baseQtyE3，G=含税分>0、N=未税分>0，T=G−N。原已post qty为q0，新q后q1≤Q。Gcum(x)=halfUp(G*x/Q), Ncum(x)=halfUp(N*Gcum(x)/G), Tcum=Gcum−Ncum。本次g/n/t为分别累计差；t≥0，同PO line不同批/不同D2共同口径，满Q回原G/N/T且少到/拒绝不会分走剩余全价；非浮点，无真实税率自动推断，实际中间用宽BigInt、PG exact NUMERIC div/mod、SQLite有界≤63轮正整数商余bit分解两次阶段（余和、余倍用D减法比较避免超int64，绝不使用REAL、最终type校验）。实际g=0或明确costBasis所选cost=0均422保持待入库，不冒充免费样品。库存层真实qty/lot/(stock project=原采购项目)/仓/基准单位/原实到日与入库日/金额、IN move严格同值；库存层与stock_bin只读派生实际layer/move，不另存可写数量，现无出库/盘点/释放/调拨/保留/FEFO。

GROSS明确策略：借应库存 INTERNAL INVENTORY_ASSET g，贷AP g；NET明确策略：借库存n，若t>0借内部待核 PURCHASE_TAX_CLEARING t，贷AP g，不宣称可抵扣或税务结论。全部正金额整分2/3行精确平账。AP唯一真实supplier、CNY、初始gross金额、OPEN原待支付，paid 0，仅由真实初始事实派生。到期真实条款未到，dueDate=NULL、UNCONFIRMED；不猜默认日期、不算逾期、不主动付钱/核销/发票。无红冲或更改已过账，后续独立批准。

## 4. API & 隔离默认
显式隔离fixtureAuth与同实际FD EvidenceStore，已迁14才有本业务。默认health-only，旧版fixture不得读/write不存在的表。项目仓路径 `/api/v1/core/projects/:projectId/warehouses/:warehouseId`:
- `/goods-receipt-sources[/:dispositionId]`：GET真实D2 approved owned历史候选，准确已post和剩余；`/goods-receipts[/:id]`：GET真实已过账、POST仅前述精确授权，入库回执无价。两种GET已存在 `receipt.disposition.read` true双范围，同project+warehouse才可读；固定非价投影，即便Owner也不从这两处得价格。不给当前可用声明。
- `/inventory-layers[/:id]`：GET真实IN的来源层，`inventory.read` true双范围，只有该实际授权Owner或Finance字段含成本分；仓库无金额，当前可售未评估、非监管认证。
- `/api/v1/core/projects/:projectId/payables[/:id]`：`payable.read` 项目scope的Owner/Finance，只有真实初始AP金额/供应方ID/到期未知/未付，不给仓资源许可、不返回合同、人员或原件信息。
所有固定白名单字段、ID规范、分页<=200、授权过滤后count、详情无额外query；requestId/no-store、WEB Origin与CSRF/JSON、MINI exclusive bearer，记录不泄露Token、文件实际路径、原件/报告私密内容。无新ACL/action/authVersion。

## 5. 升级与真实验收约束
原1–13 SQL与历史版本逐checksum保持；throughReceiptDisposition精确1–13，原throughReceiptArrival默认到13不漂，新throughReceiptDisposition→14。精确附件清单8..14实际已完成migration name与本机checksum；8仍V1、9–12 V2、13–14 V3直接产权引用算法不变（本包只间接引用，不创造第二附件绑定），同schema恢复、13↔14拒、保源不改。此仅隔离原件参考恢复测试，不是真实完整DB切换。合成金样A10×2/B10×3/C5×1（C真实[示例]合规策略允许缺批报告隔离且货权已审核）目标25单位/5500分/AP5500分，20合格历史桶/5隔离历史桶。实际双言真实请求、原账保全、无现金或税控，精确测试结果见实际CI与同SHA独立审查/tester。所有正常失败、竞争、权限、文件完整性、时钟和数学约束均按原真实状态拒绝/回滚。OA014-B真实可售判定、FEFO、预留和出库，OA017应付期限、核销等另审批；该包无前端设计或上线。

## R2 定点复审修复
同一真实批准PO源行累计分摊既取已封口且posting事件id/范围/kind/真实posted_at/business_day一致的SUM，也取实际MAX(posted_ms)/MAX(post_day)。首次与锁外最终真实可信时点不得早于任一真实前序（同毫秒可；无先单null不推断公司全局时钟），原初末同日/单调与历史精确回执优先不变。同D2和同PO异D2、同日1毫秒或跨Shanghai日回拨均不可按未来累计分摊；双方言源代际序列中最终封口也硬拒真实未来前序。库存固定最小正向标志 `notFoodSafetyCertification:true` 随原 `currentSellabilityNotEvaluated:true` 返回，真实Owner/Finance/Warehouse双端，成本原字段隔离不改。真实[示例]内部时钟、同源两处分及数据库硬封口专项验收，不更改机器时钟、不提供客户端时间入口。
