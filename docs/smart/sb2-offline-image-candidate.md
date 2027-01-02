# S-B2 独立本地候选（不是生产入口）

依据：`docs/roadmap-business-bundles.md` S-B2、`docs/spec-ai-intake.md`；交互参照 design/v2/web-18 和 mini-12/13。输入、输出只在本地工具，网页、小程序、服务端和功能开关没有改动。

工具：`scripts/smart/offline-image-candidate.py`。Linux/Python 3/Pillow；可选已安装 /usr/bin/tesseract（含 TSV 配置与英文模型）。不自动安装、更新、联网或存图。输入只能是单张 JPEG 或 PNG，从 stdin 接收，4 MiB、最长边4096、总像素200万；输出仅通过 stdout，包含原件摘要、正向坐标系尺寸、候选词或人工候选行、区域，与不可投递标记。请勿将 stdout 接到共享日志。图片进入来源绑定但不会建立实际附件或访问凭据；哈希不是授权。仅用于私人开发环境，未注册 API、无后台进程。

- 默认：`python scripts/smart/offline-image-candidate.py < image.png`。不调用 OCR，不冒充中文识别，提示人工录入。中文、手写、表格语义、翻页照片均未自动识别，不能用英文模型代替。
- 英文印刷/数字示例：`python scripts/smart/offline-image-candidate.py --printed-english < image.png`。本机 Tesseract 读取重新编码的像素；返回有坐标的单词片段、同行标识及原始评分提示，不代表 SKU、数量、单位已确认，不返回订单。整个匹配/单位/报价仍必须人工核对。
- 中文人工候选：经授权操作者在原图上逐行录入自己的转录与区域，存本地私有 JSON。格式：`{"imageSha256":"原图实际64位摘要","lines":[{"text":"[示例] 米粉 2 箱","regionXYWH":[10,12,130,30]}]}`。以 `--manual-json local-input.json < image.png` 传入；脚本自己对原图重新算摘要、不匹配即拒绝。区域按修正 EXIF 方向后的图从左上开始，原图没有变更。CJK 行标记 HUMAN_TRANSCRIPTION，绝不标成模型识别。CLI 不会替用户擦除私有输入文件。
- 将来启用 PaddleOCR 时使用项目规定的独立本机 worker；补真实版本/权重/许可/校验和、禁网/资源隔离、有授权的中文测试集后才可报告中文 OCR。不要为试跑调用云 API 或自动下载权重。本包未设“空壳” Paddle Provider 或伪造一条结果。
- 不对接 `SMART_TEXT` 或销售草稿写接口。输出仅本地私有来源 `IMAGE_LOCAL_CANDIDATE`，不是数据库枚举。人工确认后的实际草稿、附件/授权/幂等凭据、图片来源枚举、开关与统一写事务，待总框架师批准共享契约后接入。余额/过账/库存/应收没有入口。

本次开发环境是 Pillow 13.0.0、Tesseract 5.5.0，只装 eng、osd；未装 paddleocr、paddle。一次[示例]离线打印输入 EXAMPLE RICE 12 BOX 得到 EXAMPLE / RICE / 12 / BOX 四个带原区位的候选词。默认路径对同一张图明确告知手录，返回零候选。该演示不证明任何中文/手写/表格准确率，不是最终验收。不处理真实订单、无新增 Node 依赖或迁移，也不改 CI。

## UI 候选（web-18 的并排原图与逐行核对局部）

`apps/web/src/smart/ImageCandidatePreview.vue` 是未注册的示例组件，只显示仓库合成图 `sb2-example.png`。没有真实图片选取、上传控件、正式 API、角色或任务队列，不冒充授权；未启用功能时仍不可从菜单访问。默认人工代录；点击英文历史样例载入固定合成记录，原文及区位来自真实离线 Tesseract TSV 的同行词合并；头部标签是非订单行，可人工填写原因剔除，其余文字及人工添行可逐项核对。编辑、切换剔除或修改原因撤销已核对状态。重置清空本地内存，无持久化。行全核对只是示例进度，不发起订单草稿确认。没有实现 web-19 真实统计、中文 OCR 或小程序设备验收，也没有修改已批准的 v2 原型。
