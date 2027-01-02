"""029-only supplement using actual compiled Web and real fixture HTTP."""
import json, os, sys, re, mimetypes
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

cfg=json.load(sys.stdin);phase=cfg['phase'];origin=os.environ['XPH_UI_ORIGIN']
assert origin.startswith('http://127.0.0.1:') and phase in ['assign','review','link-trip','summary']
dest=Path(os.environ['XPH_UI_SCREEN_DIR']);dist=Path(os.environ['XPH_UI_DIST']).resolve()
allowed={'/':dist/'index.html'}
for f in (dist/'assets').iterdir():
    if f.is_file() and not f.is_symlink() and re.fullmatch(r'[A-Za-z0-9_.-]+\.(js|css|png|webp|jpeg|jpg|svg|woff2)',f.name):
        allowed['/assets/'+f.name]=f
base='/api/v1/delivery/projects/'+cfg['pid']+'/warehouses/'+cfg['wid'];pick=base+'/pick-tasks';trip=base+'/trips'
report={'phase':phase,'complete':False,'receipts':[],'screenshots':[]}
def btn(box,name):return box.get_by_role('button',name=name,exact=True)
def receive(t,path,action):
    with t.expect_response(lambda r:r.request.method=='POST' and urlsplit(r.url).path==path) as pending:action()
    res=pending.value;assert res.status==200, f'actual POST {path}: {res.status}'
    d=res.json();report['receipts'].append({'path':path,'httpStatus':res.status,**{k:d[k] for k in ['id','status','version','auditEventId','requestId'] if k in d}})
    assert d.get('id') and d.get('requestId')
    return d
def shot(t,b,name):
    b.scroll_into_view_if_needed();t.screenshot(path=str(dest/name),animations='disabled');report['screenshots'].append(name)
try:
  with sync_playwright() as p:
    args={'headless':True,'args':['--disable-background-networking','--disable-gpu']}
    if os.getenv('XPH_CHROMIUM'):args['executable_path']=os.environ['XPH_CHROMIUM']
    browser=p.chromium.launch(**args)
    def route(r):
        u=urlsplit(r.request.url)
        if u.scheme+'://'+u.netloc!=origin:r.abort();return
        if u.path in allowed and r.request.method=='GET':
            f=allowed[u.path];r.fulfill(path=str(f),content_type='text/html; charset=utf-8' if u.path=='/' else mimetypes.guess_type(f)[0] or 'application/octet-stream');return
        if u.path.startswith('/api/v1/'):r.continue_();return
        r.abort()
    def screen(role,mode):
        context=browser.new_context(viewport={'width':1440,'height':960},locale='zh-CN')
        context.route('**/*',route)
        context.add_cookies([dict(name=n,value=v,domain='127.0.0.1',path='/',secure=True,httpOnly=n.endswith('_session'),sameSite='Strict') for n,v in [s.strip().split('=',1) for s in cfg['tokens'][role].split(';')]])
        t=context.new_page();t.goto(origin)
        button=t.get_by_role('button',name='配送中心：实拣与内部配送',exact=True)
        box=button.locator('xpath=ancestor::section[1]');button.click()
        btn(box,'拣货与复核' if mode=='pick' else '内部配送路线').click()
        box.get_by_label('项目仓').select_option(cfg['pid']+':'+cfg['wid'])
        return t,box
    def task(box,id):box.get_by_role('button',name=re.compile('^'+re.escape(id)+r' · ')).click()
    if phase=='assign':
        t,b=screen('OWNER','pick')
        b.get_by_text('创建内部任务',exact=True).click()
        b.get_by_label('计划日').fill(cfg['day']);b.get_by_label('合法指派人').select_option(cfg['worker']);b.get_by_label('确认预占').select_option(cfg['reservation'])
        d=receive(t,pick,btn(b,'建立任务').click);assert d['status']=='ASSIGNED'
        expect(b.get_by_role('status')).to_contain_text('实际库存与账未由本任务改变')
        shot(t,b,'29-owner-pick-assignment.png');report['pickId']=d['id']
    elif phase=='review':
        t,b=screen('BUYER2','pick');task(b,cfg['pickId'])
        expect(b.get_by_role('heading',name=re.compile('实拣待复核'))).to_be_visible()
        btn(b,'装箱标签软件预览').click();expect(b.get_by_text('尚未发送实体打印指令')).to_be_visible()
        shot(t,b,'29-review-software-label.png');btn(b,'关闭').click()
        d=receive(t,pick+'/'+cfg['pickId']+'/review',btn(b,'独立复核').click);assert d['status']=='REVIEWED'
        expect(b.get_by_role('heading',name=re.compile('计数复核完成（非实发）'))).to_be_visible()
        shot(t,b,'29-independent-pick-review.png')
    elif phase=='link-trip':
        t,b=screen('OWNER','pick');task(b,cfg['pickId'])
        dispatch=cfg['dispatch']
        d=receive(t,pick+'/'+cfg['pickId']+'/link-dispatch',btn(b,'关联 '+dispatch).click)
        assert d['status']=='DISPATCH_LINKED';expect(b.get_by_text('关联真实发运：'+dispatch,exact=True)).to_be_visible()
        shot(t,b,'29-link-original-core-dispatch.png')
        btn(b,'内部配送路线').click();b.get_by_label('项目仓').select_option(cfg['pid']+':'+cfg['wid'])
        b.get_by_text('创建内部任务',exact=True).click();b.get_by_label('计划日').fill(cfg['day']);b.get_by_label('合法指派人').select_option(cfg['worker'])
        b.get_by_label(re.compile(re.escape(dispatch)+r' · 实发')).check()
        d=receive(t,trip,btn(b,'建立任务').click);assert d['status']=='ASSIGNED'
        expect(b.get_by_text('仍有原业务待办',exact=True)).to_be_visible()
        shot(t,b,'29-internal-trip-source.png');report['tripId']=d['id']
    else:
        t,b=screen('OWNER','dispatch');task(b,cfg['tripId'])
        expect(b.get_by_text('原实际签拒返仓已全部核清',exact=True)).to_be_visible()
        expect(b.get_by_text(re.compile(r'实发 10(?:\.0+)? / 已签 6(?:\.0+)? / 已拒 4(?:\.0+)? / 已返 4(?:\.0+)?'))).to_be_visible()
        expect(b.get_by_text(re.compile('原签拒已确认 / 已实际返仓'))).to_be_visible()
        shot(t,b,'29-original-sign-refusal-return-summary.png')
    report['complete']=True;t.close();browser.close()
finally:
    (dest/('web-029-'+phase+'.json')).write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
