# 026/027/028 complement: final-only continuous actual UI acceptance

**开发定义，未实跑。** 026/027/028 按 e046d97b8f0e793827bef56c06e1ff257798c65f / tree 9f46973f344091cb7cdc3eb35db06941f35d755f 的真实页面编写；本增量父提交为实际029 09929c68a613d70ece2ccd3e8b6e1a610866aee8 / tree 8ba25a3a864ebdb0579c15afecdf6a66f3a8367a。本新增入口不替代任何 SQLite/PG 最终真实测试、C-B6a 恢复演练、既有 six-role、quality-flow、打印、签拒、授权或文本录单/价格流程，也不注册额外 CI job。仅为最终成品阶段一次补测实际已开发页面。没有修改任何产品代码或已有测试/脚本。

## 最终统一运行命令（未执行）

从已完成统一成品编译的仓库根执行。沿用现有 Node/Python/Playwright/Chromium 和 isolated fixture 运行条件。使用已授权的本地示例证据输出目录；程序只会在目录中新建唯一 `next-candidate-...` 子目录，不覆盖旧截图。不得连接生产、真数据或外部网络；下列占位为实际批准的本地目录：

```sh
XPH_UI_FIXTURE=ISOLATED_TEST_ONLY XPH_UI_SCREEN_DIR=/approved/local/example-ui-evidence node tests/ui/next-candidate-browser-native.mjs
```

如最终轮同时验收已批准的本机 PaddleOCR 真识别（需现有本地 Provider 与模型配置齐全、不要启用云端或计费），设置 `OA_FINAL_REQUIRE_PADDLE=1`；这将要求 Web/Native 的实际 initial provider 标识正确并有实际中文候选，不能用人工转写代替。其他情形报告实际已读取的 provider；人工转写生成草稿不等于 OCR 已通过。按原工具链可使用现有 `XPH_CHROMIUM` 本地浏览器路径配置。

## 实际运行时按序检查

1. 同一新建合成 SQLite，已有真实采购、报告/原件、确权服务仅用于造合格和隔离两层真实业务前置；无需再重复执行旧 UI 流程。应用使用真实 H.login 生成的角色会话。正常业务开关通过实际接口异人批准；只启用本测试范围文件/图片/正式报价，云功能保持 False。
2. Web Chromium：仓库隔离层实际复检登记，行政异人核证确认「复检通过、待独立放行（不可售）」；实物盘点由老板分派，仓库 Web 初盘为4，应存5。实际 POST 2xx 回执、保存真截图。
3. 原生 VM：实际已存在 `pages/recheck` callback 现场第二轮异常登记及异人继续隔离；`pages/inventory-count` 指派的独立复盘人实际自行实点4（不泄露初盘/快照数），仅本机保存及提交。模拟的只是系统 Page 宿主、wx 本地文件/存储和请求桥，每次业务请求仍真实进入同一 Fastify/SQLite；绝不生成小程序假截图或推断微信真机视觉、相机权限、真实设备通过。
4. Web：老板核对同一任务差异-1；行政真实证照待审和7天内临期（实际失效日5天）的过滤与原档案打开；老板真实供应商统计（2份确认到货 / 1合格 / 1获批隔离）打开实际原到货单。截图实际浏览器渲染。
5. Web 两种入口：真实合成 UTF-8 CSV 原件、已保存的示例 PNG 图片，原件候选→逐行人工核对/转写→系统正式报价CSV 8.00元（不采用CSV估价）；真实中文示例原图完整抄录标题、米粉12箱（按既有版本12kg/箱×4元/kg）及胡萝卜8公斤（3元/kg），两行商品合计600.00元→确认只入普通草稿、无审批/发运/账务。保存原件候选及实际草稿回执截图。
6. 原生 VM：同一项目的真实 Page 选择示例 PNG，实际捕获候选、人工转写、商品和单位确认、系统报价、人工确认到另一个正式草稿。全流程实际 HTTP；只报告实际恢复后的回执和 provider。
7. 最终对真实 API 及实际 DB 核对：两条复检终态均不可售，隔离资格原样；盘点差异-1000 e3；整个补测 3张互异正式 DRAFT，来源为 DELIVERY_FILE/SMART_IMAGE；原仓、成本、往来、发运、预占、账目全表摘要/数量均未改变。只有实际所有阶段成功才生成 `VERIFIED_UI_SUPPLEMENT_ONLY`。失败落 `INCOMPLETE` 提供真实停止阶段和已有的实际截图/回执，不标记最终总体 PASS。

Web 阶段 `web-phase-A.json` / `web-phase-B.json` 保存真实已捕获的精简 POST 回执、截图名称；`native-*-receipts.json` 保存真实已捕获的 Page HTTP 回执；`acceptance-summary.json` 汇总实际 PNG SHA256、原事实对比及 Draft。不记录会话 Cookie、密码、Token 或原件字节。

**覆盖限制：**当前真实产品原生有隔离复检、盲盘和图片录单 Page，但没有同等原生证照待办/供应商统计/CSV 界面，分别只验 Web，不冒称 native 功能已实现。原生 VM 不是微信真机验收、视觉对稿或拍照。029已另加独立短段，见下。真实物理打印、跨端真机、最终完整安全/资金检查仍由最终成品验收完成。

## 029 独立补验入口（同一最终版本、独立新合成库，未执行）

```sh
XPH_UI_FIXTURE=ISOLATED_TEST_ONLY XPH_UI_SCREEN_DIR=/approved/local/example-ui-evidence node tests/ui/next-candidate-fulfillment.mjs
```

- 通过真实既有业务前置生成一份真实已确认的预占；正式启用 delivery.pick 和 delivery.dispatch 均走原独立批准接口。老板 Web 指定仓管创建任务；原生真实 Page 操作录10kg实拣、本机暂存与软件标签预览；不同仓管 Web 查装箱软件标签和明确未发硬件、作独立复核。全库受保护原始账/库存/发运摘要不变。
- 随后通过已有原 Core 正常 HTTP 服务执行实际发运10kg（旧核心出库UI不重复测试）。Web 从该任务唯一真实待关联来源选原发运，实际回执 DISPATCH_LINKED；建立含确切原发运ID与授权仓管的内部配送任务。实际库存/账务摘要在内部关联与安排前后相等。
- 原生真实 fulfillment Page 按实际已发站点触发「打开原签收单」导航，VM 读取实际产生的路径与 projectId/warehouseId/dispatchId，并用原有 sign Page 完整回调录入实际签收6kg、真实业务审批与财务过账由既有合成fixture的普通授权HTTP独立进行。原生配送 Page 从真实剩余来源录拒收4kg，取得待独立核实回执，沿既有实际核心确认、原拒收待返仓、真实返仓验收及隔离过账流程。不是自动签拒、自动返钱或虚拟配送成功。
- 结束检查实际配送投影：实发10kg、已签6kg、已拒4kg、已返4kg，原实际签拒返仓已全部核清，在Web截图和原生VM真实回执中记录。Web只读摘要前后的原核心表不变。每个 Chromium 阶段实际截图 PNG 及 SHA256、精简真实HTTP回执与实际原Core回执均写新建 `fulfillment-029-...` 子目录；失败状态保持 INCOMPLETE，不冒称 PASS。
- 当前Web实际提供内部拣配/内部配送查看，原生具有拣货、独立复核能力、原单导航及拒收入口。实际安排/关联是Web任务，原生仅适用已有真实页面。实体打印、实机外观、驾驶/GPS/真实客户交付仍未验收，软件标签不冒称硬件送印。完整业务双库、权限/资金、其它既有验收仍保留。
