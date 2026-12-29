# 鲜品荟 OA 设计基线

当前生效设计：**v1 原十页与打印规范保持原样，叠加 v2 approved-partial（仅第一批五页）**。2026-12-30 项目负责人确认 agy Gemini 制作、Muse 审核批准；仅视觉准入。设计未实现，尚无业务截图/正式设备或视觉对稿。v2 不覆盖全部 v1，不改任何 v1 或 v2 原始文件，不提前新增未交稿 UI。

- [v1 入库及页面映射](v1/INTAKE.md)：审批来源、十页用途、五项执行默认、后续截图验收。
- [v1 设计方原始 README](v1/README.md)、[样式表](v1/tokens.css)、[双端 token 说明](v1/tokens.md)、[送货单打印规范](v1/print-spec.md)。
- [v2 第一批入库及逐页映射](v2/INTAKE.md)、[v2 原件校验清单](v2/sources.sha256)、[v2 样式表](v2/tokens.css)。原稿中旧目录相对引用及未实现页/锚点均记录在入库说明；**不是可用链接**，不得伪造路径或页面。
- 实施遵守 [授权与数据隔离](../04-security-operations.md)、[交付验收](../05-delivery-acceptance.md)、[三线冻结](../three-line-freeze.md)。原型角色展示不是登录或授权；司机、专项录单员仅为现有六角色内受派动作视角，不能新增角色或自动授予权限。工作台只显示跨区受权待办；delivery 与 smart 未启用功能不成为 core 先交付的依赖。静态示例不是业务软件；不随产品发布这些原型、不执行其脚本、不导入原型示例数据。

## 本批五页及其生效范围

<!-- v2-page-map:start -->
| 区 | 页键 | 原件 | 工作包 | 生效范围 | 状态 |
|---|---|---|---|---|---|
| core | web-00 | [web-00-nav-dashboard.html](v2/web-00-nav-dashboard.html) | OA-019 | v1 web-01 三区导航及跨区待办差分 | approved-partial |
| core | mini-00 | [mini-00-nav-roles.html](v2/mini-00-nav-roles.html) | OA-020 | v1 mini-01 角色分区导航差分 | approved-partial |
| delivery | web-07 | [web-07-price-rules.html](v2/web-07-price-rules.html) | OA-012A | 客户分级与价格规则 | approved-partial |
| delivery | web-08 | [web-08-proxy-order.html](v2/web-08-proxy-order.html) | OA-015A | 内部代客订单草稿与来源 | approved-partial |
| delivery | web-09 | [web-09-demand-board.html](v2/web-09-demand-board.html) | OA-013A | 已审批订单需求与采购缺口 | approved-partial |
<!-- v2-page-map:end -->

## 缺稿及未启用界面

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

后续需 Muse 批准新增/调整设计，测试员实际实现截图交 Muse/agy 对稿；本清单不作实机或线上验收。
