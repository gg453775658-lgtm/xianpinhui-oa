"""Real Vite dist / same-origin Fastify / disposable SQLite. Never a production receipt."""
import json, os, sys, re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
cfg=json.load(sys.stdin);origin=os.environ['XPH_UI_ORIGIN'];dest=Path(os.environ['XPH_UI_SCREEN_DIR']);assert origin.startswith('http://127.0.0.1:')
with sync_playwright() as p:
    args={'args':['--disable-gpu','--disable-background-networking'],'headless':True}
    if os.getenv('XPH_CHROMIUM'):args['executable_path']=os.environ['XPH_CHROMIUM']
    browser=p.chromium.launch(**args)
    sessions={}
    def open_stage(role,page_name):
        if role not in sessions:
            c=browser.new_context(viewport={'width':1440,'height':1050},locale='zh-CN');c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort());sessions[role]=c
            t=c.new_page();t.goto(origin);t.get_by_label('组织编码').fill('EX_PO_ORG');t.get_by_label('内部员工账号').fill('ex_po_'+role.lower());t.get_by_label('员工口令').fill(cfg['passwords'][role]);t.get_by_role('button',name='登录工作台').click()
        else:
            c=sessions[role];t=c.new_page();t.goto(origin)
        t.get_by_role('navigation').get_by_role('button',name=page_name,exact=True).click();t.get_by_label('项目',exact=False).select_option(cfg['pid']);t.get_by_label('仓库',exact=False).select_option(cfg['wid']);return c,t
    def choose(role,page_name,op,row_id=None):
        c,t=open_stage(role,page_name);t.get_by_role('button',name=op,exact=True).click()
        b=t.get_by_role('row').filter(has_text=row_id).get_by_role('button',name='核对来源') if row_id else t.get_by_role('button',name='核对来源').first
        b.click();expect(t.get_by_role('heading',name=op+' · 复核明细')).to_be_visible();return c,t
    def complete(c,t,op,photo):
        t.get_by_role('checkbox',name=re.compile('已按对应原单')).check();t.get_by_role('button',name='确认'+op,exact=True).click()
        a=t.get_by_role('status').filter(has_text='已收到服务器回执');expect(a).to_be_visible(timeout=10000)
        ident=re.search('[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}',a.inner_text()).group();t.screenshot(path=str(dest/photo))
        t.close();print('PASS actual UI '+op,flush=True);return ident
    if cfg.get('qualityFlow'):
        c,t=open_stage('WAREHOUSE','实际到货验收');t.get_by_role('button',name='查看明细').click();t.get_by_role('button',name='按此验收单处置暂收批次').click();t.get_by_label('实际暂收批次').select_option(index=1);t.get_by_label('本次处置数量').fill('5');t.get_by_label('建议处置目标').select_option('READY_OWNED_QUALIFIED');t.get_by_role('button',name='读取原暂收批合规规则与五项报告').click();expect(t.get_by_text('当前批准规则 v1',exact=False)).to_be_visible()
        titles={'SUPPLIER_BUSINESS_LICENSE':'供应商营业执照','MANUFACTURER_SC_LICENSE':'厂家生产许可','BATCH_INSPECTION_REPORT':'本批检验报告'}
        for r in cfg['refs']:
            t.get_by_label(titles[r['slot']],exact=False).select_option(r['recordId'])
        t.get_by_role('checkbox',name=re.compile('本人已逐项核实')).check();t.get_by_role('button',name='提交暂收处置申请').click();ack=t.get_by_role('status').filter(has_text='服务器已确认');expect(ack).to_be_visible();did=re.search('[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}',ack.inner_text()).group();t.close()
        c=browser.new_context();t=c.new_page();c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort());t.goto(origin);t.get_by_label('组织编码').fill('EX_PO_ORG');t.get_by_label('内部员工账号').fill('ex_po_admin');t.get_by_label('员工口令').fill(cfg['passwords']['ADMIN']);t.get_by_role('button',name='登录工作台').click();expect(t.get_by_role('navigation').get_by_role('button',name='批次库存')).to_have_count(0);t.get_by_role('button',name='核对这项待办').click();expect(t.get_by_role('button',name='确认个人质审')).to_be_disabled();t.get_by_role('checkbox',name=re.compile('本人已核对现场')).check();t.get_by_role('button',name='确认个人质审').click();expect(t.get_by_role('status').filter(has_text='已记录现场质量复核')).to_be_visible();t.screenshot(path=str(dest/'14-admin-real-inbox.png'));c.close()
        for r in ['FINANCE','OWNER']:
            c,t=open_stage(r,'实际到货验收');t.get_by_role('button',name='本仓确权处置记录').click();t.get_by_role('button',name='核对处置明细').click()
            if r=='FINANCE':
                t.get_by_label('货权凭据类型').select_option('SIGNED_DELIVERY_ACCEPTANCE');t.get_by_label('内部货权凭据编号').fill('EXAMPLE-UI-DOCUMENT-1');t.get_by_label('采购员实际上传货权凭据后交接的附件编号',exact=True).fill(cfg['title'])
            t.get_by_role('checkbox',name=re.compile('本人已逐项核实')).check();t.get_by_role('button',name='确认货权与成本依据' if r=='FINANCE' else '独立批准本处置').click();expect(t.get_by_role('status').filter(has_text='服务器已确认')).to_be_visible();t.close()
        print('PASS approved UI original PO and arrival → warehouse requested custody disposition → ADMIN real inbox independently quality-reviewed → distinct FINANCE confirmed title → independent OWNER approved (no stock yet)',flush=True);cfg['readyDisposition']=did
    c,t=choose('WAREHOUSE2','批次库存','正式入库',cfg['readyDisposition']);t.get_by_label('本次数量（基本单位）').fill('5');complete(c,t,'正式入库','06-actual-inbound.png')
    c,t=choose('SALESPERSON','出库与在途','销售预占申请');t.get_by_label('本次数量（基本单位）').fill('3');hold=complete(c,t,'销售预占申请','07-request-hold.png')
    c,t=choose('WAREHOUSE','出库与在途','预占确认',hold);complete(c,t,'预占确认','08-confirm-hold.png')
    c,t=choose('WAREHOUSE2','出库与在途','实物发运',hold);t.get_by_label('本层实际数量').first.fill('3');sent=complete(c,t,'实物发运','09-dispatch.png')
    c,t=choose('WAREHOUSE','签收记录','登记实际签收',sent);t.get_by_label('本层实际数量').first.fill('2');t.get_by_label('实际签收日期').fill(cfg['businessDate']);t.get_by_label('人工签收凭据号').fill('POD-MAN-2027-000002');sig=complete(c,t,'登记实际签收','10-record-signature.png')
    c,t=choose('OWNER','签收记录','签收独立审核／财务入账',sig);complete(c,t,'签收独立审核／财务入账','11-check-signature.png')
    c,t=choose('FINANCE','签收记录','签收独立审核／财务入账',sig);expect(t.get_by_text(re.compile('待财务确认'))).to_be_visible();complete(c,t,'签收独立审核／财务入账','12-signature-ar.png')
    browser.close()
