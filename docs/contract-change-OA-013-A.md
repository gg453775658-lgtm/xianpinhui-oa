# OA-013-A [core]｜安全原件附件地基（总框架师已批准）

基线 `ea841fb6028f0ade6a9a066d590dca812d04223a`，实际核对 149 个 Git blob、全 docs/ 与双方言001–007迁移，#16 已合并。总框架师 gpt-6.2-astra · Ultra 正式批准、dot PM 转达，开发师 A 同档执行。依据 [附件、安全与恢复](04-security-operations.md)、[数据模型](02-data-model.md)、[采购食安](03-workflows.md)、[RBAC](09-core-role-permissions.md)、[会话](10-core-safe-session.md)、[C1资质后续口径](contract-change-OA-012-core-C1.md)、[三区冻结](three-line-freeze.md)、[设计基线](design/README.md)。仅新增 `20261230000800_core_evidence_attachment`，不改已合并001–007、主档/账本、原会话认证/限流、根依赖锁/CI、原设计、delivery/smart。无真实资料、用户凭据、生产、云对象存储、外部OCR/杀毒、支付或税控。

## 真实原件不是合格证照

- `attachment` 不可变元数据：内部UUID、真实同公司配置项目（BUSINESS/COMMON_POOL，拒 OVERHEAD/未配置）、真实同公司上传者、服务端独立256-bit随机十六进制 objectKey、SHA256、真实正整数长度（8MiB技术上限）、固定 MIME PDF/JPEG/PNG、UTC毫秒、状态 **UNVERIFIED**。同内容不跨公司去重，不靠文件名/URL/客户端actor确定身份；无任何文件可据此放行或标合格。组织/项目/上传者复合FK、全局键唯一、禁止修改/删除/冲突替换（SQLite 含递归触发器关闭、PG 冲突更新）。`attachment_audit_event` 只追加，UPLOAD/STORED、DOWNLOAD/VERIFIED，真实attachment复合FK、实际actor/requestId/UTC、长度/MIME；每原件至多一上传审计。VERIFIED只指读取时的字节完整性，不是报告审核。上传命令回执 `attachment_command` 与审计同事务，actor/org/operation/key 唯一关联真实上传审计，hash包含固定类型和真实org/actor/project/bytesSHA/MIME/size；同键异载荷409，重放当前权复验、实际原件hash/size复验，无重复元数据/上传事件。数据库只保存正向结构和摘要，不保存原件、原名、任意备注、证号、路径或令牌。上传命令写入附件+审计+回执同事务，无任何资金/库存/质量写。
- 沿旧 `evidence.write` PROJECT PURCHASER 上传，真实同一获权采购角色在**当前有效**的实际项目才能上传。新增唯一动作 `evidence.attachment.read` PROJECT OWNER/PURCHASER：老板只能本公司现行真实项目，采购只能当前有本项目同角色授权且原件上传者等于本人。行政尚不能任意获取采购附件；OA-013-B 需按真实证照/报告版本和独立复核动作单独批准。财务/仓库/业务员、兼角借另一角色的项目授权、他项目/他人私件/跨公司/停用未来过期项目统一私有404；不改角色/项目授予。00800仅追加一动作两边并恢复目录保护，实际具有 OWNER 或 PURCHASER 任一角色者 authVersion 一次升1，其他角色及无角色旧会话不误撤。
- 每真实隔离fixture工厂创建物理独立随机0700私有文件根，多个DB fork共享**同一**有品牌适配器；不同数据库或恢复副本不能绑定彼此的文件根。仅 Linux 实验环境支持 O_NOFOLLOW/O_DIRECTORY/文件及目录 fsync，不支持平台拒绝。真实绑定由 AuthSessions 的内部只读判定核验，默认启动及仅 fixtureAuth 仍不注册附件路由，要求显式 `fixtureEvidence` 与真实DB匹配。服务端生成64hex对象键，不接收文件名路径外部URL；realpath/inode/所属uid/mode、O_EXCL+O_NOFOLLOW、普通文件及 nlink=1；拒软链/可疑硬链/非正规文件/跨根。文件权限0600，写入后 file fsync、dir fsync，按声明真实长度有界回读校验 SHA256；读前/后验证同一 inode/长度/时间/权限，拒缺失、改动及超长。每件上限8MiB、每根总64MiB/128个对象（暂存、未引用、失败孤儿亦累计），多句柄共享最多2个在途上传请求和2个正在文件写入；最多8个有界读取。合成/测试容量非生产承诺。无在线清理/覆盖/删除原件；失败可能留下未引用对象，不确定提交或并发竞争也不删。完全停止确认后的 fixture.close 仅清自己的物理根。
- PDF 头和 terminal startxref/EOF、PNG真实签名/IHDR、有界chunk及CRC、IEND、JPEG SOI/EOI、段与扫描 framing；严格声明MIME与验证格式匹配。只检查最小文件边界、不解码渲染、不运行、不执行宏/外链、不解析PDF脚本、不做AV/净化。不能宣称所有原件没有恶意内容或业务合格。禁止office/zip/SVG/HTML/可执行及外URL，声明MIME参数、编码压缩、原名 Content-Disposition 均拒。以后上线需另审杀毒、安全扫描/扫描状态、加密/密钥、对象持久化、隔离域与限额/超时、真实设备容量，不能让这些缺项默认为合格。

## 仅隔离HTTP契约

`/api/v1/core/projects/:projectId/evidence-attachments`：

| 动词/路径 | 契约 |
|---|---|
| POST （原始binary） | `Idempotency-Key` 1–128规范ASCII、Content-Type精确上述三种之一；Fastify独立封装的buffer parser，实际流式与Content-Length双界，先在onRequest校验真实授权/会话/RBAC/CSRF才接收/保存body，拒附加query，验证格式/长度/hash。结果 `{id,projectId,mime,byteLength,sha256,storedAt,status,replayed,requestId}`，长度canonical整数串，status UNVERIFIED。 |
| GET /:attachmentId | `{id,projectId,mime,byteLength,sha256,storedAt,status,requestId}` 固定正向投影，非实际文件下载，不写审计/账，无路径、actor/存储键、证号或自由文本，不接附加query、不开放目录/搜索。 |
| GET /:attachmentId/download | 第一次短事务授权取不可变引用→锁外实际回读hash/size→新短事务再验同一session、实际范围、相同元数据并添加成功下载审计→commit后才发送完整Buffer。强制 `application/octet-stream`、`Content-Disposition: attachment; filename="evidence-<uuid>.bin"`、nosniff、no-store，不inline、不支持HEAD、不分段/部分返回。错误/撤权/审计失败绝不发原件字节。 |

所有请求不信客户端组织/权限/范围/对象键，Web 写同源 Origin + Cookie 绑定 CSRF（raw binary 专用媒体替代 JSON，现有其他路由 parser不变），Mini 独占Bearer拒混通道/CSRF；每次请求生成requestId/no-store，401认证，403 CSRF/Origin，404私有对象或范围，400非法协议、415不支持MIME/边界，413超限，429并发，409幂等冲突、503实体完整性/IO拒绝；内部DB异常通用500，不暴露路径/原件/PII。上传时鉴权预检→格式校验→锁外独占写+fsync+实际回读→短事务重复真实授权、幂等、元数据/审计/回执→commit。若最终竞争已存在回执，核验胜出原件再次授权后才返回，不返回孤儿或额外成功元数据。读写操作遵照当前数据库事务提交顺序；晚发生的撤权不会改变已授权并完成的响应，未完成的文件IO须新事务重验。

## 隔离引用清单与复制验证（非 OA-021 整库备份）

只在两个已停止的测试fixture、明确 ISOLATED_TEST_ONLY 下执行，无HTTP、无真实数据/恢复切换。按DB短事务读取有界引用清单（真实entity、org/project/uploader、内部key、hash/长度/MIME、UTC、状态），schema迁移名/校验和、waterpoint为精确排序引用及schema摘要；静止根I/O冻结期间逐项读取实际字节验证。只读 reconcile 区分丢失ID、损坏或错误引用ID、未引用孤儿键，不删除、不把缺损当成功。恢复目标须是不同fixture/新空根，且其DB已具备完全相同引用与schema；比对源/目标/请求manifest的精确内容，再独占复制各**被引用**原件、文件/目录fsync和目标回读；不复制孤儿，完工再验源/目标DB水位及目标每项长度hash。错误/篡改/缺件/原地覆盖均拒，失败只影响独立副本并不替换源DB/根；孤儿只作离线核对。测试以合成引用集模拟另一已恢复DB，不是线上一致性DB快照、不代表全库恢复、RPO/RTO或真实验收，后续OA-021独立验证账/库存/角色/恢复切换。

## 范围与验收
共享批准：双方言schema/00800；fixture隔离绑定和新throughWarehouse准确007前缀，throughParty→007固定、throughWarehouse→008、旧前缀/升级完整不动；warehouse/party fresh各一处历史断言补00800并保留006/007，全 ACTION_CODES/关系及旧升级测试不弱化；role-catalog/authorization新增一个最小动作和投影，db/core独立附件服务和storage、最小index、session仅内部只读匹配、API独立route和fixture注册、测试真实PG入口、此合同及索引。旧初始化、新动作版本/撤权与实际真实两方言fresh8及非空007→008升级和重复迁移；旧历史/项目、客户、SKU单位、厂商/仓库、成员/高精度旧账不变，真实双端重登入后SKU换算/厂/仓读取。实际两像素合成PNG/JPEG/空PDF、六角色双端、他采购/跨公司/项目/父停用、混认证、同键并发/丢响应、锁外撤权、假MIME/截断/伪长度/超限/流式、I/O/审计事务故障、篡改/缺件/链接、直接DB硬约束、真实容量、清单/恢复复制。保留旧全部174 tests与20+2限流实跑、实际Postgres CI、typecheck/lint/build/架构和原设计门禁；同SHA CI＋独立Ultra只读审查与实测通过后允许合并。实际结果以日志为准，不预报通过数。

U01–16只增加附件/报告入件的安全先决条件；三区目录保持，smart.aiIntake 仍不可启用/不接模型与真实照片，不授其原件访问权限。下一 OA-013-B 证照/报告登记、主体/SKU/真实批次范围、版本有效期、独立审核/撤销及食品安全规则另单独契约、另迁移号，PO/验收/库存以后独立，设计到稿后另验收。本包**未实现资料审核、证照提醒、食安放行、采购或正式上线**。

## 定点复审修正（P1 根目录锚、P2 同一真实库绑定）

首个候选 `b527e852e90e825a6bf24baaab6bc2041241c708` 五CI绿（SQLite188、PostgreSQL17.9两次114、限流20+2），只读审查仍 REQUEST_CHANGES。总框架师 gpt-6.2-astra · Ultra 正式批准以下最小修正，旧SHA不可合。额外白名单只含 storage、fixture/connection内部绑定、该专项和此合同；00800及历史迁移、已批准API、认证/RBAC/业务交易、根锁/CI与其他区不动。

- Linux真实目录在 mint 时用 O_RDONLY|O_DIRECTORY|O_NOFOLLOW 打开并持有唯一FD；fstat与原root的lstat/realpath核对同一实际dev/ino/uid/0700（64位inode/dev用BigInt精确比较，不经Number），实际 `/proc/self/fd/<held-directory-fd>` 必须解析到同根。所有对象操作仅沿此已验证的持有目录FD锚和严格64hex单组件执行；不采用可变root路径进行文件创建、读、stat、枚举、恢复复制；不支持安全锚则失败，无路径回退。打开空文件后**写任何bytes前**，核实际文件FD与锚entry同inode、regular、uid、0600、nlink1和size0，根仍合格；使用持有目录FD同步、锁外实际回读。根重命名/替换拒绝，锚的inode不跳到替代目录；合法原根可能有未引用空文件，仍计容量、不在线删。实际读取同样于打开后、读取字节前及实际读取后核根与文件身份，不能外发成功审计/bytes。
- 忙碌 pending/readers/uploadRequests/offline 时 close 返回409，FD/store/fixture DB 保持原状态。实际静止close立即封闭身份、禁止重用/绑定；根失配不按替换路径删除，不递归陌生目录；只在持有锚内清理已生成flat单组件，最终同身份的空目录非递归移除。无法安全清理的隔离根保留并明确报失败，不误报成功；finally恰一次释放实际FD，不允许旧store在FD编号复用后继续访问，真实fixture自身DB独立清理。如根失配，后续人工只清理已核实隔离根，不涉及生产。
- 持有真实隔离datasource的唯一primary/cohort在连接内部私有登记，只能由实际primary派生同真实库fork；无路径/DSN或cohort值公开，不按客户端或伪对象建立。SQLite实际guard后单链接物理文件以canonical路径及精确dev/ino同时内部唯一登记、PG真实guard后专用loopback随机库注册；同真实库拒第二primary和重复store；store只由active主DB mint并自动绑定，真正同cohort尚未绑定fork才接受。两个真实fixture A/B、其真实fork/其它/伪/重复/关闭身份测试须拒跨绑并保持自身原件；应用仍按真实AuthSessions绑定检查。正常关闭后退休cohort；清除失败不将原datasource开放重mint。不改事务、登录/RBAC、原角色行为。
- 新增双方言真实合成双根切换测试：在真实异步I/O已发起、回调尚未继续时，仅在本测试持有的两个隔离根内替换位置；实际拒绝、替代根既有sentinel与目录内容不变、原根最多未引用空文件、不新增元数据/审计或发送bytes，恢复原根后真实正常上传/下载。真实忙close保持FD和绑定，静止根变化close明确未清理且旧FD消失/闭合store不能再读写或绑定，另一真实fixture数据和FD不变。保持首轮188/114与全部旧专项，不降低失败测试；新SHA重新独审/Ultra QA和五CI。不是攻击复现服务、真实路径、杀毒或正式生产许可。
