"""Actual shipped dist rendered by Chromium, actual loopback Fastify/SQLite. Only HTML/CSS/JS bytes are served from dist; never override API responses."""
import json, os, sys, re
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
cfg=json.load(sys.stdin);origin=os.environ['XPH_UI_ORIGIN'];dist=Path(os.environ['XPH_UI_DIST']);dest=Path(os.environ['XPH_UI_SCREEN_DIR']);assert origin.startswith('http://127.0.0.1:')
with sync_playwright() as p:
    args={'headless':True,'args':['--disable-background-networking','--disable-gpu']}
    if os.getenv('XPH_CHROMIUM'):args['executable_path']=os.environ['XPH_CHROMIUM']
    b=p.chromium.launch(**args);contexts={}
    def route(r):
        u=urlsplit(r.request.url)
        if not r.request.url.startswith(origin+'/'):r.abort();return
        if u.path=='/':r.fulfill(path=str(dist/'index.html'),content_type='text/html; charset=utf-8');return
        if re.fullmatch(r'/assets/index-[A-Za-z0-9_-]+\.(js|css)',u.path):r.fulfill(path=str(dist/u.path[1:]),content_type='application/javascript' if u.path.endswith('.js') else 'text/css');return
        r.continue_()
    def screen(role,name):
        if role not in contexts:
            ctx=b.new_context(viewport={'width':1440,'height':960},locale='zh-CN');ctx.route('**/*',route)
            ctx.add_cookies([dict(name=n,value=v,domain='127.0.0.1',path='/',secure=True,httpOnly=n.endswith('_session'),sameSite='Strict') for n,v in [s.strip().split('=',1) for s in cfg['tokens'][role].split(';')]])
            contexts[role]=ctx
        t=contexts[role].new_page();t.goto(origin);t.get_by_role('navigation').get_by_role('button',name=name,exact=True).click();t.get_by_label('项目').select_option(cfg['pid']);return t

    section='收付核销与发票勾稽'
    kinds=['收付款原始登记','资金核销申请','纸票登记（非税控）','发票勾稽申请']
    def page(role,kind):
        t=screen(role,section);t.get_by_role('button',name=kind,exact=True).click();return t
    def command(t,action):
        t.get_by_role('checkbox').check();t.get_by_role('button',name=action,exact=True).click();out=t.get_by_role('status').filter(has_text='仅管理账登记');expect(out).to_be_visible(timeout=12000);txt=out.inner_text();return re.search('[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}',txt).group()
    def read(t):t.get_by_role('button',name='核对原单',exact=True).first.click()
    def select_first(t,label):t.get_by_label(label).select_option(index=1)
    for idx,kind in enumerate(kinds):
        t=page('BUYER2',kind);t.get_by_role('button',name='新建'+kind,exact=True).click();t.get_by_label('当前项目往来方').select_option(cfg['customer'])
        if idx!=3:t.get_by_label('发生／出票日期').fill(cfg['date'])
        if idx<2:t.get_by_label('独立人工回单号').fill('CASH-MAN-2027-01000'+str(idx+1))
        if idx in (1,3):
            t.get_by_label('债权债务原子项').select_option(cfg['ar']);select_first(t,'已过账资金分部' if idx==1 else '项目蓝票行')
        if idx==2:
            t.get_by_label('纸票类型').select_option('PAPER_ORDINARY');t.get_by_label('票号',exact=True).fill('270103001');t.get_by_label('税率 %').fill('0')
        t.get_by_label('金额／价税合计（元）').fill('30.00')
        if idx>=2:t.get_by_label('未税额（元）').fill('30');t.get_by_label('税额（元）',exact=True).fill('0')
        doc=command(t,'登记并送独立审核');t.close()
        t=page('OWNER',kind);read(t);assert command(t,'独立审核原件')==doc;t.close()
        t=page('FINANCE',kind);read(t);assert command(t,'独立管理账过账')==doc;t.screenshot(path=str(dest/('fin-0'+str(idx+1)+'.png')));t.close();print('PASS three actual roles '+kind,flush=True)
    # Ordinary FINANCE (not the multi-role purchaser/finance fixture) can
    # register a prepayment or advance against an authorized master even with no historical AR/AP.
    for idx,(who,party) in enumerate((('RECEIPT',cfg['advanceCustomer']),('PAYMENT',cfg['advanceSupplier']))):
        kind=kinds[0];proof='CASH-MAN-2027-01001'+str(idx+1)
        t=page('FINANCE',kind);t.get_by_role('button',name='新建'+kind,exact=True).click();t.get_by_label('方向').select_option(who);t.get_by_label('当前项目往来方').select_option(party)
        t.get_by_label('发生／出票日期').fill(cfg['date']);t.get_by_label('独立人工回单号').fill(proof);t.get_by_label('金额／价税合计（元）').fill('7.00');doc=command(t,'登记并送独立审核');t.close()
        for role,action in [('OWNER','独立审核原件'),('BUYER2','独立管理账过账')]:
            t=page(role,kind);t.locator('.filters').filter(has=t.get_by_text(proof,exact=False)).filter(has=t.get_by_role('button',name='核对原单')).get_by_role('button',name='核对原单').click();assert command(t,action)==doc;t.close()
        print('PASS ordinary finance no-prior-source advance '+who,flush=True)
    # The separate registration purpose supports real paper records even
    # before a receivable/payable arises; matching still requires an original item.
    for idx,(who,party) in enumerate((('RECEIPT',cfg['advanceCustomer']),('PAYMENT',cfg['advanceSupplier']))):
        kind=kinds[2];number='27010301'+str(idx)
        t=page('FINANCE',kind);t.get_by_role('button',name='新建'+kind,exact=True).click();t.get_by_label('方向').select_option(who);t.get_by_label('当前项目往来方').select_option(party)
        t.get_by_label('发生／出票日期').fill(cfg['date']);t.get_by_label('纸票类型').select_option('PAPER_ORDINARY');t.get_by_label('票号',exact=True).fill(number);t.get_by_label('税率 %').fill('0');t.get_by_label('金额／价税合计（元）').fill('7.00');t.get_by_label('未税额（元）').fill('7.00');t.get_by_label('税额（元）',exact=True).fill('0');doc=command(t,'登记并送独立审核');t.close()
        for role,action in [('OWNER','独立审核原件'),('BUYER2','独立管理账过账')]:
            t=page(role,kind);t.locator('.filters').filter(has=t.get_by_text(number,exact=False)).filter(has=t.get_by_role('button',name='核对原单')).get_by_role('button',name='核对原单').click();assert command(t,action)==doc;t.close()
        print('PASS ordinary finance no-prior-source paper '+who,flush=True)
    from datetime import date,timedelta
    t=screen('FINANCE','项目独立账册');d=date.fromisoformat(cfg['date']);t.get_by_label('记账起日').fill(str(d-timedelta(days=1)));t.get_by_label('截止日（不含）').fill(str(d+timedelta(days=3)));t.get_by_role('button',name='读取项目账').click();expect(t.get_by_text(re.compile('当前应收未核 0.00 元'))).to_be_visible(timeout=8000);t.screenshot(path=str(dest/'fin-05-ledger.png'))
    # Preserve the real server response. Delay only its delivery so the UI must
    # keep date fields locked while a query is in flight.
    d1=str(d-timedelta(days=1));d2=str(d+timedelta(days=3))
    def delayed_ledger(r):
        response=r.fetch();expect(t.get_by_label('记账起日')).to_be_disabled();expect(t.get_by_label('截止日（不含）')).to_be_disabled();r.fulfill(response=response)
    t.route('**/ledger-summary?*',delayed_ledger)
    t.get_by_role('button',name='读取项目账').click();expect(t.get_by_text('实际查询期：'+d1+' 至 '+d2+'（不含截止日）',exact=True)).to_be_visible(timeout=10000)
    expect(t.get_by_label('截止日（不含）')).to_be_enabled()
    t.get_by_label('截止日（不含）').fill(str(d+timedelta(days=4)));expect(t.get_by_text('实际查询期：'+d1+' 至 '+d2+'（不含截止日）',exact=True)).to_have_count(0)
    t.get_by_role('button',name='读取项目账').click();expect(t.get_by_text('实际查询期：'+d1+' 至 '+str(d+timedelta(days=4))+'（不含截止日）',exact=True)).to_be_visible(timeout=10000)
    b.close()
