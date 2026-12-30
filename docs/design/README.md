# 鲜品荟 OA 设计基线

当前生效设计为 **v1 原十页/打印规范原样保留，叠加完整 v2 用户/Muse 已批准视觉包**。25 个原件：21 高保真 HTML、tokens 和3份原始 Markdown；17 页为低保真线框（2张导航差分壳+36新增页视觉范围，不是38个高保真/已开发界面）。原先 v2 首批6源字节与完整包相同，前次批准历史保留。设计未实现；每行 UI 状态 NOT_IMPLEMENTED。无实际业务、授权、支付、税控、设备、真实统计或生产发布许可。

- [v1 入库及页面映射](v1/INTAKE.md)、[原设计 README](v1/README.md)、[样式表](v1/tokens.css)、[双端 token 说明](v1/tokens.md)、[送货单打印规范](v1/print-spec.md)。
- [v2 完整入库、继承及差异说明](v2/INTAKE.md)、[25 原件校验清单](v2/sources.sha256)、[原设计方 README](v2/README.md)、[v2 样式表](v2/tokens.css)、[箱标签独立规格](v2/label-print-spec.md)、[第二组17页低保真线框](v2/p1-wireframes.md)。
- 实施遵循 [授权与数据隔离](../04-security-operations.md)、[交付验收](../05-delivery-acceptance.md) 和 [三线冻结](../three-line-freeze.md)；原v1/v2不修改、不执行静态原型，不由原型角色切换、示例flag、报价或脚本授予业务权限，设计只用于之后独立产品PR和 Muse/agy 对稿。
- 原相对旧目录与未实现锚点的精确例外、曾未来但现交付的页均在入库说明；不得伪造路径/页面，不宣称链接有效。v2 完整包不改变已有业务逻辑和Core先行节奏，不减少未获批真实权限、一级 UI/设备验收等门禁。

## 完整21页高保真原型

<!-- v2-page-map:start -->
| 区 | 页键 | 原件 | 工作包 | 生效范围 | 设计状态 | UI状态 |
|---|---|---|---|---|---|---|
| core | web-00 | [web-00-nav-dashboard.html](v2/web-00-nav-dashboard.html) | OA-019 | v1 web-01 三区导航及跨区待办差分 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| core | mini-00 | [mini-00-nav-roles.html](v2/mini-00-nav-roles.html) | OA-020 | v1 mini-01 角色分区导航差分 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| core | web-20 | [web-20-module-switch.html](v2/web-20-module-switch.html) | OA-011B | 模块开关、权限影响与停用收尾 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| core | web-29 | [web-29-sales-dispatch.html](v2/web-29-sales-dispatch.html) | OA-015-core + OA-019 | 基础手工销售、发运及签拒 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| core | web-30 | [web-30-login.html](v2/web-30-login.html) | OA-011-core + OA-019 | Web 员工登录与会话 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| core | mini-05 | [mini-05-login.html](v2/mini-05-login.html) | OA-011 + OA-020 | 移动员工登录与会话 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| core | mini-06 | [mini-06-trace-scan.html](v2/mini-06-trace-scan.html) | OA-014 + OA-020 | 独立扫码查批追溯 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| core | mini-16 | [mini-16-sign-reject.html](v2/mini-16-sign-reject.html) | OA-015-core + OA-020 | 基础签收与拒收凭据 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| delivery | web-07 | [web-07-price-rules.html](v2/web-07-price-rules.html) | OA-012A | 客户分级与价格规则 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| delivery | web-08 | [web-08-proxy-order.html](v2/web-08-proxy-order.html) | OA-015A | 内部代客订单草稿与来源 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| delivery | web-09 | [web-09-demand-board.html](v2/web-09-demand-board.html) | OA-013A | 已审批订单需求与采购缺口 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| delivery | web-10 | [web-10-picking.html](v2/web-10-picking.html) | OA-014A | 拣货分拣、装箱及标签 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| delivery | web-11 | [web-11-route-delivery.html](v2/web-11-route-delivery.html) | OA-015B | 手工路线、装车与签拒待核 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| delivery | web-12 | [web-12-stock-alert-count.html](v2/web-12-stock-alert-count.html) | OA-014B | 库存告警、盘点与损耗 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| delivery | mini-07 | [mini-07-picking-weigh.html](v2/mini-07-picking-weigh.html) | OA-014A + OA-020 | 临场分拣称重及装箱 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| delivery | mini-08 | [mini-08-driver-tasks.html](v2/mini-08-driver-tasks.html) | OA-015B + OA-020 | 受派配送任务、装车与签拒 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| delivery | mini-09 | [mini-09-proxy-order.html](v2/mini-09-proxy-order.html) | OA-015A + OA-020 | 便携代客草稿 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| smart | web-18 | [web-18-ai-intake.html](v2/web-18-ai-intake.html) | OA-015C + OA-019 | AI 录单双入口与人工核对 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| smart | web-19 | [web-19-intake-stats.html](v2/web-19-intake-stats.html) | OA-015C/015D + OA-019 | 录单统计与条件免费通道 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| smart | mini-12 | [mini-12-ai-entry.html](v2/mini-12-ai-entry.html) | OA-015C + OA-020 | 拍照/上传与粘贴录单入口 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| smart | mini-13 | [mini-13-ai-confirm.html](v2/mini-13-ai-confirm.html) | OA-015C + OA-020 | 逐行人工核对与草稿确认 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
<!-- v2-page-map:end -->

## 17页低保真线框（不等于高保真HTML）

以下页仅已批准低保真规约；不得自拟高保真或声称已实现，后续按工作包与 Muse/agy 审稿。

<!-- v2-wire-map:start -->
| 区 | 页键 | 线框原件 | 工作包 | 生效范围 | 设计状态 | UI状态 |
|---|---|---|---|---|---|---|
| delivery | web-13 | [p1-wireframes.md](v2/p1-wireframes.md) | OA-213 | 询价、报价版本与比价复核台 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| delivery | web-14 | [p1-wireframes.md](v2/p1-wireframes.md) | OA-215 | 周期订单模板与扩展定价规则 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| delivery | web-15 | [p1-wireframes.md](v2/p1-wireframes.md) | OA-217 | 客户/供应商账期、对账快照与逾期预警 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| delivery | web-16 | [p1-wireframes.md](v2/p1-wireframes.md) | OA-218 | 销售提成规则与销售费用分摊报表辅助 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| delivery | web-17 | [p1-wireframes.md](v2/p1-wireframes.md) | OA-217 & OA-3xx | 多维配送经营分析模板 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| delivery | mini-10 | [p1-wireframes.md](v2/p1-wireframes.md) | OA-214 + OA-020 | 小程序多人盘点互斥分组与盲录复盘（375px） | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| delivery | mini-11 | [p1-wireframes.md](v2/p1-wireframes.md) | OA-213 | 小程序业务员市场询价与采购紧急待办（375px） | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| smart | web-21 | [p1-wireframes.md](v2/p1-wireframes.md) | OA-015A-smart | 重复订单候选归并、历史复购与常购清单 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| smart | web-22 | [p1-wireframes.md](v2/p1-wireframes.md) | OA-012B/015A-smart | 品类截单、起订量/预约时段与信用政策审批 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| smart | web-23 | [p1-wireframes.md](v2/p1-wireframes.md) | OA-014A/015B-smart | 估重下单、分拣实重容差与退换补联动 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| smart | web-24 | [p1-wireframes.md](v2/p1-wireframes.md) | OA-017B-smart | 对账快照确认与逐行差异待办工作台 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| smart | web-25 | [p1-wireframes.md](v2/p1-wireframes.md) | OA-012B/014-smart | 多温区与库位兼容管理及分拣查批差分 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| smart | web-26 | [p1-wireframes.md](v2/p1-wireframes.md) | OA-213-smart | 供应商量化评分与样本/分母权重台账 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| smart | web-27 | [p1-wireframes.md](v2/p1-wireframes.md) | OA-214/217/218-smart | 单品/客户/线路实签毛利与周转损耗看板 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| smart | web-28 | [p1-wireframes.md](v2/p1-wireframes.md) | OA-214A-smart | 受权追溯码管理与食安合规台账导出 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| smart | mini-14 | [p1-wireframes.md](v2/p1-wireframes.md) | OA-014A/015B-smart + OA-020 | 小程序现场估重/实重称量与差量回传（375px） | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| smart | mini-15 | [p1-wireframes.md](v2/p1-wireframes.md) | OA-214A-smart + OA-020 | 小程序受权员工追溯扫码核验（375px） | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
<!-- v2-wire-map:end -->

后续仍需独立真实验收并按 UI 交付版本截图对稿；七项数据/设备等未批准事项以各业务阶段合同为准。此文件仅为当前视觉索引。
