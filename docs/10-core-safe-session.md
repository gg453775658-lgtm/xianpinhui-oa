# 10｜[core] OA-011B 安全会话地基（隔离环境）

依据 [批准契约](contract-change-OA-011B.md)、[角色权限](09-core-role-permissions.md)、[安全与运维](04-security-operations.md)、[冻结单](three-line-freeze.md)。本包是核心身份地基，不是员工公开注册或真机上线。数据库迁移双方言第三号已预约；默认 pnpm run start:api 仍只在 127.0.0.1 health-only，不提供生产服务、不自动建立凭据。Web、Mini HTTP 验收由显式随机隔离 fixture 工厂启动临时 loopback，测试密码/令牌只在当前测试进程和摘要库中存在，不进入 Git、日志或实际组织员工。

- 口令：Node成熟异步 scrypt v1（N=32768, r=8, p=3，随机16-byte盐、32-byte摘要，内存参数固定64 MiB上限），独立受控测试引导最少12 UTF-8字节，登入限256字节，未知或失效用户仍使用同等强度 dummy derivation；timingSafeEqual 比对摘要。昂贵派生在两段短事务之间，发会话前再核当前 org/user/enabled/版本/凭据摘要，防并发重置/撤权。只有测试 fixture 能显式生成/random 成员账号。无硬编码默认口令、无凭据管理HTTP。
- 登录限速：每帐号5次、IP30次、全局120次、5分钟固定窗口（次数含成功；到下一窗重新计数），同库各服务必须使用同一随机32-byte HMAC rate key；服务进程最多4个并发 scrypt。只存HMAC后的 bucket key，不把猜测用户名、IP 或口令写日志；服务不信 X-Forwarded-For，过窗清理，限流事件每耗尽 bucket/window 首次记一次，避免失败风暴不断生成审计。未知/口令错/停用统一401，限速429。正式参数须上线容量/代理可信链与密钥管理验收，禁止在生产改用 fixture。
- 会话：随机256位 opaque token，库只存 SHA256 digest；Web HttpOnly Secure SameSite=Strict host-only Cookie Path=/、单会话CSRF另外随机并仅存摘要，敏感写校验 Origin 与 JSON 和 CSRF cookie/header + DB摘要。Mini独占 Bearer，不回退到 Cookie；15分钟有效、8小时绝对期、每次显式轮换原子改摘要旧令牌立即拒绝。Web最大8小时，非滑动续期；登入建立新独立会话，正常退出注销该会话并清 Cookie。会话从 DB核 channel/撤销/有效时间/启用与 authVersion 后产生受模块签发的真实内部 principal；结构相同的外部对象不得进入授权。旧会话不因重启用或重新授予恢复。并发操作以数据库事务顺序为准，已经提交的撤销后新请求拒绝。
- 共用守卫：withReadSession / withWriteSession 将身份和真实对象范围查询置于同一个 DB 事务；后续写 API 仍必须检查业务批准、食安、版本、幂等与金额。读接口仅收合法单头查询参数，真正 SQL 先过滤 org/project/doc_type 再分页及计数。CSV范围同页（≤200）只输出固定白名单，文本转义防公式，版本规范整数；成功生成快照留安全事件。无真实附件、业务库存、现金、审批或正式授权接口。
- 安全审计：每次成功/拒绝登录、有限的限流事件、轮换、单会话注销和成功单头导出，保存 UUID request/event、公司、已验证主体（未验证 actor 为空）、导出范围、动作/结果/前后态、UTC时间。SQLite/PG只追加，冲突替换拒绝；OWNER 同公司按时间+ID游标分页，其他拒绝。无原始口令/token/CSRF/登录猜测/IP及自由文本，未知公司事件不对任何公司账号公开。数据库管理员仍不称绝对不可篡改。正式审计留存/过期会话记录清理、备份及恢复、真实账号管理/微信身份绑定另批授权实现。
- 用户三清单吸收：U01–U16 的共同安全身份与受权查询地基已就位，未实施具体订单/采购/仓储/财务/观麦、配送或AI；U17 模块注册开关由独立 core PR 推进、不能绕过 RBAC；U18–U20 条件能力后置，U21 排除。核心后端能独立验收不等 UI 补稿，完整双端上线仍须 Muse 批准设计、正式环境安全与设备/业务验收。

## 本轮实际验收入口
按固定 Node/pnpm 冻结安装，运行 pnpm run db:prepare、架构docs gate、design v1 gate、typecheck、lint、pnpm test（保留 #7 递归测试发现）、build；CI 实际 PG17.9 运行 pnpm run test:db:postgres，不能环境缺失后静默跳过。新 tests/core/session.test.mjs 与双方言共用测试，独立生成 [示例] 六种角色并真实回环请求各自登录、同通道 me、角色正反向决策、越权单头、CSRF、Mini旋转竞争/期限、撤权/口令变化、错误统一、限流并发、审计分页/硬约束、实际两旧迁移先部署有数据→同库升级第三笔及再次迁移，无虚构结果。原有历史不可变、金额/幂等、范围权限及设计原件测试不降低。审核员/测试员分别核对最终SHA后才合并。实跑证据见该 PR 和 CI：不将 HTTP 回环请求冒充浏览器 UI、微信绑定、真机、正式部署或完整供应链流程。
