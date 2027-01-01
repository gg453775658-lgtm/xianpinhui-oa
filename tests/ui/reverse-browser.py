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
        t=contexts[role].new_page();t.goto(origin);t.get_by_role('navigation').get_by_role('button',name=name,exact=True).click();t.get_by_label('项目').select_option(cfg['pid']);t.get_by_label('仓库').select_option(cfg['wid']);return t
    def select(room,zone,tab,row=None):
        t=screen(room,zone);t.get_by_role('button',name=tab,exact=True).click()
        q=t.get_by_role('row').filter(has_text=row).get_by_role('button',name='查看原单与操作') if row else t.get_by_role('button',name='查看原单与操作').first
        q.click();dlg=t.get_by_role('dialog');expect(dlg).to_be_visible();return t,dlg
    def action(t,dlg,label,img):
        dlg.get_by_role('checkbox').check();dlg.get_by_role('button',name=label,exact=True).click();r=t.get_by_role('status').filter(has_text='已收到服务器回执');expect(r).to_be_visible(timeout=12000);i=re.search('[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}',r.inner_text()).group();t.screenshot(path=str(dest/img));t.close();print('PASS actual UI '+label,flush=True);return i
    c1='拒收与实际返仓';c2='已签退货红冲'
    t,d=select('SALESPERSON',c1,'登记拒收',cfg['dispatch']);d.get_by_label('本层实际数量').first.fill('2');d.get_by_label('本层拒收原因').first.select_option('PACKAGE_DAMAGE');d.get_by_label('实际业务日期').fill(cfg['date']);d.get_by_label('实际人工凭据编号').fill('POD-MAN-2027-010001');rid=action(t,d,'登记拒收','15-register-refusal.png')
    t,d=select('OWNER',c1,'拒收登记与确认',rid);action(t,d,'独立确认拒收','16-confirm-refusal.png')
    t,d=select('WAREHOUSE',c1,'登记实际返仓',rid);d.get_by_label('本层实际数量').first.fill('1');d.get_by_label('实际业务日期').fill(cfg['date']);d.get_by_label('实际人工凭据编号').fill('RTR-MAN-2027-010002');ret=action(t,d,'确认实际返仓','17-receive-return.png')
    t,d=select('OWNER',c1,'返仓验收与隔离过账',ret);action(t,d,'独立验收返仓','18-review-return.png')
    t,d=select('DUAL',c1,'返仓验收与隔离过账',ret);action(t,d,'独立隔离过账','19-quarantine-post.png')
    t,d=select('WAREHOUSE',c2,'登记退货或价值更正',cfg['sig']);d.get_by_label('业务类型').select_option('PHYSICAL_RETURN');d.get_by_label('本层实际数量').first.fill('7');d.get_by_label('实际业务日期').fill(cfg['date']);d.get_by_label('实际人工凭据编号').fill('SRET-MAN-2027-010003');d.get_by_role('checkbox').check();d.get_by_role('button',name='提交退货／更正申请').click();expect(d.get_by_role('alert')).to_contain_text('超过');d.get_by_label('本层实际数量').first.fill('2');r=action(t,d,'提交退货／更正申请','20-signed-return.png')
    t,d=select('OWNER',c2,'退货红冲与凭证',r);action(t,d,'独立复核红冲','21-review-reversal.png')
    t,d=select('FINANCE',c2,'退货红冲与凭证',r);action(t,d,'执行红冲（仅账务）','22-finance-reversal.png')
    t,d=select('FINANCE',c2,'退货红冲与凭证',r);expect(d.get_by_text(re.compile('管理账凭证'))).to_be_visible();expect(d.get_by_role('button',name='执行红冲（仅账务）')).to_have_count(0);t.screenshot(path=str(dest/'23-reversal-proof.png'));print('PASS actual UI excess signed quantity refused and already-posted effects have no repeat-post control.',flush=True)
    b.close()
