# 02800 受控录单：CSV、原图、原订单池（本地开发候选）

母树 706e756c；02500 文字录单、02600 核心隔离复检、02700 库存盲盘均已占用。本包不修改这些历史迁移；SQLite/PostgreSQL 同名新增 20261230002800_intake_source_and_confirmed_drafts。不是 main、生产功能、独立验收或上线声明。

|入口|服务端来源 / 独立开关|界面|
|---|---|---|
|通用 UTF-8 CSV（一次一个实际客户的一张单）|DELIVERY_FILE / delivery.fileImport|电脑端配送中心「CSV 录单」；web-04 字段骨架|
|本地 PNG / JPEG，中文印刷/普通表格或明确人工逐行转写|SMART_IMAGE / smart.imageIntake|电脑端智能工具「图片录单」（web-18/19）；原生微信项目工作台→授权仓→图片录单/原图核对（mini-12/13 同一页双阶段）|

两开关各需双不同老板审批，初始没有任何开启记录或种子；CSV 依赖 delivery.orders/prices，图片再依赖 smart.aiIntake。业务员须同时有本项目、实际仓库、销售和客户范围。当前仅隔离型 API 挂载；不注册任何外部服务。原文、原图、行内容不可放进公盘/静态页面、普通审批摘要或原采购附件入口。源单号+命名空间是可选稳定身份；图片不接收该字段。原件摘要只作完整性与重试校验，不是订单唯一身份。

## 经办人的动作

1. 在实际项目/仓/客户下上传原件。服务端验证隔离会话与效力，两次校验夹住本地识别，OCR 不持数据库事务。capture 请求号在组织、项目、来源类型内唯一；同键不同内容拒绝。原件以私有 DB 正规 base64 字节表示保存，原名称不参与身份；版本不可变，修订必须明确指定原 sourceObject/version，不覆盖已确认销售单。
2. CSV 严格 UTF8、表头不可重复；保留原物理起始行与原列，含“外部单号”或“客户编码”的多订单/多客户文件拒整单混入。其他列不给身份或价格语义。非该通用契约的文件先按单分拆；未声称适配真实观麦、XLS/XLSX。原图只接单帧 PNG/JPEG，上限4MiB、归一化200万像素；保留视觉行/可疑碎片的区域。单任务最多500候选，普通草稿最多200保留行。
3. 人工逐行保留/剔除/仅备注并说明理由，可并排录入纠偏。保留项必须从真实 SKU/当前单位版本选择，明确数量。OCR/源表金额不是正式价格。人工确认前，系统复用既有四层生效报价、单位、舍入和正式价版本；报价摘要随证据、版本、行选择变更，不接受客户提交的服务端总额。
4. 人工勾选金额、完整行集合后，统一调用 createLinkedDraft，在一笔事务内保存普通 sales_order DRAFT、来源链、逐行正式价凭据。一个来源对象最多一张普通单；重试原确认回原回执。普通单随后走原销售提交/独立审批规则，不自动预占、发货、应收、开票或收款。

## API / 数据

- GET 旧 capabilities 在028新增 fileImport、imageIntake 实态；未到028保留旧响应，cloudIntake 恒 false。
- POST /api/v1/delivery/projects/:projectId/file-intake 或 /api/v1/smart/projects/:projectId/image-intake：capture 请求号见 Idempotency-Key；客户、仓、mediaType、原件字节；可选受控身份与明确修订。GET 各入口 /:taskId/:version 仅本人授权返回原件及行。POST /:taskId/review 结算复核报价，POST /:taskId/confirm 需服务端 fingerprint、版本、明确 totalsChecked 和所有 reviewedLineRefs，不接受前端价格。
- intake_origin = 真实独立来源；intake_capture = 版本化原件/来源捕获回执/原始片段与物理位置；intake_review = 逐行决定和服务端计划摘要。不另建订单池，不拿 SMART_TEXT / INTERNAL_PROXY 代称文件。备份水位验证原件摘要，公开输出不含原图/文本。
- 环境新增可选 OA_INTAKE_PYTHON（绝对可执行路径，默认 /usr/bin/python3）与 OA_INTAKE_PADDLE_MODELS（已私下备妥并与清单核对的本地模型绝对目录）；不改旧环境变量/端口，不新增 npm 依赖。依赖仓库已提供的 scripts/smart/offline-image-candidate.py 及 Pillow；本地识别需项目已批准的 PaddleCPU/两个权重及独立离线网络命名空间，无运行时下载。模型或离线隔离不可用时，只给人工模式，不走云；图片解码不可用则拒绝而非泄露。mini 只调用既有本机隔离 API；长耗时识别受真机微信实际 HTTP 超时约束，需最终真机确认，超时用原请求号恢复。
- 原件敏感信息只在授权环境，使用者有权处理才可上传。未接真实客户、无计费、无真支付、无生产或小程序发布。

## 最终验收入口（此包非验收报告）

在同一最终 SHA 用既有 SQLite 普通服务套件 tests/delivery/live-draft-services.test.mjs、PostgreSQL 的对应 tests/postgres.dbtest.mjs，内含 media-intake-028.mjs。以已核准本地模型配置 OA_FINAL_REQUIRE_PADDLE=1 后强断言中文识别非空，不能把人工降级当 OCR 成功。覆盖默认关闭、双人开关分离、同内容两个合法订单/同请求重试、稳定外部单、历史版保留/拒用、逐行缺失、正式重价、确认重放、普通订单审批、应收/库存不自动记账。最终同时按 web/mini 实际项目进入、手抄/纠偏/报价/草稿及原订单详情验屏；附实拍/开发者工具截图，不用 HTML 示意图顶替。复杂手写/实际观麦多页表需脱敏样本；没有证据不承诺准确率。
