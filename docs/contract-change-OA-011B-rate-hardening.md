# OA-011B-R [core] 登录限流并发稳定性补强（隔离地基）

2026-12-30 总框架师 gpt-6.2-astra · Ultra 定点批准，经 PM 转达。依据 [三线冻结单](three-line-freeze.md)、[安全会话批准契约](contract-change-OA-011B.md) 与 [安全会话地基](10-core-safe-session.md)，从 `a0f60831cbc4e671f8ec5bfa6cb3deb4ba2ebf48` 的实际主干文件起步。单独 core PR，不占数据库迁移号、不改任何历史迁移、生产认证/真实账户、业务账、角色、授权范围、配送/智能、设计及根 CI/锁文件。旧 OA-011B 两个非阻塞后续事项（实例级并发派生描述与无效参数 HTTP 状态一致性）不混入本 PR。

## 原始证据与原因

[SMART #12 候选 push 实际 PostgreSQL 17.9 CI 原始失败](https://github.com/gg453775658-lgtm/xianpinhui-oa/actions/runs/52608655761/job/162792855976) 的六个并发隔离登录（两个服务、同一数据库与 HMAC key，每服务三请求；`tests/core/session-suite.mjs` 原共享测试第 294–298 行）触发 `40001 could not serialize access due to concurrent update`，定位登录 `#reserve` 预检与 `Database.#attempt`，未观察到实际 HTTP 500、实际账户或资金事故；原失败是直接服务 Promise 拒绝，非 smart 改动，也非 PG 未启动或测试被跳过。共享全局 bucket 每次更新，SERIALIZABLE 事务若在等待锁前已取得旧快照会序列化失败；仅靠现有五次重复和退避不能保证并发请求正常返回。此轮保留该原始失败记录，不通过反复刷相同 CI 或修改断言掩盖失败。

## 已批准最小契约

- `Database.loginRateTransaction(work)` 为**仅首次登录配额预检**的内部专用事务入口，没有通用隔离级别参数、不接受锁键参数、不暴露 HTTP。PG 使用 READ COMMITTED，BEGIN 后 `SET LOCAL lock_timeout='5s'`，再获取固定数据库级命名空间的 transaction-scoped advisory lock（同数据库所有 handles/进程共用，事务 COMMIT/ROLLBACK 自动释放；不使用会话级锁），取得锁以后才读服务器时间计算窗口、清理过旧 bucket、执行原有 GLOBAL→IP→ACCOUNT 条件原子 upsert 与首次限流审计并读凭据快照。SQLite 保持连接写事务 BEGIN IMMEDIATE 及原每 handle 队列；不改通用重试策略。真实数据库/锁故障仍按原错误边界传播，绝不伪成 401 / 429、成功或发证。
- 5分钟固定窗口、GLOBAL 120 / IP 30 / ACCOUNT 5、每实例内存派生并发上限及原有前序 bucket 已扣的语义不变；同窗只有真正达到对应阈值且 `reported=0` 的 bucket 可首次标记及写 `LOGIN_LIMITED`。若旧窗迟到请求遇到较新的 row，仍拒绝但不能把更新窗错误标记为已审计。更新窗计数重置行为和保留上一窗而清理更旧桶不变。无原始账号猜测、IP、口令、token 记入审计。
- 真实 scrypt 仍在两段事务之间完成；第二段发证（重查启用、authVersion、凭据摘要和身份）以及普通事务、RBAC、库存、账、主档仍走 `Database.transaction`，PG 保持 SERIALIZABLE；同一主档/资金边界不降级。Web Cookie/CSRF、Mini Bearer/旋转、审计及 HTTP 一般语义均不变。PG 锁超时之后 rollback 自动释放，没有通过提高全局重试或提前进程 cap 拒绝掩盖竞争。

## 真实回归门禁（[示例]，隔离环境）

1. 保留原直接服务并发测试；新固定 20 轮、每轮新随机独立实际迁移的 fixture，两 db handles / 两 services 同 HMAC 各发三请求；逐轮恰好五个 invalid 与一个 limited（不得因 40001 拒绝或其他未处理故障），按每个 requestId 检查 5 条 LOGIN_REJECTED、1 条 LOGIN_LIMITED、ACCOUNT 5/reported=1、GLOBAL/IP 各 6、零发证；同窗再次拒绝仅增加前序 GLOBAL/IP，审计计数不增。SQLite 与真实 PG 同样运行；每轮独立，固定执行总数，不循环至通过。
2. 另两轮新 fixture 启两个独立回环 HTTP app，同库、同 HMAC、三次 Web / 三次 Mini 登录，恰好 5×401 + 1×429，按 requestId 同步核对所有审计和计数，token/Cookie 均无，重复阻断无新增限流审计。
3. 测试同帐号不同 IP、不同帐号同 IP、不同帐号不同 IP 的共同 GLOBAL（在 IP/全局近阈值种入已耗配额并实跑最后允许和首次阻断），准确 120/30/5、保留前序收费、跨窗重置、旧窗不误标新窗、过旧 bucket 清理。实际数据库约束故障注入发生在真实有效凭据预检之后而事务提交之前，证明回滚不留下扣额/审计/发证、HTTP 500 非伪造401/429、恢复后实际正确凭据可发证。验证专用事务回滚及普通 PG `SHOW transaction_isolation` 仍 serializable / 专用 read committed；PG 持锁等待超时证明未提前取时钟且错误真实传播、释放后恢复；SQLite 保留相同业务语义及跨句柄回归。
4. 架构、v1/v2 设计、冻结安装、旧迁移/历史数据、权限/会话/主档、实际余额等原门禁不得降低。实际命令与 CI 记录随 PR 提交，独立审核/独立测试针对最后 SHA，同一 base 不漂移、三门禁全过才允许合并。回环或 fixture 登录不等于真实设备/正式上线。

允许的共享文件仅 `packages/db/src/connection.ts`、`packages/db/src/session.ts`、`tests/core/session-suite.mjs`、原双方言测试入口与本合同/最小索引；无 schema/migration/锁/根 CI变动。后续 SKU、业务、观麦、三区启用、AI/配送及 UI 均依既有档案另批，不引入真实渠道或真实数据。
