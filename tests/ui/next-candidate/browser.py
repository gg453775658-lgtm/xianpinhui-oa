"""Final-only supplemental real Chromium acceptance. Serve only actual built Web
bytes; *all* business calls continue to the same loopback fixture Fastify app."""
import json, os, sys, re, mimetypes
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

cfg=json.load(sys.stdin)
origin=os.environ['XPH_UI_ORIGIN']; dist=Path(os.environ['XPH_UI_DIST']).resolve()
dest=Path(os.environ['XPH_UI_SCREEN_DIR']); phase=cfg['phase']
assert origin.startswith('http://127.0.0.1:') and phase in ['A','B']
assert (dist/'index.html').is_file()
allowed={'/':dist/'index.html'}
for asset in (dist/'assets').iterdir():
    if asset.is_file() and not asset.is_symlink() and re.fullmatch(r'[A-Za-z0-9_.-]+\.(js|css|png|webp|jpeg|jpg|svg|woff2)',asset.name):
        allowed['/assets/'+asset.name]=asset
result={'phase':phase,'complete':False,'receipts':[],'screenshots':[]}
base='/api/v1/core/projects/'+cfg['pid']; wh=base+'/warehouses/'+cfg['wid']
scope=cfg['pid']+':'+cfg['wid']
uid=re.compile(r'^[0-9a-f-]{36}$')
def compact(body):
    return {k:body[k] for k in ('id','status','version','requestId','auditEventId','orderCreated') if k in body and isinstance(body[k],(str,bool))}
def matches(path,method):
    return lambda r: r.request.method==method and urlsplit(r.url).path==path
def button(panel,label):
    return panel.get_by_role('button',name=label,exact=True)
def mark(page,panel,name):
    panel.scroll_into_view_if_needed()
    page.screenshot(path=str(dest/name),animations='disabled')
    result['screenshots'].append(name)
def response(page,method,path,action,timeout=30000):
    with page.expect_response(matches(path,method),timeout=timeout) as pending: action()
    res=pending.value; assert res.status==200, f'{method} {path} returned {res.status}'
    body=res.json()
    if method=='POST': result['receipts'].append({'path':path,'httpStatus':res.status,**compact(body)})
    return body
def check_id(v):
    assert isinstance(v,str) and uid.fullmatch(v); return v

try:
  with sync_playwright() as p:
    args={'headless':True,'args':['--disable-background-networking','--disable-gpu']}
    if os.getenv('XPH_CHROMIUM'): args['executable_path']=os.environ['XPH_CHROMIUM']
    browser=p.chromium.launch(**args); contexts={}
    def route(r):
        u=urlsplit(r.request.url)
        if u.scheme+'://'+u.netloc!=origin: r.abort(); return
        if u.path in allowed and r.request.method=='GET':
            f=allowed[u.path]; r.fulfill(path=str(f),content_type='text/html; charset=utf-8' if u.path=='/' else mimetypes.guess_type(f)[0] or 'application/octet-stream'); return
        if u.path.startswith('/api/v1/'): r.continue_(); return
        r.abort()
    def page(role):
        if role not in contexts:
            c=browser.new_context(viewport={'width':1440,'height':960},locale='zh-CN',accept_downloads=True)
            c.route('**/*',route)
            c.add_cookies([dict(name=n,value=v,domain='127.0.0.1',path='/',secure=True,httpOnly=n.endswith('_session'),sameSite='Strict') for n,v in [s.strip().split('=',1) for s in cfg['tokens'][role].split(';')]])
            contexts[role]=c
        t=contexts[role].new_page(); t.goto(origin)
        expect(t.get_by_role('navigation').get_by_role('button',name='工作台',exact=True)).to_be_visible(timeout=12000)
        return t
    def recheck(role):
        t=page(role); b=t.get_by_role('button',name='进入复检台',exact=True)
        box=b.locator('xpath=ancestor::section[1]'); b.click()
        box.get_by_label('授权项目 / 仓库').select_option(scope)
        return t,box
    def count(role):
        t=page(role); b=t.get_by_role('button',name='库存盲盘与差异报告',exact=True)
        box=b.locator('xpath=ancestor::section[1]'); b.click()
        box.get_by_label('项目和仓库').select_option(scope)
        return t,box
    def nav(role,name,warehouse=False):
        t=page(role); t.get_by_role('navigation').get_by_role('button',name=name,exact=True).click()
        t.get_by_label('项目',exact=False).select_option(cfg['pid'])
        if warehouse:t.get_by_label('仓库',exact=False).select_option(cfg['wid'])
        return t
    if phase=='A':
        t,b=recheck('WAREHOUSE')
        b.get_by_label('隔离实物层').select_option(cfg['layer'])
        b.get_by_label('实际检查日').fill(cfg['day'])
        b.get_by_label('实点数量（原基本单位）').fill('5')
        b.get_by_label('现场结果').select_option('CHECKED_NO_VISIBLE_ABNORMALITY')
        r=response(t,'POST',wh+'/quarantine-rechecks',button(b,'提交复检登记').click)
        rc=check_id(r['id']);expect(b.get_by_role('status')).to_contain_text('已登记')
        mark(t,b,'26-web-warehouse-record.png');t.close()
        t,b=recheck('ADMIN')
        b.get_by_role('button',name=re.compile(r'第 1 轮.*已登记')).click()
        expect(b.get_by_text('独立复核（不放行）',exact=True)).to_be_visible()
        b.get_by_label('已人工核对以上证据、现场情况及数量').check()
        release=button(b,'复检通过，待独立放行（不可售）')
        expect(release).to_be_enabled()
        r=response(t,'POST',wh+'/quarantine-rechecks/'+rc+'/review',release.click)
        assert r['status']=='REVIEWED_RELEASE_PENDING' and r['isSellable'] is False
        expect(b.get_by_role('status')).to_contain_text('仍不可售')
        expect(b.get_by_role('heading',name=re.compile('待另行放行（不可售）'))).to_be_visible()
        mark(t,b,'26-web-admin-unreleased.png');t.close()
        result['webRecheckId']=rc

        t,b=count('OWNER')
        b.get_by_text('新建盘点任务',exact=True).click()
        b.get_by_label('任务名称').fill(cfg['taskTitle'])
        b.get_by_label('初盘人').select_option(cfg['primary'])
        b.get_by_label('独立复盘人').select_option(cfg['secondary'])
        b.get_by_label(re.compile('层 '+re.escape(cfg['layer']))).check()
        r=response(t,'POST',wh+'/inventory-count-tasks',button(b,'建立任务（已选 1 层）').click)
        task=check_id(r['id']);expect(b.get_by_role('status')).to_contain_text('库存和账目未变更')
        mark(t,b,'27-web-owner-assigned.png');t.close()
        t,b=count('WAREHOUSE')
        b.get_by_role('button',name=re.compile(re.escape(cfg['taskTitle'])+' .*待初盘')).click()
        expect(b.get_by_text('请独立实点，不参照他人记录。')).to_be_visible()
        expect(b.get_by_text(re.compile('快照应存'))).to_have_count(0)
        b.get_by_label('实际盘点日期').fill(cfg['day'])
        b.get_by_label('实点数量').fill('4')
        r=response(t,'POST',wh+'/inventory-count-tasks/'+task+'/primary',button(b,'提交本轮全部计数').click)
        assert r['status']=='WAIT_SECONDARY';expect(b.get_by_role('status')).to_contain_text('库存和账目未变更')
        mark(t,b,'27-web-primary-blind.png');t.close()
        result['countId']=task
    else:
        task=cfg['countId']; t,b=count('OWNER')
        b.get_by_role('button',name=re.compile(re.escape(cfg['taskTitle'])+' .*待确认')).click()
        r=response(t,'POST',wh+'/inventory-count-tasks/'+task+'/review',button(b,'独立确认，由系统核算差异').click)
        assert r['status']=='REVIEWED_VARIANCE';expect(b.get_by_role('heading',name=re.compile('已确认差异'))).to_be_visible()
        expect(b.get_by_text(re.compile(r'确认差异\s+-1(?:\.0+)?'))).to_be_visible()
        mark(t,b,'27-web-independent-variance.png');t.close()

        t=nav('ADMIN','厂家证照与批次报告')
        reminder=t.get_by_role('region',name='厂家资质期限与审核待办')
        expect(reminder.get_by_text(re.compile('服务器业务日期 '+re.escape(cfg['day'])))).to_be_visible()
        reminder.get_by_role('button',name=re.compile(r'^待独立审核\s+[1-9]')).click()
        row=t.get_by_role('row').filter(has_text=cfg['pendingDoc'])
        expect(row).to_be_visible();expect(row).to_contain_text('待独立审核')
        mark(t,reminder,'28-web-evidence-pending.png')
        reminder.get_by_role('button',name=re.compile(r'^7天内\s+[1-9]')).click()
        expect(row).to_be_visible();expect(row).to_contain_text('距失效日 5 天')
        mark(t,reminder,'28-web-evidence-due.png')
        response(t,'GET',base+'/evidence-records/'+cfg['pendingId'],button(row,'核对原档').click)
        expect(t.get_by_role('heading',name=cfg['pendingDoc']+' · v1')).to_be_visible()
        mark(t,row,'28-web-evidence-source.png');t.close()

        t=nav('OWNER','实际到货验收',True)
        heading=t.get_by_role('heading',name='供应商到货与验收事实')
        b=heading.locator('xpath=ancestor::section[1]');button(b,'查看统计').click()
        b.get_by_label('开始登记日').fill(cfg['statsFrom']);b.get_by_label('结束登记日').fill(cfg['statsThrough'])
        b.get_by_label('供应商编号（选填）').fill(cfg['supplier'])
        data=response(t,'GET',wh+'/supplier-receipt-performance',button(b,'查询').click)
        assert data['dataComplete'];g=next(v for v in data['items'] if v['supplierId']==cfg['supplier'])
        assert g['confirmedArrivalDocumentsN']==2 and g['fullyApprovedQualifiedSplitN']==1 and g['withApprovedQuarantineN']==1
        expect(b.get_by_role('row').filter(has_text='已确认到货单（其中有计划日期）')).to_contain_text('2 / 2')
        expect(b.get_by_role('row').filter(has_text='含获批隔离')).to_contain_text('1 / 2')
        mark(t,b,'28-web-supplier-facts.png')
        b.get_by_text('核对原始确认到货单（2）',exact=True).click()
        original=next(v for v in g['documents'] if v['receiptId']==cfg['receipt'])
        response(t,'GET',wh+'/receipts/'+cfg['receipt'],button(b,'查看 '+cfg['receipt']+' · v'+original['contentVersion']).click)
        panel=t.get_by_role('heading',name='实际到货登记与审核').locator('xpath=ancestor::section[1]')
        expect(panel.get_by_text(re.compile(re.escape(cfg['receiptNo'])))).to_be_visible()
        mark(t,panel,'28-web-supplier-origin.png');t.close()
        result['supplierOriginalReceipt']=cfg['receipt']

        def media(image):
            t=page('SALESPERSON');t.get_by_label('工作项目').select_option(cfg['pid']);t.get_by_label('工作仓库').select_option(cfg['wid'])
            mode='智能工具 · 图片录单' if image else '配送中心 · CSV 录单';t.get_by_role('button',name=mode,exact=True).click()
            title='图片订单 · 本地识别与人工核对' if image else '文件录单 · 通用 UTF-8 CSV'
            b=t.get_by_role('heading',name=title).locator('xpath=ancestor::section[1]')
            path='/api/v1/'+('smart' if image else 'delivery')+'/projects/'+cfg['pid']+('/image-intake' if image else '/file-intake')
            b.get_by_label('实际客户').select_option(cfg['customer'])
            if image: upload=cfg['imagePath']
            else: upload=dict(name='example-order.csv',mimeType='text/csv',buffer='商品,数量,单位,源估金额（元）\n[示例]米粉,2,公斤,99.99'.encode())
            b.locator('input[type=file]').set_input_files(upload)
            def capture(label):
                with t.expect_response(lambda res: res.request.method=='GET' and urlsplit(res.url).path.startswith(path+'/'),timeout=180000) as read:
                    res=response(t,'POST',path,button(b,label).click,timeout=180000)
                v=read.value;assert v.status==200
                assert res['orderCreated'] is False
                return res,v.json()
            raw,view=capture('读取并预览原件');rid=check_id(raw['id'])
            provider=view['candidate'].get('provider')
            if image:
                expect(b.get_by_role('img',name='本次授权上传的订单原图')).to_be_visible()
                if os.getenv('OA_FINAL_REQUIRE_PADDLE')=='1':
                    assert provider=='LOCAL_PADDLEOCR_PP_OCRV5_MOBILE'
                    assert any(re.search(r'[㐀-鿿]',r['raw']) for r in view['candidate']['rows'])
                mark(t,b,'28-web-image-candidate.png')
                b.get_by_text('逐行手抄原图（替代本版候选）',exact=True).click()
                b.locator('textarea').fill('\n'.join(r['label'] for r in cfg['imageLines']))
                prior_version=raw['version'];raw,view=capture('保存人工转写版本')
                assert raw['id']==rid and raw['version']!=prior_version and view['candidate']['provider']=='HUMAN_TRANSCRIPTION'
            else:
                expect(b.get_by_text(re.compile('原文件列：.*源估金额'))).to_be_visible()
                mark(t,b,'28-web-csv-original.png')
            b.get_by_label('配送日期').fill(cfg['deliveryDay'])
            lines=cfg['imageLines'] if image else [dict(label='[示例] 米粉2公斤',action='KEEP',sku=cfg['sku'],unit=cfg['unit'],qty='2')]
            article=b.locator('article');expect(article).to_have_count(len(lines))
            for i,line in enumerate(lines):
                art=article.nth(i)
                art.get_by_label('人工纠偏').fill(line['label'])
                art.locator('select').first.select_option(line['action'])
                if line['action']=='KEEP':
                    art.get_by_label('商品',exact=True).select_option(line['sku'])
                    art.get_by_label('单位',exact=True).select_option(line['unit'])
                    art.get_by_label('实际数量').fill(line['qty'])
                art.get_by_label('核对依据').fill('[示例] 已对照原件与商品单位')
            response(t,'POST',path+'/'+rid+'/review',button(b,'按正式价格重新报价').click)
            expect(b.get_by_text('含税合计 '+('600.00' if image else '8.00')+' 元',exact=True)).to_be_visible()
            b.get_by_label('已逐行核对原件及系统金额').check()
            r=response(t,'POST',path+'/'+rid+'/confirm',button(b,'确认生成普通草稿').click)
            assert r['status']=='DRAFT';draft=check_id(r['id'])
            expect(b.get_by_text(re.compile('已生成草稿：'+draft+'。未审批、出库或记账。'))).to_be_visible()
            mark(t,b,'28-web-'+('image' if image else 'csv')+'-draft.png');t.close()
            return {'draftId':draft,'sourceId':rid,'initialProvider':provider,'confirmedProvider':view['candidate'].get('provider')}
        result['csv']=media(False);result['image']=media(True)
    result['complete']=True
    browser.close()
finally:
    (dest/('web-phase-'+phase+'.json')).write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8')
