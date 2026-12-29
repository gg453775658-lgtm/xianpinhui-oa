# OA-012-core-C1｜供应商与实际生产厂家、合法采购渠道（总框架师定点批准）

总框架师 gpt-6.2-astra · Ultra 正式批准、dot 项目经理转达，开发师A gpt-6.2-astra · Ultra 执行。基线 `ec7c6ca7c7837ec313855440b8d9aacd43ed6d8f`，实际核对132个 Git blob 和全部 docs/，最新双方言00500。依据 [数据模型](02-data-model.md)、[履约及质检](03-workflows.md)、[角色权限](09-core-role-permissions.md)、[安全会话](10-core-safe-session.md)、[客户主档](contract-change-OA-012-core-A.md)、[SKU单位](contract-change-OA-012-core-B.md)、[三线冻结](three-line-freeze.md)、[配送候选](delivery/oa-012a-price-candidate.md)、[智能人工确认](smart/oa-015c-b-human-review.md)、[设计v1/v2](design/README.md)。两方言仅追加 `20261230000600_core_supplier_manufacturer`，不改历史迁移001–005、现有权限/会话、旧账本、旧客户/SKU、依赖锁/CI及其他区/设计原件。厂家/渠道合法**不等于**任何报告/食安/真实SKU准入审核。不实现仓库、采购单、附件、资质报告实际表/流程、库存、财务、UI、真实账户或生产。

## 唯一主体档案及关系不变量

- `supplier`、`manufacturer` 分别为 org+独立UUID、分别org/code唯一、名字允许相同（同一法人既为供应商又为厂家也须两个明确定义的档案，不能靠名称、联系人、相似编码自动合并）；name trim/NFC Unicode≤120、status ACTIVE/INACTIVE、version 正 int64，id/org/code 不可更改，修改名称/状态 CAS。双方言最低统一拒 C0 U+0000–001F 与 DEL，PG额外保留 control 类，API NFC、Cc/Cs、严格长度；无联系人/电话/银行账号/税号/成本/合同/采购价/真实外部ID。
- `project_supplier(org,project,supplier,status,validFrom,validUntilExclusive,version)` 同公司复合FK、唯一关系、左闭右开有效期；仅真实已配置 BUSINESS/COMMON_POOL（公共备货，不是对客销售），OVERHEAD/未配置/外公司禁止。`supplier_manufacturer(org,supplier,manufacturer,status,validFrom,validUntilExclusive,version)` 同公司复合FK、多对多唯一关系。一个供货渠道可连接多个实际厂家，同一实际厂家也可有多个不同供货渠道，均单独显式登记、有效范围不从名称推测；没有渠道不自动代选厂家。这里不设厂家–SKU准入关系、缺资质不自动合格。普通选择按服务端可信 Asia/Shanghai 业务日取当前项目–供应商有效与供应商–厂家有效的交集；两个母档任意停用/未来/过期关系不能用于正常选择。已有父档停用保留全部关系且维护可读，关系可显式停；新绑定（任意state）以及更新后 ACTIVE 需要双方母档ACTIVE，恢复时先恢复母档再CAS关系；不级联删除、不绕过授权、不新增员工项目scope、不盲猜/迁移旧默认。数据库拒物理DELETE、冲突REPLACE、身份改变、跳跃初/更新版本、不合日期/范围/唯一性及异公司FK。
- 只增一个 `master.party.maintain` ORG OWNER，固定正向 `MASTER_PARTY_ADMIN`。项目供应商维护另需同一真实认证事务的 `master.project.maintain` AND `master.party.maintain`，历史维护视图保留可取得实际版本但不放宽普通选择。普通采购选择复用既有 `supplier.read` PROJECT（OWNER/PURCHASER 同角色真实项目范围），固定 SUPPLIER 投影新增双方实体和链限定字段；其他角色403/404按既有权限约定，采购员旧 `supplier.maintain`（项目范围）不是本 canonical 维护权限，不能修改供应商/厂家或项目、渠道关系。厂家只按已授权项目/供应商及其有效渠道读取，不允许全厂家目录。共同备货非销售，实际采购/销售分别以后校验各自业务授权及审批。00600只追加唯一Owner动作和映射，恢复原目录迁移保护并提升**实际拥有 OWNER**角色者 authVersion 同事务生效；其他非受影响员工（采购等）旧会话不因本次扩权被撤销。
- 所有写入强制 ASCII `Idempotency-Key` 1–128字符，hash含组织/操作者/op/路径ID/规范字段；真实认证和当前授权先复验，版本不符/重复编码/异载荷409，相同key相同内容只复用原回执，无重复事件或修改，详情另走GET；无实际PATCH变更422。专用 `party_master_audit_event`/`party_master_command` 只追加，固定 operation、同公司真实复合实体/关系FK、org/actor/requestId/UTC、类型、前后版本/状态/非PII字段mask；不保存名称、联系方式、任意文本、证据、金额、原始请求。真实失败回滚全部主档/关系、审计和命令，GET无审计/记账副作用。旧主档/SKU/安全审计和账本原边界不改。

## 隔离 HTTP 契约

前缀 `/api/v1/core/master`；仅显式隔离 fixtureAuth 注册，默认 health-only。Web Secure Cookie+同源 Origin/JSON/CSRF、Mini Bearer 独占且拒混通道、同事务现行身份/RBAC/范围，所有响应 requestId/no-store。固定正向白名单，详情拒额外query、列表 limit 1–200/default20 UUID after 稳定排序，授权过滤后统计 total，与游标无关。异常400无效请求、401未登录/撤销、403维护无权、404普通私有对象/无权/异公司/无有效链、409版本/唯一/幂等冲突、422业务日期/父状态/无变更。非owner无全公司维护目录或下述关系维护权限。

| 动词/路径 | 明确输入与响应 |
|---|---|
| GET /suppliers[/:id] | OWNER组织维护含停用。正向 id/orgId/supplierId/code/name/status/version。 |
| GET /manufacturers[/:id] | OWNER组织维护含停用。正向 id/orgId/manufacturerId/code/name/status/version。 |
| POST /suppliers 或 /manufacturers | code/name/status 必填，各自独立UUID创建。 |
| PATCH /suppliers/:id 或 /manufacturers/:id | expectedVersion/name?/status?，身份/编码不可变。 |
| GET /suppliers/:id/manufacturer-links[/:manufacturerId] | OWNER全维护含未生效/过期/停用，真实同公司供应商及厂家关系。厂家白名单+supplierId/channelStatus/channelVersion/channelValidFrom/channelValidUntilExclusive；取实际版本修复。不存在/异公司404。 |
| POST /suppliers/:id/manufacturer-links | manufacturerId/status/validFrom/validUntilExclusive。 |
| PATCH /suppliers/:id/manufacturer-links/:manufacturerId | expectedVersion/status?/validFrom?/validUntilExclusive?。 |
| GET /projects/:id/supplier-links[/:supplierId] | OWNER双权维护含父/关系停用与未来、过期，真实已配置BUSINESS/COMMON_POOL。供应商白名单+projectId/projectKind/linkStatus/linkVersion/linkValidFrom/linkValidUntilExclusive。 |
| POST /projects/:id/supplier-links | supplierId/status/validFrom/validUntilExclusive。 |
| PATCH /projects/:id/supplier-links/:supplierId | expectedVersion/status?/validFrom?/validUntilExclusive?。 |
| GET /projects/:projectId/suppliers[/:supplierId] | 普通真实 OWNER/PURCHASER 该项目有效供应商，固定供应商白名单及项目/有效关系字段。 |
| GET /projects/:projectId/suppliers/:supplierId/manufacturers[/:manufacturerId] | 普通真实获权且当前有效供应商渠道下的实际厂家；固定厂家白名单、supplierId/projectId/projectKind、project link及channel有效字段；同公司未建立对应渠道也不可读，供应商当前有效但尚无任何当前厂家则空列表，不能猜厂家。 |

所有命令回执固定 `{supplierId或null,manufacturerId或null,projectId或null,version,versionType,replayed,requestId}`；versionType SUPPLIER/MANUFACTURER/PROJECT_LINK/CHANNEL_LINK。无空假成功、无价格/报告合格标志、无联系方式、没有通用审计读写入口。

## 下游 OA-013 资质登记合同口径（仅设计说明；非本包实现/审批）

- 供应商是采购履约/应付往来主体，实际生产厂家是生产责任主体；同名或经销商提供材料均不能自动替换厂家。厂家资质（如食品生产许可证 SC、营业执照、其他适用证照）必须登记真实签发/适用主体与许可证范围、文件编号、签发机构、签发日期、有效起止日、版本与原附件引用；供应商主体证照单独核对真实主体，不能代替厂家证照。资料适用于何种商品/经营类型需业务与食品安全制度确认，不推定任何统一真实证件组合或示例即合规。
- 检验报告/产品合格证分开登记，要求实际厂家、真实 SKU/规格与生产批号/报告适用批次、签发机构/编号、报告日期与标签/采购到货时间、有效期、边界和对应证据版本，明确哪些证据仅主体范围、哪些精确绑定 SKU 或生产批；跨厂家同批号、同厂家不同批不借用报告。每个真实证据版本保留原文件哈希、对象引用、获取与采购登记人/时间；入期有效截止若源为含当日需明确保留再换算左闭右开截止。不能以文件上传、渠道已绑定、文档显示“ACTIVE”、凭空编号或AI判断代替实际合格。
- 采购登记、行政/有权复核人独立复核（不允许经办同人自审），审核记录版本、适用范围、结论及批准/撤销时间；过期/撤销/缺报告、错厂家/商品/批次、无法核时保留待补材料或隔离，**绝不可标合格或自动释放库存**。真实附件安全、受权读取、具体证照/检验报告、厂家–SKU/批次、阈值、复核、撤销及生产追溯由后续 OA-013 独立批准 PR 实现；无真实数据、无真实渠道调用。以后采购/验收行冻结所选主体与渠道版本、实际生产主体/批次和证据版本，保持原真实链，不重建旧账。

## 真实门禁及边界

双方言实际fresh 001–006，无默认资料，精确目录与唯一新增Owner动作；实际非空00500旧库有客户/关系/主档审计、SKU基础及替代版本/项目关系、超JS安全整数历史过账、六角色Web/Mini登录，005→006保持前五校验和及旧数据/账，重复迁移；OWNER两旧会话撤销、受影响版本+1，其他五角色及无角色版本不动，采购既有两会话仍可授权后以真实 HTTP 选SKU及精确换算，OWNER新登录可读；旧SKU测试两入口仅按架构师批准一行固定 `throughSku:true` 精确五号，旧suite体与断言、4→5旧fixture.migrate默认下一步、3→4与2→3不变，新throughSku→006独立测试，其他默认全量006。真实两供应商/同一厂家多渠道/同名不同主体、2组织同码、2项目/公共池/OVERHEAD/未配置/未来、供应商项目/合法渠道链普通范围、旧supplier.maintain不授权canonical、其他角色和混角/跨org拒绝、owner缺一动作回滚负例、历史GET用实际版本跨客户端恢复、两个handle CAS一胜及幂等失响应、正向DTO/分页/异常，数据库直接最低C0/DEL、合法中文、父状态/唯一/日期/身份/禁止删除/替换及实际审计失败回滚；所有资料 [示例] 独立夹具。保持旧144测试含20+2限流专项，新增专项随完整 SQLite/JS 与真实PG17.9无skip，type/lint/build、docs v1/v2、最终同SHA/base三门禁，绝不以静态或mock冒充实跑。

共享白名单：双方言 schema 与00600、隔离fixture前缀/双方旧SKU fresh入口各一行、role-catalog/authorization 一个动作和有限投影、db/index/独立core服务与路由注册、合同索引、party tests与现有真实PG入口；不改#14安全会话、旧迁移/旧suite、根依赖/锁/CI、设计或别区。U01–16仅补正规供应商/实际厂家/项目渠道先决条件；U17开关另包、U18–20条件后置、U21排除。观麦、AI、竞品评分、报价、质量准入、仓库库存采购验收均未实施，不写账，不接外部税控、资金、真实账号、生产发布或自行设计UI。
