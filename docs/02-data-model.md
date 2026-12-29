# 02｜数据模型与不变量 v1.1
本文件是逻辑模型契约，下列“组”不是宽表。开发师每个模块补充实体图、迁移 DDL 与约束测试。内部 UUID；对外单号独立唯一。民用业务日 Asia/Shanghai，用 DATE/ISO 日期；审计 UTC 时间戳。金额/数量 64 位有符号整数；API decimal-integer string 传输，TS 领域使用 BigInt，拒绝缺单位、负业务数量、浮点、精度溢出。DB 建 FK、UNIQUE、CHECK；跨行总量在事务内条件更新+来源唯一键。不可删历史主数据 (RESTRICT)，停用不破坏历史快照。

| 表组 | 主要字段与关键约束 |
|---|---|
| organization, department, user, role, permission, user_role, role_permission, project_member, warehouse_member, session | org 为单一经营主体但纳入业务作用域；user(org,login)唯一；服务端会话可撤销；scope/project/warehouse/owner 条件叠加，禁用立即失效。 |
| project, customer, supplier, manufacturer, sku, sku_unit, warehouse, party_project | project(org,code)唯一、owner/delegate、生效区间；合同/客户与项目映射明确。同一供应商可为多厂家渠道，生产资质按实际生产主体查。sku 单位换算有版本与精确整数比，行冻结换算和价税。系统维度 COMMON_POOL、OVERHEAD 不可用于对客销售。 |
| doc_header、各品类 doc_line、doc_link、doc_snapshot、posting_event、idempotency、outbox | header(org,doc_type,no)唯一；行含 header_id,line_no,project_id；行头关系用复合 FK 或等价同事务约束。status、version、source/ref、业务日、经手/审批/过账人。event(org,source_line,event_kind,occurrence)唯一；partial签收等 occurrence 为本次履约行ID。scope+actor+operation+key 唯一绑定规范化请求摘要，不把 key 本身当权限。 |
| purchase_order + lines, receipt + lines, inspection, evidence_version, lot_evidence, compliance_rule, quality_decision | PO 行累计收+拒≤允许收货量，短交留待补/批准关闭。receipt_line 有供应/厂家/生产批、实收与拒收、进货日、生产日、包装到期/保质期、项目、当时规则版本；质检逐条证据带适用主体/SKU/生产批/有效期/复核人/撤销。 |
| production_lot, cost_layer, stock_bin, reserve_line, stock_move, inventory_count, transfer, transit_line | lot 记录厂家+品+真实厂家批号+生产日；相同组合日期/有效期冲突人工隔离不自动新造。layer 唯一 source_receipt_line+split，记录来货日、购价、采购项目、原始量/金额。stock_bin(layer,warehouse,location,stock_project,quality_bucket)唯一。move 来自过账行，from/to、量与实际成本成对，回溯 lot/layer。转仓、发货途中用 transit，不能新建断链批次。盘点快照有水位，期间移库须重算或冻结后再批。 |
| sales_order + lines, stock_out + lot_lines, delivery + lines, receipt_signature + lines, return + lines | 每一签收/拒收行关联原送货行和其具体 lot splits；禁止跨客户/项目借用签收。送货单号唯一，打印快照含多批次、原货价、税额及版本。累计发出≤订单量，累计签收+拒收≤发出，累计退回≤可退数量。 |
| journal_event, journal_line, open_item(AR/AP/预收/预付), cash_entry + project_parts, allocation, fiscal_period | 双边管理分录按 event/company 校平（借分=贷分，非税务总账）；journal_line 带 project_id、科目、币种CNY、借或贷；跨项目桥接分录/内部转移在合并视图抵销，项目报表不得将结转算收入。open_item 外键对应确认行、往来方、项目、方向、应到期日；现金登记不执行转账。allocation 同币/项目/往来/同应收应付方向，两个端点均不得超额。关闭期不回写，下一开放期做有据调整。 |
| invoice, invoice_line, invoice_match, red_invoice_ref, expense, expense_split | 发票号码+代码（代码缺失归一化）+开票方/适用票制唯一；票头价税=分项目税率行汇总；匹配指向 open_item 或其批准冲减行，解消是负匹配引用而非覆盖。现金和发票两套额度分别统计。不得以蓝字/红字登记代税控操作。 |
| import_job, import_source_line, mapping_version, match_candidate, import_reference, attachment, document_attachment, audit_event, backup_manifest, approval_task | 源系统/单位/订单号/源行/版本唯一；附件真实哈希、内部对象键，不以原文件名作路径。权限跟业务；审计记录只追加。审批任务包含 policy_version、审批人、决定时的 doc_version，编辑后原审批废止。 |

**价值规则**：1元=100分=10000个 price_e4 单位，1基础单位=1000个 qty_e3。行含税分=ROUND_HALF_UP(qty_e3×价_e4/100000)，保留完整整数中间值；行未税分=四舍五入(含税分×10000/(10000+税率bps))，税=差额。票面明确税额以登记实票为准，差异待核不擅改。退货/红冲以原正数分摊的相反数，不重新舍入。成本按批准政策冻结价税组成和层总值，不推定纳税身份。分批出库成本/订单分批签收价：累计分配差分，如按量分最终总分C、总量Q，本次分额=round(C×累计量/Q)−上次累计额；末次自然补齐。成本跨退货引用原 lot_line 已确认金额比例，禁止重复恢复。库存余额与资金余额只以过账流水导出，缓存可重算不作另一真相。

**校验集合**：逐层 onhand = 合格未锁 + 合格已锁 + 隔离；在途单列（不在仓库可售）；全公司期初+净外部入−净外部出=各仓在库+发运/调拨在途。试算：AR净额 = 签收原额−退货/折让−净核销；AP同理；收款登记=已核+未核；未核为预收不能计新收入。项目销售成本按实签原层转出，合并毛利=Σ业务项目毛利+系统项目原生毛利；共同费用分摊前后集团总额不变。每日/每次恢复跑双向追溯、孤儿外键、事件唯一、库存数量/价值、签收/退货/发票配额和借贷平衡，有一分/一最小量不符即阻塞。
