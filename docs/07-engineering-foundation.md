# 07｜工程底座 OA-010A

依据实际读取的架构基线 `54a807ced2de493ca64f311e49220ef2eb2aac7f` 下 docs/01、02、04、05。随后同步已验收设计基线 main `c168fba4313a16e13de21e71c8d84d16fecd8fc6`，读取 docs/design/README.md 与 v1/INTAKE.md；批准原件原样保留，新增校验同时运行，不改变页面及业务规则。本子包只负责 TypeScript、Fastify API 健康端点、共享契约、测试及 CI 地基，未完成整个 OA-010 工作包。OA-010B 单独增加 Prisma、SQLite/PG 方言迁移、隔离测试数据库及不可变事件/管理分录入口；OA-011 再实现六角色、会话和权限，禁止本子包伪造任何持久化、登录、ERP 过账或 UI。

## 固定工具链与工作区

- Node.js 24.24.0（同 .node-version、engines），pnpm 11.25.0（同 packageManager、engines）。
- TypeScript 5.9.3、Fastify 5.12.10、ESLint 10.17.0 + typescript-eslint 8.78.0（@eslint/js 10.0.1）；锁文件唯一且由 pnpm 生成，最低发布年龄 24 小时且严格，不列豁免，不允许冻结安装失败后退回非冻结安装。
- `apps/api` 和 `packages/contracts` 为真实工作区，独立 TS 构建输出；后续按 现有 docs/01 增加 `packages/domain`、Web/微信端应用，无批准设计稿不实现 UI。
- 所有示例应标 [示例]；本子包无演示 seed、DB 访问、生产口令或业务数据。启动仅回环地址，不读真实数据、不得用于部署。

## 本地重复执行（干净 checkout）

```sh
node --version
pnpm --version
pnpm install --frozen-lockfile --ignore-scripts
# OA-010B 增加，仅准备固定 Prisma 迁移引擎
pnpm run db:prepare
python3 scripts/check_architecture_docs.py
python3 scripts/check_design_v1.py
pnpm run typecheck
pnpm run lint
pnpm run test
pnpm run build
```

`pnpm run test` 先构建，再在编译产物上执行 Node 原生测试，包括 Fastify inject 与真实本地随机端口 HTTP；CI 最后再次执行 build。仅在本地测试可用 `pnpm run start:api` 启动已构建的健康端点（默认 127.0.0.1:8789），Ctrl+C 停止。禁止生产启动。任何 `HOST` 环境变量都不能扩大绑定范围。

## 验收契约

GET `/api/v1/health` 是进程存活证明，不是数据库或业务 readiness；响应 `status: ok, service: xianpinhui-oa-api, readiness: not-configured, requestId`。服务器生成 UUID 请求ID；其余业务路由未实现，不假装成功。只接受 canonical decimal-integer string 到 BigInt 有符号 int64 的传输规则，拒绝数字、浮点、指数、尾空格、非规范整数及溢出；非负业务量另有检查，暂不做金额分摊和过账，这些由后续模块增加。

三门禁按同一 SHA 独立完成：架构与设计门禁不删除；业务地基 CI 必须实际执行 frozen install、typecheck、lint、test 和 build；测试员从干净 checkout 复跑并报告真实结果，不能声称六角色、观麦、备份或实体设备已测试。合并前检查设计包版本与项目计划；角色、数据库、审批与会话的规格由 docs/02、04 约束。
