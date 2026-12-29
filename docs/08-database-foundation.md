# 08｜数据库方言与过账底座 OA-010B
架构基线读取 main `295c5ccfc98aa02d90a4193838c0795d514dea7c`（包括 v1.1 与 design/v1）。范围：可复跑的 Prisma 7.10.1 schema/迁移引擎、SQLite WAL + PostgreSQL 17.9 独立历史，纯领域平账规则与内部测试用的封口写入。底层关键交易采用 Node24 内置 SQLite/pg 8.23.1 参数化驱动，直接表达短写事务、复合外键、BigInt 与 PostgreSQL 串行化；Prisma 在本包直接执行双方言 validate/deploy，SQL 手写 CHECK/延迟 FK/触发器是架构契约的一部分。后续普通 CRUD 如使用 Prisma Client，要另行生成双 schema 客户端及复测；本轮不假装已集成生产 ORM。

## 最小实体图与约束
- organization → project（org_id/id 复合），project → doc_header → doc_line（org_id/project_id/id 复合）。这些仅是来源与核算范围的技术锚点，无员工/客户/货品主数据功能、无真实组织信息、无真实权限。APPROVED 需制审不同；过账者必须再独立，version 防陈旧。身份真实性、角色授予、范围与资金授权由 OA-011 及业务模块补齐，当前绝无公开过账路由。
- doc_line → posting_event（org/source_line/event_kind/occurrence 唯一）；posting_event → journal_event → journal_line、idempotency、outbox。子表复合 FK 延迟到提交，先写 journal_line 再封口 journal_event，校验行数且借贷合计相等；posting_event 最后封口，必须具备已批准来源、独立操作者及三个子对象；直接孤儿、晚加行、不完整事件、非法精度和跨组织项目关系拒绝。金额为有符号 int64 存储，分录单侧正整数分，CNY，同项目平账；跨项目桥接、科目表、关账、真正的审批/业务过账、红冲、库存/AP/AR 等仍由以后模块实现。
- 元数据为 UUID、明确 ISO 业务日、UTC 时间字符串；基础交互采用 decimal-integer string 和 BigInt，拒绝浮点/负数/超额，检验累计金额；仅测试事件键 FOUNDATION_TEST 被内部函数接受。幂等键按组织/项目/操作者/操作/键关联规范化请求SHA-256；重放返回同ID/同时间，变更载荷或同源另键拒绝。后续身份模块须把身份从服务端会话导入，不能相信客户端 actor_id。
- 已封口的事件、分录、幂等及 outbox 禁改禁删；来源单及单行冻结。outbox 以后由独立投递/消费状态表承接，不触发真实收付。只作追加写，禁止把数据库管理员的绝对不可篡改当承诺。
- SQLite 每连接开启并核验 foreign_keys、recursive_triggers、WAL，设置 busy_timeout；历史唯一冲突显式 BEFORE INSERT/UPDATE 拦截 REPLACE，不仅依赖连接级 recursive_triggers；BEGIN IMMEDIATE + 有界重试，PostgreSQL SERIALIZABLE + 源行和表头锁 + 辅助事务封口锁；冲突后从已提交的 scoped digest 复用。一次事务内写入，无中间已记账状态；异常回滚。当前无生产路由，不能返回正式业务“已过账”。

## 迁移与测试
本包只提供隔离测试运行方式，不提供生产 URL 或自动初始化任何业务资料。[示例] 测试工厂随机生成唯一临时 SQLite 目录和 PostgreSQL 数据库（仅当前 runner 中指定 xph_oa_ci 的本地专用服务，显式 TEST_ONLY 标记），关闭后仅清理创建的副本；Prisma config 校验目标、拒绝 production 和任意路径/外网数据库。没有 seed 脚本，也不向真实库迁数。两套 migration.sql 各自记录 Prisma _prisma_migrations，并校验初版已应用迁移 SHA，复跑无新增数据。正式迁移命令、生产连接、备份恢复/切换另批；SQLite→PG 不能仅换 provider。

复跑（固定 Node/pnpm，冻结安装不运行生命周期脚本；只显式准备锁内固定 Prisma 迁移引擎）：
```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm run db:prepare
python3 scripts/check_architecture_docs.py
python3 scripts/check_design_v1.py
pnpm run typecheck
pnpm run lint
pnpm run test
pnpm run build
```
CI 另设真实 PostgreSQL 17.9 环境，专用 loopback fixture 映射端口，临时 trust 仅限一次性 CI 服务，无真实凭证；环境缺失则 `pnpm run test:db:postgres` 硬失败，不跳过。在同一 SHA 下两方言运行同一套迁移幂等、精度、跨项目、制审与版本、借贷、重复/并发、数据库硬约束、关闭 recursive_triggers 后仍拦冲突替换（PG ON CONFLICT UPDATE 同样拒绝）、异常回滚、不可变及旧库重迁测试。SQLite 本地回环与 CI；PG 如本机无服务只依据真实 CI，不称本地已跑。没有业务员登录、观麦、物理出纸、支付或产品 E2E。

下一步 OA-011 拆身份/RBAC及安全会话 PR；先补真实身份范围，未经授权不开放业务写入。备份恢复、正式开账、PG数据切换、UI均待相应模块及三门禁验证。
