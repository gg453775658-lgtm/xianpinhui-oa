# OA 核心成品：验收材料选择和中性发运软件预览（无迁移）

本文件记录2027-01-02最终核心冲刺接线，不是最终验收通过、生产发布或正式票据实现。沿已批准 WEB02/WEB04 原件和 C1–C4、D1/S1、UA 冻结边界；所有真实材料须用户另提供，测试资料为[示例]。原009/012/013/018–025的写入、状态、独立职务、金额、食品安全、原件核验和历史不可变规则全部保留。

## 采购及确权材料发现

以下三个 GET 在实际同一只读交易内按原服务器权限取已授权、实际业务来源。不添加角色权限或DDL，不给仓库通用报告目录/文件下载；原采购员上传登记/提交、另一合规职务独立审核。货权原件沿现登记上传回执人工交给有权的财务，绝不猜编号或启用泛查询。

- `/api/v1/core/projects/:projectId/warehouses/:warehouseId/receipt-sources/:poId/lines/:sourceLineId/manufacturer-options?approvedContentVersion=&limit=&after=`：实际相同岗位满足receipt.read与receipt.record，批准PO版本、实际SKU/供应商由服务端取，不由客户端选项目外资料。合法当前制造渠道、项目供应/商品有效，稳定UUID游标与同口径total。返回manufacturerId/name、matchesExpectedManufacturer（无预期为null）、requiresVariationReview。实际厂家偏差保留物理观察/待核，不称已合格。
- 同路径 `/report-options?approvedContentVersion=&actualManufacturerId=&batchNo=&productionDate=`：当前合法供货链、批准来源SKU/供应商，服务端上海业务日期和规范实物批号；预期厂家偏差或实际不合法给空。只查同上下文真实当前最新已审核有效的检验/合格证，各最多1条；证据事件及材料创建时间不得在未来。返回recordId/version/type/documentNo、APPROVED/CURRENT_PERIOD、notFoodSafetyApproval与physicalIntegrityNotRechecked均true。不读实际文件。
- `.../receipt-dispositions/sources/:receiptId/splits/:splitId/evidence-options?contentVersion=`：同岗位满足receipt.disposition.read及receipt.record；真实批准实物行、当前合法且余量>0、真实当前policy和requiredSlots；最多五个当前合格材料元数据的真实候选（实际供应商、厂家、批次）。未满足当前来源或策略沿原业务422，缺件仅返回实际候选空/缺槽；不伪造可走隔离许可或可售状态。返回policyVersion、requiredSlots、items(slot与上述受限字段)、currentReadinessNotEvaluated:true。所有随后013提交、独立审核、原件校验仍执行原有屏障。

## 中性送货单内部软件预览

`GET .../dispatches/:id/print-preview`：原授权读和现有delivery.print真实交集；仅OWNER、WAREHOUSE、本人SALESPERSON，单有FINANCE普通读不开放。使用原授权dispatch同只读交易、原真实已发/数量/成本账本的独立一致性校验。销量/供应链的原件、实际付款、价格成本和人员等均不作为预览字段。原冻结销售源显示项目、客户、仓、商品和原基础单位，原实际发运日期/数量、批次/生产日期/效期，批次效期截止不含该日。厂家取实际批次身份：真实原采购冻结厂家吻合用原名称，否则只显示合法同主体实际厂家当前名称且标CURRENT_MASTER_NOT_SNAPSHOT。原移出批次逐实move，数量和通用实际当前签/拒/返状态一致。返回INTERNAL_SOFTWARE_PREVIEW、未正式出凭证、不发行正式DLV编号、无设备回执；不返回业务UUID、DO-UUID、成本、上游资料或人员。无写入、计次或印机调用，软件浏览器打印仅内部非正式预览，不能作签收或结算凭证。

## 验收

原实际SQLite/PG正常采购到货、处置、发运fixture增加：真实厂家候选、实际审核前空/审核后绑定材料、允许角色发现、正式提交独立原校验保持，实际D2所需材料、库存账本零变化、授权角色可读非正式预览且原发量一致。保留原完整代码/测试/压力和恢复，最后冻结成品同SHA完整验收一次；开发编译不替代验收。不改变原支付、税控、公开暴露、生产或正式设备授权。
