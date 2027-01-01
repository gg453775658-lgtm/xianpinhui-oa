# OA C-B4 / 02300 票据登记、勾稽与项目账 — 开发候选合同

本轮为隔离开发，当前从 C1 R3 精确父 `3da713cab8d7d1e3cffccb1dd28627de39f285b8`（tree `362a0640d6bd2448baada25caaeff9c6007e17a9`）构建基础自域；正式连续父必须是实际 C3 022 固定候选。无真实发票、真实税控、银行支付、生产或正式远端。全部业务测试使用合成样本；本合同、编译、私有迁移草稿都不是合并或验收结论。

## 自域事实与读写边界

- 02300 双库同名迁移为 `20261230002300_core_invoice_matching_project_ledger`，12 张新表保存实际人工票据请求/行、事件/命令、最终登记事实、匹配请求/行、事件/命令、匹配封存事实及原行反匹配。原票据/源账/匹配记录不可变。事件与命令、初次与封存事实同一事务；蓝票正额记录，红票以自身规范票号和原已封存蓝票及实际原票行关联新增。票面金额、未税与税额由记录员真实输入，整数分且精确勾稽，零税率无税额；不猜测税务政策。匹配双方按真实实际同主体、项目、往来、方向、税率与剩余三额验证；登记红票必须先解除被匹配的实际额度。蓝/红票不是出具税票，注册不等于收入、现金或库存。
- 角色：12个窄动作（register/match/match.reverse × read/request/review/post）；读取限OWNER/FINANCE实际项目，登记及匹配由当前 FINANCE maker、不同 OWNER review、再不同 FINANCE post，全部相关项目范围重新校验。多项目票据组织级待审/待过账列表与全量详情要求同一实际角色覆盖全部项目权限，项目页逐票行只显示本项目额度、不透传票头他项金额；历史保持。原合法核销不减少票额，原有效业务认定金额由实际014/019与021已封存调整决定；022只提供已收/已付/未核信息，不作为票额扣减。
- 纯域 `packages/domain/src/core/invoice-reconcile/`；DTO `packages/contracts/src/core/invoice-reconcile/`；数据库 `packages/db/src/core/invoice-reconcile/`；route `apps/api/src/modules/core/invoice-reconcile/routes.ts`；自域测试 `tests/core/invoice-reconcile/` 及金额测试。金额采用 bigint，显式DTO字符串。已成立源项目现金、发票、成品/原料不存在第二套业务账。
- `POST /api/v1/core/invoice-records` 与其独立approve/reject/cancel/void/post，真实待审/待过账组织集合查询按状态与可见游标、详情全项目授权；`GET /api/v1/core/projects/:projectId/invoices` 只实际登记票行；`invoice-matches`、`invoice-matches/:id/reversals`、独立批准过账、`invoice-sources/:kind/:id` 返回实际余额和版本；`ledger-summary?from&toExclusive` 的period是真实JournalLine/PostingEvent及现金凭证活动，current是当前原项/票据余额，明确非历史时点快照，不作为法定总账/银行余额。无任何银行/税控执行或虚构到账。

## 连续父与唯一整合者要求（未宣称完成）

1. 先固定真实 C2 021、C3 022 commit/tree；不在正式库跳过任何迁移。独立草稿共同文件（双 schema.prisma 附加模型，domain/contracts/db index、role-catalog、app.ts）只供唯一integrator顺序整合，保留全部真实上游文本与权限/测试新增。双库旧001–022文件不可改，新增023迁移需原真实fixture完整识别及恢复manifest；明确更新所有实际旧测试角色目录期望，不降级原测试。
2. 实际 `InvoiceFinanceSources` 只接 C3 `openItemFacts,cashPartFacts,lockOpenItems,advanceOpenItems` 与 C4 `invoiceCorrection`（读取 C2 真实 sealed posting gross/net/tax＋signed_return_guard generation；缺021直接不可用）。共有 finance_item_guard 同源锁逻辑保持，实际申请/审批校验原限额，最终过账重核并推进水位。匹配自身票行使用同事务稳定锁序。
3. C2 的 readConsumption 在023已装时必须使用 `activeInvoiceMatched(tx,scope,'AR',id)` 获取已封存净匹配，仍保留 C3 真实现金读与同一锁。023未装时不能将未实现误成已经查询现实无票；unknown/不完整结构必须拒绝正常原项更正。C4 `hasInvoiceSchema` 与 `activeInvoiceMatched` 已提供，无第二账或外部请求。真实 AR/AP 基础价税通过实际014/019原批准行读取。
4. 仅在真实完整本地父后把 `registerFixtureInvoiceMatchingRoutes(app, fixtureAuth, actualFinanceAdapter)` 与现已准备的纸票route一起注册；无实际021/022或023不能声称可用。再加023真实双库新HTTP套件到原 `tests/postgres.dbtest.mjs`，以及正确的fixture迁移前缀/恢复清单校验。服务器保持默认health-only，已批准设计外不自行发布UI。
5. 完成真实双库独立测试：原实际 6000 AR、现金全收核销后仍可两张3000票匹配；同一源过量、红票需合法反匹配、采购 AP 票；真实多项目票据、同源并发、真实项目账与原账/恢复证据都不能由纯算术替代。保留原完整SQLite/Node与PG原命令；当前未集成前记录实测范围，不许伪造绿灯。

开发阶段初步实际证据：私有基础自域 `tsc -b tsconfig.build.json` exit0（本地实际编译器命令；pnpm自动离线依赖审查因为忽略 prisma 构建脚本中止，未更改批准/锁文件）。金额单测 3/3，内存SQLite原001–020＋私有023 的新DDL建表语法、12表/12窄权限/空库外键验证通过；该最后一项明确不是连续迁移或HTTP验收。待正式真实 C3 父冻结后复测。

C4实际阶段记录（不是门禁）：基于C3预验a547e768的R1连续SQLite目标实跑9/9（121.95s）。基于C3 R2 e73fea0 且包含待办列表、多项目、双连接和恢复的C4 645135a运行11/13，唯一子项失败在测试对C3已真实核销详情错误读取 `.lines` 而非 `.item.lines`，该次未进入原AR调整；其余真实子项及备份恢复通过。C3 R3仅测试补丁，本包在实际父上修正详情读取及按照实际C2 CREDIT_UNAVAILABLE严格409，并增加原已封存事实完全不变断言，待本候选完整目标复验。

精确R3 1372a51c/tree cb9f35ff 基于C3 R3 f1125cdc 完整SQLite目标组13/13，193.12s，0失败/0跳过/0todo；新增待办、多项目、真双连接、现金先合法反核销仍有票匹配时原C2更正409且来源原账不变，解除票匹配后真实C2价款更正、023真实恢复均PASS。经PM批准再追加实际非零税率[示例]销售签收、源价税三额、错税率/错分摊拒绝和实际正确匹配；此新候选需要重新实跑，不继承R3结论。

R4精确04fca1a/tree9bdffdadd在C3 R3父实际SQLite目标组14/14（173.43s），真实[示例]非零税率原签收5000分、原未税4425/税575，错税率及错误分摊422、正确匹配旧AR已匹配5000但仍未收5000，恢复通过。PM确认的最后正常业务UI契约：已授权纸票组织待办、匹配/反匹配项目列表和详情复用真实同人分离与独立人员资格读取，仅 reviewCandidate / postCandidate 两个候选布尔，非命令可贴账保证，无员工姓名/新权限或真实业务规则改动；最终候选再实跑真实同人false、不同人true以及原命令。
