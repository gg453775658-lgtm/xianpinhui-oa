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

## PP-OCRv5 本机 CPU Provider 进展（实际合成图，非发布）

在既有 CLI 追加可选 `--paddle-local-dir`。开发机 Python 3.12/x86_64，使用临时独立 venv 内 PaddlePaddle 3.2.0 CPU、PaddleOCR 3.3.0、PaddleX 3.3.13、OpenCV contrib 4.10.0.84、Pillow 13.0.0；不使用 GPU、云 OCR、账号、计费或正式订单。依赖版本不能因未来 PyPI 解析变化视为验证过。

官方依据：[CPU 安装](https://www.paddleocr.ai/v3.3.0/en/quick_start.html)、[3.3 OCR 推理/模型列表及参数](https://www.paddleocr.ai/v3.3.0/en/version3.x/pipeline_usage/OCR.html)、[项目 Apache-2.0 许可](https://github.com/PaddlePaddle/PaddleOCR/blob/main/LICENSE)。下列权重仅从官方模型列表链接下载用于本机推理，不将模型复制到公开仓库，二次分发前核实对应权重许可。开发机已经验证官方下载与 CPU 推理成功：

| 组件 | 来源 | 下载文件 SHA-256 |
|---|---|---|
| PaddlePaddle 3.2.0 CPython3.12 Linux x86_64 | [官方 CPU 包源](https://www.paddlepaddle.org.cn/packages/stable/cpu/) | 2c17f675a25ebd0675f703f7b82777ea92db0c360bd55a5c6b2dfaad7bc3f260 |
| PP-OCRv5_mobile_det | [官方模型](https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/PP-OCRv5_mobile_det_infer.tar) | 50446e5d01ac2a73d5319c89513281f6578414c888c602f9af13f93feefffc58 |
| PP-OCRv5_mobile_rec | [官方模型](https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/PP-OCRv5_mobile_rec_infer.tar) | 566b9512b34e34a9f0db54d87b51fa5a0b9ed2cf1ab7e49728cc0b8b5a64f414 |

准备一个独立 venv，安装上述已核对版本的软件包、Pillow，模型只解出各自的 `inference.json`、`inference.pdiparams`、`inference.yml`，分别放在本机私有模型目录的 `PP-OCRv5_mobile_det` 和 `PP-OCRv5_mobile_rec` 子目录。归档哈希须与上表核对（这些摘要为本次下载记录，并非厂商签名）。模型根目录中的 `approved-model-files.json` 必须由运维确认，是以相对文件名为键、实际文件 SHA256 为值的清单，精确覆盖两个模型目录的所有文件。附录证据包同时保存本次六文件清单，未把可执行模型文件放进证据或仓库。

调用：

```sh
# 在获批的隔离 Linux 开发环境，使用该 venv 的 python
/path/to/venv/bin/python scripts/smart/offline-image-candidate.py \
  --paddle-local-dir /private/approved/models < synthetic-zh.png
```

固定显式模型路径、CPU 2 线程，无自动下载或外接 provider；去除图片原始元数据后传入 worker 的是重新编码的像素。父进程启动独立 Linux 用户/网络命名空间，worker 检查与父进程网络命名空间不相同；没有网络接口接入外网，worker 的 HOME/TMPDIR 是一次性临时目录，隔离失败/模型缺失/哈希不符/超时等不会落到联网识别，只返回手录降级。禁止把此模型目录、环境缓存或客户图片纳入仓库；worker 不提供公网或内部 HTTP 接口。模型目录需管理员独占/只读，CLI 文件摘要不是授权或签名。云环境临时 venv 实际约1.1GiB，释放重启后可能需重建。

本次一次真实运行合成印刷样图（1024×300，SHA256 80df5b7a219c4db57a75e07f461876645bc774e3e237f6049703ba6be27d3197），得：
- `[示例]合成采购录单`，原图 XYWH [23,27,433,62]，99.43；
- `米粉12箱`，[21,120,226,58]，99.99；
- `胡萝卜８公斤`，[22,200,295,57]，92.64。

评分是 OCR 模型信号，不是正确商品/SKU、数量和单位的批准，也不代表普遍识别准确率；全角数字保持原识别文本，由后续人工确认。返回 `requiresHumanReview:true`、`dispatchable:false`、`persisted:false`。该次既未使能生产开关，也未接入 GUI、API、订单或资金写链路。

尚未验证：手写/复杂表格、低清与旋转、离线生产容器和资源长期负载、正式附件及订单来源事务与权限、实体办公端/小程序端上线。仍需最终成品验证，不能把单张图的开发证明称为最终验收。

## 普通印刷表格的坐标行候选与人工纠偏

同一离线 CLI 可选 `--table-layout`，只根据原观测框的纵向相交程度产生待核对视觉行，行内按横向位置排序。原识别 `observations` 原值和区位保留；每行以 `observationIndexes` 引用，纵向歧义列在 `unresolvedObservationIndexes`、横向重叠需人工判断。不推测表头、商品、规格、数量、单位或金额的业务列，`columnSchema:null`。不能把合并单元格、透视弯折或未检测文字称作已正确解析，需看原图人工复核。

本机同一已安装模型在隔离无网命名空间另一次运行明确标记的 1050×420 合成普通三列表格，返回四个视觉行：
`[示例]合成采购表`；
`货品 | 数量 | 单位`；
`米粉 | 12 | 箱`；
`胡萝卜 | 8 | 公斤`。
本样例 unresolved 为空，原始 JSON 附证据；不是一般表格准确率或手写/合并单元格验收。

人工改值不需重跑 OCR。保存原候选 JSON 私有文件，以其**原始字节**的 SHA256 制作人工纠偏 JSON，例如 `{"candidateSha256":"实际摘要","corrections":[{"observationIndex":5,"original":"米粉","value":"细河粉","reason":"对原图/实际订货要求人工复核"}]}`。索引按实际原观测数组确定。调用 `python scripts/smart/review_table_candidate.py --corrections local-correction.json < candidate.json`，输出完整原候选及单独的人工建议值和原因；拒绝原候选改动、错误原值或重复索引。只是本地纠偏证据，不是已审核订单、签名或授权。正式人工勾选、商品与单位/价格/差额的业务确认须按既定共享接口实施。若原图授权用户并不允许将内容写到本地文件，不使用该局部候选工具。
