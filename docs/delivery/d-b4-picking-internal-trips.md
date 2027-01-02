# D-B4 人工拣配与内部配送任务（029 开发候选）
真实基准 e046d97b8f0e793827bef56c06e1ff257798c65f/tree9f46973f344091cb7cdc3eb35db06941f35d755f，保留实际028与C-B6a。此前云机 /tmp 断连清空，按已冻结业务契约重建在持久工作区，非原丢失代码字节复刻，正式成品验收尚未执行。
- 现有 delivery.pick、delivery.dispatch 分别默认关闭，仅原两人配置批准后按同一角色/项目/仓授权；原普通 Core 不依赖这些功能。
- WEB10 / mini07：选择已确认且仍有真实未发量的预占，按原 allocation 位次、批号、原层及单位冻结，老板指定合法仓管，逐行人工实点，独立仓管复核，不一致或实际源水位变化需重核。标签软件预览明确未向硬件发送，不冒称已装箱/实发/过账。原 core 独立实际发运后才逐笔关联同预占、同原层位次及实际数量；部分发运保留待关联。
- WEB11 / mini08：人工安排已真实发运记录、顺序及获权内部员工。现人员失去指派后不再显示本任务；移交为内部跟办，不代表实物交接或车辆实际行驶。只用原签收、拒收和返仓事实读出实际进度。签拒录入走原 Core 工具；实际拒收仍需原独立确认，实际返仓和财务仍各走原流程。资料只含内部必要字段；不返回价成本、电话、地址或签名证件内容。不新增外部设备/GPS、消息服务、真实资金或通知。
- 独立追加8表：delivery_pick_task/line（表名 delivery_pick_task_line）/event/observation/dispatch_link、delivery_trip/stop/event。任务不写 stock_move、成本、AP/AR 或会计分录。通过真实来源、独占轮次、不可变历史及幂等回执保证记录一致。
- 路由 /api/v1/delivery/projects/:projectId/warehouses/:warehouseId/{pick-tasks,trips}，及 /my/{pick,dispatch}-scopes、分页 choices/people、reservations 或 dispatches，详情与版本化 record/review/link-dispatch/replan/cancel。服务端重查事实而非客户端决定实际发运或签收。角色：OWNER指派/读；WAREHOUSE经办/异人复核；当前授权WAREHOUSE/SALESPERSON仅读自身配送任务。
- 最终双库验收由 fulfillment-db4-suite.mjs 同样例真实业务入口运行：非空028升级029、原账与迁移前缀不变、默认门禁关闭/独立授权、两人拣配与不一致、实际部分出库关联、内部顺序/移交、原签拒返仓回执、状态与实际账目守恒、关闭互不影响。真机/实体标签/弱网实际操作与完整产品回归留最终验收；不冒称本候选通过。
