# v2 完整补充设计入库与实现映射

**完整 v2 视觉入库批准（APPROVED_PROTOTYPE / APPROVED_WIREFRAME）**｜用户确认 agy Gemini 产出、Muse 审核的完整包原样归档，编制日期 2026-12-30。依据 [三区统一路线](../../roadmap-zones-and-references.md)、[三线冻结](../../three-line-freeze.md)、[Muse逐页补稿](../../muse-design-addendum.md)；总框架师 gpt-6.2-astra · Ultra 正式批准独立入库契约，由开发师 B 同档执行。设计未实现，**所有 UI 状态均 NOT_IMPLEMENTED**；只批准视觉资料，不等于业务契约、角色/模块开放、界面实现、正式设备验收或发布。任何实际代码仍遵循 Core 优先、相同 SHA 的三门禁和 Muse/agy 后续对稿，未开关/未实现不可放行业务。

## 原始完整包与此前部分包

- 来源：`design-v2.zip`，共 1 个目录项 + 25 个原件（21 HTML + tokens.css + 3 MD）；原包 CRC 真实通过。
- ZIP SHA-256: `cbeaf713707c0ad555a23da3eff00ab90141c74668eb52ac33e428401fef1638`
- ZIP 字节数: 182500；展开字节数: 560481；[25 原件固定 SHA-256](sources.sha256)，不改动任何源字节、不把 ZIP 本身重复进仓。
- 早期 partial ZIP SHA-256: `26717a39cc397248aa0db75c174a7d3d1496cfc0ae2593052d928cd6744afe80`
- 早期 ZIP 字节数: 40858；早期展开字节数: 143552；既有 [PR #11](https://github.com/gg453775658-lgtm/xianpinhui-oa/pull/11) 历史 commit `e41a6b0da77350c0b627bdaa79395155e7cf421f` 原件与批准记录保留，完整包在其基础上**原字节重合6件**（web-00、mini-00、web-07/08/09、tokens.css），只新增19原件（16 HTML + 3 MD），没有一件旧源发生修改。独立门禁将此前6件固定 SHA/原包 provenance 与完整25件固定 SHA 同时核验，原始ZIP由独立 QA 实际复比。
- [完整包设计方原始 README](README.md)、[分拣/箱标签独立规格](label-print-spec.md)、[17页低保真线框](p1-wireframes.md)、[tokens](tokens.css)。tokens 与 v1 原件原字节完全相同。[v1](../v1/INTAKE.md) 原14件、10页及送货单 [原打印规格](../v1/print-spec.md) 保留不动。
- 设计方 README 五章自检中“本批4个HTML”是原制作旧文字，与其自身清单21页不一致，原文字保持不改，不作为门禁。真实范围为 **21个高保真HTML（含2张导航差分壳）+17页低保真线框 = 2壳+36新增页视觉范围**。这不是38个高保真文件，更不是38个已开发/上线页。

## 21页高保真逐页批准范围

`APPROVED_PROTOTYPE` 仅为已交高保真静态原型，页面工作包依既定 [Muse补稿清单](../../muse-design-addendum.md)；mini-00 展示三区但壳归 Core OA-020，web-00 归 Core OA-019。原 web-01/mini-01 仅导航/受权待办差分，不另造业务壳；原 web-04 的快照打印与结构化导入按实施时中性名称拆分，旧视觉原件及哈希不重写。


<!-- v2-page-map:start -->
| 区 | 页键 | 原件 | 工作包 | 生效范围 | 设计状态 | UI状态 |
|---|---|---|---|---|---|---|
| core | web-00 | [web-00-nav-dashboard.html](web-00-nav-dashboard.html) | OA-019 | v1 web-01 三区导航及跨区待办差分 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| core | mini-00 | [mini-00-nav-roles.html](mini-00-nav-roles.html) | OA-020 | v1 mini-01 角色分区导航差分 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| core | web-20 | [web-20-module-switch.html](web-20-module-switch.html) | OA-011B | 模块开关、权限影响与停用收尾 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| core | web-29 | [web-29-sales-dispatch.html](web-29-sales-dispatch.html) | OA-015-core + OA-019 | 基础手工销售、发运及签拒 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| core | web-30 | [web-30-login.html](web-30-login.html) | OA-011-core + OA-019 | Web 员工登录与会话 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| core | mini-05 | [mini-05-login.html](mini-05-login.html) | OA-011 + OA-020 | 移动员工登录与会话 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| core | mini-06 | [mini-06-trace-scan.html](mini-06-trace-scan.html) | OA-014 + OA-020 | 独立扫码查批追溯 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| core | mini-16 | [mini-16-sign-reject.html](mini-16-sign-reject.html) | OA-015-core + OA-020 | 基础签收与拒收凭据 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| delivery | web-07 | [web-07-price-rules.html](web-07-price-rules.html) | OA-012A | 客户分级与价格规则 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| delivery | web-08 | [web-08-proxy-order.html](web-08-proxy-order.html) | OA-015A | 内部代客订单草稿与来源 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| delivery | web-09 | [web-09-demand-board.html](web-09-demand-board.html) | OA-013A | 已审批订单需求与采购缺口 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| delivery | web-10 | [web-10-picking.html](web-10-picking.html) | OA-014A | 拣货分拣、装箱及标签 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| delivery | web-11 | [web-11-route-delivery.html](web-11-route-delivery.html) | OA-015B | 手工路线、装车与签拒待核 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| delivery | web-12 | [web-12-stock-alert-count.html](web-12-stock-alert-count.html) | OA-014B | 库存告警、盘点与损耗 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| delivery | mini-07 | [mini-07-picking-weigh.html](mini-07-picking-weigh.html) | OA-014A + OA-020 | 临场分拣称重及装箱 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| delivery | mini-08 | [mini-08-driver-tasks.html](mini-08-driver-tasks.html) | OA-015B + OA-020 | 受派配送任务、装车与签拒 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| delivery | mini-09 | [mini-09-proxy-order.html](mini-09-proxy-order.html) | OA-015A + OA-020 | 便携代客草稿 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| smart | web-18 | [web-18-ai-intake.html](web-18-ai-intake.html) | OA-015C + OA-019 | AI 录单双入口与人工核对 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| smart | web-19 | [web-19-intake-stats.html](web-19-intake-stats.html) | OA-015C/015D + OA-019 | 录单统计与条件免费通道 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| smart | mini-12 | [mini-12-ai-entry.html](mini-12-ai-entry.html) | OA-015C + OA-020 | 拍照/上传与粘贴录单入口 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
| smart | mini-13 | [mini-13-ai-confirm.html](mini-13-ai-confirm.html) | OA-015C + OA-020 | 逐行人工核对与草稿确认 | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |
<!-- v2-page-map:end -->

## 17页低保真线框逐页批准范围

`APPROVED_WIREFRAME` 是原 [p1-wireframes.md](p1-wireframes.md) 的低保真布局/字段/交互说明；7 个 delivery P1、10 个 smart 增补页，**未交该17页高保真HTML**。后续需 Muse/agy 按批准低保真演进及审稿，不在仓库自拟17个HTML，不将低保真冒充高保真或已实现UI。


<!-- v2-wire-map:start -->
| 区 | 页键 | 线框原件 | 工作包 | 生效范围 | 设计状态 | UI状态 |
|---|---|---|---|---|---|---|
| delivery | web-13 | [p1-wireframes.md](p1-wireframes.md) | OA-213 | 询价、报价版本与比价复核台 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| delivery | web-14 | [p1-wireframes.md](p1-wireframes.md) | OA-215 | 周期订单模板与扩展定价规则 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| delivery | web-15 | [p1-wireframes.md](p1-wireframes.md) | OA-217 | 客户/供应商账期、对账快照与逾期预警 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| delivery | web-16 | [p1-wireframes.md](p1-wireframes.md) | OA-218 | 销售提成规则与销售费用分摊报表辅助 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| delivery | web-17 | [p1-wireframes.md](p1-wireframes.md) | OA-217 & OA-3xx | 多维配送经营分析模板 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| delivery | mini-10 | [p1-wireframes.md](p1-wireframes.md) | OA-214 + OA-020 | 小程序多人盘点互斥分组与盲录复盘（375px） | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| delivery | mini-11 | [p1-wireframes.md](p1-wireframes.md) | OA-213 | 小程序业务员市场询价与采购紧急待办（375px） | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| smart | web-21 | [p1-wireframes.md](p1-wireframes.md) | OA-015A-smart | 重复订单候选归并、历史复购与常购清单 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| smart | web-22 | [p1-wireframes.md](p1-wireframes.md) | OA-012B/015A-smart | 品类截单、起订量/预约时段与信用政策审批 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| smart | web-23 | [p1-wireframes.md](p1-wireframes.md) | OA-014A/015B-smart | 估重下单、分拣实重容差与退换补联动 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| smart | web-24 | [p1-wireframes.md](p1-wireframes.md) | OA-017B-smart | 对账快照确认与逐行差异待办工作台 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| smart | web-25 | [p1-wireframes.md](p1-wireframes.md) | OA-012B/014-smart | 多温区与库位兼容管理及分拣查批差分 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| smart | web-26 | [p1-wireframes.md](p1-wireframes.md) | OA-213-smart | 供应商量化评分与样本/分母权重台账 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| smart | web-27 | [p1-wireframes.md](p1-wireframes.md) | OA-214/217/218-smart | 单品/客户/线路实签毛利与周转损耗看板 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| smart | web-28 | [p1-wireframes.md](p1-wireframes.md) | OA-214A-smart | 受权追溯码管理与食安合规台账导出 | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| smart | mini-14 | [p1-wireframes.md](p1-wireframes.md) | OA-014A/015B-smart + OA-020 | 小程序现场估重/实重称量与差量回传（375px） | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
| smart | mini-15 | [p1-wireframes.md](p1-wireframes.md) | OA-214A-smart + OA-020 | 小程序受权员工追溯扫码核验（375px） | APPROVED_WIREFRAME | NOT_IMPLEMENTED |
<!-- v2-wire-map:end -->

## 原稿与真实业务合同的差异（原件不改）

- **配置、角色与字段**：原稿示例的设置/角色选择/CSS/内联脚本不具任何登录/授权作用；mini-00 的六手机框是六个示意视角，司机和专项录单员不是新增系统角色、不能自动授予访问；真实六固定角色 OWNER/FINANCE/ADMIN/WAREHOUSE/PURCHASER/SALESPERSON，以 [安全与权限](../../09-core-role-permissions.md) 及已合并安全会话为准。低保真及高保真中的 `delivery.p1_rfq_compare`、`smart.order_dedup_frequent`、web-20 的 `delivery.p0_fulfillment`、`smart.ai_intake_local`、`smart.ai_cloud_enhance`、`smart.ext_portal`、web-19 的 `smart.intake_stats.read` 等是视觉/语义示例标签，**不是真实注册 key 或授权动作**，不可借此新增或授权。[#16 固定规划目录](../../oa-011-feature-planning.md) 的36真实逻辑 key 与正式权限目录才是来源，27扩展仍 NOT_IMPLEMENTED，开关不能扩真实权。
- **价格（既有非阻塞P2）**：web-07 原型 L66/L364/L380 合同/分级/基础三级、公式、失效回落仅设计展示。正式四级依 [价格候选规则](../../delivery/oa-012a-price-candidate.md)：合同固定价 > 客户指导价 > 项目内客户分级价 > 基础价；同级冲突、高层失效/缺位待核不静默回退，含税整型价税/受控公式、不默认价/税/0元、已有版冻结。UI不得把示例价目级别或表达式当业务政策；价规则权限、真实审批和持久化仍独立批准。
- **开关与会话**：web-20 L85/L99/L359 的管理员、PATCH、启停示意不能替代未实施的真实双 OWNER 请求与独立审批、CAS、默认关闭、未实现拒开或安全收尾验证；#16仅静态规划，没有真实 flag 管理、启用或 DRAINING 权限。web-30 L105/L213 与 mini-05 L130/L186 视觉403/停用页说明不改变现有认证统一401、业务私有404及不泄露账号停用规则；移动端不得仅凭任意403判定身份撤销，失效阻断提交并经真实认证/身份再授权、校验当前scope，旧缓存不能恢复权限。
- **食品安全与证据**：mini-06 与箱贴上的报告复核状态仅可作为授权的证据显示，报告独立审核不等于批次、实际厂家/适用 SKU、合法供应渠道、日期/保质期、项目仓、质量桶与政策均合格；缺证、待核、隔离/过期禁止销售发货且无特批。批准入库/实发/追溯须后端真实合同和不可变流水核验，不由HTML、按钮或标签驱动。箱贴独立于正式送货单，原 [v1 打印规格](../v1/print-spec.md) 仍有效；软件冻结快照和实体打印状态严格分列，补打不得改数量或批次。尺寸/条码示意未绑定实物设备，Code128/QR选择、纸样、扫码枪及打印校准需获授权后实测，不能称硬件已验证。
- **AI 与外部增强**：AI图片/文字是人审核对的候选，未匹配 SKU 禁自动建档/自动关联，新主档只走已获权独立真实审批；别名仅提议，未获授权/缺数据/冲突待核。真实草稿唯一来源、普通审批、源版本与系统价格重算须服务端；不自动采购、发出、签收、过账、产生应收。云资格/免费硬限未验证默认关闭，不访问真实数据或网络服务、不展示密钥/原始订单、不绑卡或启付费。web-19 L182“无限免费本地”只是原视觉示意，真实本地存储、设备算力/资源及运维有成本，外部云免费额度不假定。不读微信聊天历史。原稿的外部门户/微信分享/匿名扫码、监管身份和实际设备码制在未批准前保持关闭。本包不施行任何这些功能。
- **库存与账务**：core 基础手工交易独立，不等配送/智能。配送缺口仅取获批订单剩余需求和合法供给，隔离/未到货/在途均不计可售，采购任务/草稿不写库存/AP。发运只转在途，客户实签唯一受权过账一次确认收入、AR和成本；拒收按真实数量返隔离，未签/拒量不确认收入或虚增订购、AP/AR，坚持红冲和核销只改变对账债权不重复记收入。标签/送货打印/应收/核销状态不能由HTML自行驱动。固定点真实金额、项目仓与权限边界不因视觉变化更改。
- 原README末尾“四项疑问”原样保留。当前已定规则以仓库批准合同与最新Core优先排期为准：无自动建档/自动审批，外部身份/云/公开链接/真实资金/税控/公开服务默认不启用；真实用户价格、销售/采购/食安政策、设备、尺寸/码制仍需相应阶段决策与授权实测。不因视觉批准修改合同、实际角色/资金或部署。
## 已知静态引用与前期占位收口

HTML原稿目录约定同级 `design-v1/` 而实际仓库为 `docs/design/v1/`。**91个旧相对引用**的9个真实 v1 目标存在且受旧v1门禁；91旧原始 href 在仓库原相对路径仍不成立，不创建 `design-v1/` 复制目录，也不改原稿或声称链接已可用。早期partial标记的18个 web10/11/12 未来页引用现指向实际已交付HTML原件，完整包内合计43个此三页链接；不允许再缺目标。13个已有 mini00 可见导航片段和新 mini08 L191:9 的 `#pod-form` 共14个已知未实现锚点，精确登记而不添加假id。共370个HTML静态引用、11个真实有效fragment、21个本地tokens引用、11页内联script和25个event handler属性仅静态读取不执行。其余未知缺失/外部链接一律拒绝。下表91旧路径 +14未实现fragment=105处精确例外，以及18处原未来页现已解析记录，均逐出现位置而非泛化许可。

原设计方 README 的“离线双击完整浏览”是视觉原句，不保证仓库原href可用或页面已实施。原型不随产品发布，没有浏览器/脚本/表单/网络执行或设备运算；未提供真实截图/视觉对稿验收。


<!-- v2-reference-exceptions:start -->
| 原件 | 行:列（从1起） | 原相对引用 | 解释目标／状态 | 分类 |
|---|---|---|---|---|
| `mini-00-nav-roles.html` | 52:7 | `./web-10-picking.html` | `./web-10-picking.html` | prior-future-now-delivered |
| `mini-00-nav-roles.html` | 53:7 | `./web-11-route-delivery.html` | `./web-11-route-delivery.html` | prior-future-now-delivered |
| `mini-00-nav-roles.html` | 54:7 | `./web-12-stock-alert-count.html` | `./web-12-stock-alert-count.html` | prior-future-now-delivered |
| `mini-00-nav-roles.html` | 56:7 | `../design-v1/mini-01-home.html` | `../v1/mini-01-home.html` | legacy-v1-path |
| `mini-00-nav-roles.html` | 92:15 | `../design-v1/mini-04-project.html` | `../v1/mini-04-project.html` | legacy-v1-path |
| `mini-00-nav-roles.html` | 93:15 | `../design-v1/mini-03-stockout-scan.html` | `../v1/mini-03-stockout-scan.html` | legacy-v1-path |
| `mini-00-nav-roles.html` | 100:11 | `#boss` | `NOT_IMPLEMENTED` | static-fragment |
| `mini-00-nav-roles.html` | 101:11 | `../design-v1/mini-04-project.html` | `../v1/mini-04-project.html` | legacy-v1-path |
| `mini-00-nav-roles.html` | 102:11 | `#boss-dlv` | `NOT_IMPLEMENTED` | static-fragment |
| `mini-00-nav-roles.html` | 103:11 | `#boss-ai` | `NOT_IMPLEMENTED` | static-fragment |
| `mini-00-nav-roles.html` | 132:15 | `../design-v1/mini-04-project.html` | `../v1/mini-04-project.html` | legacy-v1-path |
| `mini-00-nav-roles.html` | 145:11 | `#fin` | `NOT_IMPLEMENTED` | static-fragment |
| `mini-00-nav-roles.html` | 146:11 | `../design-v1/mini-04-project.html` | `../v1/mini-04-project.html` | legacy-v1-path |
| `mini-00-nav-roles.html` | 147:11 | `#fin-trace` | `NOT_IMPLEMENTED` | static-fragment |
| `mini-00-nav-roles.html` | 183:15 | `../design-v1/mini-02-receipt-photo.html` | `../v1/mini-02-receipt-photo.html` | legacy-v1-path |
| `mini-00-nav-roles.html` | 184:15 | `../design-v1/mini-03-stockout-scan.html` | `../v1/mini-03-stockout-scan.html` | legacy-v1-path |
| `mini-00-nav-roles.html` | 192:11 | `#wh-pick` | `NOT_IMPLEMENTED` | static-fragment |
| `mini-00-nav-roles.html` | 193:11 | `../design-v1/mini-02-receipt-photo.html` | `../v1/mini-02-receipt-photo.html` | legacy-v1-path |
| `mini-00-nav-roles.html` | 194:11 | `../design-v1/mini-03-stockout-scan.html` | `../v1/mini-03-stockout-scan.html` | legacy-v1-path |
| `mini-00-nav-roles.html` | 195:11 | `#wh-trace` | `NOT_IMPLEMENTED` | static-fragment |
| `mini-00-nav-roles.html` | 243:11 | `#drv-route` | `NOT_IMPLEMENTED` | static-fragment |
| `mini-00-nav-roles.html` | 244:11 | `#drv-sign` | `NOT_IMPLEMENTED` | static-fragment |
| `mini-00-nav-roles.html` | 276:15 | `../design-v1/mini-04-project.html` | `../v1/mini-04-project.html` | legacy-v1-path |
| `mini-00-nav-roles.html` | 290:11 | `#sales-order` | `NOT_IMPLEMENTED` | static-fragment |
| `mini-00-nav-roles.html` | 291:11 | `#sales-ai` | `NOT_IMPLEMENTED` | static-fragment |
| `mini-00-nav-roles.html` | 292:11 | `../design-v1/mini-04-project.html` | `../v1/mini-04-project.html` | legacy-v1-path |
| `mini-00-nav-roles.html` | 336:11 | `#ai-capture` | `NOT_IMPLEMENTED` | static-fragment |
| `mini-00-nav-roles.html` | 337:11 | `#ai-confirm` | `NOT_IMPLEMENTED` | static-fragment |
| `mini-06-trace-scan.html` | 30:7 | `../design-v1/web-03-batch-stock.html` | `../v1/web-03-batch-stock.html` | legacy-v1-path |
| `mini-06-trace-scan.html` | 176:9 | `../design-v1/mini-01-home.html` | `../v1/mini-01-home.html` | legacy-v1-path |
| `mini-06-trace-scan.html` | 177:9 | `../design-v1/mini-02-receipt-photo.html` | `../v1/mini-02-receipt-photo.html` | legacy-v1-path |
| `mini-07-picking-weigh.html` | 193:9 | `../design-v1/mini-02-receipt-photo.html` | `../v1/mini-02-receipt-photo.html` | legacy-v1-path |
| `mini-07-picking-weigh.html` | 194:9 | `../design-v1/mini-03-stockout-scan.html` | `../v1/mini-03-stockout-scan.html` | legacy-v1-path |
| `mini-08-driver-tasks.html` | 191:9 | `#pod-form` | `NOT_IMPLEMENTED` | static-fragment |
| `mini-09-proxy-order.html` | 192:9 | `../design-v1/mini-04-project.html` | `../v1/mini-04-project.html` | legacy-v1-path |
| `mini-16-sign-reject.html` | 194:9 | `../design-v1/mini-01-home.html` | `../v1/mini-01-home.html` | legacy-v1-path |
| `mini-16-sign-reject.html` | 195:9 | `../design-v1/mini-03-stockout-scan.html` | `../v1/mini-03-stockout-scan.html` | legacy-v1-path |
| `web-00-nav-dashboard.html` | 63:13 | `../design-v1/web-02-purchase-receipt.html` | `../v1/web-02-purchase-receipt.html` | legacy-v1-path |
| `web-00-nav-dashboard.html` | 64:13 | `../design-v1/web-03-batch-stock.html` | `../v1/web-03-batch-stock.html` | legacy-v1-path |
| `web-00-nav-dashboard.html` | 65:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-00-nav-dashboard.html` | 66:13 | `../design-v1/web-05-finance-invoice.html` | `../v1/web-05-finance-invoice.html` | legacy-v1-path |
| `web-00-nav-dashboard.html` | 67:13 | `../design-v1/web-06-project-ledger.html` | `../v1/web-06-project-ledger.html` | legacy-v1-path |
| `web-00-nav-dashboard.html` | 77:15 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-00-nav-dashboard.html` | 81:15 | `./web-10-picking.html` | `./web-10-picking.html` | prior-future-now-delivered |
| `web-00-nav-dashboard.html` | 82:15 | `./web-11-route-delivery.html` | `./web-11-route-delivery.html` | prior-future-now-delivered |
| `web-00-nav-dashboard.html` | 83:15 | `./web-12-stock-alert-count.html` | `./web-12-stock-alert-count.html` | prior-future-now-delivered |
| `web-00-nav-dashboard.html` | 227:27 | `../design-v1/web-02-purchase-receipt.html` | `../v1/web-02-purchase-receipt.html` | legacy-v1-path |
| `web-00-nav-dashboard.html` | 245:27 | `./web-11-route-delivery.html` | `./web-11-route-delivery.html` | prior-future-now-delivered |
| `web-00-nav-dashboard.html` | 254:27 | `./web-12-stock-alert-count.html` | `./web-12-stock-alert-count.html` | prior-future-now-delivered |
| `web-00-nav-dashboard.html` | 272:27 | `../design-v1/web-03-batch-stock.html` | `../v1/web-03-batch-stock.html` | legacy-v1-path |
| `web-00-nav-dashboard.html` | 286:17 | `./web-12-stock-alert-count.html` | `./web-12-stock-alert-count.html` | prior-future-now-delivered |
| `web-07-price-rules.html` | 29:13 | `../design-v1/web-02-purchase-receipt.html` | `../v1/web-02-purchase-receipt.html` | legacy-v1-path |
| `web-07-price-rules.html` | 30:13 | `../design-v1/web-03-batch-stock.html` | `../v1/web-03-batch-stock.html` | legacy-v1-path |
| `web-07-price-rules.html` | 31:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-07-price-rules.html` | 32:13 | `../design-v1/web-05-finance-invoice.html` | `../v1/web-05-finance-invoice.html` | legacy-v1-path |
| `web-07-price-rules.html` | 33:13 | `../design-v1/web-06-project-ledger.html` | `../v1/web-06-project-ledger.html` | legacy-v1-path |
| `web-07-price-rules.html` | 38:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-07-price-rules.html` | 42:13 | `./web-10-picking.html` | `./web-10-picking.html` | prior-future-now-delivered |
| `web-07-price-rules.html` | 43:13 | `./web-11-route-delivery.html` | `./web-11-route-delivery.html` | prior-future-now-delivered |
| `web-07-price-rules.html` | 44:13 | `./web-12-stock-alert-count.html` | `./web-12-stock-alert-count.html` | prior-future-now-delivered |
| `web-08-proxy-order.html` | 29:13 | `../design-v1/web-02-purchase-receipt.html` | `../v1/web-02-purchase-receipt.html` | legacy-v1-path |
| `web-08-proxy-order.html` | 30:13 | `../design-v1/web-03-batch-stock.html` | `../v1/web-03-batch-stock.html` | legacy-v1-path |
| `web-08-proxy-order.html` | 31:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-08-proxy-order.html` | 32:13 | `../design-v1/web-05-finance-invoice.html` | `../v1/web-05-finance-invoice.html` | legacy-v1-path |
| `web-08-proxy-order.html` | 33:13 | `../design-v1/web-06-project-ledger.html` | `../v1/web-06-project-ledger.html` | legacy-v1-path |
| `web-08-proxy-order.html` | 38:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-08-proxy-order.html` | 42:13 | `./web-10-picking.html` | `./web-10-picking.html` | prior-future-now-delivered |
| `web-08-proxy-order.html` | 43:13 | `./web-11-route-delivery.html` | `./web-11-route-delivery.html` | prior-future-now-delivered |
| `web-08-proxy-order.html` | 44:13 | `./web-12-stock-alert-count.html` | `./web-12-stock-alert-count.html` | prior-future-now-delivered |
| `web-09-demand-board.html` | 29:13 | `../design-v1/web-02-purchase-receipt.html` | `../v1/web-02-purchase-receipt.html` | legacy-v1-path |
| `web-09-demand-board.html` | 30:13 | `../design-v1/web-03-batch-stock.html` | `../v1/web-03-batch-stock.html` | legacy-v1-path |
| `web-09-demand-board.html` | 31:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-09-demand-board.html` | 32:13 | `../design-v1/web-05-finance-invoice.html` | `../v1/web-05-finance-invoice.html` | legacy-v1-path |
| `web-09-demand-board.html` | 33:13 | `../design-v1/web-06-project-ledger.html` | `../v1/web-06-project-ledger.html` | legacy-v1-path |
| `web-09-demand-board.html` | 38:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-09-demand-board.html` | 42:13 | `./web-10-picking.html` | `./web-10-picking.html` | prior-future-now-delivered |
| `web-09-demand-board.html` | 43:13 | `./web-11-route-delivery.html` | `./web-11-route-delivery.html` | prior-future-now-delivered |
| `web-09-demand-board.html` | 44:13 | `./web-12-stock-alert-count.html` | `./web-12-stock-alert-count.html` | prior-future-now-delivered |
| `web-09-demand-board.html` | 255:15 | `../design-v1/web-02-purchase-receipt.html` | `../v1/web-02-purchase-receipt.html` | legacy-v1-path |
| `web-10-picking.html` | 42:13 | `../design-v1/web-02-purchase-receipt.html` | `../v1/web-02-purchase-receipt.html` | legacy-v1-path |
| `web-10-picking.html` | 43:13 | `../design-v1/web-03-batch-stock.html` | `../v1/web-03-batch-stock.html` | legacy-v1-path |
| `web-10-picking.html` | 44:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-10-picking.html` | 45:13 | `../design-v1/web-05-finance-invoice.html` | `../v1/web-05-finance-invoice.html` | legacy-v1-path |
| `web-10-picking.html` | 46:13 | `../design-v1/web-06-project-ledger.html` | `../v1/web-06-project-ledger.html` | legacy-v1-path |
| `web-10-picking.html` | 50:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-11-route-delivery.html` | 35:13 | `../design-v1/web-02-purchase-receipt.html` | `../v1/web-02-purchase-receipt.html` | legacy-v1-path |
| `web-11-route-delivery.html` | 36:13 | `../design-v1/web-03-batch-stock.html` | `../v1/web-03-batch-stock.html` | legacy-v1-path |
| `web-11-route-delivery.html` | 37:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-11-route-delivery.html` | 38:13 | `../design-v1/web-05-finance-invoice.html` | `../v1/web-05-finance-invoice.html` | legacy-v1-path |
| `web-11-route-delivery.html` | 39:13 | `../design-v1/web-06-project-ledger.html` | `../v1/web-06-project-ledger.html` | legacy-v1-path |
| `web-11-route-delivery.html` | 44:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-12-stock-alert-count.html` | 29:13 | `../design-v1/web-02-purchase-receipt.html` | `../v1/web-02-purchase-receipt.html` | legacy-v1-path |
| `web-12-stock-alert-count.html` | 30:13 | `../design-v1/web-03-batch-stock.html` | `../v1/web-03-batch-stock.html` | legacy-v1-path |
| `web-12-stock-alert-count.html` | 31:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-12-stock-alert-count.html` | 32:13 | `../design-v1/web-05-finance-invoice.html` | `../v1/web-05-finance-invoice.html` | legacy-v1-path |
| `web-12-stock-alert-count.html` | 33:13 | `../design-v1/web-06-project-ledger.html` | `../v1/web-06-project-ledger.html` | legacy-v1-path |
| `web-12-stock-alert-count.html` | 38:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-18-ai-intake.html` | 35:13 | `../design-v1/web-02-purchase-receipt.html` | `../v1/web-02-purchase-receipt.html` | legacy-v1-path |
| `web-18-ai-intake.html` | 36:13 | `../design-v1/web-03-batch-stock.html` | `../v1/web-03-batch-stock.html` | legacy-v1-path |
| `web-18-ai-intake.html` | 38:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-18-ai-intake.html` | 39:13 | `../design-v1/web-05-finance-invoice.html` | `../v1/web-05-finance-invoice.html` | legacy-v1-path |
| `web-18-ai-intake.html` | 40:13 | `../design-v1/web-06-project-ledger.html` | `../v1/web-06-project-ledger.html` | legacy-v1-path |
| `web-18-ai-intake.html` | 45:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-19-intake-stats.html` | 42:13 | `../design-v1/web-02-purchase-receipt.html` | `../v1/web-02-purchase-receipt.html` | legacy-v1-path |
| `web-19-intake-stats.html` | 43:13 | `../design-v1/web-03-batch-stock.html` | `../v1/web-03-batch-stock.html` | legacy-v1-path |
| `web-19-intake-stats.html` | 45:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-19-intake-stats.html` | 46:13 | `../design-v1/web-05-finance-invoice.html` | `../v1/web-05-finance-invoice.html` | legacy-v1-path |
| `web-19-intake-stats.html` | 47:13 | `../design-v1/web-06-project-ledger.html` | `../v1/web-06-project-ledger.html` | legacy-v1-path |
| `web-19-intake-stats.html` | 53:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-20-module-switch.html` | 38:13 | `../design-v1/web-02-purchase-receipt.html` | `../v1/web-02-purchase-receipt.html` | legacy-v1-path |
| `web-20-module-switch.html` | 39:13 | `../design-v1/web-03-batch-stock.html` | `../v1/web-03-batch-stock.html` | legacy-v1-path |
| `web-20-module-switch.html` | 41:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-20-module-switch.html` | 42:13 | `../design-v1/web-05-finance-invoice.html` | `../v1/web-05-finance-invoice.html` | legacy-v1-path |
| `web-20-module-switch.html` | 43:13 | `../design-v1/web-06-project-ledger.html` | `../v1/web-06-project-ledger.html` | legacy-v1-path |
| `web-20-module-switch.html` | 50:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-20-module-switch.html` | 196:23 | `../design-v1/web-03-batch-stock.html` | `../v1/web-03-batch-stock.html` | legacy-v1-path |
| `web-29-sales-dispatch.html` | 29:13 | `../design-v1/web-02-purchase-receipt.html` | `../v1/web-02-purchase-receipt.html` | legacy-v1-path |
| `web-29-sales-dispatch.html` | 30:13 | `../design-v1/web-03-batch-stock.html` | `../v1/web-03-batch-stock.html` | legacy-v1-path |
| `web-29-sales-dispatch.html` | 32:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-29-sales-dispatch.html` | 33:13 | `../design-v1/web-05-finance-invoice.html` | `../v1/web-05-finance-invoice.html` | legacy-v1-path |
| `web-29-sales-dispatch.html` | 34:13 | `../design-v1/web-06-project-ledger.html` | `../v1/web-06-project-ledger.html` | legacy-v1-path |
| `web-29-sales-dispatch.html` | 41:13 | `../design-v1/web-04-import-delivery.html` | `../v1/web-04-import-delivery.html` | legacy-v1-path |
| `web-29-sales-dispatch.html` | 184:23 | `../design-v1/web-05-finance-invoice.html` | `../v1/web-05-finance-invoice.html` | legacy-v1-path |
<!-- v2-reference-exceptions:end -->

## 原始3份 Markdown 的实际本地引用

完整包的3个Markdown原件不改；实际11个Markdown链接均指向本目录已交高保真HTML，外链或未知缺失拒绝。README中的代码字面/线框ID不自动生成页面或导航权限。


<!-- v2-markdown-links:start -->
| 原件 | 行（从1起） | 本地引用 |
|---|---|---|
| `label-print-spec.md` | 6 | `./web-10-picking.html` |
| `label-print-spec.md` | 6 | `./mini-07-picking-weigh.html` |
| `label-print-spec.md` | 92 | `./web-10-picking.html` |
| `p1-wireframes.md` | 153 | `./web-12-stock-alert-count.html` |
| `p1-wireframes.md` | 190 | `./web-08-proxy-order.html` |
| `p1-wireframes.md` | 190 | `./mini-09-proxy-order.html` |
| `p1-wireframes.md` | 225 | `./web-10-picking.html` |
| `p1-wireframes.md` | 259 | `./web-20-module-switch.html` |
| `p1-wireframes.md` | 328 | `./mini-07-picking-weigh.html` |
| `p1-wireframes.md` | 328 | `./mini-08-driver-tasks.html` |
| `p1-wireframes.md` | 347 | `./mini-06-trace-scan.html` |
<!-- v2-markdown-links:end -->

## 真实实现与后续验收

未来实现只从已批准范围照稿并依据独立业务契约，不自创未审核高保真UI；需交真实环境、产品PR和最终SHA、v2全包及页ID、视口（桌面/375px）、角色真实范围、异常/冲突/弱网截图给Muse/agy对稿，严格区分测试构建、模拟器、真机、硬件/物理打印及外部渠道。新门禁 [完整静态验证器](../../../scripts/check_design_v2_partial.py) 保留此前partial固定源校验及旧 v1 门禁，将现已交未来页升级为必须存在并验证目标；只读源、固定原件SHA、逐位置静态引用、精确高/低保真映射及临时反例，实际UI运行/生产发布不在此入库验收。任何已声明视觉变化不构成外部业务合同或部署许可。
