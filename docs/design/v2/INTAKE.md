# v2 首批设计入库与实现映射

**approved-partial（第一批）**｜2026-12-30，设计来源 agy Gemini，经 Muse 审核并由项目负责人明确转交批准。此为视觉设计入库批准，不是产品、接口、权限或上线批准；仍须同 SHA 的 CI、只读审查、独立验收门禁。设计未实现，不声称截图或视觉对稿通过。本次独立共享入库与门禁由获总框架师 gpt-6.2-astra · Ultra 批准的开发师 B 同档执行。[三线协作冻结](../../three-line-freeze.md)、[三区路线](../../roadmap-zones-and-references.md) 和 [Muse补稿清单](../../muse-design-addendum.md) 的权限、数据与流程仍约束实现。

## 原包与完整性

- 文件名：`design-v2-partial.zip`
- ZIP SHA-256: `26717a39cc397248aa0db75c174a7d3d1496cfc0ae2593052d928cd6744afe80`
- ZIP 字节数: 40858；展开字节数: 143552；1 个目录项 + 6 个原件（5 HTML + 1 CSS）；原包 CRC 检查通过。
- [六原件 SHA-256](sources.sha256) 全部原字节入库；v2 的 tokens.css 与 v1 tokens 原字节相同。原 ZIP 不重复进仓，独立 QA 以授权原 ZIP 逐件复比；CI 使用批准原件的固定 SHA，不需要 ZIP 或真实数据。
- HTML 是 HTML5 静态原型，不是 XML 业务文件；本包没有 XML/Mediatype 实际业务载荷，Python 标准库只解析静态标记与相对引用、检查异常声明，不执行 HTML/CSS/JS、控件、网络或原型交互。原包含3页内联脚本，仅作静态设计参照。

## 逐页生效（仅五页）

原 [v1 页面映射](../v1/INTAKE.md) 十页及印刷规范不删、不替换；仅两张已交付 core 差分壳与三张 delivery 新页作为新增核准视觉范围。本次不是把整个 v1 升级为 v2，不将同包导航入口误认为对应页面已经有稿。


<!-- v2-page-map:start -->
| 区 | 页键 | 原件 | 工作包 | 生效范围 | 状态 |
|---|---|---|---|---|---|
| core | web-00 | [web-00-nav-dashboard.html](web-00-nav-dashboard.html) | OA-019 | v1 web-01 三区导航及跨区待办差分 | approved-partial |
| core | mini-00 | [mini-00-nav-roles.html](mini-00-nav-roles.html) | OA-020 | v1 mini-01 角色分区导航差分 | approved-partial |
| delivery | web-07 | [web-07-price-rules.html](web-07-price-rules.html) | OA-012A | 客户分级与价格规则 | approved-partial |
| delivery | web-08 | [web-08-proxy-order.html](web-08-proxy-order.html) | OA-015A | 内部代客订单草稿与来源 | approved-partial |
| delivery | web-09 | [web-09-demand-board.html](web-09-demand-board.html) | OA-013A | 已审批订单需求与采购缺口 | approved-partial |
<!-- v2-page-map:end -->

## 实现注意事项（原稿不改动）

- v1 旧版 web-01 与 mini-01 的工作台内容只按本批 **导航/跨区待办差分** 实施；未重设计原有采购验收/仓储/财务/项目页。两张壳不等于功能上线，也不替代 web-20 权限开关页面。
- web-07：合同、客户指导、分级、项目基础价与版本/复核必须等待授权服务、业务数据与价税政策；不把当前纯域候选或静态角色切换作真实可见权。web-08：内部普通草稿、来源映射与审核，智能常购/复购只引用获权的 smart 结果（未交付 web-21），无客户端自行建档、过账或外客门户。web-09：已批准剩余需求和原子供给差额，隔离不计可供，未到货不算实存；采购任务不是 AP/库存写入。
- web 壳的演示选择器/CSS/内联脚本只为视觉裁剪。mini-00 六个手机框展示的是老板/财务/仓库/司机/业务员/专项录单员 **示意视角**，不会改变现有系统固定六角色 OWNER/FINANCE/ADMIN/WAREHOUSE/PURCHASER/SALESPERSON；司机和录单员依服务端受权员工动作，不新增角色、不自动授权；行政/采购角色自身真实菜单及未画页面按框架与后续批准稿验收，不以缺图省略。角色/项目/仓范围、字段裁剪、功能开关/存量业务收尾的实现凭正式契约；不复制 HTML 假切换，不自动发货、签收、过账、退款、对客分享。
- 只借鉴合规功能结构，正式配送界面统一中性文案，保持历史 v1 原件供对稿；所有 [示例] 标识保留，真实客户/供应商/员工数据不写入样例。

## 未交付页（不等于导航已实现）


<!-- v2-not-delivered:start -->
| 区 | 页键 | 缺稿范围 | 状态 |
|---|---|---|---|
| core | web-30 / mini-05 | 员工登录 | NOT_DELIVERED |
| core | web-29 / mini-16 | 基础手工销售、发运及签拒 | NOT_DELIVERED |
| core | mini-06 | 独立扫码追溯 | NOT_DELIVERED |
| core | web-20 | 模块开关管理 | NOT_DELIVERED |
| delivery | web-10 / web-11 / web-12 | 分拣、配送路线与盘点，原稿仅占位 | NOT_DELIVERED |
| delivery | 其余补稿 | 尚无本批交付原件 | NOT_DELIVERED |
| smart | 全部独立智能工具页 | 导航示意不等于页面交付 | NOT_DELIVERED |
<!-- v2-not-delivered:end -->

## 已知静态引用例外（逐出现位置）

原包以外层 `design-v2/` 与同级 `design-v1/` 为相对目录约定，仓库原件实际为 `docs/design/v2/` 和 `docs/design/v1/`。为保持原稿哈希，39 处旧相对引用不重写；其映射目标真实存在且原 v1 门禁保持。旧的原始 href 在仓库的实际原相对路径仍不成立；不创建 `design-v1/` 复制目录，不宣称原型链接已经可用。18 处 web-10/11/12 引用仅指尚未交付的未来页。mini-00 13 个 href 片段没有对应 id，只是静态导航视觉占位；已实际定位的其他2个页内和3个跨页 fragment 目标存在，静态存在不表示交互已实现。下表逐出现列出原位置（行、列均1起）、原始引用、解释后目标/状态及分类，未列的缺失或外部引用均阻断。脚本严格检查 109 处静态资源/链接属性，其中70处为允许且显式登记的未解决/预期差异，不执行原型脚本、表单，不替换 v1 门禁；额外文件、缺映射、未知链接、丢原件或 SHA 变化必须失败。详见 [独立v2门禁](../../../scripts/check_design_v2_partial.py)。


<!-- v2-reference-exceptions:start -->
| 原件 | 行:列（从1起） | 原相对引用 | 解释目标／状态 | 分类 |
|---|---|---|---|---|
| `mini-00-nav-roles.html` | 52:7 | `./web-10-picking.html` | `NOT_DELIVERED` | future-page |
| `mini-00-nav-roles.html` | 53:7 | `./web-11-route-delivery.html` | `NOT_DELIVERED` | future-page |
| `mini-00-nav-roles.html` | 54:7 | `./web-12-stock-alert-count.html` | `NOT_DELIVERED` | future-page |
| `mini-00-nav-roles.html` | 56:7 | `../design-v1/mini-01-home.html` | `../v1/mini-01-home.html` | legacy-v1-path |
| `mini-00-nav-roles.html` | 92:15 | `../design-v1/mini-04-project.html` | `../v1/mini-04-project.html` | legacy-v1-path |
| `mini-00-nav-roles.html` | 93:15 | `../design-v1/mini-03-stockout-scan.html` | `../v1/mini-03-stockout-scan.html` | legacy-v1-path |
| `mini-00-nav-roles.html` | 100:11 | `#boss` | `NOT_IMPLEMENTED` | mini-fragment |
| `mini-00-nav-roles.html` | 101:11 | `../design-v1/mini-04-project.html` | `../v1/mini-04-project.html` | legacy-v1-path |
| `mini-00-nav-roles.html` | 102:11 | `#boss-dlv` | `NOT_IMPLEMENTED` | mini-fragment |
| `mini-00-nav-roles.html` | 103:11 | `#boss-ai` | `NOT_IMPLEMENTED` | mini-fragment |
| `mini-00-nav-roles.html` | 132:15 | `../design-v1/mini-04-project.html` | `../v1/mini-04-project.html` | legacy-v1-path |
| `mini-00-nav-roles.html` | 145:11 | `#fin` | `NOT_IMPLEMENTED` | mini-fragment |
| `mini-00-nav-roles.html` | 146:11 | `../design-v1/mini-04-project.html` | `../v1/mini-04-project.html` | legacy-v1-path |
| `mini-00-nav-roles.html` | 147:11 | `#fin-trace` | `NOT_IMPLEMENTED` | mini-fragment |
| `mini-00-nav-roles.html` | 183:15 | `../design-v1/mini-02-receipt-photo.html` | `../v1/mini-02-receipt-photo.html` | legacy-v1-path |
| `mini-00-nav-roles.html` | 184:15 | `../design-v1/mini-03-stockout-scan.html` | `../v1/mini-03-stockout-scan.html` | legacy-v1-path |
| `mini-00-nav-roles.html` | 192:11 | `#wh-pick` | `NOT_IMPLEMENTED` | mini-fragment |
| `mini-00-nav-roles.html` | 193:11 | `../design-v1/mini-02-receipt-photo.html` | `../v1/mini-02-receipt-photo.html` | legacy-v1-path |
| `mini-00-nav-roles.html` | 194:11 | `../design-v1/mini-03-stockout-scan.html` | `../v1/mini-03-stockout-scan.html` | legacy-v1-path |
| `mini-00-nav-roles.html` | 195:11 | `#wh-trace` | `NOT_IMPLEMENTED` | mini-fragment |
| `mini-00-nav-roles.html` | 243:11 | `#drv-route` | `NOT_IMPLEMENTED` | mini-fragment |
| `mini-00-nav-roles.html` | 244:11 | `#drv-sign` | `NOT_IMPLEMENTED` | mini-fragment |
| `mini-00-nav-roles.html` | 276:15 | `../design-v1/mini-04-project.html` | `../v1/mini-04-project.html` | legacy-v1-path |
| `mini-00-nav-roles.html` | 290:11 | `#sales-order` | `NOT_IMPLEMENTED` | mini-fragment |
| `mini-00-nav-roles.html` | 291:11 | `#sales-ai` | `NOT_IMPLEMENTED` | mini-fragment |
| `mini-00-nav-roles.html` | 292:11 | `../design-v1/mini-04-project.html` | `../v1/mini-04-project.html` | legacy-v1-path |
| `mini-00-nav-roles.html` | 336:11 | `#ai-capture` | `NOT_IMPLEMENTED` | mini-fragment |
| `mini-00-nav-roles.html` | 337:11 | `#ai-confirm` | `NOT_IMPLEMENTED` | mini-fragment |
| `web-00-nav-dashboard.html` | 63:13 | `../design-v1/web-02-purchase-receipt.html` | `../v1/web-02-purchase-receipt.html` | legacy-v1-path |
| `web-00-nav-dashboard.html` | 64:13 | `../design-v1/web-03-batch-stock.html` | `../v1/web-03-batch-stock.html` | legacy-v1-path |
| `web-00-nav-dashboard.html` | 65:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-00-nav-dashboard.html` | 66:13 | `../design-v1/web-05-finance-invoice.html` | `../v1/web-05-finance-invoice.html` | legacy-v1-path |
| `web-00-nav-dashboard.html` | 67:13 | `../design-v1/web-06-project-ledger.html` | `../v1/web-06-project-ledger.html` | legacy-v1-path |
| `web-00-nav-dashboard.html` | 77:15 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-00-nav-dashboard.html` | 81:15 | `./web-10-picking.html` | `NOT_DELIVERED` | future-page |
| `web-00-nav-dashboard.html` | 82:15 | `./web-11-route-delivery.html` | `NOT_DELIVERED` | future-page |
| `web-00-nav-dashboard.html` | 83:15 | `./web-12-stock-alert-count.html` | `NOT_DELIVERED` | future-page |
| `web-00-nav-dashboard.html` | 227:27 | `../design-v1/web-02-purchase-receipt.html` | `../v1/web-02-purchase-receipt.html` | legacy-v1-path |
| `web-00-nav-dashboard.html` | 245:27 | `./web-11-route-delivery.html` | `NOT_DELIVERED` | future-page |
| `web-00-nav-dashboard.html` | 254:27 | `./web-12-stock-alert-count.html` | `NOT_DELIVERED` | future-page |
| `web-00-nav-dashboard.html` | 272:27 | `../design-v1/web-03-batch-stock.html` | `../v1/web-03-batch-stock.html` | legacy-v1-path |
| `web-00-nav-dashboard.html` | 286:17 | `./web-12-stock-alert-count.html` | `NOT_DELIVERED` | future-page |
| `web-07-price-rules.html` | 29:13 | `../design-v1/web-02-purchase-receipt.html` | `../v1/web-02-purchase-receipt.html` | legacy-v1-path |
| `web-07-price-rules.html` | 30:13 | `../design-v1/web-03-batch-stock.html` | `../v1/web-03-batch-stock.html` | legacy-v1-path |
| `web-07-price-rules.html` | 31:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-07-price-rules.html` | 32:13 | `../design-v1/web-05-finance-invoice.html` | `../v1/web-05-finance-invoice.html` | legacy-v1-path |
| `web-07-price-rules.html` | 33:13 | `../design-v1/web-06-project-ledger.html` | `../v1/web-06-project-ledger.html` | legacy-v1-path |
| `web-07-price-rules.html` | 38:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-07-price-rules.html` | 42:13 | `./web-10-picking.html` | `NOT_DELIVERED` | future-page |
| `web-07-price-rules.html` | 43:13 | `./web-11-route-delivery.html` | `NOT_DELIVERED` | future-page |
| `web-07-price-rules.html` | 44:13 | `./web-12-stock-alert-count.html` | `NOT_DELIVERED` | future-page |
| `web-08-proxy-order.html` | 29:13 | `../design-v1/web-02-purchase-receipt.html` | `../v1/web-02-purchase-receipt.html` | legacy-v1-path |
| `web-08-proxy-order.html` | 30:13 | `../design-v1/web-03-batch-stock.html` | `../v1/web-03-batch-stock.html` | legacy-v1-path |
| `web-08-proxy-order.html` | 31:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-08-proxy-order.html` | 32:13 | `../design-v1/web-05-finance-invoice.html` | `../v1/web-05-finance-invoice.html` | legacy-v1-path |
| `web-08-proxy-order.html` | 33:13 | `../design-v1/web-06-project-ledger.html` | `../v1/web-06-project-ledger.html` | legacy-v1-path |
| `web-08-proxy-order.html` | 38:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-08-proxy-order.html` | 42:13 | `./web-10-picking.html` | `NOT_DELIVERED` | future-page |
| `web-08-proxy-order.html` | 43:13 | `./web-11-route-delivery.html` | `NOT_DELIVERED` | future-page |
| `web-08-proxy-order.html` | 44:13 | `./web-12-stock-alert-count.html` | `NOT_DELIVERED` | future-page |
| `web-09-demand-board.html` | 29:13 | `../design-v1/web-02-purchase-receipt.html` | `../v1/web-02-purchase-receipt.html` | legacy-v1-path |
| `web-09-demand-board.html` | 30:13 | `../design-v1/web-03-batch-stock.html` | `../v1/web-03-batch-stock.html` | legacy-v1-path |
| `web-09-demand-board.html` | 31:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-09-demand-board.html` | 32:13 | `../design-v1/web-05-finance-invoice.html` | `../v1/web-05-finance-invoice.html` | legacy-v1-path |
| `web-09-demand-board.html` | 33:13 | `../design-v1/web-06-project-ledger.html` | `../v1/web-06-project-ledger.html` | legacy-v1-path |
| `web-09-demand-board.html` | 38:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-09-demand-board.html` | 42:13 | `./web-10-picking.html` | `NOT_DELIVERED` | future-page |
| `web-09-demand-board.html` | 43:13 | `./web-11-route-delivery.html` | `NOT_DELIVERED` | future-page |
| `web-09-demand-board.html` | 44:13 | `./web-12-stock-alert-count.html` | `NOT_DELIVERED` | future-page |
| `web-09-demand-board.html` | 255:15 | `../design-v1/web-02-purchase-receipt.html` | `../v1/web-02-purchase-receipt.html` | legacy-v1-path |
<!-- v2-reference-exceptions:end -->

## 验收责任和边界

各相关页面领域/API先依既定工作包及三门禁，UI 照这一版已生效的页面和差分实现；未交付的 core 必要稿仍由 Muse 派 agy 补，不依赖所有配送/智能增强才启动 core。实现后独立测试员提供产品 PR、最终 SHA、页面ID、设计 v2 首批版、视口（桌面或 375px 小程序）、实际角色、交互/错误/弱网状态与截图，Muse 转 agy 对稿；静态检验和原包哈希不能代替上述实际场景、双端/真机或实体打印验收。本入库不执行视觉原型，不部署、发布、接真实账号、资金或税控；本批无业务代码或迁移号。
