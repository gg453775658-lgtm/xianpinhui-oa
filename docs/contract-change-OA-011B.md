# OA-011B [core] 共享安全会话与内部读契约批准记录

总框架师 **gpt-6.2-astra · Ultra** 定点审查并批准（2026-12-30，项目经理转达，依 [三线冻结单](three-line-freeze.md)）。批准以 core 单独 PR 交付 fixture 隔离 auth + 单头读取/有界导出/归属公司安全审计，及双方言预约 `20261230000300_core_session`；不得借此启动功能开关注册、配送/智能、UI、正式 Web/微信认证、生产数据库、授权授予或业务写入。模型档位统一 Ultra。已读取合并后的 base `2ec9edf9bf7bf73f95e9aff1ea6adb383e864be5`（#5 冻结及 #7 共享递归测试发现）；旧SQL及设计原件不变。原合同为 [OA-011A](09-core-role-permissions.md)，本包收紧 AuthenticatedSubject 签发来源与使用方式、保留原权限目录动作和范围规则。

## 最小共享 HTTP 契约（仅显式隔离 fixture 开启）
所有路径在 /api/v1 下；成功 JSON 含服务端 requestId，CSV 及全部响应有 x-request-id、cache-control: no-store。额外请求字段不默默去除。真实主体来自服务端已校验会话，不能由客户端提交 actor、orgId、role、任意项目权限代替。Web cookie 通道与 Mini Bearer 通道互斥；未知身份、口令错、停用等统一 401，限流统一 429 不透露账户状态/限流维度；无效输入400/非 JSON 415，权限拒绝403，私有对象越权/不存在统一404，服务端错误不回显数据库、密码或原始输入。

| 路径/动词 | 输入及输出（均为最小授权数据） |
|---|---|
| POST auth/web/login | 同源精确 Origin + JSON orgCode/login/password（org/login max64，密码 UTF-8 ≤256 bytes，body ≤2KiB）；返回 expiresAt，Secure、HttpOnly、SameSite=Strict、host-only Path=/ session cookie、独立会话绑定 CSRF cookie；不返回 bearer JSON。 |
| POST auth/mini/login | 同样的员工口令 JSON，通过 fixture 已预置账号；拒绝 Web session/csrf cookie 与既有 Bearer，返回短期 accessToken/expiresAt，不设置 Web cookie。是本地员工登录契约，**不是微信换码/绑定/真机登录**。 |
| GET auth/web/me、auth/mini/me | 严格各自通道，返回当前 orgId/userId 和角色目录代码（不是授权通行令，所有命令仍按服务端实际范围判定）。 |
| POST auth/web/logout | 精确同源 Origin、JSON {}、session cookie + 本会话 CSRF cookie/header，服务端摘要比对，原子注销并清 Cookie。 |
| POST auth/mini/rotate、auth/mini/logout | JSON {}，独占有效 Bearer，无 Web Cookie/CSRF；原子替换当前摘要（轮换旧令牌立即作废），单次成功，或单会话撤销；轮换返回 accessToken/expiresAt。 |
| GET core/document-headers、core/document-headers/:id | 任一独占认证通道；列表 kind=PURCHASE_ORDER/SALES_ORDER、projectId、limit=1..200 默认20、after 单头 UUID；数据库先校验同公司/项目及对应动作，再过滤页与总数，返回 items/total（规范整数字符串）。详情服务端从真实单头解析归属，不信调用方自报范围，返回 item/统一404。仅已存在技术单头的读取契约，无采购/销售业务写、原价/成本/人员详情。 |
| GET core/document-headers/export | 与列表相同范围/页上限（不导出全库），同事务核验实际范围+快照及记录 DOCUMENT_HEADERS_EXPORTED 安全审计。固定 CSV 文件名 document-headers.csv、列 id/projectId/docNo/status/version、UTF-8文本安全引用，正向白名单；文本公式样式转安全字面，规范整数 version 按字段类型保留；无缓存，不返回成本/导出他项。 |
| GET core/security-audit | OWNER 且 `audit.company.read`，org 从验证会话，limit1..200+cursor 不透明分页，返回固定脱敏 items/nextCursor；游标不能扩大范围，其他角色/组织拒绝或仅自身授权切片。无用户名猜测、原始 Token/密码/CSRF/手机号/IP。 |

框架师明确拒绝：无论角色，不能启用实际授权或角色管理、业务过账写路线、真实员工/公开注册、微信官方换码/绑定、外部服务、真实资金税控或生产；默认 API 仍 health-only。fixture 服务仅能经随机密钥及明确隔离标志、实际fixture DB 构造（无生产 factory），hash 参数固定，不得默认激活。Web/Mini 写入需同一实际交易中的会话校验+RBAC，Web 写需 Origin+CSRF（业务操作守卫不得只查登录后把 actor 交给第二次事务）。不提供真实经营附件或财务导出。

## 数据与迁移兼容
双方言同一预约第三笔 `20261230000300_core_session` 新增 employee_credential、auth_session、login_rate_bucket、auth_audit_event 及索引/检查/只追加约束，旧迁移 SQL 和 checksum 不变；只有元数据表，不回填默认用户、口令、令牌或业务数据。已存在 RBAC 账号仍无密码，须受控引导后才有凭据；凭据重置、员工停用、更改已有范围使 authVersion 递增，旧会话无法恢复。安全日志同事务写固定事件、范围、requestId、前后态和UTC时点。真实环境保留策略/外部身份/恢复演练由对应后续批准模块实施。

验收要求：隔离新库、真实旧两迁移非空库→第三迁移、重放，前两 checksum/老角色关系和数据校验；六独立 [示例] 账号真实回环 HTTP，双方言均跑同测试；Web cookie 属性/CSRF/Origin/JSON，Mini 并发轮换一胜/重放/绝对期，角色撤权/停用/重置、默认拒绝/越权详情/汇总/CSV、同公司只读审计/脱敏/不可变/限流并发。CI/独审/独测三门禁针对同一最终SHA，非真机、不宣称上线。B/C 同享该认证与作用域契约但仍不得更改共享表或调用未实现业务写。U17 模块开关另一个独立 core PR。
