# 02100 · 已签实物退货和金额红冲

**归属：core；本地受控候选依赖 02000。** 这不是实际付款、退钱或开红字发票。01900 原签收、销售、在途和历史分录均不改；02000 未签拒收独立。支付/税控/生产不在此包。

## 工作流及对象

- 物理退货：仓管按已签片段选择原出库批次、退回数量、实际到货日及手工证明编号。店主独立复核，另一位财务过账，同一事务结清本次价税与成本并生成隔离库存；永不直接进入 FEFO。不同组织/项目/往来/仓/原签/批次/数量不对应不受理。
- 价值更正：财务登记原已签收剩余全部价税，店主独立复核，另一财务过账。不得填任意金额，不伪造退货、恢复在途或合格库存，不碰 COGS。以后若原货实际返回，可仅恢复原实际片段成本及隔离数量，引用 priorCorrectionId，不重复冲减应收。
- REQUESTED → APPROVED → POSTED；拒绝、撤销和作废不记账。请求、审批、过账为不同真实主体；过账当刻重验原经办/复核人仍有效且有项目和仓授权。审计、幂等回执、会计单、凭证、应收红冲、实物隔离及 outbox 同事务。
- 来源：已封 delivery_signature_posting 的实际 Q/G/N/T/C，按 delivery_signature_post_line 原 transitLineId+lotId 逐项追溯。累计退量 x；冲减价税按 halfUp(G×x÷Q) 与 halfUp(N×累计冲减总价÷G)，本次取相邻累计差，不按新售价；成本按各原签片段独立累计，不重估。零金额且零成本的合法实物只登记数量，不冒造借贷；纯金额零额拒绝。
- 科目：借销售收入、内部税清算，贷应收；物理退另借库存资产（隔离）、贷销售成本。原会计日期不改，新分录按实际过账日；单列人工取证日期。
- 唯一事实：receivable_adjustment(receivable_id,org_id,project_id,customer_id,request_id,credit_cents) 正整数，每条对应已封真实红冲；原正 AR 不复制。物理隔离以 signed_return_post_line.returned_layer_id 唯一表示。原 FEFO 不读取该表。
- C3/C4：creditsForAr 只读返回每原AR物退和纯价红冲两项；净认定=正向原额−两类红冲。C3净应收=净认定−有效核销。C4匹配额度用净认定，**不减现金**。readConsumption 仅在精确021表明现金/发票模块尚不可用；022/023须接实际消费与共同原项串行守卫后才列入许可。未知状态不放行，须先合法解除下游占用。

## API 与权限

仓前缀 /api/v1/core/projects/:projectId/warehouses/:warehouseId。读允许 OWNER、FINANCE、WAREHOUSE，SALESPERSON 仅自己单。金额/成本只返具实际财务/账簿授权者。

| 方法 | 仓前缀后的路径 | 语义 |
|---|---|---|
| GET | /signed-return-sources、/signed-return-sources/:signatureId | 原已签片段、剩余量与 correctionVersion |
| POST | /signatures/:signatureId/signed-returns | kind、actualDate、proofReference、expectedCorrectionVersion；PHYSICAL_RETURN 必填 receivedAllocations（transitLineId/lotId/returnedBaseQtyE3），VALUE_CORRECTION 禁传 |
| GET | /signed-returns、/signed-returns/:id | 单据及状态；财务另见封账金额 |
| POST | /signed-returns/:id/approve、reject、cancel、void、post | expectedVersion；审核/入账需 manualProofReviewed=true；post 另需 expectedCorrectionVersion；拒绝等需固定 reason |

正向签收、原始单据和原始账户总额仍保留；当前净额用项目 /receivables；库存与统一退回隔离层接 /inventory-positions 和 /return-quarantine-layers，不双算020拒收。

事件 SIGNED_RETURN_POSTED / SIGNED_VALUE_CORRECTION_POSTED。后者使用00100允许的32字符内名称，不改通用事件约束。新迁移 20261230002100_core_signed_return_and_red_correction；无新增依赖、端口或环境变量。本文为候选契约，不代表已独审、通过三门禁或合并。
