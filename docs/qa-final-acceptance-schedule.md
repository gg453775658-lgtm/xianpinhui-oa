# 鲜品荟 OA｜最终成品一次验收调度（设计，尚未执行）

核对基线：正式 main `e27e543acf7145a9da1f8bc342ea0c7b5842d506`（#35）；已核对真实开发父 `09929c68a613d70ece2ccd3e8b6e1a610866aee8`（tree `8ba25a3a864ebdb0579c15afecdf6a66f3a8367a`）；三项最终测试补丁及六份补充UI脚本均已合成到同一最终验收候选。最终SHA、tree及全量清单在候选封包/远端回读中固定。本文件为调度及验收计划，不是测试报告；本轮仅改本地测试和调度文档，未执行测试、触发Actions、修改远端或部署。

## 1. 当前真实覆盖登记

- #35 既有完整 PostgreSQL 独立验收曾分23组、约3小时50分，原SQLite及实际PG证据仅针对当时的SHA。官方工作流的PG job超时取消是非PASS；不能当作当前已通过。
- 本地合成草案实读 `tests/**/*.test.mjs` 共56文件；e27原49文件全保留，新增隔离复检、盘点、恢复、D-B3a、CSV预检、029拣配和供应商统计七个入口。逐路径：[SQLite/JS入口清单](qa-final-acceptance-sqlite-files.tsv)。
- 本地合成草案完整PG：主 `tests/postgres.dbtest.mjs` 源文件53个顶层命名test、通过唯一静态import登记的D-B3a模块另1个，共54个；e27原48名逐字保留，新增026复检、027盘点、C-B6a恢复、029拣配、D-B3a、供应商统计六名。入口文件原父内容全部逐字保留，仅附加两个真实PG登记。逐名称：[PG入口组清单](qa-final-acceptance-pg-groups.tsv)。顶层test数、文件数均非递归断言/实测总数，不代替TAP。
- 028 `tests/delivery/media-intake-028.mjs` **已在原** `tests/delivery/draft-services-suite.mjs` 调用，因而通过SQLite的 `live-draft-services.test.mjs` 与PG原024/025组共同执行，不另外单跑同一场景；但必须按下面的真实中文模型配置完成严格验证。
- D-B3a已保留SQLite实际入口并增加 `tests/delivery/demand-board-postgres.mjs`（主PG文件唯一import）。同一原runDemandBoard及真实隔离数据库，不可重复跑注册模块。供应商统计已增加SQLite递归及PG真实夹具登记，覆盖日期口径、独立处置、真实范围、历史统计不回写；>1000完整事实容量与纯即时拒收专项仍记人工验收，不宣称已通过。029真实PG与SQLite入口已保留。
- 028真实样例问题已修正，本地测试定义现在保留英文 `apps/web/src/smart/sb2-example.png`（RICE 12 BOX）原手录修订并严格核实实际模型英文词；新增真正中文原图 `docs/smart/evidence/sb2-local/synthetic-zh-order.png` 与普通表格 `table-example.png`，严格核实原字节、准确货品/数量/单位、实际区位/三列结构，再走人工逐行、现行正式价格、原普通草稿与独立审批。OCR必须在真实模型配置与 `OA_FINAL_REQUIRE_PADDLE=1` 下验收，不能用普通环境人工转写标通过。复杂手写/真实观麦仍需授权脱敏样本。上述新增测试均未执行；补充UI两个入口已加入，同一最终SHA实跑。

## 2. 单一最终构建与 SQLite / 静态

先核定最终候选提交、tree、工作区洁净、迁移连续编号与原历史检查和；原有测试文件及每个旧顶层名称、原子业务和原样本全保留。安装仓库固定 Node 24.24.0 / pnpm 11.25.0 / lockfile，PG17.9 独立合法回环服务。全部数据为 `[示例]` 隔离夹具；原附件、访问权限和原测试保护不变。

最终在当次固定SHA构建一次（如果正式CI已实际完成下列工作，相同执行不再无条件本地重复）：

```sh
# 仅最终候选，隔离授权测试环境
pnpm install --frozen-lockfile --ignore-scripts
pnpm run db:prepare
python3 scripts/check_architecture_docs.py
python3 scripts/check_design_v1.py
python3 scripts/check_design_v2_partial.py --self-test
python3 scripts/test_ci_plan.py
pnpm run typecheck
pnpm run lint
pnpm run build
node --test --test-concurrency=1 "tests/**/*.test.mjs"
```

`build` 已含Web编译与 `tests/ui/check-mini.mjs`。最后一条递归发现当前全部56及最终新增文件；包括UI的登录VM/目录/精度检查。不另跑 `pnpm test`（会重复构建及同一套测试）、`pnpm test:ui`（会重复已经纳入递归的UI单测），除非有关步骤尚未实际完成。静态CI决策检验同样只执行一次，原设计哈希检查保留。

## 3. PostgreSQL 完整组调度

固定同一合法专用PG17.9回环测试服务，遵当前已有 `XPH_ALLOW_PG_FIXTURE=ISOLATED_TEST_ONLY` 和专用 `XPH_PG_FIXTURE_URL` 的fixture约束；不填真实库或其它既有库，不修改原fixture模式。每个原顶层test仍使用它自己的原有fixture工厂与精确历史迁移，真正新建/清理独立测试数据；按组串行，顶层和全部子测/样本保持完整。复用同一最终编译结果，避免每组重新 `pnpm run test:db:postgres` 又构建又重复其他组。

最终由唯一验收编排器在独立临时工作副本从实际 `tests/postgres.dbtest.mjs` 提取其真实顶层test登记表（用正常AST/源范围核验），生成封存的组清单。以下为09929c6合成三补丁和UI补充后核定的54项调度。静态import的D-B3a注册在ESM依赖执行阶段，清单序号为固定文档序号而非实际TAP输出顺序，按完整名称分组，不能按执行位置截取。如果用分组临时入口，必须逐字保留全部原对应 test 声明、共享import、回调及fixture调用，核对所有原登记全集，不修改仓库源测试或任何断言；相对import指向同一固定构建。也可使用Node既有顶层名称选择功能执行原文件，但明确区分本组计划外的名称过滤（其它组有确切实跑证据）与实际被跳过/取消的用例。选定组内的全部子测需真实执行；绝不把过滤计作PASS。任何过滤名称都须在另外且仅一个组真实执行，最后完整登记与通过结果逐条对应。

| 组 | 原登记序号 | 当前完整test名称（54个；不能删名或缩样本） |
|---|---|---|
| G01 | 1–2 | PostgreSQL actual Prisma migration and same posting invariants<br>PostgreSQL actual RBAC migration and same live policy/scope invariants |
| G02 | 3–4 | PostgreSQL actual session migration, same loopback auth/RBAC/revocation<br>PostgreSQL actual previous-two-migration populated DB upgrade to core session |
| G03 | 5–7 | PostgreSQL actual project/customer master migration, same Web/Mini scoped commands/reads<br>PostgreSQL actual previous-three-migration populated DB upgrade and role session invalidation<br>PostgreSQL fixed fresh-fixture login rate concurrency hardening |
| G04 | 8–9 | PostgreSQL actual 00500 SKU immutable unit and project master, real scoped Web/Mini and precise conversion<br>PostgreSQL actual populated previous-four-migration upgrade to SKU, six-role old sessions revoked |
| G05 | 10–11 | PostgreSQL actual 00600 supplier/manufacturer canonical and scoped two-channel procurement choices<br>PostgreSQL actual populated 00500 to 00600 upgrade, OWNER-only session invalidation and preserved SKU/ledger |
| G06 | 12–13 | PostgreSQL actual 00700 warehouse profiles on original anchors and same-role double scoped picker<br>PostgreSQL actual populated 00600 to 00700 upgrade, old scope/parties/SKU/ledger preserved |
| G07 | 14–16 | PostgreSQL actual 00800 immutable safe evidence originals, scoped two-channel HTTP and offline copied references<br>PostgreSQL actual isolated bounded evidence store<br>PostgreSQL actual nonempty 00700 upgrade: existing records and precise OWNER/PURCHASER invalidation |
| G08 | 17–18 | PostgreSQL actual 00900 evidence register, independent review and verified version-bound original<br>PostgreSQL populated 00800 to 00900 preservation and true 8/9 attachment manifest recovery |
| G09 | 19–20 | PostgreSQL actual 01000 purchase order immutable plan, exact price/tax and independent review<br>PostgreSQL real populated 00900 to 01000 purchase migration, historic evidence/ledger and old six-role sessions |
| G10 | 21–22 | PostgreSQL actual 01100 disabled-only feature catalogue and independent current OWNER approvals<br>PostgreSQL actual populated 01000 to 01100 migration, precise OWNER session revocation and evidence recovery |
| G11 | 23–24 | PostgreSQL actual 01200 physical receipt, independently confirmed facts and nonprice scoped reads<br>PostgreSQL actual populated 011→012 upgrade, true evidence-reference preservation and scoped session |
| G12 | 25–27 | PostgreSQL actual 01300 independently reviewed quantity disposition, explicit policy and V3 attachment references<br>PostgreSQL genuine populated 12→13 migration preserving D1/11/09/ledger and exact affected login tokens<br>PostgreSQL actual R2 trusted causal clock bounds and stable historical receipts |
| G13 | 28–29 | PostgreSQL actual OA014 goods receipt atomic posting plus real private ledger<br>PostgreSQL actual populated 13→14 keeps actual independent approvals, V3 originals and existing sessions |
| G14 | 30–31 | PostgreSQL actual 015 grade independent current role approvals<br>PostgreSQL populated 14→15 retains actual GR/AP, scoped role sessions and V3 originals |
| G15 | 32–33 | PostgreSQL actual OA014-B scoped current quality and FEFO candidate reads<br>PostgreSQL actual populated 14→15 read eligibility and unchanged V3 restore |
| G16 | 34 | PostgreSQL 016 manual sales source, independent approvals and zero fulfillment/financial side effects |
| G17 | 35–36 | PostgreSQL 01900 actual independent signature and receivable<br>PostgreSQL 01900 actual signed-int64 sale/transit boundaries |
| G18 | 37 | PostgreSQL 01800 formal dispatch and in-transit inventory |
| G19 | 38 | PostgreSQL 01700 real customer policy, reservations, explicit terminal, nonempty upgrade and conservation |
| G20 | 39–41 | PostgreSQL 02000 actual refusal, return and quarantine<br>PostgreSQL 02000 real wide return and more than 200 source pages<br>PostgreSQL 02000 actual int64 return cost |
| G21 | 42–44 | PostgreSQL 02100 signed physical return and evidenced value correction<br>[示例] PostgreSQL022 real internal cash registration/partial and reversal approvals/actual journal<br>[示例] PostgreSQL 02300 actual independent paper invoice matching and project ledger |
| G22 | 45–47 | 024 [示例] actual PostgreSQL role-scoped delivery draft, no posting<br>024/025 [示例] actual PostgreSQL role-scoped delivery and text drafts, no posting<br>[示例] PostgreSQL populated 023→024→025 retains manual sale and prior feature decision |
| G23 | 48 | PostgreSQL actual ADMIN quality task discovery and original independent review |
| G24 | 49 | PostgreSQL 02600 [示例] 真实隔离实物、三类来源、多轮独立复核、账与资产不变 |
| G25 | 50 | PostgreSQL 02700 [示例] 两人盲盘、逐层差异与水位，不改库存/成本/账 |
| G26 | 51 | PostgreSQL [示例] C-B6a independent fixture recovery, whole data/evidence, fresh roles and incomplete package rejection |
| G27 | 52 | PostgreSQL [示例] 02900 manual picking and actual delivery outcome |
| G28 | 53 | D-B3a [示例] actual PostgreSQL approval, held, dispatch, shared FEFO, no ledger change and scope isolation |
| G29 | 54 | PostgreSQL [示例] supplier receipt facts: date denominator, independent disposition, scope and immutable history |

G20（拒收返仓压力、大样本）、G21（签退/资金登记/发票）可事先按各原顶层test再切独立完整子组（不缩短测试内容）；组限时根据真实历史耗时判断，不能为凑预算截断一个test。G22的024/025组内已经覆盖028实际文件/图像草稿；G26包含实际恢复，不再重复跑恢复CLI。

最终新增覆盖G27为029拣配/真实发运关联及签拒，G28为D-B3a隔离只读真实需求队列，G29为供应商真实统计；目前入口已完整登记，全部待最终实际执行。注意G28的静态import被主文件执行时不得另外重复执行独立模块；若按名称过滤，仍须完整核子测和实际通过数。最终稳定SHA重新核原48个名称及新增全部登记，不能只数主文件53个。供应商样本、D-B3a真实范围与029真实预占/发运引用、两类退返及部分签拒不得用数据透传示例替代。

每组留完整TAP、名称覆盖、真实执行时长、退出码、tests/pass/fail/skip/cancelled/todo（选定组的实际skip不得掩盖）。全部组完成之前不报完整PG通过。无代码、环境及fixture变化时，基础设施中断仅恢复未完成完整组，其它已经成功的组不再重复；若有代码修复进入新SHA，按实际变更及共享迁移/调用影响重新安排，最终证据明确对应最终版本，不能把旧结果假冒成新结果。

## 4. 028 本地中文模型及恢复报告：同次测试留证

现028接受 `OA_INTAKE_PYTHON`、`OA_INTAKE_PADDLE_MODELS` 作为已经授权的本地可执行和模型路径。最终仅使用现有批准本地Paddle CPU版本和真实模型文件清单校验（详见 `docs/smart/sb2-offline-image-candidate.md`），不接云、不使用真订单、不自动下载或切计费服务。隔离模型不可用则明确“真实中文OCR验收未完成”，不能把降级手工转写称真实识别通过。

两库对应028完整普通草稿组均在真实模型配置且 `OA_FINAL_REQUIRE_PADDLE=1` 下核实际 provider及中文输出、通用CSV、普通中文表格行与人工纠偏、不同合法同内容源、同凭据重试、版本与实际原件、逐行证据、正式报价、普通DRAFT唯一及原独立销售审批、确认不预占/入账。人工降级也是独立正当场景，不能代替强OCR断言。保留真实原始候选和纠偏输出证据但只用公开合成样图；不得把真实业务原件输出到公开日志或仓。已有普通表格真实行提取不保证复杂表/手写识别准确率，真实样表仍单列实际验收。

C-B6a 同样由SQLite完整递归和PG G26各运行一次：真实独立合成数据库+附件快照→第一独立备份→第二新目标→全部表/真实关系/金额/库存及证据/新角色合法范围验证；检查源没变、缺损附件拒绝、不连正式库。现两条test调用报告但只断言状态；建议在最终同一次真实执行输出经原设计审定的非敏感完整性摘要、各阶段实测耗时和结果，不为另拿报告再跑 `scripts/isolated-recovery-drill.mjs` 一遍。不作营业在线RPO/RTO承诺，不读取实际公司数据。

## 5. 实际 Web、原生 VM 与软件打印

现有UI回归并非重复浏览器跑多个相同流程，而是按原独立测试职责各一次，在隔离SQLite与真实Fastify/Vite本机回环服务上走实际业务。按原要求设置 `XPH_UI_FIXTURE=ISOLATED_TEST_ONLY` 与独立截图目录，已构建一次：

- `node tests/ui/browser-fixture.mjs --quality-flow`：内部自带 `browser-smoke.py` 的六角色真实登录和采购到货动作、`browser-flow.py` 的真实行政质审/财务确权/老板复核、入库/预占/出库/签收、`nativeSign` 的真实签收VM。因此不再独立运行无参数smoke、普通 `--flow` 或 `mini-sign-flow`。
- `node tests/ui/warehouse-native.mjs`：原真实仓库Page VM，正常库存边界和回包/实际操作证据。
- `node tests/ui/drafts-browser.mjs`：原两类旧来源实际普通草稿Web流程。
- `node tests/ui/reverse-browser.mjs` 与 `node tests/ui/finance-browser.mjs`：原拒返/已签红冲及核销、发票、项目账真实界面和独立角色证据。
- 新补充UI的两个实际入口均已合入：[定义与证据说明](../tests/ui/next-candidate/README.md)。同一最终编译产品、各入口独立新建隔离SQLite，实际 Chromium/Web 与真实 Page VM HTTP：

  ```sh
  XPH_UI_FIXTURE=ISOLATED_TEST_ONLY XPH_UI_SCREEN_DIR=/approved/local/example-ui-evidence OA_FINAL_REQUIRE_PADDLE=1 node tests/ui/next-candidate-browser-native.mjs
  XPH_UI_FIXTURE=ISOLATED_TEST_ONLY XPH_UI_SCREEN_DIR=/approved/local/example-ui-evidence node tests/ui/next-candidate-fulfillment.mjs
  ```

  首项检查026隔离复检与独立复核、027盲盘真实差异、证照待审临期、供应商事实报表、028真实CSV/中文图片原件/人工纠偏/报价/普通DRAFT，真实原生复检/盘点/图片录单；第二项检查029实际拣配及独立复核、软件标签、真实原Core发运关联与内部任务、实际原生签收及拒返隔离。两个入口只输出实际生成的回执/PNG/状态，不覆盖原验收，不等同微信真机。供应商统计/证照待办/CSV无对应原生界面，仅验Web。D-B3a保持隔离候选的真实双库入口，尚未作为正式导航开放；补充Web/VM脚本并未代替其业务、200行/层断点或页面专项验收，不冒称已正式上线。实际截图和UI证据供Muse按v1/v2对稿，未获批的页面设计明确后置。
- 软件PDF/标签从真实冻结送货与批次数据生成，实际校验页面尺寸、页数、长字段/分页、软件打印输出；电子秤、实体标签/针式打印、相机、微信开发者工具及真机/渠道验收均独立报告。Page VM并非微信真机认证，软件PDF并非实物出纸。

## 6. 正式 CI 取舍与结论边界

现有 `.github/workflows/verify.yml:239–298` 仅一个PG job（65分钟），时长已证明不足；当前没有矩阵分组选项，`ci_plan.py` 报结果及proof沿该单job。若用户另行批准仅调度调整，可用公开GitHub标准runner的合法矩阵，把上述实际完整登记manifest按实测时长分为各自独立PG17.9 fixture服务组，统一同一checkout/build身份、最终gate证明所有真实组完整实跑且每组PASS，不漏组/不重叠、不修改测试阈值或断言；静态及SQLite一次，PG分组一次，独立人员审核实际制品并补实际UI/本地模型/恢复制品。只调整调度，不利用额度或生产环境。当前方案未经修改，已取消的历史CI不可算绿色；在没有实现合法分组工作流的情况下，独立串行完成PG证明本地实跑，不保证现官方单job完成。

只在最终候选稳定时执行一次完整验收。旧SHA的完成不得当新增候选的实时结果；未准备完也不预先触发CI。最终报告逐项列实际SHA、迁移、命令/工具链/模型版本、完整通过/失败/跳过状态、角色流程及原证据、UI截图与实际未覆盖范围。真实经营（食安放行/损耗、期间与期开账、供货承诺、实际司机等）、真实支付/税控、实体打印与发布/生产/外部服务保持原授权限制。尚无最终结果的项目一律未验收。
