# [core/shared] OA-011-feature-planning｜固定三区目录与纯候选试算

总框架师 gpt-6.2-astra · Ultra 批准本**非DDL首包**，开发师 B 同档受托执行，Core 持有该共享规划。已读主线 `ec7c6ca7c7837ec313855440b8d9aacd43ed6d8f` 的 [三线冻结](three-line-freeze.md)、[权限](09-core-role-permissions.md)、[会话](10-core-safe-session.md)、[功能分区](roadmap-zones-and-references.md)、[SKU与单位](contract-change-OA-012-core-B.md)、[v2设计入库](design/v2/INTAKE.md)。只增加独立 core 纯域规划、测试与本说明；**不注册功能路由，不改共用index、权限/会话、数据库、迁移、根配置、已有业务/CI/原设计、生产或真实数据；无迁移号。** A 的 Core C1 优先，不等待本包。

## 静态目录及规划边界

固定9个core、10个delivery、17个smart逻辑key，完整目录见 `packages/domain/src/core/feature-planning.ts`。目录和其嵌套依赖数组均冻结。Core 条目是 CORE_UNCONFIGURABLE：本试算不控制、授权或关闭任何已有/后续 core 运行，安全、登录、主数据、历史、食安、审计、恢复和正常业务核销不受扩展开关影响。所有27个扩展统一 NOT_IMPLEMENTED（纯价格/智能文字域函数不等于已实现业务）。未知key、额外字段（包括伪造 implemented/readiness）、坏状态与role label拒绝；传入 hypothetical configuration 不能修改真实目录的资格状态，也不会写入任何持久旗标。

本轮仅记录已批准的准确 prerequisite **规划标签**：
- delivery.prices：Core真实客户-项目、SKU/单位、客户分级、价格服务。
- delivery.orders：Core普通统一销售草稿服务 + delivery.prices。
- smart.aiIntake：delivery.orders + delivery.prices + Core安全附件以及自己的正式录单服务。
- smart.aiCloudFree：smart.aiIntake 与免费硬门合法合规资格（不连云、不绑卡、不把本地估算当配额证明、不启用计费）。
其余 key 的 prerequisites=null 表示未冻结具体依赖，**不是无先决条件或可启用**。上述标签不是授权动作、不表示已经存在的API/数据库记录、没有发布/计费/外部身份许可。

## 纯试算接口，不是权限

`evaluateFeaturePlanning` 只对规划key及可选假设配置返回 CATALOG_ONLY 结果；真实目录不会产生 newEntryCandidate=true、actualAccessGranted=true，无已授权业务对象因此不核定完成/收尾许可。无状态持久化、不取时间、不做IO；没有业务调用方。本接口不应接到HTTP、业务release、实际路由或用户菜单授权。

独立 `evaluateExampleFeaturePlanning` 仅接受 purpose=EXAMPLE_ONLY 与 example.* 合成图、example.cap.* 合成能力标签、示例role标签。真实key/actor/permission/实现标志注入官方目录均拒绝。合成示例检查未知节点、重复节点/配置/角色、未知先决能力、循环、自身未实现/缺配置/禁用/DRAINING（不新建）、已配置但依赖未满足；role标签仅示意同标签交集，不允许用不同角色拼接。即使输出 EXAMPLE_NEW_ENTRY_CANDIDATE，也明确 actualAccessGranted=false、无真实项目/仓/字段授权、无收尾许可。六角色名称只是示例标签语法校验，不定义角色或动作权限。未来真正governed grant必须由既有真实会话、DB范围、有效开关/实施资格/动作在同一事务以合法role相交重新签发 opaque grant及重新计算字段，不得用试算结果或另角色字段替代；持久旗标/范围/审批/CAS/审计/真实依赖和历史存量收尾另逐项批准。DRAINING 的实业务收尾需要后续正式规则与真实对象/授权审核，不由本包给“完成权限”。

## 验收

`pnpm run build` 后 `node --test tests/core/feature-planning.test.mjs` 实跑：36 key 精确与嵌套不变、四个批准依赖标签、所有官方扩展状态一律拒新规划入口、Core不受试算配置、未知/伪实施/坏角色、合成缺配置/依赖/禁用/DRAINING、循环、同标签不串及无实际授权、密集无环图有界。根 `pnpm test` 递归真实发现该专项；完整冻结安装、db:prepare、typecheck、lint、build、原架构/v1/v2静态门禁及实际PG套件仍不变。CI必须在最终相同SHA看到真实新增专项名称，另需独立只读审查和独立Ultra测试，按Core优先串行合并。不得把合成候选、绿色测试或已入库视觉稿说成已实现审批、真实功能开关、Web/小程序、训练、设备、订单、账务或生产发布。
