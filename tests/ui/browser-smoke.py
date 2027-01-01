"""Isolated real-user UI smoke: no network outside the loopback fixture. Screenshot artifacts contain example names only."""
import json, os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
cfg=json.load(sys.stdin); origin=os.environ['XPH_UI_ORIGIN']; dest=Path(os.environ['XPH_UI_SCREEN_DIR'])
assert origin.startswith('http://127.0.0.1:')
with sync_playwright() as p:
    args={'headless':True, 'args':['--disable-gpu','--disable-background-networking']}
    if os.getenv('XPH_CHROMIUM'): args['executable_path']=os.environ['XPH_CHROMIUM']
    browser=p.chromium.launch(**args)
    for role in ['PURCHASER','SALESPERSON','OWNER','FINANCE','ADMIN','WAREHOUSE','RECEIPT_APPROVER']:
        final=role=='RECEIPT_APPROVER'
        if final: role='OWNER'
        pw=cfg['passwords'][role]
        ctx=browser.new_context(viewport={'width':1366,'height':900},locale='zh-CN')
        ctx.route('**/*',lambda route:route.continue_() if route.request.url.startswith(origin+'/') else route.abort())
        page=ctx.new_page()
        page.on('pageerror',lambda err: print('UI runtime error: '+type(err).__name__+': '+str(err),flush=True))
        page.goto(origin);expect(page.get_by_role('button',name='登录工作台')).to_be_visible()
        if role=='OWNER' and not final: page.screenshot(path=str(dest/'01-login.png'))
        page.get_by_label('组织编码').fill('EX_PO_ORG');page.get_by_label('内部员工账号').fill('ex_po_'+role.lower())
        page.get_by_label('员工口令').fill(pw);page.get_by_role('button',name='登录工作台').click()
        expect(page.get_by_role('heading',name='内部员工工作台')).to_be_visible()
        if role=='OWNER' and not final: page.screenshot(path=str(dest/'02-workspace.png'))
        if role in ['PURCHASER','SALESPERSON']:
            purchase=role=='PURCHASER'
            page.get_by_role('navigation').get_by_role('button',name='采购单与验收' if purchase else '手工销售单').click();page.get_by_label('项目').select_option(cfg['pid'])
            page.get_by_role('button',name='新建草稿').click()
            expect(page.get_by_role('heading',name=('采购制单' if purchase else '手工销售制单')+' · 新建草稿')).to_be_visible()
            page.get_by_label('供应商' if purchase else '客户',exact=True).select_option(cfg['party'] if purchase else cfg['customer'])
            page.get_by_label('计划仓库').select_option(cfg['wid']);page.get_by_label('计划日期').fill(cfg['date'])
            if not purchase: page.get_by_label('手工业务凭据号').fill('SO-MAN-2027-000001')
            page.get_by_label('商品',exact=True).select_option(cfg['sku']);page.get_by_label('单位',exact=True).select_option(cfg['unit'])
            if purchase: page.get_by_label('预计厂家').select_option(cfg['manufacturer'])
            page.get_by_label('数量',exact=True).fill('2.500');page.get_by_label('含税单价（元）',exact=True).fill('2.2500');page.get_by_label('税率（%）',exact=True).fill('13')
            page.get_by_role('button',name='保存草稿').click()
            kind='采购单' if purchase else '销售单'
            expect(page.get_by_role('heading',name=kind+'明细')).to_be_visible();expect(page.get_by_role('cell',name='草稿',exact=True)).to_be_visible()
            page.screenshot(path=str(dest/('03-purchase.png' if purchase else '05-manual-sale.png')))
            page.get_by_role('button',name='确认提交'+kind).click();expect(page.get_by_text('已提交'+kind+'，待独立审批。')).to_be_visible()
        if role=='OWNER' and not final:
            page.get_by_role('navigation').get_by_role('button',name='采购单与验收').click();page.get_by_label('项目').select_option(cfg['pid'])
            expect(page.get_by_role('cell',name='待审批')).to_be_visible();page.get_by_role('button',name='查看明细').click()
            page.get_by_role('button',name='核对后独立批准').click();expect(page.get_by_text('已独立批准采购单。不代表验收或入库。')).to_be_visible()
            expect(page.get_by_role('cell',name='已批准')).to_be_visible();page.screenshot(path=str(dest/'04-independent-approval.png'))
            for label,resource,warehouse in [('实际到货验收','receipts',True),('批次库存','inventory-layers',True),('手工销售单','sales-orders',False),('出库与在途','dispatches',True),('签收记录','signatures',True),('项目应收','receivables',False)]:
                # Changing page keeps the selected project but invalidates the old warehouse immediately.
                if warehouse:
                    page.get_by_role('navigation').get_by_role('button',name=label).click()
                with page.expect_response(lambda res:'/api/v1/core/projects/'+cfg['pid']+'/' in res.url and res.url.split('?')[0].endswith('/'+resource)) as response:
                    if warehouse: page.get_by_label('仓库').select_option(cfg['wid'])
                    else: page.get_by_role('navigation').get_by_role('button',name=label).click()
                assert response.value.status==200,(resource,response.value.status)
                if resource=='sales-orders':
                    expect(page.get_by_role('cell',name='待审批')).to_be_visible();page.get_by_role('button',name='查看明细').click();page.get_by_role('button',name='核对后独立批准').click()
                    expect(page.get_by_text('已独立批准销售单。不代表预占、发运或应收。')).to_be_visible()
                else: expect(page.get_by_text('当前范围没有记录。',exact=True)).to_be_visible()
            print('PASS six additional core readers with real scoped responses (no placeholder rows)',flush=True)
        if role=='ADMIN':
            expect(page.get_by_role('heading',name='本人待质审 · 核心 OA')).to_be_visible(); expect(page.get_by_role('navigation').get_by_role('button',name='批次库存')).to_have_count(0)
        if role=='WAREHOUSE' or final:
            page.get_by_role('navigation').get_by_role('button',name='实际到货验收').click();page.get_by_label('项目').select_option(cfg['pid']);page.get_by_label('仓库').select_option(cfg['wid'])
            if not final:
                page.get_by_role('button',name='登记实际到货').click();page.get_by_label('已批准采购单').select_option(index=1);page.get_by_label('批准明细').select_option(index=1);page.get_by_role('button',name='添加一个实际批次').click()
                page.get_by_label('实到数量',exact=False).fill('6');page.get_by_label('现场拒收数量').fill('1');page.get_by_label('拒收原因').select_option('DAMAGED_PACKAGING');page.get_by_label('实际厂家核查').select_option('MATCH_EXPECTED');page.get_by_label('实物批号').fill('[示例]验收实测-一号批');page.get_by_label('生产日期').fill(cfg['production']);page.get_by_label('标签截止日').fill(cfg['end']);page.get_by_label('截止边界').select_option('EXCLUSIVE_DATE')
                page.get_by_role('checkbox').check();page.get_by_role('button',name='保存实际到货草稿').click();expect(page.get_by_text('已保存到货草稿。')).to_be_visible();page.get_by_role('button',name='确认提交到货验收单').click();expect(page.get_by_text('已送独立审核。')).to_be_visible()
            else:
                page.get_by_role('button',name='查看明细').click();page.get_by_role('button',name='核对实到后独立批准').click();expect(page.get_by_text('已由独立人员确认实际到货；仍非合格库存。')).to_be_visible()
                expect(page.get_by_text('实到 6.000，暂收 5.000，拒收 1.000')).to_be_visible();page.screenshot(path=str(dest/'13-actual-partial-arrival.png'));print('PASS browser purchase/actual arrival approval: six arrived, five custody, one refused on original UI purchase',flush=True)
        page.get_by_role('button',name='退出',exact=True).click();expect(page.get_by_role('button',name='登录工作台')).to_be_visible()
        ctx.close();print('PASS browser login / own role workspace / logout: '+role,flush=True)
    browser.close()
