# OA-014-B [core] 当前库存资格快照与 FEFO 候选（仅只读）

总框架师 gpt-6.2-astra Ultra 三段正式冻结，PM在 #27 主干 `86b7b52e2cf6e51730722fbecb953acb15bf97b5` 四CI全绿后开工。恢复独立保全[未批准-本地预备-非发布]两份纯候选（原SHA256 61e3021738207a086314527cb817c4f7a45cc0fc1844ca6ebeed79f7e2bac5e2 / f0b6a0be900868ed13b1aecdfcbdd3c774d5d025eedf39cabd73a9cb971fe6c7），按正式合同调整扫描上限和返回语义并接真实只读服务。本包**没有DDL/01600**，前15真实迁移、schema、fixture、8–15 V1/V2/V3附件参考清单算法、历史老账/现权限目录/现14真实入库与声明、authVersion、core/扩展状态、原设计和旧测试不改。所有验收仅隔离[示例]。当前候选不代表真实可售、监管认证或出入库操作。

## 1. 真实范围、来源和当前时间

仅沿现 `inventory.read` 的真实同一role的OWNER/FINANCE/WAREHOUSE、实际org/project/warehouse grants；Owner亦须真实project_warehouse和project_sku关系，不拼角色或跨scope借量。真实BUSINESS或COMMON_POOL；公共池仅本池本仓内部检查，不借给BUSINESS，不可直接对客户销售。OVERHEAD、关系不存在、异公司/项目/仓、无当前权限统一私有404，未登录401。实际005冻结SKU基础单位ID/版本1、有实际1/1版本、当日有效才可参与；不得用替代单位、客户端输入lot/日期/资格/金额/组织。关系实际存在但后续停用/日期窗失效仍可同真实权限读历史层，返回无资格REVIEW_REQUIRED（历史隔离或过期的明确原因优先），不可分配。旧014历史读取照旧；当前客户具体最低保质期限未知，绝不推定。

从真实 `cost_layer` 范围起查，再核实际 `goods_receipt`、唯一对应 `stock_move IN`、`posting_event GOODS_RECEIPT_POSTED` 精确id/范围/occurrence/source/业务日/posted_at与实际不可变原事件，核stock_project=同采购项目、SKU/冻结基础单位/量/桶/日期、真实公司lot、原D1捕获日。反查同源已正式入库GR是否无层；任何结构缺损、不一致、非IN或未支持扣减不被默默省略成短缺，固定503。当前schema15只有IN和不可变层，实际入层qty就是本包用于建议的真实数量，不另存余额，也不创造可改变的第二真相。

历史QUARANTINE不参与本包，即使补证也不会自动提升。当前截止日不晚于真实Shanghai业务日 → EXPIRED；历史未知身份/未来事证、来源/政策/现行资料未核 → REVIEW_REQUIRED。历史QUALIFIED仍必须重新核实际当日project/warehouse/SKU/supplier/实际manufacturer渠道、真实公司批次、当期实际同版013批准策略及 minimumRemainingDays、真实原D1/D2/PO/GR因果及历史分别审批的4个真实异责身份和不可变实际绑定。**历史审批人离职不自动失质**：新增只读helper复用现D2 current/currentSource/quality/previousQuality/title，不调用或改动014-A新入库的实时人员资格/价格/审批写门。实际09原指定证照/报告身份的真实最新版本、实际最后APPROVED且有效、签发/原件/批准时点真实、原quality及final实际slot一致；当前证照变DRAFT/撤销/失效或政策变版返回通用REVIEW_REQUIRED，不泄最新隐藏草稿或具体材料/人/原件，不自动换新版本或从已上传推当前合格。真实原D2产权证明也核实际独立finance事件和同实际原件绑定。真实历史引用元数据缺损及实际被验证的原件不存在/坏字节/不可读503整次无候选，而不是短缺。监管与原件真伪仍非软件保证。

首次短真实会话 `withReadSession` 事务中查范围与真实完整集合、校实际历史和当前各材料，生成内部全部候选和真实descriptor；**不发任何SQL写操作或新增审计、业务/库存/账、缓存、幂等**，沿现fixture事务机制不改连接。随后实际同库安全FD store锁外逐件去重/串行readVerified，每件bytes不保留不回传，无外部服务。最终再短真实会话事务，完全重新授权/重查范围/完整候选集合/当前证照与策略/真实绑定、全部descriptor，比对完整稳定计划并要求同Shanghai日、final.ms≥first.ms；变化409需重查，当前会话/权限撤销401/404。真实旧批次过账或证据在未来不参与。该时点快照并非之后保证，不改机器时钟，没有HTTP时钟入口。

## 2. 精确候选与公开DTO

隔离fixtureAuth+实际同库fixtureEvidence，schema15才启用；默认health-only、旧schema14新route404，现旧库存API不改。GET-only，两端no-store/requestId、现Web会话及Mini独占Bearer。路径 `/api/v1/core/projects/:projectId/warehouses/:warehouseId`：
- `/inventory-layers/:id/eligibility` 无query：固定正向真实scope、SKU、lot、layer id、baseUnitId/baseUnitVersion、historicalBucket、quantityE3（真实已IN量）、productionDate、expiryExclusive、captureDay、checkedAtUTC/businessDay、eligibility=ELIGIBLE_FOR_CANDIDATE或INELIGIBLE，reason=null或QUARANTINE/EXPIRED/REVIEW_REQUIRED。真实当前角色即使财务/Owner也无成本/价/AP字段或报告/产权ID、人员、密钥、descriptor及他域。
- `/fefo-candidates/:skuId?qtyE3=...` 唯一canonical正int64基础量字符串。先真实范围及完整层查，最多200层，取+1识别超限。超限/无法完成全量扫描返回INCOMPLETE、allocations=[]、allocatedBaseQtyE3=null、shortageBaseQtyE3=null（不宣称短缺或用截断顺序）；逐层可用上一入口。完整按真实expiryExclusive→原D1 captureDay→实际costLayerId小写ASCII稳定顺序，纯候选精确BigInt逐层取min(实际量,需求余量)，不聚合成会超int64的总库存，返回requestedBaseQtyE3、allocatedBaseQtyE3、shortageBaseQtyE3和实际各layerId/lotId/baseQtyE3/日期/同scope，CANDIDATE_ONLY（需求全量建议）或INSUFFICIENT（当时符合的部分候选/缺口），同层一次。全部附固定 `snapshotOnly/notReservation/notDispatch/noNewPosting/customerShelfLifeNotEvaluated/notFoodSafetyCertification:true`；历史IN本身已post，绝不在本包新post。

400格式、422合法格式但数量不合规（0、超int64）、401会话、404私有范围、409二次复核变化、503实际原件/结构不可核。输出均实际grant最小正向投影，无成本或凭证字段。不做订单、预留、销售、出库、跨项目供货/转储、隔离释放、应付/付款、UI或生产部署。

## 3. 隔离验收和下一步
真实fresh15及非空14→15，实证原PO/D1/D2/GR/IN/AP/journal、真实原件产权引用和现G1会话失效影响原样；现真实15↔15 V3参考恢复仍同schema/同真实绑定/原件，FEFO读前后清单相同。新测试只[示例]真实 Web/Mini六角+混岗/越权/公共池；实际相同expiry与capture的不同lot稳定 tie，实际独立入库人与当前读取者边界，实际材料DRAFT/撤销/补证/策略换版/过期/坏文件/时钟回拨、锁外期间撤权与真实新同scope IN →409、严格200/201实际已sealed层及int64边界，读前后业务、安全审计、附件下载审计及资金账对比不变。旧附件恢复与旧全量不删改。双方言实际独立CI与审查/测试同SHA三门禁，真实运行结果以日志为准。下一步真实预留、客户最低剩余天数/销售订单、正式出库/在途与逆向按另外批准的合同，当前不得把候选当授权实际发货。

## R2 定点复审整改
历史封口元数据必须在任何正常隔离/过期/当前范围或策略早退**之前**完整核查。新增只读精确历史policy reader复用原readFields，不修改现head读取或写命令；核原D2真实指定历史获批版及实际当时生效时间、Q/final各真实完整slot与实际原ref/09正确历史事件/08元数据和原时间、原title确权finance事件/确认及实际descriptor、原hold一致。合法QUARANTINE当时缺批的check五字段全NULL允许没有ref；若真实曾选ref，核原版本、同scope及真实绑定，不借当前latest改历史，事后批准/撤销仍原样。真正历史元数据缺损/错绑定503整次无候选，而非假普通不合格或缺货；历史正确且当前不合格可正常返回原因，只有当前eligible才锁外读实际原件bytes。真实[示例]隔离adapter历史必需ref/check/title/原策略缺损和错绑定在隔离、过期、当前范围停用、换版均拒，合法隔离NULL及实际已有未当前批报告后续批准/撤销不误报，不写账或原表。

### R3 历史签审时点
013 策略在 D2 提交、质量、财务、最终批准及该层真实 GR 过账时必须仍有可能是当前批准版本。09 按单份材料实际 revision 前缀重核：严格早于签审的事件必须纳入、严格晚于必须排除，同毫秒跨表不推定先后。原已验证槽必须存在仍是最新版本且最后状态就是所封批准 revision 的切点；原有引用但全空的批次检查，只允许已非草稿且确有可能不再满足当时资格，真正迟到的批准、撤证、新草稿只影响其后，不倒改原账。08 原件始终仅对当前合格候选锁外真读。历史证据确定矛盾返回 503 整次无候选；若同一材料 revision 与时钟先后不协调以至没有可行时间切点，详情不列为合格，整份分配 INCOMPLETE、零条建议、已分/短缺均 null，不冒称实缺；无新 DDL、预占、写账。
