# OA-013-C [core]｜采购计划、不可变内容版本及独立审批

总框架师定点批准 `20261230001000_core_purchase_order`。在 00900 已合并、实际四套CI已通过的主干 `52849c39af7f56cd795afc0b1f2ca39e2279b943` 上开发；入库候选同步已完整批准的设计v2主干 `84e6b0772e8855ab39fe5646e30a941acafe1768`，原设计与新静态门禁字节不改。承接 OA-013-A/B、项目/供应商/厂家/SKU/单位/仓主档及原角色会话；**只采购计划及独立审批**，不做验收、实际生产批次、食安合格、收货权、实物库存、AP、货款、入账、税控、外部订单、配送、smart、生产、真实资料或UI。示例均为隔离 [示例]。

## 真实单据及历史不变量

- 正式计划唯一真实技术来源是既有 `doc_header`（类型 PURCHASE_ORDER）和稳定 `doc_line`，新 typed purchase_order 一对一，实际项目及maker复合FK。只 mint 新随机UUID，docNo='PO-'+UUID，属技术唯一编号而非真实企业商号规则。typed identity必须先于新的技术头插入，延迟复合FK严禁认领已存在旧技术头（即使无行）、跨公司或错误种类/经办人。旧未绑定单头不是本模块正式采购计划；旧通用单头与CSV保持原有最小字段。原001–009迁移原样保留，不影响旧 FOUNDATION_TEST 账。
- purchase_order_revision 是完整不可变内容快照，contentVersion自1连续，createdHeaderVersion关联实际CREATED/REVISED事件并延迟FK；每次成功内容修订才增1。purchase_order_revision_line按版本加真实doc_line技术锚、稳定lineId/lineNo、展示position 1..N。只允许复用当前内容实际有效锚；删除只是后续完整快照不包含该行，不能变更历史、跨单复用、复活已删除行或重复lineId。空/缺lineId由服务端mint新UUID及单调lineNo。新行先插该版本不可变行再插真实技术行（延迟FK），绑定实际org/project/header/id/line_no；旧锚、每版行及快照不可改删替换。快照封后不能附加行；DB核1..200行、真实父归属、位置连续、冻结主档值及版本、合计精确一致，初版不空。
- purchase_order_event 按单全生命周期 headerVersion（原doc_header int32）从1连续；CREATED NONE→DRAFT、REVISED DRAFT→DRAFT、SUBMIT DRAFT→SUBMITTED、APPROVE SUBMITTED→APPROVED、REJECT SUBMITTED→DRAFT。只有创建/修订生成新的contentVersion，审批/提交/拒绝锁定实际同一当前内容快照。事件表仅固定ID、actor/operation、前后状态、headerVersion/contentVersion、requestId/UTC、固定reason；无名称、价税、自由文本或原始payload。拒绝码 QUANTITY_OR_UNIT/PRICE_OR_TAX/SUPPLIER_OR_WAREHOUSE/PLAN_DATE/OTHER_REVIEW。实际APPROVED不可修改或撤销、删除、换审核人及补行；后续补单/关闭/红冲另包，不能通过旧技术写入。只有合法新增事件推进技术头version/status、approver；事件与不可变快照、真实命令回执互相精确FK、全交易CAS，防提交孤儿及直接状态篡改。SQLite显式拒绝冲突替换（不依赖recursive_triggers），PG真实约束/触发器及行锁。正式typed PO **绝非过账来源**：posting_event数据库门拒本PO的真实source_line，既有技术测试账不变。

## 当前有效主档、精确单位及价税

- 计划只允许实际当前有效 BUSINESS/COMMON_POOL 项目（公共池仅备货、非销售）；OVERHEAD、未配置、异公司拒绝。实际 project_supplier、project_warehouse、project_sku及可选 supplier_manufacturer 当前真实有效母档及关系，全部按服务端 Asia/Shanghai 业务日、左闭右开；计划交货日必须合法 ISO 且不早于当前业务日，过时草稿须真正修订后再提交，既非实收日期、不是库存事实。计划厂家可显式null，实际厂家与批次由后续验收确认；若选则必须实际合法供应渠道，不代表食安条件；不接009自动合格或批次事实。
- 冻结项目种类/名称/版、供应商/仓真实名称ID及各母档/项目关系版本，逐行 SKU名称ID/版本/关联版、单位身份名称/identityVersion/实际当前unitVersion、基础单位ID/名称/固定baseUnitVersion、不可变版本真正n/d，optional计划厂家名称ID/版本及渠道版。历史数据不跟随主档更名、换算新版重算；提交和批准重新查询当日有效链、真实冻结版本、经办资格、数量金额，当前仍有效但内容或版本已变化409，失效/越权私有404、实际日期/精度不合法422。必须修订并获新审批，不能静默覆盖冻结历史。
- 输入qtyE3为单位数量×1000的正int64 canonical串，purchasePriceE4为**按基础单位含税采购价（CNY×10000）**正int64，taxRateBps 为明确0..10000的canonical串（技术上界，不是默认或真实税法认定）。expectedUnitVersion严格实际当日版本，替代单位只按SKU冻结的原基础单位直接有理数换算；`[示例] 2.500箱×12=30.000kg`。以BigInt计算 `baseQtyE3=qtyE3*numerator/denominator` 必须整除且最终正int64。grossCents=halfUp(baseQtyE3*purchasePriceE4/100000)，netCents=halfUp(grossCents*10000/(10000+taxRateBps))，taxCents=gross-net；逐行gross>0，三项与合计检查 int64，合计逐行相加，不以单头总额再取整。`[示例] 30.000kg × ¥2.2500含税，13%示例输入：gross6750分，net5973分，tax777分`，不是实际税率建议。免费样品/零价另包。不使用JS浮点或截断单位、自动税率、自动采购成本。
- 真实数据库双方言额外验证整数数学：已约分单位率用整除和商等式证明qty/base转换，不作溢出乘积；gross以100000的商和余数拆项，仅在真实声明的gross足以界定各乘项时进行整数相乘，末端两个余数小于100000，half-up整余数明确；net以10000+bps为分母先商余拆分，乘10000有界；防SQLite浮点提升及PG BigInt乘积溢出。核逐行 gross=net+tax、sealed SUM，金额或倍率不符不能直接写入。不将DB时钟当真实业务日，日期/当前生效日由可信服务端权威核验。

## 真实权限及固定接口（只明确fixture）

既有权限目录不变、无新role/action/authVersion迁移或自动赋权。purchase.read PROJECT 仅 OWNER/FINANCE/PURCHASER 真项目范围；规划仓是计划所属信息，不等仓内库存权限，仓库/行政/业务员无正文及采购价，其他/越权/无真实业务项目均私有404。停用主档后的已登记计划在仍获权项目保留历史查阅。purchase.create 仅真实PURCHASER同项目且同一角色的 master.warehouse.read 真仓范围；创建/修订/提交均历史真实maker本人（修订旧+新仓均同角色），不拼其他角色，不允许离职后另一采购接管。purchase.approve 仅真实独立OWNER REVIEW、异经办，即使兼岗同人拒；首次approve还核原maker当前仍enabled、真实PURCHASER动作及实际项目/仓；reject在原母停用、旧maker离职时亦可记录安全决定。不授老板食安特批/真实库存。

默认 health-only，仅显式真fixtureAuth提供以下 API（真实旧1..9 fixture中缺010仅404）；固定前缀 `/api/v1/core/projects/:projectId/purchase-orders`。Web 同源Origin+JSON+绑定CSRF、Mini独占Bearer，requestId/no-store，详情拒额外query、明确合法UUID及整数串、白名单不信客户端org/actor/roles/price-derived字段/业务日。列表limit默认20/最高200、UUID after，实际同org/项目权限先验、同范围计数分页；历史afterVersion为canonical非负整数串，详情版为合法正串。无仓库实际验收API，无真实生产身份。

| 接口 | 输入 / 输出 |
|---|---|
| GET（list） | 真实typed PO最新快照摘要items,total；GET /:poId 固定最新内容含正向行快照。 |
| POST（create） | supplierId,warehouseId,plannedDeliveryDate,lines（1..200）。行skuId,unitId,expectedUnitVersion,qtyE3,purchasePriceE4,taxRateBps,expectedManufacturerId可空；创建不接受lineId，服务端mint。 |
| GET /:poId/revisions[/:contentVersion] | 不可变历史内容摘要列表及精确历史详情，字段isLatestContentVersion、createdHeaderVersion、contentVersion区分历史与当前，历史接口使用显式currentStatus/currentHeaderVersion（不是说历史内容已获批准）；详情的当前决定字段亦带current前缀。 |
| POST /:poId/revisions | 完整新内容加expectedVersion、可复用当前有效lineId，空/缺mint；旧+新仓实际授权。 |
| POST /:poId/submit、/approve、/reject | expectedVersion canonical正int32；reject固定reason必传。 |

授权后固定平面正向DTO，显式projectId、id,makerId,status,headerVersion,contentVersion,createdHeaderVersion,docNo、项目/供应/计划仓/计划日期/冻结版本与价税合计；计划目标仓投影用 `plannedWarehouseId`（不把它当通用 PROJECT grant 的仓资源 scope；输入仍warehouseId，所有写另行验证真实仓授权）。**定点批准**：当前详情lastEvent只实际最后typed事件固定枚举，lastRejectReason仅最后REJECT且DRAFT返回固定原因（修订/重提即null），approvedBy仅APPROVED且实际doc_header与同内容批准事件一致时的不透明同org员工UUID，其他null。历史详情仅显式currentLastEvent/currentLastRejectReason/currentApprovedBy与currentStatus/currentHeaderVersion（不把当前审核回填成旧快照事实），不返姓名/login/联系方式或跨项目审计。详情的每行固定投影（lineId,lineNo,position、真实冻结SKU/单位/版本/厂家及整数价税），不透传raw row或客户/工资/账号/库存/附件信息；notReceipt/notFoodSafetyApproval:true。列表只摘要，详情才给受限1..200行。既有通用单头/CSV仍输入原固定DTO，不因新增采购白名单暴露价格或此处计划字段。

Idempotency-Key ASCII规范org/project/真实actor/operation/key唯一，hash包括实际org/project/actor/path/op/expectedVersion/规范全部payload/reason；同键同体重验当前实际授权及该历史对象的关联仓范围、只回原事件和状态/版、不再写。历史修订回执核当时旧+新仓，当前首次写严格实际当前旧+新仓；已完成决定不因后来主档版本变化而重写或伪造新审批。异体409，实际竞争同键可信回执仅一次，异键CAS单胜；未知异常不伪409。固定回执 id,event,status,headerVersion,contentVersion,replayed,requestId。所有事件、快照、真实技术锚及命令同事务，失败回滚不留孤儿；GET不写业务记录/账。

## 迁移、原件兼容及验收

- 双言010仅新模型、技术锚精确复合唯一索引/typed守卫、DB index/fixture、PURCHASE平面投影范围必要扩充、独立core domain/route、API显式fixture注册、合同索引、批准的旧fresh历史验证/清单兼容及真实双方言专项入口；不改001–009、旧通用单头契约、角色目录/认证/存储FD/根CI依赖/其他区或设计。throughRegister固定前9，旧throughEvidence默认→9重复停9，throughRegister→10重复停10；所有更早前缀、8→9升级及前九hash不变。最新fresh历史精确10且保留原6/7/8/9位置，旧ACTION/role精确断言不删。
- referenceSnapshot仅追加本仓010真实migration_name/实际SQL checksum，精确8/9/10完整已完成且非rolledback清单。8仍原V1，9/10均V2真实version-attachment同owner绑定；源/目标/manifest schema完全相同，不接未知>=10，8↔8/9↔9/10↔10实测，9↔10等错schema拒，原件SHA/bytes/根/权限和既有绑定完整；仍只附件恢复，不是全库备份。原9非空迁移前实际证照登记、独立审批、授权真实原件下载、旧大整数技术账、主档和六角色Web/Mini会话真实保全；010不增grant不撤旧session。源、恢复目标隔离，旧资料均[示例]。
- 实测真实SQLite/PostgreSQL17.9 fresh10及非空009→010、准确checksum重迁、六角色双端及实际同项目/仓/兼岗/异公司权限/CSRF、可见范围计数/旧通用最小字段；实际0..10000明确税率/正数量及价/不可整除/溢出/半分/MAX边界、DB立即整数约束、计划版本更迭/失效/到期/原maker停用、新旧仓同时scope、独立批准/拒绝改稿、历史锚复用并禁止复活、同人审核拒、正向DTO、两真实DB句柄幂等/CAS并发/命令故障回滚/孤立历史FK、typed source误posting拒和旧账真实不变；完整原203回归、原#14 20+2、原件安全与全部新设计静态门禁。真实代码检查和独立Ultra审查及独立Ultra实测同SHA全绿后合并。尚无验收、实际物理批次统一冲突门、食安审核或FEFO/库存/AP/真实资金/真实用户资料/生产/UI。后续010→验收、物理批次、货权、FEFO分包。吸收U01–U07有关采购计划及主档真实版本前提，不自动下单/库存/食安/配送/AI，尚不实施。 

## R2 迁移命名定点闭环
原候选 `662ff74ab5d6fe494718682b1d7bd694fc3adc9c` 的真实PG CI因Prisma复合唯一约束默认长名截断冲突P1012（[原失败记录](https://github.com/gg453775658-lgtm/xianpinhui-oa/actions/runs/52646940190/job/162922433805)）未放行。01000双方言SQL与Prisma映射明确两个独立短名 `po_event_content_uk` 与 `po_event_actor_uk`；仅命名变化，不删/改键列、外键、触发器、约束或旧001–009迁移。原失败保留，双方言真实schema validate及所有旧/新测试、真实PG重新同SHA三门禁。
