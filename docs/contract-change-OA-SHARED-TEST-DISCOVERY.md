# OA-SHARED-TEST-DISCOVERY｜三区测试统一发现

依据已合并冻结单 [three-line-freeze.md](three-line-freeze.md)（main `e7d479a166e8ccddcb2431ae89e51d57b82319b9`），经总框架师 gpt-6.2-astra · Ultra 明确批准、dot 项目经理派发独立共享 PR，由 B 开发师 gpt-6.2-astra · Ultra 实施。此包不包含任何具体 delivery/core/smart 业务实现；无迁移号。

现有 `pnpm test` 只发现 `tests/*.test.mjs`，会漏掉冻结单要求的 `tests/core/`、`tests/delivery/`、`tests/smart/` 专项。最小兼容改动：根 package.json 的 test 命令改为 `pnpm run build && node --test "tests/**/*.test.mjs"`。固定 Node24.24.0 原生文件 glob，保留引号，避免 shell 展开；不改工作流、PG 专项、锁文件、工具链及已有测试，不另设假成功路径、跳过或吞掉错误。

新增 `tests/test-discovery.test.mjs`：以独立随机临时目录和 process.execPath（固定参数、无shell）实际验证根测试、空/无分区、三分区和更深层测试逐一执行；故意失败的临时夹具返回非0且 TAP 证明确实执行，测试退出后一律清除该临时副本。不持久写入失败夹具，不使用真实资料、数据库或网络。任何 glob 兼容失败即阻塞本 PR。

同步要求：功能 PR 在本共享包三门禁合并后从最新 main 同步，并确认 CI 日志出现本区真实专项测试名；不能仅凭 CI 绿色声称分区测试已运行。仍须同最终 SHA 的 CI 全绿、只读审查 PASS 与独立测试实跑 PASS，且 core 优先队列串行合并。没有生产部署、真实支付或外部渠道。
