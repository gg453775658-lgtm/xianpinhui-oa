# OA-CI-BUDGET：验证作业的运行上限

## 范围

core/shared 基础设施变更，基线 `9f75fd7c7dbabd690d3b331df168aede636f7254`。只将 `.github/workflows/verify.yml` 中 `verify` 和 `postgres-equivalence` 两个作业的外层 `timeout-minutes` 从 15 改为 25。超时仍会取消作业，取消不算通过。本条不是系统响应时间、锁等待时间或单项测试时限。

## 依据

销售订单 PR #29 的 `07a49824d1da34c9a9cbde3e20de29566a252444` 上，PostgreSQL 作业在[首次运行](https://github.com/gg453775658-lgtm/xianpinhui-oa/actions/runs/52868192360/job/163666654756)与[同提交原样重跑](https://github.com/gg453775658-lgtm/xianpinhui-oa/actions/runs/52868192360/job/163674683157)均在原外层上限处取消，未形成完整通过结果。扩充的是现有标准 Ubuntu runner 的可运行时长，不增加执行器或并行作业，不变更账单或启用付费服务。实际消耗取决于运行时间，本变更不保证账户剩余额度。

## 验收与衔接

- 两个作业保留原名称、触发条件、权限和 runner；PostgreSQL 17.9、容器健康检查、所有命令、测试发现、断言、并发压力与业务时限不变。
- 本 PR 在同一 HEAD 通过全部 GitHub CI、独立只读审查与独立实跑后才能合并。不得因本地通过、重跑或已有提交通过而忽略取消项。
- 不变更 API、数据库、迁移、业务代码、测试、UI 或生产环境。#29 不并入此 PR；#29 随后同步最新 main，以新提交重新取得全部门禁证据。
